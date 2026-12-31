import { startProblemActive } from './startProblems';
import type { Aircraft } from './aircraft';
import { blockCycle, headOnPartner, resolveOptions } from './conflicts';
import { CTOT_EARLY_S, offBlockDue } from './delivery';
import type { TaxiDestination } from './phraseology/commands';
import { parseTransmission } from './phraseology/parser';
import { aiInstruct, autoRoute, earliestIntersection, earlySlotAhead, passingEntry, previewTaxi } from './pilot';
import type { Stand } from './airport/airport';
import { KT_TO_MS, distance, headingDiff, headingOf, sub } from './geo';
import type { TaxiRoute } from './airport/routing';
import type { Simulation } from './simulation';
import { apronClosed } from './weather';
import { needsCurfewRoute, sendBackToStand } from './night';
import { freePads, needsDeicing } from './deicing';

/**
 * AI Ground controller, active when the user does not staff Ground (for
 * example when working Delivery alone). It approves pushbacks in a simple
 * sequence, taxis departures to the runway along the standard routes, hands
 * them to Tower at the holding point, taxis arrivals to their stands and
 * resolves head-on conflicts by re-routing. Nothing is said on the user's
 * frequency.
 */
export function updateGroundAI(sim: Simulation): void {
  const ground = sim.stationFor('ground');
  // A Tower run by the simulator resolves a head-on conflict of an aircraft taxiing on its frequency (handed over on
  // the way to the holding point, or one sent back to its stand from there) the same way.
  const tower = sim.stationFor('tower');
  if (tower !== ground && !sim.userControls(tower)) {
    for (const ac of sim.aircraft) if (ac.frequency === tower && ac.onGround && ac.phase === 'taxi') resolve(sim, ac);
  }
  if (sim.userControls(ground)) return;
  for (const ac of sim.aircraft) {
    if (ac.frequency !== ground || !ac.onGround) continue;
    // Runway crossings are Tower's: hand the aircraft over at the runway holding point.
    if (sim.userTower && ac.stoppedAt?.kind === 'runway' && ac.speed < 0.1) {
      ac.frequency = sim.stationFor('tower');
      ac.request = null;
      continue;
    }
    // Both run by the simulator: Ground lets the aircraft cross when the AI Tower's runway is free.
    if (!sim.userTower && ac.stoppedAt?.kind === 'runway' && ac.speed < 0.1 && sim.tower.crossingFree(ac.stoppedAt.target)) {
      aiInstruct(sim, ac, { type: 'cross', runway: crossingDesignator(sim, ac.stoppedAt.target) });
      continue;
    }
    if (takeOverStopped(sim, ac)) continue;
    if (ac.category === 'departure') departure(sim, ac);
    else if (ac.category === 'tow') tow(sim, ac);
    else arrival(sim, ac);
    resolve(sim, ac);
  }
}

/**
 * Positions run by the simulator (Ground, Tower) send a departure queuing behind a slot flight that waits
 * at the holding point to another holding point of the runway, where the airport has one it can take.
 */
export function updateSlotPassing(sim: Simulation): void {
  for (const ac of sim.aircraft) {
    if (sim.userControls(ac.frequency) || !ac.onGround) continue;
    const slot = earlySlotAhead(sim, ac);
    const alt = slot && passingEntry(sim, ac, slot);
    if (alt) aiInstruct(sim, ac, { type: 'taxi', destination: { kind: 'holdingPoint', name: alt.name, runway: alt.runway }, via: [], holdShort: [], cross: [] });
  }
}

/** Seconds an aircraft stands at the end of another controller's instruction before the AI Ground takes it on. */
const TAKE_OVER_S = 15;
const stoppedSince = new WeakMap<Aircraft, number>();

/**
 * An aircraft handed to the AI Ground while it stands where another controller's instruction ended (e.g. Tower:
 * "taxi via B, hold short of B8", or "hold position"): after a few seconds the AI Ground takes it on - "continue
 * taxi" after an intermediate hold-short or hold, a new route after a clearance limit (departures to the runway,
 * others to a stand). True if it gave an instruction.
 */
function takeOverStopped(sim: Simulation, ac: Aircraft): boolean {
  // ("Give way" ends by itself once the other aircraft has passed.)
  const stopped = ac.phase === 'taxi' && ac.speed < 0.1 && !ac.giveWayTo && ac.stoppedAt?.kind !== 'runway' && (ac.holdPosition || ac.stoppedAt?.kind === 'holdShort' || ac.routeDestination?.kind === 'holdShort' || ac.routeDestination?.kind === 'entry' || (ac.request === 'route' && ac.stoppedAt?.kind === 'destination' && ac.stoppedAt.target !== 'vacated'));
  if (!stopped || headOnPartner(sim, ac)) {
    stoppedSince.delete(ac);
    return false;
  }
  const since = stoppedSince.get(ac) ?? sim.time;
  stoppedSince.set(ac, since);
  if (sim.time - since < TAKE_OVER_S) return false;
  stoppedSince.delete(ac);
  // Held, or stopped at a hold-short on a route that goes on: continue.
  if (ac.holdPosition || (ac.stoppedAt?.kind === 'holdShort' && ac.routeDestination?.kind !== 'holdShort')) return aiInstruct(sim, ac, { type: 'continue' });
  // At the clearance limit: on to the runway, or to a stand.
  if (!ac.stoppedAt) return false;
  if (ac.category === 'departure' && !ac.returnToStand) return aiTaxi(sim, ac, outbound(sim, ac));
  const stand = ac.assignedStand ?? reachableFreeStand(sim, ac)?.id;
  return !!stand && aiTaxi(sim, ac, { kind: 'stand', stand });
}

/** Taxi instruction from the AI Ground; if the way there needs a U-turn the crew cannot make, with a tug turnaround. */
function aiTaxi(sim: Simulation, ac: Aircraft, destination: TaxiDestination): boolean {
  if (aiInstruct(sim, ac, { type: 'taxi', destination, via: [], holdShort: [], cross: [] })) return true;
  return aiInstruct(sim, ac, { type: 'taxi', destination, via: [], holdShort: [], cross: [], turnAround: true });
}

function busyNearby(sim: Simulation, ac: Aircraft, radius: number): boolean {
  return sim.aircraft.some((o) => o !== ac && o.onGround && ['taxi', 'pushback'].includes(o.phase) && Math.hypot(o.pos.x - ac.pos.x, o.pos.y - ac.pos.y) < radius);
}

/** Pushed back this far beyond the lane node at most (m). */
const PUSH_BEYOND_LANE_M = 40;

/** The AI Ground looks this far (m) along the routes of taxiing traffic for the lane in front of a stand. */
const PUSH_LOOK_AHEAD_M = 400;

/**
 * Traffic taxiing past the stand: the route ahead of an aircraft taxiing (within `lookM`) runs past the lane in front
 * of the stand, where the pushback ends up (that lane can lie 150 m from the stand - München apron 3), and with
 * `standToo` past the stand itself.
 */
export function pushInWay(sim: Simulation, ac: Aircraft, lookM = PUSH_LOOK_AHEAD_M, standToo = false): boolean {
  const lane = sim.airport.stand(ac.stand ?? '')?.lane.pos;
  return sim.aircraft.some((o) => {
    if (o === ac || o.phase !== 'taxi' || !o.path) return false;
    const r = (o.type.wingspanM + ac.type.wingspanM) * 0.38 + 6 + PUSH_BEYOND_LANE_M;
    for (let x = o.s; x <= Math.min(o.path.length, o.s + lookM); x += 10) {
      const p = o.path.pointAt(x);
      if ((standToo && distance(p, ac.pos) < r) || (lane && distance(p, lane) < r)) return true;
    }
    return false;
  });
}

/** Where a departure taxis next: to a free de-icing pad first if it still needs de-icing (winter operations). */
function outbound(sim: Simulation, ac: Aircraft): TaxiDestination {
  if (needsDeicing(sim, ac)) return { kind: 'deicing' };
  const runway = sim.departureRunwayOf(ac);
  // Coordination "send departures to the earliest intersection": the one the crew said it accepts.
  if (sim.flow.sendIntersections) {
    const hp = (ac.earliestIntersection ??= earliestIntersection(sim, ac));
    const entry = sim.airport.runwayOps(runway)?.departureEntries.find((e) => e.holdingPoint.toUpperCase() === hp);
    if (entry) return { kind: 'holdingPoint', name: entry.holdingPoint, runway };
  }
  return { kind: 'runway', runway };
}

/** How a runway is named in a crossing clearance: the end in use, else the lower-numbered end ("cross runway 24"). */
function crossingDesignator(sim: Simulation, runway: string): string {
  return sim.activeEndOn(runway) ?? runway.split('/')[0];
}

function departure(sim: Simulation, ac: Aircraft): void {
  // Tower asked to hold all departures, or lightning stopped the ground handling: no pushbacks (aircraft already moving continue).
  if (ac.phase === 'parked' && (sim.flow.departuresStopped || apronClosed(sim))) return;
  // Slot flights wait on the stand (TSAT, or CTOT - taxi time), not at the holding point.
  if (ac.phase === 'parked' && sim.time >= offBlockDue(sim, ac) && ac.cleared) {
    if (busyNearby(sim, ac, 250) || pushInWay(sim, ac)) return; // the simplest pushback sequencing: wait for passing traffic
    if (gateHold(sim, ac)) return; // enough departures on the way to its runway: stay on the stand
    if (needsDeicing(sim, ac) && !freePads(sim, ac).length) return; // all de-icing pads busy: stay on the stand
    if (headOnAhead(sim, ac)) return; // an arrival comes the other way on the taxiways out (single-lane taxiways)
    const stand = sim.airport.stand(ac.stand ?? '');
    if (stand && !stand.pushback) aiInstruct(sim, ac, { type: 'taxi', destination: outbound(sim, ac), via: [], holdShort: [], cross: [] });
    else aiInstruct(sim, ac, { type: 'pushback', startup: true });
    return;
  }
  if (ac.phase === 'startup' && sim.time >= ac.timerUntil && !ac.pendingTaxi && !startProblemActive(ac)) {
    if (headOnAhead(sim, ac) && sim.time - ac.timerUntil < HEAD_ON_WAIT_MAX_S) return;
    // Night curfew missed during the pushback: back onto a stand instead of to the runway.
    const destination: TaxiDestination = ac.returnToStand && ac.assignedStand ? { kind: 'stand', stand: ac.assignedStand } : outbound(sim, ac);
    aiInstruct(sim, ac, { type: 'taxi', destination, via: [], holdShort: [], cross: [] });
    return;
  }
  // Night curfew missed: back to a stand, not on to the runway.
  if (needsCurfewRoute(ac)) {
    sendBackToStand(sim, ac);
    return;
  }
  // De-iced on the pad: on to the runway - metered, so the queue to the runway does not fill the taxiways.
  if (ac.phase === 'taxi' && ac.deicing === 'done' && ac.routeDestination?.kind === 'deicing' && ac.stoppedAt) {
    if (runwayQueueFull(sim)) return;
    aiInstruct(sim, ac, { type: 'taxi', destination: { kind: 'runway', runway: sim.departureRunwayOf(ac) }, via: [], holdShort: [], cross: [] });
    return;
  }
  if (ac.phase === 'holding' || readyForTower(sim, ac)) {
    toTower(sim, ac);
    return;
  }
  // Back from Tower without a route (e.g. after a rejected take-off): taxi to the runway, or to a stand.
  if (ac.phase === 'taxi' && !ac.route && (!ac.path || ac.stoppedAt)) {
    if (ac.returnToStand) {
      const stand = ac.assignedStand ?? reachableFreeStand(sim, ac)?.id;
      if (stand) aiInstruct(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand }, via: [], holdShort: [], cross: [] });
    } else aiInstruct(sim, ac, { type: 'taxi', destination: outbound(sim, ac), via: [], holdShort: [], cross: [] });
  }
}

/** From this many departures waiting for the same runway on your Tower frequency on, Ground hands further ones over silently. */
const SILENT_HANDOFF_QUEUE = 2;

/**
 * Ground hands a departure to Tower. With others already waiting for the runway it is a silent hand-off ("monitor Tower"):
 * the crew listens and waits to be called instead of adding one more call to a busy frequency - not for VFR flights, and
 * not in a voice-only session, where nothing would tell you that it is there.
 */
function toTower(sim: Simulation, ac: Aircraft): void {
  const tower = sim.stationFor('tower');
  ac.frequency = tower;
  ac.request = null;
  if (!sim.userTower || sim.voiceOnly || ac.vfr) return;
  const waiting = sim.aircraft.filter(
    (a) => a !== ac && a.category === 'departure' && a.frequency === tower && a.towerContact && a.runway === ac.runway && a.onGround && (a.phase === 'holding' || a.phase === 'taxi') && !a.lineUpCleared,
  ).length;
  if (waiting < SILENT_HANDOFF_QUEUE) return;
  ac.monitoring = { since: sim.time };
  ac.towerContact = true;
}

/**
 * Gate holding: the AI Ground pushes a departure back only while fewer than this many departures to the same runway
 * are pushing back, taxiing to it or waiting at its holding points - more would only fill the taxiways (A-CDM keeps
 * them on the stand).
 */
const GATE_HOLD_QUEUE = 6;

function gateHold(sim: Simulation, ac: Aircraft): boolean {
  const rwy = sim.departureRunwayOf(ac);
  const queue = sim.aircraft.filter(
    (o) =>
      o !== ac &&
      o.category === 'departure' &&
      o.onGround &&
      (o.phase === 'pushback' || o.phase === 'startup' || o.phase === 'holding' || o.phase === 'lineup' || (o.phase === 'taxi' && !o.returnToStand && o.routeDestination?.kind !== 'stand')) &&
      sim.departureRunwayOf(o) === rwy,
  ).length;
  return queue >= GATE_HOLD_QUEUE;
}

/** The AI Ground releases a de-iced aircraft from its pad only while fewer departures than this taxi to the runway. */
const PAD_RELEASE_TAXIING = 3;

/** True when enough departures are already on the way to the runway (they would fill the taxiways). */
function runwayQueueFull(sim: Simulation): boolean {
  return sim.aircraft.filter((o) => o.category === 'departure' && o.phase === 'taxi' && o.routeDestination?.kind === 'holdingPoint').length >= PAD_RELEASE_TAXIING;
}

/** Longest time the AI Ground keeps a departure that has started up waiting for opposite traffic (seconds). */
const HEAD_ON_WAIT_MAX_S = 240;
/** Arrivals on final closer than this (seconds to the threshold) count as coming the other way on their exits. */
const ARRIVAL_LOOKAHEAD_S = 240;

/**
 * The departure's way out would meet traffic coming the other way on a taxiway: an aircraft taxiing or
 * vacating along one of its taxiway segments in the opposite direction, or an arrival about to land
 * whose exits run against it. Where taxiways are one-way by flow this never happens; on a single
 * taxiway between apron and runway (Memmingen N) Ground keeps the departure on its stand meanwhile.
 */
function headOnAhead(sim: Simulation, ac: Aircraft): boolean {
  const r = previewTaxi(sim, ac, { type: 'taxi', destination: outbound(sim, ac), via: [], holdShort: [], cross: [] });
  if ('error' in r) return false;
  return routeAgainstTraffic(sim, ac, r.route);
}

/** The route would meet traffic coming the other way on a taxiway (taxiing, vacating, or an arrival about to land). */
export function routeAgainstTraffic(sim: Simulation, ac: Aircraft, route: TaxiRoute): boolean {
  const ours = directedTaxiwayPairs(route);
  const start = startStretch(sim, route);
  if (!ours.size && !start) return false;
  const against = (ids: string[]) => ids.some((id, i) => i > 0 && ours.has(`${id}>${ids[i - 1]}`));
  for (const o of sim.aircraft) {
    if (o === ac) continue;
    if (o.onGround && o.path && ['taxi', 'landing', 'vacating'].includes(o.phase)) {
      // Its path ahead, from the start of the segment it is on (an aircraft right behind us on that segment counts).
      const markers = o.path.markers;
      const next = markers.findIndex((m) => m.s >= o.s - 1);
      const from = next < 0 ? markers.length - 1 : Math.max(0, next - 1);
      if (against(markers.slice(from).map((m) => m.id))) return true;
      // ... and on the rest of the segment we start on: it comes from its end towards us (Jackson Hole: a crew turned
      // around on A with the next departure right behind it).
      const s = o.s;
      if (start && markers.some((m, i) => i > 0 && m.id === start.from && markers[i - 1].id === start.to && s < markers[i - 1].s + start.length)) return true;
      if (o.phase !== 'taxi' && meetsAtExitEnd(sim, ac, route, markers.map((m) => m.id))) return true;
    } else if (o.phase === 'approach' && o.category === 'arrival') {
      const eta = sim.distanceToThresholdNm(o) * 1852 / Math.max(o.speed, 1);
      const exits = sim.airport.exits(o.runway ?? sim.runway);
      if (eta < ARRIVAL_LOOKAHEAD_S && exits.some((x) => against(x.path) || meetsAtExitEnd(sim, ac, route, x.path, eta + ROLLOUT_TO_EXIT_S))) return true;
    }
  }
  return false;
}

/** From the threshold to standing clear of the runway at the end of the exit (s). */
const ROLLOUT_TO_EXIT_S = 80;
/** A departure has to be past the end of an exit this long (s) before an arrival comes to a stop there. */
const EXIT_END_MARGIN_S = 30;
/** Our way into the end of an exit is towards the aircraft vacating there from this heading difference (degrees) on. */
const TOWARDS_EXIT_DEG = 120;

/**
 * The route leads towards the nose of an aircraft that stops at the end of its exit until it has its taxi clearance
 * (Köln/Bonn 24, exit T: the cargo departures from the W stands come down T to its end). With `inS`, the time until it gets
 * there, only if the departure is not past that point before.
 */
function meetsAtExitEnd(sim: Simulation, ac: Aircraft, route: TaxiRoute, exit: string[], inS?: number): boolean {
  const last = exit.at(-1);
  const i = last ? route.nodes.findIndex((n) => n.id === last) : -1;
  if (i < 1 || exit.length < 2) return false;
  const node = route.nodes[i];
  const before = sim.airport.node(exit[exit.length - 2]).pos;
  const turn = headingDiff(headingOf(sub(node.pos, route.nodes[i - 1].pos)), headingOf(sub(node.pos, before)));
  if (Math.abs(turn) < TOWARDS_EXIT_DEG) return false;
  if (inS === undefined) return true;
  let way = distance(ac.pos, route.nodes[0].pos);
  for (let k = 1; k <= i; k++) way += route.edges[k - 1].length;
  return way / (ac.type.taxiSpeedKt * KT_TO_MS) + EXIT_END_MARGIN_S > inS;
}

/** "a>b" for every taxiway / runway strip segment of a route (apron taxilanes and stand lines are two-way anyway). */
function directedTaxiwayPairs(route: TaxiRoute): Set<string> {
  const out = new Set<string>();
  route.edges.forEach((e, i) => {
    if (e.kind !== 'taxiway' && e.kind !== 'runwayStrip') return;
    out.add(`${route.nodes[i].id}>${route.nodes[i + 1].id}`);
  });
  return out;
}

/** The taxiway segment a route starts on, from its far end `from` to the first node `to`, and how much of it is still ahead. */
function startStretch(sim: Simulation, route: TaxiRoute): { from: string; to: string; length: number } | undefined {
  const start = route.startPosition;
  const first = route.nodes[0];
  if (!start || !first) return undefined;
  const length = distance(start, first.pos);
  if (length < 1) return undefined;
  const edge = sim.airport.nearestEdge(start)?.edge;
  if (!edge || edge.kind !== 'taxiway' || (edge.from !== first && edge.to !== first)) return undefined;
  return { from: (edge.from === first ? edge.to : edge.from).id, to: first.id, length };
}

/** Tows: approved when no other traffic moves nearby. */
function tow(sim: Simulation, ac: Aircraft): void {
  if (ac.phase !== 'parked' || !ac.tow || sim.time < ac.readyAt || busyNearby(sim, ac, 250) || apronClosed(sim)) return;
  aiInstruct(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand: ac.tow.to }, via: [], holdShort: [], cross: [], tow: true });
}

/** Distance before the holding point from which Ground hands a departure to Tower (metres along the route; each flight differently). */
const HANDOFF_MIN_M = 700;
const HANDOFF_MAX_M = 1400;
/** A departure is only handed over early when its CTOT window opens within this time (seconds). */
const HANDOFF_SLOT_MARGIN_S = 120;

/**
 * Ground hands a departure to Tower before the holding point once there is
 * nothing left to coordinate on the ground: on the last stretch to the
 * holding point (and on one of the last two taxiways of the route), no runway crossing ahead, no conflict, and no other ground
 * traffic close by (except departures queuing for the same holding point),
 * and no slot (CTOT) to wait for.
 */
function readyForTower(sim: Simulation, ac: Aircraft): boolean {
  const dest = ac.routeDestination;
  // Without a route of its own (e.g. vacated after a rejected take-off, its old route to the holding point
  // still on record) it needs Ground's taxi instruction first.
  if (ac.phase !== 'taxi' || dest?.kind !== 'holdingPoint' || !ac.path || !ac.route) return false;
  const from = HANDOFF_MIN_M + (HANDOFF_MAX_M - HANDOFF_MIN_M) * sim.variation(`${ac.callsign}:handoff`);
  if (ac.path.length - ac.s > from) return false;
  // Only on the last two taxiways of the route (EDDS runway 07: from L2 on, not yet on M).
  const twys = ac.route?.taxiways.filter((t) => sim.airport.taxiwayNames.has(t.toUpperCase())) ?? [];
  const here = sim.airport.nearestEdge(ac.pos)?.edge.name ?? '';
  if (twys.length > 2 && !twys.slice(-2).includes(here)) return false;
  // A departure that will have to wait for its slot stays with Ground until the holding point.
  if (ac.ctot !== undefined && sim.time + HANDOFF_SLOT_MARGIN_S < ac.ctot - CTOT_EARLY_S) return false;
  if (ac.stoppedAt?.kind === 'runway' || ac.stops.some((s) => s.kind === 'runway' || s.kind === 'holdShort')) return false;
  if (headOnPartner(sim, ac)) return false;
  return !sim.aircraft.some((o) => {
    if (o === ac || !o.onGround || !['taxi', 'pushback'].includes(o.phase)) return false;
    const queuing = o.category === 'departure' && o.routeDestination?.kind === 'holdingPoint' && o.routeDestination.name === dest.name;
    return !queuing && Math.hypot(o.pos.x - ac.pos.x, o.pos.y - ac.pos.y) < 200;
  });
}

function arrival(sim: Simulation, ac: Aircraft): void {
  if (ac.phase !== 'taxi') return;
  const blocked = ac.standBlocked?.reported ? ac.standBlocked.stand : undefined;
  if (blocked) {
    // The crew found its stand occupied: give it another one.
    if (ac.assignedStand === blocked) ac.assignedStand = undefined;
  } else {
    if (ac.routeDestination?.kind === 'stand') return;
    if (!ac.stoppedAt && ac.path) return;
  }
  const stand = ac.assignedStand ?? reachableFreeStand(sim, ac, (s) => s.id !== blocked)?.id;
  if (stand && aiTaxi(sim, ac, { kind: 'stand', stand })) return;
  // The stand cannot be reached from here (a taxiway on the way too narrow for it): another free one that can.
  const other = reachableFreeStand(sim, ac, (s) => s.id !== blocked && s.id !== stand)?.id;
  if (other && aiTaxi(sim, ac, { kind: 'stand', stand: other })) ac.assignedStand = other;
}

/** Free stands tried for a route (nearest first) before taking the nearest one anyway. */
const STAND_ROUTE_TRIES = 10;

/**
 * A free stand that fits an aircraft taxiing in without an assigned stand: the nearest one it can reach from where it
 * is without turning around (an arrival that vacated away from the apron would otherwise stop on the exit).
 */
export function reachableFreeStand(sim: Simulation, ac: Aircraft, filter?: (s: Stand) => boolean): Stand | undefined {
  // VFR flights park on the GA positions only.
  const free = sim.freeStands(ac.type.wingspanM, (s) => (!filter || filter(s)) && (!ac.vfr || s.use === 'ga'), ac).sort((a, b) => distance(a.pos, ac.pos) - distance(b.pos, ac.pos));
  if (!ac.onGround) return free[0];
  for (const s of free.slice(0, STAND_ROUTE_TRIES)) {
    const route = autoRoute(sim, ac, { kind: 'stand', stand: s.id });
    if (route && !route.requiresUTurn) return s;
  }
  return free[0];
}

/** A conflict the AI Ground cannot resolve on its side of the runway is resolved across it after this long (s). */
const ACROSS_RUNWAY_AFTER_S = 300;
/** Time after a resolution before the AI Ground resolves a conflict of the same aircraft again (seconds). */
const RESOLVE_AGAIN_S = 120;
/** Time after a tug turnaround before the AI Ground resolves a conflict with that aircraft (seconds). */
const TUG_SETTLE_S = 60;

/** Head-on: re-route one of the two (as a real Ground controller would). */
function resolve(sim: Simulation, ac: Aircraft): void {
  // A conflict with no way out on this side of the runway for a long time: as a last resort across the runway
  // (Ground coordinates the crossing with Tower, as in real operations).
  const waitingSince = ac.blockedSince ?? ac.oppositeStop?.since;
  const r = conflictResolution(sim, ac, waitingSince !== undefined && sim.time - waitingSince > ACROSS_RUNWAY_AFTER_S);
  if (!r) return;
  const cmd = parseTransmission(r.instruction, { callsigns: [], taxiways: sim.airport.taxiwayNames, ...sim.vfrParserContext }).commands[0];
  if (cmd && aiInstruct(sim, r.aircraft, cmd)) r.done();
}

/**
 * The way out of a conflict `ac` is in, as the AI Ground (and the soak test's controller) gives it: an instruction
 * for one of the aircraft, and `done` to call once it was given. `acrossRunway`: a detour across a runway is
 * acceptable if there is no other way (the controller also works the runway). Undefined while there is nothing to do yet - the
 * crew has not waited long enough, a tug is coming or has just turned one around, or the conflict was just resolved.
 */
export function conflictResolution(sim: Simulation, ac: Aircraft, acrossRunway = false): { aircraft: Aircraft; instruction: string; done: () => void } | undefined {
  // Stopped for opposite traffic at a junction (the crew asks), or stuck behind traffic for 40 s.
  const waitingOpposite = !!ac.oppositeStop && ac.speed < 0.1 && sim.time - ac.oppositeStop.since > 20;
  if (!waitingOpposite && (!ac.blockedBy || ac.blockedSince === undefined || sim.time - ac.blockedSince < 40)) return undefined;
  const other = headOnPartner(sim, ac);
  if (!other) return undefined;
  // The aircraft we are stuck behind moves off (e.g. turned around by a tug): the way clears by itself.
  const blocker = ac.blockedBy ? sim.find(ac.blockedBy) : undefined;
  if (blocker && blocker.speed > 0.5) return undefined;
  // The other one is rolling and not held up by us: it is passing (e.g. where two apron lanes meet) - wait.
  if (other.speed > 1 && other.blockedBy !== ac.callsign) return undefined;
  // Resolve each conflict once: not again while a tug is coming or right after the last instruction.
  // (Also just after a tug turned one around: it is about to move off.)
  const recent = (a: Aircraft) => (a.tugUntil ?? 0) > sim.time - TUG_SETTLE_S || sim.time - (a.resolvedAt ?? -Infinity) < RESOLVE_AGAIN_S;
  if (recent(ac) || recent(other)) return undefined;
  // A circle of aircraft waiting for each other with a pushback in it: the tug pulls that one back onto its stand.
  const pusher = blockCycle(sim, ac)?.find((a) => a.phase === 'pushback' && !a.towingIn && !(a.stand && sim.standOccupant(a.stand, a)));
  if (pusher) return { aircraft: pusher, instruction: 'cancel pushback', done: () => (ac.resolvedAt = other.resolvedAt = pusher.resolvedAt = sim.time) };
  // Not across the runway to get out of a conflict - unless the controller also works the runway (Tower).
  // A re-route that was given before and did not help (the conflict is still there) is not repeated; a tug is.
  const options = resolveOptions(sim, ac, other).filter((o) => (o.tug || o.aircraft.resolvedWith !== o.instruction) && !recent(o.aircraft));
  const opt = options.find((o) => !o.crossesRunway) ?? (acrossRunway ? options[0] : undefined);
  if (!opt) return undefined;
  return {
    aircraft: opt.aircraft,
    instruction: opt.instruction,
    done: () => {
      ac.resolvedAt = other.resolvedAt = sim.time;
      opt.aircraft.resolvedWith = opt.instruction;
    },
  };
}
