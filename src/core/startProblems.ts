import type { Aircraft } from './aircraft';
import { hhmm } from './delivery';
import { Path } from './path';
import { call } from './pilot';
import type { Simulation } from './simulation';

/**
 * Engine start problems (a special event): after the pushback a crew cannot start an engine. Mostly it takes a few
 * minutes (a second attempt, the APU, an air start unit) and the aircraft waits where the pushback ended - on the
 * taxilane, in the way of others. Now and then the engine will not start at all: the crew asks to be towed back onto
 * its stand, a tug comes, and the flight goes back to maintenance with a new ready time.
 *
 * The draws use `sim.variation`: the traffic of a seed is the same whether the event happens or not.
 */

/** Chance per departure at the default event level ("rare"), times the event factor. */
export const START_PROBLEM_CHANCE = 0.02;
/** Share of the start problems that need the tow back onto the stand (if the stand is still free). */
export const START_PROBLEM_RETURN_SHARE = 0.3;
/** A start problem that can be fixed takes this long (s), from when the engine would have been running. */
export const START_PROBLEM_MIN_S = 180;
export const START_PROBLEM_MAX_S = 420;
/** The tug for the tow back comes this long (s) after the approval. */
export const TOW_BACK_TUG_MIN_S = 120;
export const TOW_BACK_TUG_MAX_S = 300;
/** Back on the stand, maintenance takes this long (s) before the flight is ready again. */
export const MAINTENANCE_MIN_S = 20 * 60;
export const MAINTENANCE_MAX_S = 40 * 60;

const between = (sim: Simulation, key: string, min: number, max: number) => min + (max - min) * sim.variation(key);

/** Decided when the pushback is complete (`stand`: the stand it came from): this crew will have a start problem. */
export function planStartProblem(sim: Simulation, ac: Aircraft, stand: string | undefined): void {
  if (ac.category !== 'departure' || ac.emergency || ac.returnToStand || ac.missedCurfew || !stand) return;
  const forced = sim.forceStartProblem;
  if (!forced && !(sim.eventFactor > 0 && sim.variation(`${ac.callsign}:startProblem`) < START_PROBLEM_CHANCE * sim.eventFactor)) return;
  sim.forceStartProblem = undefined;
  const kind = forced ?? (sim.variation(`${ac.callsign}:startProblemKind`) < START_PROBLEM_RETURN_SHARE ? 'return' : 'delay');
  ac.startProblem = { kind, stage: 'planned', engine: sim.variation(`${ac.callsign}:engine`) < 0.5 ? 1 : 2, stand };
}

/** True while a start problem keeps the aircraft from taxiing (the AI Ground leaves it alone meanwhile). */
export function startProblemActive(ac: Aircraft): boolean {
  return !!ac.startProblem && ac.startProblem.stage !== 'fixed';
}

/** A report that wants no answer ("we need about 5 minutes"): no request, nothing flashes. */
function report(sim: Simulation, ac: Aircraft, text: string): void {
  sim.frequency.pilotTransmit(sim.time, ac.callsign, text, {
    delay: sim.rng.range(0.3, 2.5),
    ttl: 60,
    onTransmit: () => {
      ac.lastTransmission = text;
    },
  });
}

/**
 * The start-up time after the pushback is over (phase 'startup', `timerUntil` reached). Returns true if a start
 * problem takes over: the crew reports it instead of being ready for taxi.
 */
export function onStartupDone(sim: Simulation, ac: Aircraft): boolean {
  const p = ac.startProblem;
  if (!p) return false;
  const now = sim.time;
  if (p.stage === 'waiting') {
    // Fixed: on to the normal "ready for taxi" (a taxi instruction given meanwhile is executed now).
    p.stage = 'fixed';
    return false;
  }
  if (p.stage !== 'planned') return p.stage !== 'fixed';
  const mine = sim.isOnMyFrequency(ac);
  const tel = sim.tel(ac);
  const station = sim.stationName(ac.frequency);
  const hadTaxi = !!ac.pendingTaxi;
  ac.pendingTaxi = undefined;
  // Back onto the stand only while nobody else has it.
  if (p.kind === 'return' && sim.standOccupant(p.stand, ac)) p.kind = 'delay';
  if (p.kind === 'delay') {
    const s = between(sim, `${ac.callsign}:startProblemS`, START_PROBLEM_MIN_S, START_PROBLEM_MAX_S);
    p.stage = 'waiting';
    ac.timerUntil = now + s;
    if (mine) report(sim, ac, `${station}, ${tel}, we have a problem with the start of engine number ${p.engine}${hadTaxi ? ', unable to taxi yet' : ''}, we need about ${Math.round(s / 60)} minutes, we will call you back`);
    return true;
  }
  p.stage = 'towRequested';
  // The stand is kept for it until it is back.
  ac.assignedStand = p.stand;
  if (mine) call(sim, ac, 'route', `${station}, ${tel}, unable to start engine number ${p.engine}, we have to return to the stand, request tow back onto stand ${p.stand}`);
  else startTowBack(sim, ac);
  return true;
}

/** "Tow back approved" (or "cancel pushback") to a crew that asked for it: a tug comes and tows it onto its stand. */
export function execTowBack(sim: Simulation, ac: Aircraft): { readback: string; answers: boolean; after: () => void } | undefined {
  const p = ac.startProblem;
  if (!p || p.stage !== 'towRequested' || ac.phase !== 'startup') return undefined;
  return { readback: `tow back onto stand ${p.stand}`, answers: ac.request === 'route', after: () => startTowBack(sim, ac) };
}

/** The tow back onto the stand: the tug connects after a while, then pulls the aircraft forward onto its stand. */
export function startTowBack(sim: Simulation, ac: Aircraft): void {
  const p = ac.startProblem;
  const stand = p && sim.airport.stand(p.stand);
  if (!p || !stand || p.stage !== 'towRequested' || ac.phase !== 'startup') return;
  p.stage = 'towing';
  const path = new Path([ac.pos, stand.lane.pos, stand.pos], [], 18);
  ac.phase = 'pushback';
  ac.towingIn = true;
  ac.stand = p.stand;
  ac.path = path;
  ac.s = 0;
  ac.reverse = false;
  ac.speed = 0;
  ac.holdPosition = false;
  ac.stoppedAt = undefined;
  ac.stops = [{ s: path.length, kind: 'destination', target: 'stand' }];
  ac.pendingTaxi = undefined;
  ac.timerUntil = sim.time + between(sim, `${ac.callsign}:towBackTug`, TOW_BACK_TUG_MIN_S, TOW_BACK_TUG_MAX_S);
}

/** Towed back onto the stand: maintenance, then a new ready time (and a new TSAT and slot). */
export function onTowedBack(sim: Simulation, ac: Aircraft): void {
  const p = ac.startProblem;
  if (!p || p.stage !== 'towing') return;
  ac.startProblem = undefined;
  ac.assignedStand = undefined;
  ac.readyAt = sim.time + between(sim, `${ac.callsign}:maintenance`, MAINTENANCE_MIN_S, MAINTENANCE_MAX_S);
  ac.tsat = undefined;
  ac.ctot = undefined;
  ac.startupApproved = false;
  ac.pushFacing = undefined;
  sim.system(`${ac.callsign} is back on stand ${p.stand}: engine maintenance, new TOBT ${hhmm(sim, ac.readyAt)}Z.`, 'system', ac.callsign);
}

/**
 * Why a crew with a start problem cannot taxi, or undefined. While it works on the problem a taxi instruction is
 * kept for when the engines are running; an engine that will not start needs the tow back.
 */
export function startProblemUnable(ac: Aircraft): string | undefined {
  const p = ac.startProblem;
  if (!p || (p.stage !== 'towRequested' && p.stage !== 'towing')) return undefined;
  return `unable, engine number ${p.engine} will not start, ${p.stage === 'towing' ? 'we are being towed back onto the stand' : `request tow back onto stand ${p.stand}`}`;
}
