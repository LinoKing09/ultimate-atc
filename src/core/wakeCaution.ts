import type { Aircraft } from './aircraft';
import type { RunwayEnd } from './airport/airport';
import { typePhrase } from './trafficInfo';
import type { Simulation } from './simulation';

/**
 * Wake turbulence cautions (ICAO Doc 4444: "caution wake turbulence"): a light aircraft (wake category L) that lands,
 * flies a touch-and-go or a low approach, or takes off less than 2 minutes after a heavier aircraft (medium or more) on
 * the same runway gets the caution from Tower - there is no wake turbulence separation for VFR arrivals, the crew keeps
 * its own spacing. With your Tower clearance a given caution earns points, a missing one is a warning in the
 * debriefing. See docs/simulation.md (wake turbulence caution).
 */

/** A caution counts for the next landing, low approach or take-off within this time (s). */
const CAUTION_VALID_S = 300;
/** Behind a heavier aircraft for less than this (s, ICAO: 2 minutes), a light aircraft needs the caution. */
const WAKE_WINDOW_S = 120;

/** The physical runway of an aircraft's runway end ("07/25"). */
function physicalRunway(sim: Simulation, name: string | undefined): string | undefined {
  return name ? sim.airport.runwayEnd(name)?.runway : undefined;
}

/**
 * The heavier aircraft (medium or more) a light aircraft is behind on the runway of `end`: the last one that landed or
 * took off there less than 2 minutes ago, is rolling on it now, or (`ahead`, for the menu) lands on it ahead.
 */
export function wakeLead(sim: Simulation, ac: Aircraft, end: RunwayEnd, ahead = false): { o: Aircraft; what: 'departing' | 'landing' } | undefined {
  if (ac.type.wake !== 'L') return undefined;
  let best: { o: Aircraft; what: 'departing' | 'landing'; at: number } | undefined;
  for (const o of sim.aircraft) {
    if (o === ac || o.type.wake === 'L' || o.phase === 'gone' || physicalRunway(sim, o.runway) !== end.runway) continue;
    let at: number | undefined;
    let what: 'departing' | 'landing' = 'landing';
    if (o.phase === 'takeoff' && o.onGround) {
      at = sim.time;
      what = 'departing';
    } else if (o.phase === 'landing') at = sim.time;
    else if (o.category === 'departure' && o.airborneAt !== undefined && sim.time - o.airborneAt < WAKE_WINDOW_S) {
      at = o.airborneAt;
      what = 'departing';
    } else if (o.touchdownAt !== undefined && sim.time - o.touchdownAt < WAKE_WINDOW_S) at = o.touchdownAt;
    // (Landing ahead: the one closest to its touchdown is the last before this one.)
    else if (ahead && o.phase === 'approach' && o.runway === end.name) at = sim.time + 1000 - sim.tower.timeToThreshold(o);
    if (at === undefined) continue;
    if (!best || at > best.at) best = { o, what, at };
  }
  return best && { o: best.o, what: best.what };
}

/** "departing A320" - the traffic of a caution as said ("caution wake turbulence, departing A320"). */
export function wakeLeadWords(lead: { o: Aircraft; what: 'departing' | 'landing' }): string {
  return `${lead.what} ${typePhrase(lead.o.type)}`;
}

/** "Caution wake turbulence": the crew reads it back; it counts for the next landing or take-off. */
export function execWakeCaution(sim: Simulation, ac: Aircraft): { readback: string } {
  ac.wakeCautionAt = sim.time;
  return { readback: 'caution wake turbulence' };
}

/**
 * At the touchdown, the low approach or the start of the take-off roll of a light aircraft on your Tower frequency:
 * was it cautioned about the wake turbulence of the heavier aircraft just before it?
 */
export function checkWakeCaution(sim: Simulation, ac: Aircraft, end: RunwayEnd, what: 'landed' | 'took off' | 'flew a low approach'): void {
  const given = ac.wakeCautionAt !== undefined && sim.time - ac.wakeCautionAt <= CAUTION_VALID_S;
  ac.wakeCautionAt = undefined;
  if (ac.type.wake !== 'L' || !sim.userTower || !sim.isOnMyFrequency(ac)) return;
  const lead = wakeLead(sim, ac, end);
  if (!lead) return;
  if (given) sim.stats.wakeCautions++;
  else {
    sim.stats.wakeCautionsMissed++;
    sim.system(`${ac.callsign} (${ac.type.icao}) ${what} less than 2 minutes behind the ${lead.o.type.icao} without a wake turbulence caution.`, 'warning', ac.callsign);
  }
  sim.updateScore();
}
