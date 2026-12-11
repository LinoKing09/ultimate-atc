import type { Aircraft } from './aircraft';
import type { RunwayEnd } from './airport/airport';
import type { Vec2 } from './geo';
import { inform } from './pilot';
import { radarActive } from './radar';
import { SCENARIO_EVENT_TEXT } from './scenario';
import type { Simulation } from './simulation';

/**
 * Bird strike (a special event, scenario event "B").
 *
 * - A departure reports a bird strike shortly after lift-off. Mostly the engines are fine and it continues; now and
 *   then (BIRD_STRIKE_RETURN_SHARE) it declares PAN PAN and will return: it leaves as usual and comes back on final
 *   8-12 minutes later, as an arrival with priority.
 * - Or an arrival reports one after touch-down ("we had a bird strike on short final").
 * - Either way the runway is inspected: airport operations send a vehicle (in about 2 minutes), which drives the
 *   runway for 3-5 minutes once it is free. While the inspection is due or under way crews refuse to line up and take
 *   off on it, Approach spaces the arrivals out, and an arrival still on final goes around (no penalty).
 *
 * The draws use `sim.variation`: the traffic of a seed is the same whether the event happens or not.
 */

/** Chance per take-off and per landing at the default event level ("rare"), times the event factor. */
export const BIRD_STRIKE_CHANCE = 0.004;
/** Share of the departures with a bird strike that return to land. */
export const BIRD_STRIKE_RETURN_SHARE = 0.35;
/** The crew reports the bird strike this long (s) after lift-off or touch-down. */
export const BIRD_STRIKE_REPORT_S = 25;
/** The inspection vehicle reaches the runway this long (s) after the report. */
export const INSPECTION_DELAY_S = 120;
/** The inspection takes this long (s) once the vehicle is on the runway. */
export const INSPECTION_MIN_S = 180;
export const INSPECTION_MAX_S = 300;
/** A returning departure is back on final this long (s) after the bird strike. */
export const RETURN_MIN_S = 8 * 60;
export const RETURN_MAX_S = 12 * 60;
/** ... at this distance from the threshold (NM), with this much room to other arrivals on the final (NM). */
const RETURN_FINAL_NM = [10, 12, 14, 8, 16];
const RETURN_GAP_NM = 3;
/** Approach's spacing on final to the runway while its inspection is due or under way (NM). */
export const INSPECTION_ARRIVAL_SPACING_NM = 10;

export interface BirdStrikeState {
  callsign: string;
  kind: 'departure' | 'arrival';
  /** A departure that returns to land. */
  returns: boolean;
  /** Physical runway ("07/25") and the end it was used in. */
  runway: string;
  end: string;
  /**
   * strike: the crew has not reported it yet (`at`: when it will); requested: the vehicle is on its way (`at`: when it
   * is due); due: waiting for the runway to be free; inspection: on the runway (`at`: when it is done).
   */
  stage: 'strike' | 'requested' | 'due' | 'inspection';
  at: number;
  /** When the vehicle entered the runway (stage inspection). */
  since?: number;
  inspectionS: number;
  n: number;
}

const count = new WeakMap<Simulation, number>();

/** Lift-off of a departure (tower.ts): a bird strike now and then. */
export function onLiftoff(sim: Simulation, ac: Aircraft, end: RunwayEnd): void {
  maybeStrike(sim, ac, end, 'departure');
}

/** Touch-down of an arrival (not a touch-and-go). */
export function onTouchdown(sim: Simulation, ac: Aircraft, end: RunwayEnd): void {
  maybeStrike(sim, ac, end, 'arrival');
}

function maybeStrike(sim: Simulation, ac: Aircraft, end: RunwayEnd, kind: 'departure' | 'arrival'): void {
  if (sim.birdStrike || ac.vfr || ac.emergency || ac.category !== kind) return;
  const forced = sim.forceBirdStrike;
  if (forced && forced !== 'any' && (forced === 'arrival') !== (kind === 'arrival')) return;
  if (!forced && !(sim.eventFactor > 0 && sim.variation(`${ac.callsign}:birdStrike:${kind}`) < BIRD_STRIKE_CHANCE * sim.eventFactor)) return;
  sim.forceBirdStrike = undefined;
  const n = (count.get(sim) ?? 0) + 1;
  count.set(sim, n);
  const v = (k: string) => sim.variation(`bird${n}:${k}`);
  // A return needs Approach run by the simulator (it brings the aircraft back onto the final).
  const returns = kind === 'departure' && !radarActive(sim) && (forced === 'return' || (forced !== 'continue' && v('return') < BIRD_STRIKE_RETURN_SHARE));
  sim.birdStrike = {
    callsign: ac.callsign,
    kind,
    returns,
    runway: end.runway,
    end: end.name,
    stage: 'strike',
    at: sim.time + BIRD_STRIKE_REPORT_S,
    inspectionS: Math.round(INSPECTION_MIN_S + (INSPECTION_MAX_S - INSPECTION_MIN_S) * v('insp')),
    n,
  };
  if (returns) sim.birdStrikeReturn = { callsign: ac.callsign, type: ac.type.icao, at: sim.time + RETURN_MIN_S + (RETURN_MAX_S - RETURN_MIN_S) * v('back') };
}

/** Starts a bird strike for the next take-off or landing (scheduled scenario event). */
export function planBirdStrike(sim: Simulation): boolean {
  if (sim.birdStrike || sim.forceBirdStrike) return false;
  sim.forceBirdStrike = 'any';
  return true;
}

/** True while crews must not line up or take off on the runway (inspection due or under way). */
export function runwayInspectionBlocks(sim: Simulation, runway: string | undefined): boolean {
  const b = sim.birdStrike;
  return !!b && !!runway && b.runway === runway && (b.stage === 'due' || b.stage === 'inspection');
}

/** True while the inspection vehicle is on the runway. */
export function runwayUnderInspection(sim: Simulation, runway: string | undefined): boolean {
  const b = sim.birdStrike;
  return !!b && !!runway && b.runway === runway && b.stage === 'inspection';
}

/** True from the report until the end of the inspection (Approach spaces the arrivals out). */
export function inspectionPlanned(sim: Simulation, runway: string | undefined): boolean {
  const b = sim.birdStrike;
  return !!b && !!runway && b.runway === runway && b.stage !== 'strike';
}

/** Position of the inspection vehicle on the runway (for the scope), if it is on it. */
export function inspectionVehicle(sim: Simulation): { pos: Vec2; heading: number } | undefined {
  const b = sim.birdStrike;
  if (!b || b.stage !== 'inspection' || b.since === undefined) return undefined;
  const end = sim.airport.runwayEnd(b.end);
  if (!end) return undefined;
  // Down the runway and back again.
  const f = Math.min(1, Math.max(0, (sim.time - b.since) / b.inspectionS));
  const t = f < 0.5 ? f * 2 : 2 - f * 2;
  const pos = { x: end.start.x + (end.farEnd.x - end.start.x) * t, y: end.start.y + (end.farEnd.y - end.start.y) * t };
  return { pos, heading: f < 0.5 ? end.heading : (end.heading + 180) % 360 };
}

/** Advances the event. Called every step. */
export function updateBirdStrike(sim: Simulation): void {
  updateReturn(sim);
  const b = sim.birdStrike;
  if (!b || sim.time < b.at) return;
  const rwy = runwayText(sim, b);
  switch (b.stage) {
    case 'strike': {
      report(sim, b);
      b.stage = 'requested';
      b.at = sim.time + INSPECTION_DELAY_S;
      sim.system(
        `${SCENARIO_EVENT_TEXT.birdStrike}: bird strike reported by ${b.callsign} - runway ${rwy} will be inspected. The vehicle is on its way (about ${INSPECTION_DELAY_S / 60} minutes) and needs the runway for about ${Math.round(b.inspectionS / 60)} minutes: no line-ups, take-offs or landings then.`,
        'warning',
        b.callsign,
      );
      return;
    }
    case 'requested':
      b.stage = 'due';
      return checkDue(sim, b, rwy);
    case 'due':
      return checkDue(sim, b, rwy);
    case 'inspection':
      sim.birdStrike = undefined;
      sim.system(`${SCENARIO_EVENT_TEXT.birdStrike}: runway ${rwy} inspection complete, ${sim.variation(`bird${b.n}:remains`) < 0.6 ? 'bird remains removed' : 'nothing found'}, the runway is available again.`);
      return;
  }
}

/** The vehicle enters the runway once nobody is on it and no arrival is about to land. */
function checkDue(sim: Simulation, b: BirdStrikeState, rwy: string): void {
  const runwayOf = (a: Aircraft) => (a.phase === 'approach' || a.phase === 'landing' ? sim.airport.runwayEnd(a.runway ?? '')?.runway : sim.tower.departureEnd(a).runway);
  const busy = sim.aircraft.some(
    (a) => ((a.onGround && ['lineup', 'takeoff', 'landing'].includes(a.phase)) || (a.phase === 'approach' && sim.distanceToThresholdNm(a) < 2)) && runwayOf(a) === b.runway,
  );
  if (busy) return;
  b.stage = 'inspection';
  b.since = sim.time;
  b.at = sim.time + b.inspectionS;
  sim.system(`${SCENARIO_EVENT_TEXT.birdStrike}: inspection vehicle on runway ${rwy} for about ${Math.round(b.inspectionS / 60)} minutes - no take-offs or landings.`, 'warning');
}

/** The crew reports the bird strike (a report, no answer needed). */
function report(sim: Simulation, b: BirdStrikeState): void {
  const ac = sim.find(b.callsign);
  if (!ac || !sim.isOnMyFrequency(ac)) return;
  const tel = sim.tel(ac);
  let text: string;
  if (b.kind === 'arrival') text = `${tel}, for your information, we had a bird strike on short final runway ${b.end}`;
  else if (b.returns) text = `PAN PAN, PAN PAN, PAN PAN, ${tel}, bird strike on departure, engine vibrations, we will return to land, request vectors`;
  else text = `${tel}, we had a bird strike during the take-off from runway ${b.end}, all engines normal, continuing`;
  inform(sim, ac, text);
}

/** "25" or "08R/26L" style name of the runway for messages: the end in use if it is in use. */
function runwayText(sim: Simulation, b: BirdStrikeState): string {
  return sim.activeEndOn(b.runway) ?? b.end;
}

/** A departure that turned back after its bird strike reappears on final, as an arrival with priority (PAN PAN). */
function updateReturn(sim: Simulation): void {
  const r = sim.birdStrikeReturn;
  if (!r || sim.time < r.at) return;
  // Gone from your scope first; not while its runway is being inspected.
  if (sim.find(r.callsign)) return;
  const runway = sim.arrivalRunways[0] ?? sim.runway;
  const end = sim.airport.runwayEnd(runway);
  if (!end || runwayInspectionBlocks(sim, end.runway)) return;
  const onFinal = sim.aircraft.filter((a) => a.phase === 'approach' && a.runway === runway).map((a) => sim.distanceToThresholdNm(a));
  const nm = RETURN_FINAL_NM.find((d) => onFinal.every((o) => Math.abs(o - d) >= RETURN_GAP_NM));
  if (nm === undefined) return;
  const ac = sim.traffic.spawnArrival(nm, { callsign: r.callsign, type: r.type, runway, origin: sim.config.airport.icao, medical: false });
  if (!ac) return;
  sim.birdStrikeReturn = undefined;
  ac.emergency = 'birdStrike';
  ac.emergencySince = sim.time;
  if (!sim.voiceOnly) sim.system(`Approach: ${r.callsign} returns after its bird strike (PAN PAN), on final runway ${runway} at ${nm} NM, priority landing. Fire services stand by.`, 'warning', r.callsign);
}

/** The returning aircraft has landed and vacated: the emergency is over (it counts as handled). */
export function birdStrikeLanded(sim: Simulation, ac: Aircraft): void {
  if (ac.emergency !== 'birdStrike') return;
  ac.emergency = undefined;
  sim.stats.emergenciesHandled++;
  sim.system(`${ac.callsign} has landed after its bird strike; the fire services check the aircraft.`, 'system', ac.callsign);
}
