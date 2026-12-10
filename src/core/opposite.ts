import type { Aircraft } from './aircraft';
import type { TaxiEdge, TaxiNode } from './airport/airport';
import { distance, headingDiff } from './geo';
import { call } from './pilot';
import type { Simulation } from './simulation';

/**
 * Pilots who see opposite traffic on the same taxiway in time do what real
 * crews do: both stop short of the last junction between them - keeping the
 * junction free, so that one of them can turn off there - and ask Ground for
 * instructions. Without this they would meet nose to nose, and only a tug
 * could separate them.
 *
 * Without a junction between them (e.g. on two apron taxilanes too close for
 * both wingspans) the crew further from the narrow part waits before it until
 * the other one has passed, as a give-way.
 *
 * An aircraft standing on the way ahead, facing us, without a route yet (an
 * arrival at its vacate point waiting for its taxi clearance) counts as well:
 * the crew stops short of the last junction before it, so that the two do not
 * end up nose to nose on a single taxiway with no way out.
 */

/** How far ahead along the route a crew looks for opposite traffic (metres). */
const LOOK_AHEAD_M = 800;
/** Closer than this the normal see-and-avoid takes over (metres between the aircraft). */
const MIN_GAP_M = 110;
/** Clearance kept from the junction (metres from the nose). */
const JUNCTION_CLEARANCE_M = 15;
const SAMPLE_M = 6;

function lane(a: Aircraft, b: Aircraft): number {
  return (a.type.wingspanM + b.type.wingspanM) * 0.38 + 6;
}

/** Distance along `a`'s path to the point where `b` stands, if `b` stands on it ahead (within `look`). */
function onPathAhead(a: Aircraft, b: Aircraft, look: number): number | undefined {
  const path = a.path!;
  const end = Math.min(path.length, a.s + look);
  const r = lane(a, b);
  for (let s = a.s + SAMPLE_M; s <= end; s += SAMPLE_M) if (distance(path.pointAt(s), b.pos) < r) return s - a.s;
  return undefined;
}

function candidate(ac: Aircraft): boolean {
  return ac.onGround && ac.phase === 'taxi' && !!ac.path && !!ac.route && !ac.stoppedAt && !ac.holdPosition && !ac.giveWayTo && ac.category !== 'tow';
}

/** Distance from the junction at which a crew stops: far enough for the other to turn off there with wingtip clearance. */
function holdBack(ac: Aircraft, other: Aircraft): number {
  return Math.max(ac.type.lengthM / 2, lane(ac, other) + 10) + JUNCTION_CLEARANCE_M;
}

/** Braking distance at the current speed plus the hold-back distance (metres). */
function stopNeed(ac: Aircraft, other: Aircraft): number {
  return (ac.speed * ac.speed) / 2 + holdBack(ac, other);
}

/** Junctions (nodes where three or more taxiway segments meet) on `a`'s route between the two aircraft. */
/**
 * A junction one of the two can turn off at: three or more ways that are not lead lines of de-icing pads (a stand lane
 * can be a way out, when the stand is free - but not the lane of a stand too small for both, a GA position for an
 * airliner).
 */
function isJunction(sim: Simulation, n: TaxiNode, a: Aircraft, b: Aircraft): boolean {
  const span = Math.min(a.type.wingspanM, b.type.wingspanM);
  const fits = (e: TaxiEdge) => e.kind !== 'stand' || (sim.airport.stand(e.name)?.maxWingspanM ?? Infinity) >= span;
  return n.edges.filter((e) => !sim.airport.isDeicingLead(e) && fits(e)).length >= 3;
}

function junctionBetween(sim: Simulation, a: Aircraft, b: Aircraft, gap: number): { node: TaxiNode; sA: number; sB: number } | undefined {
  let best: { node: TaxiNode; sA: number; sB: number; margin: number } | undefined;
  for (const n of a.route!.nodes) {
    if (!isJunction(sim, n, a, b)) continue;
    const mA = a.path!.marker(n.id);
    const mB = b.path!.marker(n.id);
    if (!mA || !mB) continue;
    const toA = mA.s - a.s;
    const toB = mB.s - b.s;
    if (toA <= 0 || toA >= gap || toB <= 0) continue;
    const margin = Math.min(toA - stopNeed(a, b), toB - stopNeed(b, a));
    if (margin < 5) continue;
    if (!best || margin > best.margin) best = { node: n, sA: mA.s, sB: mB.s, margin };
  }
  return best;
}

/**
 * Where `a`'s path ahead comes within wingtip distance of `b`'s path ahead (the narrow part they cannot
 * pass each other in): the distance along `a`'s path, and whether somewhere there the two paths run in
 * opposite directions (`look`: how far ahead on both paths).
 */
function narrowAhead(a: Aircraft, b: Aircraft, look: number): { d: number; opposite: boolean } | undefined {
  const pa = a.path!;
  const pb = b.path!;
  const r = lane(a, b);
  const bPts: { p: { x: number; y: number }; s: number }[] = [];
  for (let s = b.s; s <= Math.min(pb.length, b.s + look); s += SAMPLE_M) bPts.push({ p: pb.pointAt(s), s });
  let d: number | undefined;
  for (let s = a.s; s <= Math.min(pa.length, a.s + look); s += SAMPLE_M) {
    const p = pa.pointAt(s);
    const q = bPts.find((x) => distance(p, x.p) < r);
    if (!q) continue;
    d ??= s - a.s;
    if (Math.abs(headingDiff(pa.headingAt(s), pb.headingAt(q.s))) > 135) return { d, opposite: true };
  }
  return d === undefined ? undefined : { d, opposite: false };
}

/** Opposite traffic on lanes beside each other is looked for within this distance (metres). */
const PARALLEL_LOOK_M = 400;

/** Both head into a narrow part from opposite ends (their paths there run in opposite directions). */
function parallelOpposite(a: Aircraft, b: Aircraft): boolean {
  return !!narrowAhead(a, b, PARALLEL_LOOK_M)?.opposite;
}

/** No junction between them: the one further from the narrow part waits short of it; the other goes first. */
function yieldBefore(sim: Simulation, a: Aircraft, b: Aircraft): boolean {
  const dA = narrowAhead(a, b, LOOK_AHEAD_M)?.d;
  const dB = narrowAhead(b, a, LOOK_AHEAD_M)?.d;
  if (dA === undefined || dB === undefined) return false;
  let [w, g, d] = dA > dB || (dA === dB && a.callsign > b.callsign) ? [a, b, dA] : [b, a, dB];
  // The one that goes first must not have the waiting one in its way (e.g. one already at its stand turn-off).
  if (onPathAhead(g, w, LOOK_AHEAD_M) !== undefined) {
    if (onPathAhead(w, g, LOOK_AHEAD_M) !== undefined) return false;
    [w, g, d] = [g, w, w === a ? dB : dA];
  }
  let hold = d - JUNCTION_CLEARANCE_M;
  // Where the waiting one stops it must not stand in the other one's way (a wide-body near the lane).
  const gPts: { x: number; y: number }[] = [];
  for (let t = g.s; t <= Math.min(g.path!.length, g.s + LOOK_AHEAD_M); t += SAMPLE_M) gPts.push(g.path!.pointAt(t));
  const r = lane(w, g);
  const inWay = (at: number) => gPts.some((p) => distance(p, w.path!.pointAt(w.s + at)) < r);
  while (hold > 0 && inWay(hold)) hold -= SAMPLE_M;
  // Too late to stop short of it: see-and-avoid (and Ground) take over.
  if (hold < (w.speed * w.speed) / 2) return false;
  const here = sim.airport.nearestEdge(w.pos)?.edge.name ?? '';
  w.oppositeStop = { s: w.s + hold, path: w.path!, other: g.callsign, junction: here, taxiway: here, since: sim.time, called: true, narrow: true };
  return true;
}

/**
 * Stands on the taxiways without a route of its own (yet): it will move off - towards us or not, nobody knows.
 * (Also one pushed back and starting its engines: it stands on the taxilane, not on its stand any more.)
 */
function standingInWay(b: Aircraft): boolean {
  if (!b.onGround || b.category === 'tow') return false;
  if (b.phase === 'startup') return true;
  return (b.phase === 'taxi' || b.phase === 'vacating') && b.speed < 0.5 && (!b.route || !!b.stoppedAt);
}

/** `b` stands on `a`'s way ahead (gap along `a`'s path), facing `a`. */
function standingOpposite(a: Aircraft, b: Aircraft): number | undefined {
  if (!standingInWay(b)) return undefined;
  const gap = onPathAhead(a, b, LOOK_AHEAD_M);
  if (gap === undefined || gap < MIN_GAP_M) return undefined;
  return Math.abs(headingDiff(a.path!.headingAt(a.s + gap), b.heading)) > 135 ? gap : undefined;
}

/** The last junction on `a`'s route before the aircraft standing at `gap` ahead that `a` can still stop short of, and that `b` stands clear of. */
function junctionBefore(sim: Simulation, a: Aircraft, b: Aircraft, gap: number): { node: TaxiNode; sA: number } | undefined {
  let best: { node: TaxiNode; sA: number } | undefined;
  for (const n of a.route!.nodes) {
    if (!isJunction(sim, n, a, b)) continue;
    const m = a.path!.marker(n.id);
    if (!m) continue;
    const toA = m.s - a.s;
    if (toA - stopNeed(a, b) < 5 || gap - toA < lane(a, b) + b.type.lengthM / 2) continue;
    if (!best || m.s > best.sA) best = { node: n, sA: m.s };
  }
  return best;
}

function holdFor(sim: Simulation, ac: Aircraft, other: Aircraft, node: TaxiNode, sJ: number): void {
  const here = sim.airport.nearestEdge(ac.pos)?.edge.name ?? '';
  const branch = sim.airport.namesAt(node).find((t) => t && t !== here && sim.airport.taxiwayNames.has(t.toUpperCase())) ?? here;
  ac.oppositeStop = { s: sJ - holdBack(ac, other), path: ac.path!, other: other.callsign, junction: branch, taxiway: here, since: sim.time };
}

/** Called every 2 s: detects opposite traffic, makes the crews stop and call, and releases them when it is over. */
export function updateOppositeTraffic(sim: Simulation): void {
  // Release: the other aircraft is gone, re-routed, or no longer in our way.
  for (const ac of sim.aircraft) {
    const st = ac.oppositeStop;
    if (!st) continue;
    const other = sim.find(st.other);
    const still = st.standing
      ? // The one standing in our way: until it moves off (then the usual detection takes over) or is gone.
        !!other && ac.path === st.path && ac.phase === 'taxi' && standingInWay(other) && onPathAhead(ac, other, LOOK_AHEAD_M) !== undefined
      : other && ac.path === st.path && other.path && ac.phase === 'taxi' && ['taxi', 'pushback'].includes(other.phase) &&
        (st.narrow ? !!narrowAhead(ac, other, LOOK_AHEAD_M)?.opposite : onPathAhead(ac, other, LOOK_AHEAD_M) !== undefined && onPathAhead(other, ac, LOOK_AHEAD_M) !== undefined);
    if (still) {
      // Stopped: tell Ground once (not if the other one has already been given a way out).
      // (One standing in our way without a route waits anyway.)
      const otherWaits = st.standing || (other!.oppositeStop?.other === ac.callsign && other!.oppositeStop.path === other!.path);
      // The other one got its way out while our call was still waiting for a gap on the frequency: drop it.
      // (Only the call: a read-back of the instruction that got it moving again is kept.)
      if (st.called && !otherWaits && ac.request !== 'blocked') sim.frequency.cancelCalls(ac.callsign);
      if (!st.called && otherWaits && ac.speed < 0.1 && st.s - ac.s < 3) {
        st.called = true;
        if (sim.isOnMyFrequency(ac)) {
          call(sim, ac, 'blocked', `${sim.tel(ac)}, opposite traffic on taxiway ${st.taxiway.toUpperCase()}, ${sim.tel(other!)}, holding short of ${st.junction.toUpperCase()}, request instructions`);
        }
      }
      continue;
    }
    ac.oppositeStop = undefined;
    if (ac.request === 'blocked') ac.request = null;
  }
  // Detection.
  const list = sim.aircraft.filter(candidate);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.oppositeStop) continue;
    // Someone standing in our way ahead, facing us (no route yet): stop short of the last junction before it.
    const standing = sim.aircraft.find((b) => b !== a && distance(a.pos, b.pos) < LOOK_AHEAD_M + 50 && standingOpposite(a, b) !== undefined);
    if (standing) {
      const j = junctionBefore(sim, a, standing, standingOpposite(a, standing)!);
      if (j) {
        holdFor(sim, a, standing, j.node, j.sA);
        a.oppositeStop!.standing = true;
        continue;
      }
    }
    for (let j = 0; j < list.length; j++) {
      const b = list[j];
      if (b === a || b.oppositeStop || distance(a.pos, b.pos) > LOOK_AHEAD_M + 50) continue;
      const gap = onPathAhead(a, b, LOOK_AHEAD_M);
      if (gap === undefined) {
        // Not on our path, but on a lane beside it too close to pass (parallel apron taxilanes).
        if (distance(a.pos, b.pos) < PARALLEL_LOOK_M && parallelOpposite(a, b) && yieldBefore(sim, a, b)) break;
        continue;
      }
      // Really opposite: b heads towards us on our lane, and we stand on b's path ahead.
      if (Math.abs(headingDiff(a.path!.headingAt(a.s + gap), b.heading)) < 135) continue;
      if (onPathAhead(b, a, LOOK_AHEAD_M) === undefined) continue;
      if (gap < MIN_GAP_M) {
        // Close already: only a crew that can still stop short of the narrow part waits (parallel lanes).
        if (!junctionBetween(sim, a, b, gap) && yieldBefore(sim, a, b)) break;
        continue;
      }
      const j1 = junctionBetween(sim, a, b, gap);
      if (!j1) {
        if (yieldBefore(sim, a, b)) break;
        continue;
      }
      holdFor(sim, a, b, j1.node, j1.sA);
      holdFor(sim, b, a, j1.node, j1.sB);
      break;
    }
  }
}
