import type { Aircraft } from './aircraft';
import type { Simulation } from './simulation';
import { AIRLINES, type Airline } from '../data/airlines';

/**
 * Turn-arounds: an airliner that has parked stays on its stand and leaves again - the same aircraft with its next flight
 * number, mostly back to where it came from. The next departures of the session come from these aircraft first, so the
 * traffic keeps its rate; new departures (aircraft that were at the airport before the session) fill the rest.
 *
 * Ground times: EUROCONTROL's figures for medium jets are 31 to 93 minutes (10th to 90th percentile, median 52) and 60 to
 * 150 for heavies; low-cost airlines plan 25 to 30 minutes. See docs/realism.md.
 */

/** Shortest and longest ground time (minutes) from parking to "ready for pushback". */
const GROUND_TIME_MIN = {
  lowCost: [25, 40],
  regional: [25, 45],
  narrow: [35, 65],
  wide: [75, 130],
  cargo: [80, 150],
  business: [40, 110],
} as const;

/** Airlines that plan short turn-arounds. */
const LOW_COST = new Set(['RYR', 'EZY', 'WZZ', 'WUK', 'EWG', 'VLG', 'PGT', 'AIQ', 'TVJ', 'NOK', 'AXM', 'TGW', 'JST', 'VJC', 'IGO']);

/** A departure from a turn-around is announced (flight plan, clearance) up to this long before it is ready, and at least this long (s). */
const NOTICE_S = 15 * 60;
const MIN_NOTICE_S = 4 * 60;
/** Stands kept free for arrivals: turn-arounds stay only while more than this many (and this share) are free. */
const KEEP_FREE = 4;
const KEEP_FREE_SHARE = 0.25;
/** Share of flights that go back to where they came from. */
const BACK_TO_ORIGIN = 0.7;

function groundTimeS(sim: Simulation, ac: Aircraft, airline: Airline | undefined): number {
  const kind = airline?.cargo
    ? 'cargo'
    : airline?.callsignStyle === 'reg' || ac.type.silhouette === 'bizjet'
      ? 'business'
      : ac.type.silhouette === 'widebody'
        ? 'wide'
        : LOW_COST.has(airline?.icao ?? '')
          ? 'lowCost'
          : ac.type.silhouette === 'jet'
            ? 'narrow'
            : 'regional';
  const [from, to] = GROUND_TIME_MIN[kind];
  return 60 * (from + (to - from) * sim.variation(`${ac.callsign}:turnaround`));
}

/** Enough stands stay free for the arrivals to come (for aircraft of this size). */
function standsToSpare(sim: Simulation, ac: Aircraft): boolean {
  const all = [...sim.airport.stands.values()].filter((s) => s.maxWingspanM >= ac.type.wingspanM && s.use !== 'ga').length;
  const free = sim.freeStands(ac.type.wingspanM, (s) => s.use !== 'ga').length;
  const reserve = sim.config.airport.traffic?.standReserve ?? 0;
  return free > Math.max(KEEP_FREE, KEEP_FREE_SHARE * all, reserve + 1);
}

/** The operator of an aircraft from its callsign (registrations: general aviation). */
function airlineOf(ac: Aircraft): Airline | undefined {
  return AIRLINES.find((a) => a.callsignStyle !== 'reg' && ac.callsign.startsWith(a.icao)) ?? AIRLINES.find((a) => a.callsignStyle === 'reg' && !/^[A-Z]{3}\d/.test(ac.callsign));
}

/**
 * An arrival has parked and shut down: it stays for its next flight if there are stands to spare. Returns false if it
 * leaves the simulation (parked away, as before).
 */
export function startTurnaround(sim: Simulation, ac: Aircraft): boolean {
  if (ac.category !== 'arrival' || ac.vfr || !ac.stand || ac.incident || !standsToSpare(sim, ac)) return false;
  const landedAt = ac.parkedAt ?? sim.time;
  ac.turnaround = { parkedAt: landedAt, readyAt: landedAt + groundTimeS(sim, ac, airlineOf(ac)) };
  return true;
}

/**
 * The next departure is due: an aircraft that has (nearly) finished its turn-around leaves on its next flight. Undefined if
 * none is ready - the traffic generator then brings another departure.
 */
export function departTurnaround(sim: Simulation): Aircraft | undefined {
  const due = sim.aircraft
    .filter((a) => a.phase === 'arrived' && a.turnaround && a.turnaround.readyAt - sim.time <= NOTICE_S)
    .sort((a, b) => a.turnaround!.readyAt - b.turnaround!.readyAt);
  for (const old of due) {
    const airline = airlineOf(old);
    const back = sim.variation(`${old.callsign}:back`) < BACK_TO_ORIGIN && old.flightPlan.departure !== sim.config.airport.icao;
    const dep = sim.traffic.spawnDeparture(Math.max(MIN_NOTICE_S, old.turnaround!.readyAt - sim.time), {
      stand: old.stand,
      type: old.type.icao,
      airlineIcao: airline?.callsignStyle === 'reg' ? undefined : airline?.icao,
      // A business jet keeps its registration, an airliner gets the next flight number.
      callsign: airline?.callsignStyle === 'reg' ? old.callsign : undefined,
      destination: back ? old.flightPlan.departure : undefined,
      replaces: old,
    });
    if (!dep) continue; // e.g. the night flying ban: it stays
    dep.inbound = { callsign: old.callsign, from: old.flightPlan.departure, parkedAt: old.turnaround!.parkedAt };
    return dep;
  }
  return undefined;
}

/** Stands are getting short: the aircraft with the most ground time left is towed away. Called when an arrival looks for a stand. */
export function makeRoom(sim: Simulation, wingspanM: number): void {
  if (sim.freeStands(wingspanM).length > 0) return;
  const parked = sim.aircraft
    .filter((a) => a.phase === 'arrived' && a.turnaround && (sim.airport.stand(a.stand ?? '')?.maxWingspanM ?? 0) >= wingspanM)
    .sort((a, b) => b.turnaround!.readyAt - a.turnaround!.readyAt);
  if (parked.length) parked[0].phase = 'gone';
}
