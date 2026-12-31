import type { Aircraft } from './aircraft';
import type { Simulation } from './simulation';

/**
 * Is a departure ready when it reaches the runway? Most airliners are, but not all: the cabin is not secured yet after a
 * short taxi, a new runway or intersection needs other take-off data, a checklist is not finished. Tower controllers
 * therefore do not take it for granted (CAP 413 4.20) - they hear it from the crew, or ask: "are you ready for immediate
 * departure?", "report when ready" (ICAO PANS-ATM 12.3.4.11).
 *
 * Light piston aircraft do their engine run-up (magnetos, carburettor heat) near the holding point and call only when it
 * is done.
 *
 * The share of crews that are not ready and their times are assumptions, not statistics; docs/simulation.md lists them.
 */

/** Share of airliner crews that need more time at the holding point. */
export const NOT_READY_SHARE = 0.06;
/** ... after a short taxi (less than SHORT_TAXI_S since the aircraft first moved). */
export const NOT_READY_SHARE_SHORT_TAXI = 0.18;
export const SHORT_TAXI_S = 180;
/** How much longer they need after reaching the holding point (s). */
export const NOT_READY_MIN_S = 50;
export const NOT_READY_MAX_S = 150;
/** Share of light piston aircraft that do their run-up at the holding point (the others did it on the apron). */
export const RUNUP_SHARE = 0.7;
/** Duration of the run-up (s). */
export const RUNUP_MIN_S = 40;
export const RUNUP_MAX_S = 100;

const REASONS = ['cabin not ready yet', 'we are waiting for our take-off data', 'checklist not complete yet', 'cabin crew still securing the cabin'];

/** Reason of a light aircraft still doing its engine run-up. */
export const RUNUP_REASON = 'engine run-up in progress';

/** A light aircraft with piston engines (it does an engine run-up before departure). */
export function isPiston(ac: Aircraft): boolean {
  return ac.type.silhouette === 'piston';
}

/** Ready for departure now. A crew that has not thought about it yet counts as ready. */
export function readyForDeparture(sim: Simulation, ac: Aircraft): boolean {
  return !ac.departurePrep || sim.time >= ac.departurePrep.until;
}

/**
 * Decides once per flight whether the crew is ready on reaching the holding point. On the way there (`taxiS` seconds of
 * taxiing left) the time counts from its arrival.
 */
export function prepareForDeparture(sim: Simulation, ac: Aircraft, taxiS = 0): void {
  if (ac.departurePrep || ac.category !== 'departure') return;
  const v = (k: string) => sim.variation(`${ac.callsign}:${k}`);
  let needS = 0;
  let reason = '';
  if (isPiston(ac)) {
    if (v('runup') < RUNUP_SHARE) {
      needS = RUNUP_MIN_S + (RUNUP_MAX_S - RUNUP_MIN_S) * v('runupTime');
      reason = RUNUP_REASON;
    }
  } else {
    const taxied = sim.time + taxiS - (ac.taxiOutAt ?? -Infinity);
    if (v('ready') < (taxied < SHORT_TAXI_S ? NOT_READY_SHARE_SHORT_TAXI : NOT_READY_SHARE)) {
      needS = NOT_READY_MIN_S + (NOT_READY_MAX_S - NOT_READY_MIN_S) * v('readyTime');
      reason = REASONS[Math.floor(v('readyWhy') * REASONS.length) % REASONS.length];
    }
  }
  ac.departurePrep = { until: needS > 0 ? sim.time + taxiS + needS : 0, reason };
}

/** Seconds of taxiing left to the end of the path (rough: at taxi speed). */
export function taxiTimeLeft(ac: Aircraft): number {
  return ac.phase === 'taxi' && ac.path ? Math.max(0, ac.path.length - ac.s) / 8 : 0;
}

/** "two more minutes" - as the crew says it. */
export function moreMinutes(sim: Simulation, ac: Aircraft): string {
  const n = Math.max(1, Math.ceil(((ac.departurePrep?.until ?? 0) - sim.time) / 60));
  return `${['', 'one', 'two', 'three', 'four', 'five', 'six'][n] ?? n} more minute${n === 1 ? '' : 's'}`;
}
