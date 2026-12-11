import type { Aircraft } from './aircraft';
import { edgeVertices, otherEnd, type Airport, type TaxiEdge, type TaxiNode } from './airport/airport';
import { findRoute, isRouteError } from './airport/routing';
import { projectOnSegment, type Vec2 } from './geo';
import type { TaxiDestination } from './phraseology/commands';
import { aiInstruct, call, previewTaxi } from './pilot';
import { SCENARIO_EVENT_TEXT } from './scenario';
import type { Simulation } from './simulation';

/**
 * A taxiway blocked during the session (a special event, scenario event "T"): airport operations close a stretch of
 * one taxiway between two junctions for a while - a broken-down tug, a fuel spill, debris (FOD), a disabled vehicle.
 *
 * - The stretch is chosen so that there is a way round it (no runway crossing, not much longer) for the largest
 *   aircraft the stands take; never a runway exit, a holding point or anything within 100 m of an aircraft.
 * - The router leaves it out (airport.blockedEdges, isClosedEdge), so new routes go round it. A `via` list that can
 *   only follow the taxiway through it is refused ("unable, taxiway A closed between A3 and B").
 * - Aircraft cleared through it stop short of it. On your frequency the crew asks for a new route (with no way round
 *   ahead, an airliner asks for a tug to turn it: "turn around, taxi to ..."); positions run by the simulator re-route
 *   their traffic at once.
 * - It opens again after 15-30 minutes.
 *
 * The draws use `sim.variation`: the traffic of a seed is the same whether the event happens or not.
 */

/** Random blocks per hour at the default event level ("rare"), times the event factor. */
export const TAXIWAY_BLOCK_PER_HOUR = 0.25;
/** No random block in the first minutes of a session (s). */
const FIRST_BLOCK_AFTER_S = 10 * 60;
/** How long a block lasts (s). */
export const TAXIWAY_BLOCK_MIN_S = 15 * 60;
export const TAXIWAY_BLOCK_MAX_S = 30 * 60;
/** Length of the blocked stretch (m). */
export const TAXIWAY_BLOCK_MIN_M = 80;
export const TAXIWAY_BLOCK_MAX_M = 600;
/** No aircraft within this distance (m) of the stretch when it is blocked. */
export const TAXIWAY_BLOCK_CLEAR_M = 100;
/** The way round may be this much longer than the stretch (m). */
const DETOUR_EXTRA_M = 2500;
/** Aircraft cleared through the stretch stop this far (m) before it. */
const STOP_BEFORE_M = 40;
/** A position run by the simulator gives an aircraft that stopped short of the block a new route after this long (s). */
const AI_REROUTE_S = 15;

const REASONS = [
  { text: 'a broken-down tug', crew: 'a broken-down tug' },
  { text: 'a fuel spill', crew: 'a fuel spill' },
  { text: 'debris on the taxiway (FOD)', crew: 'debris' },
  { text: 'a disabled vehicle', crew: 'a disabled vehicle' },
] as const;

export interface TaxiwayBlockState {
  /** Taxiway designator (upper case). */
  taxiway: string;
  /** "between A3 and B", "next to B" or '' where the junctions have no names. */
  where: string;
  reason: string;
  /** What a crew reports seeing ("a fuel spill"). */
  crew: string;
  edges: TaxiEdge[];
  until: number;
  /** Number of the block in this session (for the variations). */
  n: number;
}

interface Stretch {
  taxiway: string;
  edges: TaxiEdge[];
  ends: [TaxiNode, TaxiNode];
  where: string;
  points: Vec2[];
}

/** The stretches of an airport that may be blocked (structural checks only; computed once per airport). */
const stretchCache = new WeakMap<Airport, Stretch[]>();

/** "taxiway A closed between A3 and B" (for crews and messages). */
export function blockText(b: TaxiwayBlockState): string {
  return `taxiway ${b.taxiway} closed${b.where ? ` ${b.where}` : ''}`;
}

/** Advances the event: random blocks, aircraft stopped short of one, the reopening. Called every step. */
export function updateTaxiwayBlock(sim: Simulation): void {
  const b = sim.taxiwayBlock;
  if (b) {
    if (sim.time >= b.until) {
      reopen(sim);
      return;
    }
    if (sim.steps % 25 === 0) rerouteStopped(sim);
    return;
  }
  // Random blocks: one draw per minute.
  const minute = Math.floor(sim.time / 60);
  if (minute === lastMinute.get(sim)) return;
  lastMinute.set(sim, minute);
  if (sim.eventFactor <= 0 || sim.config.generateTraffic === false || sim.time - sim.sessionStart < FIRST_BLOCK_AFTER_S) return;
  if (sim.variation(`twyBlockRoll:${minute}`) < (TAXIWAY_BLOCK_PER_HOUR / 60) * sim.eventFactor) startTaxiwayBlock(sim);
}

const lastMinute = new WeakMap<Simulation, number>();
const blockCount = new WeakMap<Simulation, number>();

/**
 * Blocks a stretch of taxiway (`only`: of this taxiway). Returns false if none can be blocked now (aircraft near every candidate, or a block is
 * still active; a scheduled event is retried later) and 'never' if the airport has no stretch with a way round it.
 */
export function startTaxiwayBlock(sim: Simulation, only?: string): boolean | 'never' {
  if (sim.taxiwayBlock) return false;
  // (Tests: only a stretch of this taxiway, one that traffic taxis along if there is one.)
  const all = stretchesOf(sim).filter((st) => !only || st.taxiway === only.toUpperCase());
  if (!all.length) return 'never';
  const free = all.filter((st) => !sim.aircraft.some((a) => a.onGround && a.phase !== 'gone' && nearStretch(a.pos, st)));
  if (!free.length) return false;
  const n = (blockCount.get(sim) ?? 0) + 1;
  const v = (k: string) => sim.variation(`twyBlock${n}:${k}`);
  // Mostly one that traffic taxis along now (the event should matter), else any.
  const used = free.filter((st) => sim.aircraft.some((a) => routeAheadUses(a, st.edges)));
  // Preferably one between two named taxiways (easy to say on the radio).
  const named = (l: Stretch[]) => (l.some((st) => st.where.startsWith('between')) ? l.filter((st) => st.where.startsWith('between')) : l);
  const pool = named(used.length && (only || v('used') < 0.7) ? used : free);
  const st = pool[Math.min(pool.length - 1, Math.floor(v('pick') * pool.length))];
  blockCount.set(sim, n);
  const reason = REASONS[Math.min(REASONS.length - 1, Math.floor(v('reason') * REASONS.length))];
  const minutes = Math.round((TAXIWAY_BLOCK_MIN_S + (TAXIWAY_BLOCK_MAX_S - TAXIWAY_BLOCK_MIN_S) * v('dur')) / 60);
  const block: TaxiwayBlockState = { taxiway: st.taxiway, where: st.where, reason: reason.text, crew: reason.crew, edges: st.edges, until: sim.time + minutes * 60, n };
  sim.taxiwayBlock = block;
  for (const e of st.edges) sim.airport.blockedEdges.add(e);
  let stopping = 0;
  let rerouted = 0;
  for (const ac of sim.aircraft) {
    const r = stopShort(sim, ac, block);
    if (r === 'stops') stopping++;
    else if (r === 'rerouted') rerouted++;
  }
  const many = (k: number) => (k === 1 ? 'One aircraft' : `${k} aircraft`);
  sim.system(
    `${SCENARIO_EVENT_TEXT.taxiwayBlocked}: ${blockText(block)} (${block.reason}) for about ${minutes} minutes. Crews refuse routes through it.` +
      (stopping ? ` ${many(stopping)} cleared that way will stop short of it and ask for a new route.` : '') +
      (rerouted ? ` ${many(rerouted)} on other frequencies ${rerouted === 1 ? 'was' : 'were'} re-routed.` : ''),
    'warning',
  );
  return true;
}

function reopen(sim: Simulation): void {
  const b = sim.taxiwayBlock;
  if (!b) return;
  sim.taxiwayBlock = undefined;
  for (const e of b.edges) sim.airport.blockedEdges.delete(e);
  sim.system(`${SCENARIO_EVENT_TEXT.taxiwayBlocked}: taxiway ${b.taxiway}${b.where ? ` ${b.where}` : ''} is open again.`);
}

/** True if the aircraft's route still ahead of it uses one of the edges. */
function routeAheadUses(ac: Aircraft, edges: TaxiEdge[]): boolean {
  return firstBlockedS(ac, new Set(edges)) !== undefined;
}

/** Arc length on the aircraft's path where its route enters the first of the edges ahead of it. */
function firstBlockedS(ac: Aircraft, edges: Set<TaxiEdge>): { s: number; node: TaxiNode } | undefined {
  const route = ac.route;
  const path = ac.path;
  if (!route || !path || ac.phase !== 'taxi') return undefined;
  for (let i = 0; i < route.edges.length; i++) {
    if (!edges.has(route.edges[i])) continue;
    const node = route.nodes[i];
    const s = path.marker(node.id)?.s;
    if (s !== undefined && s > ac.s) return { s, node };
  }
  return undefined;
}

/**
 * An aircraft cleared through the block: positions run by the simulator re-route it at once; on your frequency (or if
 * that fails) it stops short of the block. False if its route does not lead through it.
 */
function stopShort(sim: Simulation, ac: Aircraft, b: TaxiwayBlockState): 'stops' | 'rerouted' | false {
  const at = firstBlockedS(ac, new Set(b.edges));
  if (!at) return false;
  if (!sim.isOnMyFrequency(ac) && reroute(sim, ac)) return 'rerouted';
  const braking = (ac.speed * ac.speed) / (2 * 1.5) + 5;
  const s = Math.max(ac.s + Math.min(braking, Math.max(0, at.s - ac.s - 1)), at.s - STOP_BEFORE_M);
  ac.stops = [...ac.stops.filter((st) => st.s < s), { s, kind: 'destination' as const, target: 'blocked', nodeId: at.node.id }].sort((x, y) => x.s - y.s);
  ac.blockedAhead = { taxiway: b.taxiway };
  return 'stops';
}

/** Called when the aircraft has stopped short of the block (pilot.ts onStopReached). */
export function onBlockedStop(sim: Simulation, ac: Aircraft): void {
  const b = sim.taxiwayBlock;
  const tw = ac.blockedAhead?.taxiway ?? b?.taxiway ?? '';
  ac.blockedAhead = { taxiway: tw, since: sim.time };
  // This call is no request to pass a slot flight: the clean-up of that one must not drop it.
  ac.slotPassAsked = undefined;
  if (!sim.isOnMyFrequency(ac)) {
    ac.request = 'route';
    return;
  }
  const what = b ? `${b.crew} on taxiway ${tw} ahead` : `taxiway ${tw} blocked ahead`;
  // No way round ahead (an airliner cannot turn on the taxiway): the crew asks for the tug that turns it.
  const turn = !wayOnFor(sim, ac, false) && wayOnFor(sim, ac, true);
  call(sim, ac, 'route', `${sim.tel(ac)}, ${what}, holding position, ${turn ? 'no way round ahead, request turn around with a tug and' : 'request'} new taxi instructions`);
}

/** Where the aircraft that stopped short of the block may go on to: where it was going, its runway or its stand. */
function destinationsOf(sim: Simulation, ac: Aircraft): TaxiDestination[] {
  const dests: TaxiDestination[] = [];
  const d = ac.routeDestination;
  if (d && d.kind !== 'holdShort' && d.kind !== 'entry') dests.push(d);
  if (ac.category === 'departure' && !ac.returnToStand) dests.push({ kind: 'runway', runway: sim.departureRunwayOf(ac) });
  const stand = ac.assignedStand ?? (d?.kind === 'stand' ? d.stand : undefined);
  if (stand && ac.category !== 'departure') dests.push({ kind: 'stand', stand });
  return dests;
}

/** A route on from where the aircraft stands: forwards, or (`turnAround`) turned by a tug first. */
function wayOnFor(sim: Simulation, ac: Aircraft, turnAround: boolean): boolean {
  return destinationsOf(sim, ac).some((destination) => {
    const r = previewTaxi(sim, ac, { type: 'taxi', destination, via: [], holdShort: [], cross: [], ...(turnAround ? { turnAround } : {}) });
    return !('error' in r) && (turnAround || !r.route.requiresUTurn);
  });
}

/** Positions run by the simulator give the aircraft that stopped short of the block a new route. */
function rerouteStopped(sim: Simulation): void {
  for (const ac of sim.aircraft) {
    const since = ac.blockedAhead?.since;
    if (since === undefined || ac.phase !== 'taxi' || sim.isOnMyFrequency(ac) || sim.time - since < AI_REROUTE_S) continue;
    if (reroute(sim, ac)) ac.blockedAhead = undefined;
    else ac.blockedAhead = { taxiway: ac.blockedAhead!.taxiway, since: sim.time }; // try again a little later
  }
}

/** A new route round the block to where the aircraft was going (a tug turns it if it cannot). */
function reroute(sim: Simulation, ac: Aircraft): boolean {
  for (const destination of destinationsOf(sim, ac)) {
    for (const turnAround of [false, true]) {
      if (aiInstruct(sim, ac, { type: 'taxi', destination, via: [], holdShort: [], cross: [], ...(turnAround ? { turnAround } : {}) })) return true;
    }
  }
  return false;
}

function nearStretch(p: Vec2, st: Stretch): boolean {
  for (let i = 1; i < st.points.length; i++) if (projectOnSegment(p, st.points[i - 1], st.points[i]).dist < TAXIWAY_BLOCK_CLEAR_M) return true;
  return false;
}

/**
 * Stretches of one taxiway between two junctions that may be blocked: 80-600 m, plain taxiway (no holding point, no
 * runway exit, nothing in a runway area) and a way round it both ways for the largest aircraft the stands take.
 */
function stretchesOf(sim: Simulation): Stretch[] {
  const ap = sim.airport;
  const cached = stretchCache.get(ap);
  if (cached) return cached;
  const exitEdges = new Set<TaxiEdge>();
  const exitNodes = new Set<string>();
  for (const end of ap.runwayEnds.keys()) {
    for (const ex of ap.exits(end)) {
      for (let i = 0; i < ex.path.length; i++) {
        exitNodes.add(ex.path[i]);
        if (i === 0) continue;
        const a = ap.node(ex.path[i - 1]);
        const e = a?.edges.find((x) => otherEnd(x, a).id === ex.path[i]);
        if (e) exitEdges.add(e);
      }
    }
  }
  const maxSpan = Math.max(0, ...[...ap.stands.values()].map((s) => s.maxWingspanM));
  const usable = (e: TaxiEdge) => e.kind === 'taxiway' && !!e.name && !e.closed && !e.oneWay && !exitEdges.has(e) && !ap.closedTaxiways.has(e.name.toUpperCase());
  const plain = (n: TaxiNode) => !n.holdingPoint && !n.intermediateHold && !exitNodes.has(n.id) && !sim.tower.isInRunwayArea(n.pos);
  const seen = new Set<TaxiEdge>();
  const out: Stretch[] = [];
  for (const start of ap.nodes.values()) {
    if (start.edges.length === 2) continue;
    for (const first of start.edges) {
      if (seen.has(first) || !usable(first)) continue;
      const edges = [first];
      let cur = otherEnd(first, start);
      let ok = plain(start);
      while (cur.edges.length === 2) {
        const next = cur.edges.find((x) => x !== edges[edges.length - 1])!;
        if (next.name !== first.name || !usable(next) || edges.includes(next)) break;
        if (!plain(cur)) ok = false;
        edges.push(next);
        cur = otherEnd(next, cur);
      }
      for (const e of edges) seen.add(e);
      const length = edges.reduce((sum, e) => sum + e.length, 0);
      if (!ok || !plain(cur) || cur === start || length < TAXIWAY_BLOCK_MIN_M || length > TAXIWAY_BLOCK_MAX_M) continue;
      const span = Math.min(maxSpan, ...edges.map((e) => e.maxWingspanM));
      if (!wayRound(ap, edges, start, cur, span, length)) continue;
      const points: Vec2[] = [];
      let at = start;
      for (const e of edges) {
        const v = edgeVertices(e);
        points.push(...(e.from === at ? v : [...v].reverse()));
        at = otherEnd(e, at);
      }
      out.push({ taxiway: first.name.toUpperCase(), edges, ends: [start, cur], where: whereText(start, cur, first.name, edges), points });
    }
  }
  stretchCache.set(ap, out);
  return out;
}

/** A way from each end of the stretch to the other without it: no runway crossing, not much longer. */
function wayRound(ap: Airport, edges: TaxiEdge[], a: TaxiNode, b: TaxiNode, wingspanM: number, length: number): boolean {
  for (const e of edges) ap.blockedEdges.add(e);
  try {
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const r = findRoute(ap, { node: from }, to, [], { wingspanM });
      if (isRouteError(r) || r.length > length + DETOUR_EXTRA_M || r.edges.some((e) => e.kind === 'runwayStrip' || e.kind === 'runway')) return false;
    }
    return true;
  } finally {
    for (const e of edges) ap.blockedEdges.delete(e);
  }
}

/** "between A3 and B": the other taxiways at the two ends of the stretch. */
function whereText(a: TaxiNode, b: TaxiNode, name: string, edges: TaxiEdge[]): string {
  const other = (n: TaxiNode) =>
    [...new Set(n.edges.filter((e) => !edges.includes(e) && e.name && e.name !== name && e.kind !== 'stand').map((e) => e.name.toUpperCase()))].sort()[0];
  const x = other(a);
  const y = other(b);
  if (x && y && x !== y) return `between ${x} and ${y}`;
  if (x || y) return `next to ${x ?? y}`;
  return '';
}

/** Distance (m) of a position from the blocked stretch, if one is blocked. */
export function distanceToBlock(sim: Simulation, p: Vec2): number | undefined {
  const b = sim.taxiwayBlock;
  if (!b) return undefined;
  let best = Infinity;
  for (const e of b.edges) {
    const v = edgeVertices(e);
    for (let i = 1; i < v.length; i++) best = Math.min(best, projectOnSegment(p, v[i - 1], v[i]).dist);
  }
  return best;
}
