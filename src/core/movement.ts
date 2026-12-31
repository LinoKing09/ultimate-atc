import { nextStop, noseHeading, type Aircraft } from './aircraft';
import { TOW_SPEED_KT } from './vehicles';
import { KT_TO_MS, distance, dot, headingVector, sub, type Vec2 } from './geo';
import { onStopReached } from './pilot';
import { LVP_TAXI_SPEED_KT, lvpInForce } from './met';
import type { Simulation } from './simulation';
import { litStopBarAhead } from './stopbars';

/** Phases in which an aircraft follows its path on the ground. */
const PATH_PHASES = new Set(['pushback', 'taxi', 'vacating', 'landing', 'lineup']);

const ACCEL = 0.6; // m/s^2 taxi acceleration
const BRAKE = 1.0; // m/s^2 comfortable braking used to plan stops
const MAX_DECEL = 2.5; // m/s^2 hardest braking
const PUSH_SPEED = 1.3; // m/s (~2.5 kt)
/** "Taxi slower": this share of the crew's normal pace. */
const TAXI_SLOWER_FACTOR = 0.6;
/** Taxiing past an aircraft parked on its stand: its centre is kept (span A + span B) * factor + margin away. */
const PARKED_FACTOR = 0.3;
const PARKED_MARGIN_M = 4;

function turnSpeedLimit(turnDeg: number): number {
  if (turnDeg > 70) return 7 * KT_TO_MS;
  if (turnDeg > 35) return 11 * KT_TO_MS;
  if (turnDeg > 15) return 14 * KT_TO_MS;
  return Infinity;
}

/** The crew's own pace while taxiing (line-up and roll-out follow Tower's timing). */
function paceOf(ac: Aircraft): number {
  return ac.phase === 'taxi' ? ac.taxiPace ?? 1 : 1;
}

/** Advances an aircraft along its path, respecting stops, turns and traffic. */
export function updateMovement(sim: Simulation, ac: Aircraft, dt: number): void {
  if (!ac.onGround || !ac.path || !PATH_PHASES.has(ac.phase)) return;
  if (ac.phase === 'pushback' && sim.time < ac.timerUntil) return; // tug not connected yet
  // Waiting for the tug that turns the aircraft around. (tugUntil stays set afterwards: conflict resolution leaves a
  // freshly turned aircraft alone for a while - cleared, it was turned straight back again.)
  if (ac.tugUntil !== undefined && sim.time < ac.tugUntil) {
    ac.speed = 0;
    return;
  }
  if (ac.incident === 'collision') {
    ac.speed = 0;
    return;
  }

  const path = ac.path;
  let vTarget: number;
  if (ac.phase === 'pushback') {
    vTarget = PUSH_SPEED;
  } else {
    // Crews taxi at their own pace (taxiPace, ±15 %), which drifts a little along the way.
    const pace = paceOf(ac) * (1 + 0.05 * Math.sin(ac.s / 180 + paceOf(ac) * 40));
    vTarget = (ac.type.taxiSpeedKt * pace + (ac.expedite ? 5 : 0)) * (ac.taxiSlower ? TAXI_SLOWER_FACTOR : 1) * KT_TO_MS;
    if (ac.speedLimit) vTarget = ac.speedLimit(ac.s);
    if (ac.category === 'tow') vTarget = Math.min(vTarget, TOW_SPEED_KT * KT_TO_MS);
    // Low visibility procedures: everybody taxis slowly.
    if ((ac.phase === 'taxi' || ac.phase === 'vacating') && lvpInForce(sim)) vTarget = Math.min(vTarget, LVP_TAXI_SPEED_KT * KT_TO_MS);
    vTarget = Math.min(vTarget, turnSpeedLimit(path.maxTurnAhead(ac.s, 25 + ac.speed * 3)));
  }

  // Stops ahead (holding points, hold-short, destination) and the path end.
  const stop = nextStop(ac);
  const stopS = Math.min(stop ? stop.s : path.length, path.length);
  const toStop = stopS - ac.s;
  const brake = BRAKE * paceOf(ac);
  vTarget = Math.min(vTarget, Math.sqrt(2 * brake * Math.max(0, toStop - 0.2)));

  // Low visibility procedures: never past a lit stop bar (even when cleared - the crew reports it).
  if (ac.phase === 'taxi' || ac.phase === 'lineup') {
    const bar = litStopBarAhead(sim, ac);
    if (bar) vTarget = Math.min(vTarget, Math.sqrt(2 * brake * Math.max(0, bar.s - ac.s - 0.2)));
  }

  // Opposite traffic ahead: stop short of the junction between us.
  if (ac.oppositeStop?.path === path) vTarget = Math.min(vTarget, Math.sqrt(2 * BRAKE * Math.max(0, ac.oppositeStop.s - ac.s - 0.2)));

  // Hard holds
  if (ac.stoppedAt || ac.holdPosition || ac.giveWayTo) vTarget = 0;
  // Waiting for the follow-me to arrive in front.
  if (ac.followMe && !ac.followMe.leading && ac.phase === 'taxi') vTarget = 0;

  // Traffic ahead
  if (ac.blockDistance !== undefined) {
    vTarget = Math.min(vTarget, Math.sqrt(2 * 1.2 * Math.max(0, ac.blockDistance)));
  }

  // Integrate speed
  if (ac.speed < vTarget) ac.speed = Math.min(vTarget, ac.speed + ACCEL * paceOf(ac) * dt);
  else ac.speed = Math.max(vTarget, ac.speed - MAX_DECEL * dt);
  if (ac.speed < 0.05 && vTarget === 0) ac.speed = 0;

  ac.s = Math.min(path.length, ac.s + ac.speed * dt);
  ac.pos = path.pointAt(ac.s);
  if (path.length > 0.5) ac.heading = noseHeading(path.headingAt(ac.s), ac.reverse);

  // Stop reached?
  if (!ac.stoppedAt && toStop - ac.speed * dt <= 0.6 && ac.speed < 1.5) {
    if (stop) {
      ac.s = Math.max(ac.s, Math.min(stop.s, path.length));
      ac.pos = path.pointAt(ac.s);
      ac.speed = 0;
      ac.stoppedAt = stop;
      ac.stops = ac.stops.filter((st) => st !== stop);
      onStopReached(sim, ac, stop);
    } else if (ac.s >= path.length - 0.6) {
      ac.speed = 0;
      const end = { s: path.length, kind: 'destination' as const, target: 'end' };
      ac.stoppedAt = end;
      onStopReached(sim, ac, end);
    }
  }
}

/**
 * Pilot "see and avoid": every aircraft looks along its own path and slows
 * down / stops behind traffic. Mutual conflicts (two aircraft converging on
 * the same point) are resolved by letting the one closer to the conflict go
 * first.
 */
export function updateSeparation(sim: Simulation): void {
  const ground = sim.aircraft.filter((a) => a.onGround && a.phase !== 'gone');
  /** `physical`: the other aircraft itself stands on our path (not just its predicted position or a crossing). */
  const blocks = new Map<Aircraft, { by: Aircraft; dist: number; physical?: boolean }>();
  const samples: SampleCache = new Map();

  for (const a of ground) {
    a.blockDistance = undefined;
    if (!a.path || !PATH_PHASES.has(a.phase)) continue;
    const remaining = a.path.length - a.s;
    if (remaining < 1) continue;
    const look = Math.min(remaining, (a.speed * a.speed) / (2 * 1.2) + 55 + a.type.lengthM);
    let best: { by: Aircraft; dist: number; physical?: boolean } | undefined;

    // Direction of travel (the path direction; for a pushback that is tail first).
    const moveDir = headingVector(a.path.headingAt(a.s));
    // Only traffic within reach of the look-ahead (plus its own movement in 4 s and the lane width) matters.
    const near = ground.filter((b) => b !== a && distance(b.pos, a.pos) < look + b.speed * 4 + (a.type.wingspanM + b.type.wingspanM) * 0.38 + 10);
    for (let d = 4; d <= look && !best && near.length; d += 5) {
      const p = a.path.pointAt(a.s + d);
      for (const b of near) {
        // Traffic behind or beside us doesn't block: moving on increases the distance.
        if (dot(sub(b.pos, a.pos), moveDir) < 0) continue;
        // An aircraft parked on its stand is passed closer (the apron is laid out for it: wingtip clearance only).
        const parked = b.phase === 'parked' || b.phase === 'arrived';
        const r = (a.type.wingspanM + b.type.wingspanM) * (parked ? PARKED_FACTOR : 0.38) + (parked ? PARKED_MARGIN_M : 6);
        const physical = distance(p, b.pos) < r;
        let hit = physical;
        if (!hit && b.speed > 1 && b.phase !== 'pushback') {
          const v = headingVector(b.heading);
          const pred = { x: b.pos.x + v.x * b.speed * 4, y: b.pos.y + v.y * b.speed * 4 };
          hit = distance(p, pred) < r;
        }
        if (hit) {
          const margin = Math.max(5, (a.type.lengthM + b.type.lengthM) / 2 + 12 - r);
          best = { by: b, dist: Math.max(0, d - margin), physical };
          break;
        }
      }
    }
    const crossing = crossingConflict(sim, a, ground, look, samples);
    if (crossing) yielding.set(a, crossing.by.callsign);
    else yielding.delete(a);
    if (crossing && (!best || crossing.dist < best.dist)) best = crossing;
    if (best) blocks.set(a, best);
  }

  // Resolve mutual blocks.
  for (const [a, ba] of blocks) {
    const bb = blocks.get(ba.by);
    if (bb && bb.by === a) {
      const aMoving = a.speed > 0.3;
      const bMoving = ba.by.speed > 0.3;
      // Nobody drives into an aircraft that stands on its path.
      if (ba.physical && bb.physical) continue; // a real deadlock (e.g. nose to nose): the controller has to act
      if (ba.physical) continue; // a must wait; b may go once its own block is resolved
      if (bb.physical) {
        blocks.delete(a);
        continue;
      }
      // Nose to nose on the same taxiway, both stopped: deadlock.
      const headOn = Math.abs(((a.heading - ba.by.heading + 540) % 360) - 180) > 120;
      if (!aMoving && !bMoving && headOn) continue;
      // Otherwise (converging or crossing) the one closer to the conflict goes first, the other yields.
      if (ba.dist < bb.dist || (ba.dist === bb.dist && a.callsign < ba.by.callsign)) blocks.delete(a);
    }
  }

  // Longer circles: three or more aircraft waiting for each other (Nürnberg: one yields at a junction to an aircraft
  // queueing behind a second, which in turn yields to the first). The one that yields to an aircraft that cannot
  // move anyway (an aircraft stands on its path) goes first: the decision is turned round from the next step on -
  // unless it stands nose to nose with an aircraft of the circle waiting for it (moving on would not clear its way).
  for (const a of blocks.keys()) {
    const circle: Aircraft[] = [];
    for (let x: Aircraft | undefined = a; x && blocks.has(x) && !circle.includes(x) && circle.length < 8; x = blocks.get(x)?.by) circle.push(x);
    if (circle.length < 3 || blocks.get(circle[circle.length - 1])?.by !== a) continue;
    const noseToNose = (c: Aircraft) => circle.some((p) => blocks.get(p)!.by === c && blocks.get(p)!.physical && Math.abs(((p.heading - c.heading + 540) % 360) - 180) > 120);
    const go = circle.filter((c) => !blocks.get(c)!.physical && blocks.get(blocks.get(c)!.by)?.physical && !noseToNose(c)).sort((p, q) => blocks.get(p)!.dist - blocks.get(q)!.dist)[0];
    if (!go) continue;
    yielding.set(blocks.get(go)!.by, go.callsign);
    yielding.delete(go);
  }

  for (const a of ground) {
    const blk = blocks.get(a);
    if (blk) {
      a.blockDistance = blk.dist;
      if (a.blockedBy !== blk.by.callsign) {
        a.blockedBy = blk.by.callsign;
        a.blockedSince = sim.time;
      }
    } else {
      a.blockedBy = undefined;
      a.blockedSince = undefined;
    }
    // Vehicles on the movement area (follow-me cars): the crew stops behind one that stands or drives on its way.
    const car = vehicleAhead(sim, a);
    if (car !== undefined && (a.blockDistance === undefined || car < a.blockDistance)) a.blockDistance = car;
  }
}

/** A follow-me car is this close (m) to the aircraft's path: it is in the way (the car is narrow, the nose gear is not). */
const VEHICLE_IN_WAY_M = 8;
/** The crew stops this far (m) behind a car in its way (nose to the car). */
const VEHICLE_GAP_M = 10;

/**
 * Distance the aircraft may still roll before a follow-me car in its way (undefined: none). Its own car only while it
 * holds - leading, it stays ahead by itself.
 */
function vehicleAhead(sim: Simulation, a: Aircraft): number | undefined {
  if (!a.path || !PATH_PHASES.has(a.phase) || a.phase === 'pushback') return undefined;
  const cars = sim.vehicles.filter((v) => v.state !== 'idle' && (v.aircraft !== a.callsign || v.holding) && distance(v.pos, a.pos) < 250);
  if (!cars.length) return undefined;
  const look = Math.min(a.path.length - a.s, (a.speed * a.speed) / (2 * 1.2) + 55 + a.type.lengthM);
  const moveDir = headingVector(a.path.headingAt(a.s));
  for (let d = 2; d <= look; d += 3) {
    const p = a.path.pointAt(a.s + d);
    for (const v of cars) {
      if (dot(sub(v.pos, a.pos), moveDir) < 0) continue;
      if (distance(p, v.pos) < VEHICLE_IN_WAY_M) return Math.max(0, d - a.type.lengthM / 2 - VEHICLE_GAP_M);
    }
  }
  return undefined;
}

const collided = new WeakMap<Aircraft, Set<string>>();

/** Detects aircraft that overlap on the ground. */
export function detectCollisions(sim: Simulation): void {
  const ground = sim.aircraft.filter((a) => a.onGround && a.phase !== 'gone');
  for (let i = 0; i < ground.length; i++) {
    for (let j = i + 1; j < ground.length; j++) {
      const a = ground[i];
      const b = ground[j];
      if (a.speed < 0.2 && b.speed < 0.2) continue;
      const lim = (a.type.wingspanM + b.type.wingspanM) * 0.25;
      if (distance(a.pos, b.pos) >= lim) continue;
      const seen = collided.get(a) ?? new Set<string>();
      if (seen.has(b.callsign)) continue;
      seen.add(b.callsign);
      collided.set(a, seen);
      a.incident = 'collision';
      b.incident = 'collision';
      a.speed = 0;
      b.speed = 0;
      sim.incident('collision', `COLLISION between ${a.callsign} and ${b.callsign}!`, [a.callsign, b.callsign]);
    }
  }
}

/** True if the aircraft intends to move along its path (not holding, not stopped at a stop). */
function intendsToMove(sim: Simulation, b: Aircraft): boolean {
  if (!b.path || !PATH_PHASES.has(b.phase) || b.phase === 'landing') return false;
  if (b.stoppedAt || b.holdPosition || b.giveWayTo || b.incident) return false;
  if (b.phase === 'pushback' && sim.time < b.timerUntil) return false;
  return b.path.length - b.s > 1;
}

/**
 * Intersection rule: if our path crosses or joins (at 20 degrees or more) the
 * path another aircraft is about to use, the one that would arrive at the
 * conflict point later waits *before* entering the other one's lane, keeping
 * wingtip clearance. In-trail traffic is handled by the position check.
 */
/** Crossing priority decisions: aircraft -> callsign of the traffic it currently yields to. */
const yielding = new WeakMap<Aircraft, string>();

/** Points (and headings) sampled every 6 m along the next 400 m of an aircraft's path, computed once per step. */
type SampleCache = Map<Aircraft, { p: Vec2[]; h: number[] }>;
const SAMPLE_STEP = 6;
const OTHER_LOOK = 400;

function samplesOf(cache: SampleCache, b: Aircraft): { p: Vec2[]; h: number[] } {
  let c = cache.get(b);
  if (!c) {
    const bp = b.path!;
    const len = Math.min(bp.length - b.s, OTHER_LOOK);
    c = { p: [], h: [] };
    for (let d = 0; d <= len; d += SAMPLE_STEP) {
      c.p.push(bp.pointAt(b.s + d));
      c.h.push(bp.headingAt(b.s + d));
    }
    cache.set(b, c);
  }
  return c;
}

/** On the runway after touchdown or on its exit: it has to clear the runway - taxiing traffic gives way to it. */
function exiting(x: Aircraft): boolean {
  return x.onGround && !!x.path && (x.phase === 'landing' || x.phase === 'vacating');
}

/** An exiting aircraft's whole way to its exit stop (the roll-out and the exit, up to ~3 km), sampled once per step. */
function exitSamplesOf(cache: SampleCache, b: Aircraft): { p: Vec2[]; h: number[] } {
  let c = cache.get(b);
  if (!c) {
    const bp = b.path!;
    c = { p: [], h: [] };
    for (let d = 0; d <= bp.length - b.s; d += SAMPLE_STEP) {
      c.p.push(bp.pointAt(b.s + d));
      c.h.push(bp.headingAt(b.s + d));
    }
    cache.set(b, c);
  }
  return c;
}
const exitCache = new WeakMap<SampleCache, SampleCache>();
/** Taxiing traffic this close (m) to a junction with the exit of an aircraft still rolling out moves on through it. */
const EXIT_CLEAR_M = 60;

function crossingConflict(sim: Simulation, a: Aircraft, ground: Aircraft[], look: number, cache: SampleCache): { by: Aircraft; dist: number } | undefined {
  const path = a.path!;
  let best: { by: Aircraft; dist: number } | undefined;
  // Our own path ahead, every 5 m from 4 m on.
  const own: { p: Vec2[]; h: number[]; d: number[] } = { p: [], h: [], d: [] };
  for (let dA = 4; dA <= look; dA += 5) {
    own.p.push(path.pointAt(a.s + dA));
    own.h.push(path.headingAt(a.s + dA));
    own.d.push(dA);
  }
  let exits = exitCache.get(cache);
  if (!exits) exitCache.set(cache, (exits = new Map()));
  for (const b of ground) {
    // A landing or vacating aircraft is seen along its whole way to the exit (taxiing traffic must keep the exit
    // free in time); other traffic only near us and while it intends to move.
    // (Runway traffic itself - line-up, crossing - is sequenced by Tower.)
    const bExits = exiting(b) && (a.phase === 'taxi' || a.phase === 'pushback') && a.clearedToCross.size === 0;
    if (b === a || (!bExits && (distance(a.pos, b.pos) > look + OTHER_LOOK + 40 || !intendsToMove(sim, b)))) continue;
    // It waits for us to pass (opposite traffic in a narrow part): we go first.
    if (b.oppositeStop?.other === a.callsign && b.oppositeStop.narrow) continue;
    const bp = b.path!;
    const r = (a.type.wingspanM + b.type.wingspanM) * 0.38 + 6;
    const bs = bExits ? exitSamplesOf(exits, b) : samplesOf(cache, b);
    // Traffic whose path runs through our current position is behind us in the same lane: it follows us.
    // (Only traffic going the same way and coming from behind; oncoming traffic is never a follower.)
    const sameWay = Math.abs(((path.headingAt(a.s) - bp.headingAt(b.s) + 540) % 360) - 180) < 60;
    const behind = dot(sub(b.pos, a.pos), headingVector(path.headingAt(a.s))) < 0;
    let follower = false;
    if (sameWay && behind) for (let i = 0; i < bs.p.length && !follower; i++) follower = distance(bs.p[i], a.pos) < r * 0.6;
    if (follower) continue;
    let found: { dA: number; dB: number } | undefined;
    const r2 = r * r;
    for (let i = 0; i < own.p.length && !found; i++) {
      const pa = own.p[i];
      for (let j = 0; j < bs.p.length; j++) {
        const q = bs.p[j];
        const dx = pa.x - q.x;
        const dy = pa.y - q.y;
        if (dx * dx + dy * dy >= r2) continue;
        // In-trail traffic (same direction on the same line) is followed, not yielded to.
        const angle = Math.abs(((own.h[i] - bs.h[j] + 540) % 360) - 180);
        if (angle < 20) break;
        found = { dA: own.d[i], dB: j * SAMPLE_STEP };
        break;
      }
    }
    if (!found) continue;
    // Already inside the other's lane? Then stopping here would block it for good (nose to nose
    // on a connector): the one already in the lane goes on, the other waits before entering it.
    const aInside = found.dA <= 9;
    let bInside = false;
    for (let i = 0; i < own.p.length && !bInside; i++) bInside = distance(own.p[i], b.pos) < r;
    // Priority: a decision, once made, is kept until the conflict is over (no flip-flopping as speeds change).
    let aYields: boolean;
    // Taxiing traffic gives way to an aircraft clearing the runway (unless it is already in its way: then it goes
    // on and makes room); the one clearing the runway never waits for taxiing traffic.
    // Still rolling out on the runway, it takes a while to the exit: traffic close to the junction moves on and
    // clears it rather than stopping in front of it (where the arrival turns onto the taxiway).
    if (bExits) aYields = !aInside && !(b.phase === 'landing' && found.dA - (a.type.lengthM / 2 + 10) < EXIT_CLEAR_M);
    else if (exiting(a) && !exiting(b)) aYields = false;
    else if (aInside !== bInside) aYields = bInside;
    else if (yielding.get(a) === b.callsign) aYields = true;
    else if (yielding.get(b) === a.callsign) aYields = false;
    else {
      const tA = found.dA / Math.max(a.speed, 2);
      const tB = found.dB / Math.max(b.speed, 2);
      aYields = tA > tB || (tA === tB && a.callsign > b.callsign);
    }
    if (!aYields) continue;
    const dist = Math.max(0, found.dA - (a.type.lengthM / 2 + 10));
    if (!best || dist < best.dist) best = { by: b, dist };
  }
  return best;
}
