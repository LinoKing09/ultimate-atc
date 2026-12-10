import { standPhrase } from './vfr';
import { findRoute, isRouteError, type TaxiRoute } from './airport/routing';
import type { Airport, TaxiNode } from './airport/airport';
import type { Aircraft } from './aircraft';
import { distance, headingDiff, headingOf, sub, type Vec2 } from './geo';
import type { TaxiDestination } from './phraseology/commands';
import { formatDestination } from './phraseology/format';
import { ableFrom, previewTaxi, routeOptionsOf, routeStartOf } from './pilot';
import type { Simulation } from './simulation';

/**
 * Head-on conflicts on the taxiway network (the A-SMGCS "conflicting ATC
 * clearances" service, CATC) and how to resolve them the way it is done in
 * real operations: one aircraft turns off via another taxiway, the other one
 * waits. Turning around on a taxiway is only possible for small aircraft;
 * otherwise a tug is needed, which takes several minutes.
 */

/** Opposite directions: heading difference above this counts as head-on. */
const HEAD_ON_DEG = 135;
const SAMPLE_STEP = 15;
const LOOK_AHEAD = 900;
/** CATC only alerts for aircraft that are rolling (m/s, about 2 kt): one standing still is not a closing conflict. */
const MOVING_MS = 1;
/** A pair that was closing this recently is not announced again (s). */
const REALERT_S = 60;

export interface HeadOnConflict {
  other: Aircraft;
  /** Taxiway where the two meet. */
  taxiway: string;
  at: Vec2;
}

interface Sample {
  p: Vec2;
  h: number;
}

/** Samples a polyline every SAMPLE_STEP metres (up to `maxLen`), with the direction of travel. */
function samplePolyline(points: Vec2[], maxLen = LOOK_AHEAD): Sample[] {
  const out: Sample[] = [];
  let travelled = 0;
  for (let i = 0; i < points.length - 1 && travelled <= maxLen; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = distance(a, b);
    if (len < 0.5) continue;
    const h = headingOf(sub(b, a));
    for (let d = 0; d < len && travelled + d <= maxLen; d += SAMPLE_STEP) {
      out.push({ p: { x: a.x + ((b.x - a.x) * d) / len, y: a.y + ((b.y - a.y) * d) / len }, h });
    }
    travelled += len;
  }
  return out;
}

/** Where an aircraft is going to be: samples of its remaining path, or its position if it stands still. */
function futureOf(ac: Aircraft): Sample[] {
  if (ac.path && ['taxi', 'pushback', 'vacating'].includes(ac.phase)) {
    const out: Sample[] = [];
    const end = Math.min(ac.path.length, ac.s + LOOK_AHEAD);
    for (let s = ac.s; s <= end; s += SAMPLE_STEP) out.push({ p: ac.path.pointAt(s), h: ac.reverse ? (ac.path.headingAt(s) + 180) % 360 : ac.path.headingAt(s) });
    if (out.length) return out;
  }
  return [{ p: ac.pos, h: ac.heading }];
}

/** Aircraft that can be in a taxiway conflict (on the ground, outside stands and the runway). */
function isTaxiingTraffic(ac: Aircraft): boolean {
  return ac.onGround && ['taxi', 'pushback', 'startup', 'vacating', 'holding'].includes(ac.phase);
}

/** Finds the first point where a planned route (polyline) meets other traffic head-on (not counting the aircraft `ignore` leaves out). */
export function routeHeadOn(sim: Simulation, ac: Aircraft, points: Vec2[], ignore?: (other: Aircraft) => boolean): HeadOnConflict | undefined {
  const own = samplePolyline(points);
  if (!own.length) return undefined;
  for (const other of sim.aircraft) {
    if (other === ac || !isTaxiingTraffic(other) || ignore?.(other)) continue;
    const found = firstHeadOn(own, futureOf(other), (ac.type.wingspanM + other.type.wingspanM) * 0.38 + 6);
    if (found) return { other, at: found, taxiway: sim.airport.nearestEdge(found)?.edge.name ?? '' };
  }
  return undefined;
}

function firstHeadOn(a: Sample[], b: Sample[], r: number): Vec2 | undefined {
  const r2 = r * r;
  for (const sa of a) {
    for (const sb of b) {
      const dx = sa.p.x - sb.p.x;
      const dy = sa.p.y - sb.p.y;
      if (dx * dx + dy * dy < r2 && Math.abs(headingDiff(sa.h, sb.h)) > HEAD_ON_DEG) return sa.p;
    }
  }
  return undefined;
}

/** Rolling along a cleared route (taxi, pushback, vacating), not standing or waiting. */
function isMovingOnRoute(ac: Aircraft): boolean {
  return !!ac.path && ['taxi', 'pushback', 'vacating'].includes(ac.phase) && ac.speed > MOVING_MS && !ac.stoppedAt && !ac.holdPosition;
}

/** Both aircraft of a conflict are rolling towards each other (only then CATC flashes and announces it). */
export function isClosing(c: { a: Aircraft; b: Aircraft }): boolean {
  return isMovingOnRoute(c.a) && isMovingOnRoute(c.b);
}

/**
 * Head-on conflicts between the cleared routes of all taxiing aircraft (pair key -> conflict). Also
 * pairs where one aircraft stands still: the AI Ground resolves those early. The alert (flashing,
 * message) is only given for pairs that are closing (`isClosing`).
 */
export function findRouteConflicts(sim: Simulation): Map<string, { a: Aircraft; b: Aircraft; taxiway: string }> {
  const out = new Map<string, { a: Aircraft; b: Aircraft; taxiway: string }>();
  const list = sim.aircraft.filter(isTaxiingTraffic);
  const fut = new Map(list.map((a) => [a, futureOf(a)]));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      // Only routes that are actually moving towards each other (at least one of them on a cleared route).
      if (!a.path && !b.path) continue;
      if (distance(a.pos, b.pos) > LOOK_AHEAD * 2) continue;
      const at = firstHeadOn(fut.get(a)!, fut.get(b)!, (a.type.wingspanM + b.type.wingspanM) * 0.38 + 6);
      if (!at) continue;
      const [x, y] = a.callsign < b.callsign ? [a, b] : [b, a];
      out.set(`${x.callsign}|${y.callsign}`, { a: x, b: y, taxiway: sim.airport.nearestEdge(at)?.edge.name ?? '' });
    }
  }
  return out;
}

/** CATC: alerts once per new head-on conflict between cleared routes; called every few seconds. */
export function updateConflictAlerts(sim: Simulation): void {
  if (!sim.systemOn('catc')) {
    sim.routeConflicts.clear();
    return;
  }
  const now = findRouteConflicts(sim);
  let seen = lastSeen.get(sim);
  if (!seen) lastSeen.set(sim, (seen = new Map()));
  for (const [key, c] of now) {
    // Only when both roll towards each other; a pair that stopped for a moment and rolls on is not announced again.
    if (!isClosing(c)) continue;
    const recent = (seen.get(key) ?? -Infinity) > sim.time - REALERT_S;
    seen.set(key, sim.time);
    if (recent) continue;
    if (!sim.isOnMyFrequency(c.a) && !sim.isOnMyFrequency(c.b)) continue;
    sim.system(`CATC: ${c.a.callsign} and ${c.b.callsign} are routed head-on${c.taxiway ? ` on ${c.taxiway}` : ''}.`, 'warning', c.a.callsign);
  }
  sim.routeConflicts.clear();
  for (const [k, v] of now) sim.routeConflicts.set(k, v);
  // An acknowledged alert ends with its conflict: a new conflict of the same pair alerts again.
  for (const k of [...sim.catcAcknowledged]) if (!now.has(k)) sim.catcAcknowledged.delete(k);
  for (const [k, t] of seen) if (t < sim.time - REALERT_S) seen.delete(k);
}

/** Per session: when each pair was last closing (simulation time). */
const lastSeen = new WeakMap<Simulation, Map<string, number>>();

/** The CATC alert shown for an aircraft: a conflict that involves your traffic and has not been acknowledged. */
export function catcAlert(sim: Simulation, ac: Aircraft): { a: Aircraft; b: Aircraft; taxiway: string; key: string } | undefined {
  for (const [key, c] of sim.routeConflicts) {
    if (c.a !== ac && c.b !== ac) continue;
    if (sim.catcAcknowledged.has(key) || !isClosing(c)) continue;
    if (!sim.isOnMyFrequency(c.a) && !sim.isOnMyFrequency(c.b)) continue;
    return { ...c, key };
  }
  return undefined;
}

/**
 * Acknowledges the CATC alerts of an aircraft (the controller has checked that
 * the routes do not really conflict): no flashing until the conflict ends.
 * Returns the number of alerts acknowledged.
 */
export function acknowledgeCatc(sim: Simulation, ac: Aircraft): number {
  let n = 0;
  for (let alert = catcAlert(sim, ac); alert; alert = catcAlert(sim, ac)) {
    sim.catcAcknowledged.add(alert.key);
    n++;
  }
  return n;
}

/** The node a destination refers to (for re-routing). */
function destinationNode(sim: Simulation, dest: TaxiDestination): TaxiNode | undefined {
  switch (dest.kind) {
    case 'holdingPoint':
      return sim.airport.holdingPoint(dest.name);
    case 'stand':
      return sim.airport.stand(dest.stand)?.node;
    case 'deicing':
      return dest.pad ? sim.airport.deicingPad(dest.pad)?.node : undefined;
    case 'runway': {
      const entry = sim.airport.runwayOps(dest.runway)?.departureEntries.find((e) => e.fullLength);
      return entry ? sim.airport.holdingPoint(entry.holdingPoint) : undefined;
    }
    default:
      return undefined;
  }
}

/** Where an aircraft should go if it has no route at the moment. */
function intendedDestination(sim: Simulation, ac: Aircraft): TaxiDestination | undefined {
  // A clearance limit on the way (hold short, an apron entry) is no destination: the stand or the runway after it is.
  if (ac.routeDestination && ac.routeDestination.kind !== 'holdShort' && ac.routeDestination.kind !== 'entry') return ac.routeDestination;
  if (ac.category === 'arrival' || ac.returnToStand) return ac.assignedStand ? { kind: 'stand', stand: ac.assignedStand } : undefined;
  return { kind: 'runway', runway: sim.departureRunwayOf(ac) };
}

/** A destination a conflict can be resolved to: its node, how it is said and the taxi destination. */
interface Goal {
  node: TaxiNode;
  text: string;
  target: TaxiDestination;
}

/** "taxi to stand 208 via V" - without "via" when the route needs no taxiway names (along the lane it is on). */
function taxiInstruction(goal: Goal, via: string[]): string {
  return via.length ? `taxi to ${goal.text} via ${via.join(', ')}` : `taxi to ${goal.text}`;
}

/** Free stands (nearest first) an arrival in a conflict may be sent to instead of its own. */
const ALTERNATIVE_STANDS = 3;

/** Other destinations for an aircraft that cannot reach its own without turning around. */
function alternativeGoals(sim: Simulation, ac: Aircraft, primary: Goal): Goal[] {
  if (primary.target.kind === 'holdingPoint') {
    if (ac.category !== 'departure') return [];
    const entries = sim.airport.runwayOps(sim.departureRunwayOf(ac))?.departureEntries ?? [];
    return entries
      .filter((e) => e.holdingPoint.toUpperCase() !== primary.node.holdingPoint?.name.toUpperCase() && ableFrom(sim, ac, e.holdingPoint))
      .map((e) => ({ hp: sim.airport.holdingPoint(e.holdingPoint), name: e.holdingPoint }))
      .filter((e): e is { hp: TaxiNode; name: string } => !!e.hp)
      .map((e) => ({ node: e.hp, text: `holding point ${e.name}`, target: { kind: 'holdingPoint', name: e.name } }));
  }
  if (primary.target.kind !== 'stand') return [];
  const own = primary.target.stand;
  const free = sim.freeStands(ac.type.wingspanM, (s) => s.id !== own, ac).sort((a, b) => distance(a.pos, ac.pos) - distance(b.pos, ac.pos));
  // A VFR flight tries the other GA positions first, then (no way to them) any free stand nearby.
  const ordered = ac.vfr ? [...free.filter((s) => s.use === 'ga').slice(0, ALTERNATIVE_STANDS), ...free.filter((s) => s.use !== 'ga')] : free;
  return ordered.slice(0, ALTERNATIVE_STANDS * (ac.vfr ? 2 : 1)).map((s) => ({ node: s.node, text: standPhrase(sim, s.id), target: { kind: 'stand', stand: s.id } }));
}

export interface ResolveOption {
  /** Aircraft that is re-routed. */
  aircraft: Aircraft;
  /** Aircraft it gives way to. */
  other: Aircraft;
  /** The instruction to transmit (without callsign). */
  instruction: string;
  /** The new route (none for "cancel pushback"). */
  route?: TaxiRoute;
  /** True if the aircraft has to be turned around by a tug first (several minutes). */
  tug: boolean;
  /** The new route crosses a runway (a detour a Ground controller avoids). */
  crossesRunway?: boolean;
}

/**
 * Ways out of a head-on conflict, as in real operations: for each of the two
 * aircraft, a route to its destination that keeps clear of the other one -
 * preferably turning off via another taxiway. If there is no junction left
 * between them, the only way is a tug that turns one of them around.
 */
/** A turnaround (tug) keeps clear of the other traffic within this distance of the aircraft (m). */
const TUG_AVOID_NEAR_M = 250;

export function resolveOptions(sim: Simulation, a: Aircraft, b: Aircraft): ResolveOption[] {
  const out: ResolveOption[] = [];
  const tugs: ResolveOption[] = [];
  for (const [x, y] of [
    [a, b],
    [b, a],
  ]) {
    // An aircraft pushing back into the other's way: stop and tow it back onto the stand.
    if (x.phase === 'pushback' && !x.towingIn && !(x.stand && sim.standOccupant(x.stand, x))) {
      out.unshift({ aircraft: x, other: y, instruction: 'cancel pushback', tug: false });
      continue;
    }
    const dest = intendedDestination(sim, x);
    const node = dest && destinationNode(sim, dest);
    if (!dest || !node || x.phase === 'parked') continue;
    const radius = (x.type.wingspanM + y.type.wingspanM) * 0.38 + 10;
    // Keep clear of the other aircraft and of the first part of its path. Both stopped short of a
    // junction for opposite traffic: the other one waits, so only its position counts.
    const waiting = x.oppositeStop?.other === y.callsign || y.oppositeStop?.other === x.callsign;
    const avoid = { points: waiting ? [y.pos] : futureOf(y).slice(0, 10).map((s) => s.p), radius };
    const primary: Goal = dest.kind === 'runway' || dest.kind === 'holdingPoint'
      ? { node, text: `holding point ${node.holdingPoint?.name ?? ''}`, target: { kind: 'holdingPoint', name: node.holdingPoint?.name ?? '' } }
      : { node, text: formatDestination(dest), target: dest };

    // Turning around: y's path runs through x itself, so only y's position must be avoided.
    // (They may already stand closer together than the normal clearance: then moving away is enough.)
    // Turning around must not lead into other traffic either (e.g. the aircraft queuing behind it) - the traffic
    // nearby: an aircraft waiting far away (at the holding point it is going to) only means queuing there later,
    // and avoiding it would rule out every way out.
    const others = sim.aircraft
      .filter((o) => o !== x && o !== y && o.onGround && ['taxi', 'pushback', 'startup', 'holding', 'vacating'].includes(o.phase) && distance(o.pos, x.pos) < TUG_AVOID_NEAR_M)
      .map((o) => o.pos);
    const tugAvoid = { points: [y.pos, ...others], radius: Math.min(radius, distance(x.pos, y.pos) - 3) };
    const find = (goal: Goal, allowUTurn: boolean): TaxiRoute | undefined => {
      const base = { ...routeOptionsOf(sim, x), allowUTurn, avoid: allowUTurn ? tugAvoid : avoid };
      let r = findRoute(sim.airport, routeStartOf(sim, x), goal.node, [], { ...base, strictFlows: true });
      if (isRouteError(r)) r = findRoute(sim.airport, routeStartOf(sim, x), goal.node, [], base);
      return isRouteError(r) ? undefined : r;
    };
    const viaOf = (r: TaxiRoute) => r.taxiways.filter((t) => sim.airport.taxiwayNames.has(t.toUpperCase()));
    /** A route forwards to the goal that keeps clear of the other aircraft, as the crew will fly it. */
    const forward = (goal: Goal): ResolveOption | undefined => {
      const route = find(goal, false);
      if (!route || route.requiresUTurn) return undefined;
      const via = viaOf(route);
      // The pilot's own interpretation of the instruction must also keep clear of the other aircraft.
      const check = previewTaxi(sim, x, { type: 'taxi', destination: goal.target, via, holdShort: [], cross: [] });
      if ('error' in check || check.route.requiresUTurn || !keepsClear(sim.airport, check.route, avoid, y.pos)) return undefined;
      return { aircraft: x, other: y, instruction: taxiInstruction(goal, via), route: check.route, tug: false };
    };

    // Forwards to its destination - or, if that is not possible, to another one: a departure to another entry of
    // its runway it accepts (an intersection departure), an arrival to another free stand.
    const way = forward(primary) ?? alternativeGoals(sim, x, primary).reduce<ResolveOption | undefined>((found, g) => found ?? forward(g), undefined);
    if (way) out.push(way);
    // Also, last: a tug turns the aircraft around (only big aircraft need one; small ones can turn) - the way out when
    // there is none forwards, or when the two stand nose to nose (the way forwards may not have helped).
    /** The route after turning around on the spot ("turn around, taxi ..." starts the other way round). */
    const turned = (goal: Goal): TaxiRoute | undefined => {
      const start = { position: x.pos, heading: (x.heading + 180) % 360 };
      const r = findRoute(sim.airport, start, goal.node, [], { ...routeOptionsOf(sim, x), allowUTurn: true, avoid: tugAvoid });
      return isRouteError(r) ? undefined : { ...r, requiresUTurn: true };
    };
    // With a way forwards, a turnaround only for two that really stand nose to nose, blocking each other (not in a
    // queue that clears by waiting).
    const noseToNose = x.blockedBy === y.callsign && y.blockedBy === x.callsign;
    for (const goal of way && !noseToNose ? [] : [primary, ...alternativeGoals(sim, x, primary)]) {
      // Forwards to the next junction and turning there, or - when that way leads past the other one (nose to nose
      // on a single taxiway) - turned around on the spot by the tug.
      let back = find(goal, true) ?? turned(goal);
      if (!back) continue;
      if (!back.requiresUTurn) {
        // No turnaround needed: only a way out if the crew, reading the instruction, keeps clear too (an unnamed
        // link right beside it is no part of the instruction) - else, and with a way forwards, it turns around.
        const via = viaOf(back);
        const check = previewTaxi(sim, x, { type: 'taxi', destination: goal.target, via, holdShort: [], cross: [] });
        const flies = !('error' in check) && !check.route.requiresUTurn && keepsClear(sim.airport, check.route, tugAvoid, y.pos);
        if (way || !flies) back = turned(goal);
        if (!back) continue;
      }
      tugs.push({ aircraft: x, other: y, instruction: `${back.requiresUTurn ? 'turn around, ' : ''}${taxiInstruction(goal, viaOf(back))}`, route: back, tug: back.requiresUTurn && x.type.wingspanM > 25 });
      break;
    }
  }
  const crosses = (o: ResolveOption) => !!o.route?.edges.some((e) => e.kind === 'runwayStrip');
  for (const o of [...out, ...tugs]) o.crossesRunway = crosses(o);
  // Detours across the runway come last.
  const byCrossing = (a: ResolveOption, b: ResolveOption) => Number(!!a.crossesRunway) - Number(!!b.crossesRunway);
  // Forwards first, then the turnarounds (a tug for an airliner) - the last resort, also when a re-route did not help.
  return [...out.sort(byCrossing), ...tugs.sort(byCrossing)];
}

function keepsClear(airport: Airport, route: TaxiRoute, avoid: { points: Vec2[]; radius: number }, other: Vec2): boolean {
  const pts = [...(route.startPosition ? [route.startPosition] : []), ...airport.polyline(route.nodes).points];
  // The first segment starts where the aircraft stands now: checked whole only if the other aircraft (where it stands,
  // not its path) is not that close already (then moving away is enough); a long first segment can run straight
  // through the other one.
  const close = pts.length > 0 && distance(other, pts[0]) < avoid.radius;
  return pts.every((p, i) => i === 0 || (i === 1 && close) || avoid.points.every((q) => distanceToSegment(q, pts[i - 1], p) >= avoid.radius));
}

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/**
 * The aircraft this one is in a head-on conflict with: blocked nose to nose,
 * blocking each other (e.g. a pushback into a taxiing aircraft's way), or
 * routed head-on.
 */
export function headOnPartner(sim: Simulation, ac: Aircraft): Aircraft | undefined {
  if (ac.oppositeStop) {
    const o = sim.find(ac.oppositeStop.other);
    if (o) return o;
  }
  if (ac.blockedBy) {
    const o = sim.find(ac.blockedBy);
    if (o && (Math.abs(headingDiff(ac.heading, o.heading)) > 120 || o.blockedBy === ac.callsign || blockCycle(sim, ac))) return o;
  }
  for (const [key, c] of sim.routeConflicts) {
    if (sim.catcAcknowledged.has(key)) continue;
    if (c.a === ac) return c.b;
    if (c.b === ac) return c.a;
  }
  return undefined;
}

/**
 * Aircraft that block each other in a circle (A waits for B, B for C, C for A):
 * nobody can move on. Returns the circle starting with `ac`, if there is one.
 */
export function blockCycle(sim: Simulation, ac: Aircraft): Aircraft[] | undefined {
  const chain: Aircraft[] = [ac];
  let cur = ac;
  for (let i = 0; i < 8 && cur.blockedBy; i++) {
    const next = sim.find(cur.blockedBy);
    if (!next) return undefined;
    if (next === ac) return chain;
    if (chain.includes(next)) return undefined;
    chain.push(next);
    cur = next;
  }
  return undefined;
}

/** Seconds before an arrival reaches the threshold within which a crossing raises an RMCA alert. */
const RMCA_ARRIVAL_S = 60;
/** Distance to the runway holding position at which an RMCA alert is raised. */
const RMCA_RANGE_M = 120;
const rmcaAlerted = new WeakMap<Aircraft, string>();

/**
 * RMCA (runway monitoring and conflict alerting): alerts when an aircraft
 * with a clearance to cross or enter the runway approaches the runway
 * holding position while the runway is occupied, an aircraft is taking off
 * or landing, or an arrival is less than a minute out.
 */
export function updateRunwayAlerts(sim: Simulation): void {
  if (!sim.systemOn('rmca')) return;
  for (const ac of sim.aircraft) {
    if (!ac.onGround || ac.phase !== 'taxi' || !ac.path || ac.speed < 0.5 || !ac.route) continue;
    // Next runway holding position on the route that the aircraft is cleared through.
    let hp: TaxiNode | undefined;
    for (let i = 0; i < ac.route.edges.length; i++) {
      const from = ac.route.nodes[i];
      if (ac.route.edges[i].kind !== 'runwayStrip' || !from.holdingPoint) continue;
      const s = ac.path.marker(from.id)?.s ?? -1;
      if (s >= ac.s && s - ac.s < RMCA_RANGE_M && ac.clearedToCross.has(from.holdingPoint.runway)) {
        hp = from;
        break;
      }
    }
    // Only runways in use are watched.
    const active = hp ? sim.activeEndOn(hp.holdingPoint?.runway) : undefined;
    if (!hp || !active) {
      rmcaAlerted.delete(ac);
      continue;
    }
    const end = sim.tower.endFor(active);
    // An aircraft lined up and waiting (no take-off clearance) is no conflict for a crossing.
    const occupied = sim.tower.runwayBusyForCrossing(ac, end);
    const eta = sim.tower.nextArrivalEta(end);
    if (!occupied && eta > RMCA_ARRIVAL_S) continue;
    const key = hp.id;
    if (rmcaAlerted.get(ac) === key) continue;
    rmcaAlerted.set(ac, key);
    const why = occupied ? 'runway occupied' : `arrival ${Math.round(eta)} s out`;
    sim.system(`RMCA: ${ac.callsign} approaching the runway at ${hp.holdingPoint?.name ?? ''} - ${why}! Stop it: "hold position".`, 'warning', ac.callsign);
  }
}
