import type { Aircraft } from './aircraft';
import { createAircraft, moveFree, type FlightPlan } from './aircraft';
import { pointRole, type RunwayEnd, type Stand } from './airport/airport';
import type { VfrData, VfrPointData } from './airport/types';
import { aircraftType, type AircraftType } from '../data/aircraftTypes';
import { DESTINATION_POSITIONS, destinationName } from '../data/destinations';
import { KT_TO_MS, M_PER_FT, M_PER_NM, add, distance, dot, headingDiff, headingOf, headingVector, length, normHeading, scale, sub, type Vec2 } from './geo';
import { Path } from './path';
import { call, inform } from './pilot';
import { pointWord } from './phraseology/speech';
import { countWord } from './phraseology/format';
import type { Command } from './phraseology/commands';
import { Rng } from './random';
import { DENSITIES, densityIndex, vfrAmountOf } from './levels';
import type { Simulation } from './simulation';
import { CTOT_EARLY_S } from './delivery';
import { ceilingOf } from './met';

/**
 * VFR flights at a controlled aerodrome (option "VFR traffic", airports with `vfr` data): light aircraft that leave
 * and enter the control zone via its reporting points, fly traffic circuits (touch-and-go, full stop) and local
 * flights that come back. See docs/simulation.md (VFR flights) and docs/phraseology.md.
 *
 * On the ground a VFR flight is an ordinary aircraft (GA position, taxi, holding point, line-up, take-off, landing
 * roll, vacating). In the air it is in phase 'vfr' and flown here; on final it goes into phase 'approach' and the
 * Tower code flies the last mile (landing clearance, go-around, touchdown) - a touch-and-go returns here.
 */

/** `transit`: a flight crossing the control zone from one reporting point to another (overhead the aerodrome). */
export type VfrKind = 'departure' | 'arrival' | 'circuits' | 'local' | 'transit';
export type CircuitLeg = 'upwind' | 'crosswind' | 'downwind' | 'base' | 'final';
export type VfrJoin = 'downwind' | 'base' | 'final';
/** The end of a circuit: a touch-and-go, a stop-and-go (stop on the runway, take off again), a low approach, or a full stop landing. */
export type VfrIntention = 'touchAndGo' | 'stopAndGo' | 'lowApproach' | 'fullStop';

export interface VfrState {
  kind: VfrKind;
  /**
   * ground: before take-off; outbound: to the exit point and out of the zone; inbound: to the entry point;
   * joining: from the entry point to the circuit; circuit: in the traffic circuit (see `leg`); transit: a zone
   * crossing from its entry point to overhead the aerodrome (then outbound to its exit point).
   */
  stage: 'ground' | 'outbound' | 'inbound' | 'joining' | 'circuit' | 'transit';
  /** Reporting point: the exit point (departures, local flights) or the entry point (arrivals, transits until overhead). */
  point: string;
  /** Transits: the exit point (the crossing goes from `point` overhead the aerodrome to this point). */
  exit?: string;
  /** Transits: passed overhead the aerodrome. */
  overhead?: boolean;
  /**
   * Special VFR: the weather was below the VFR minima of the control zone when the flight called, so it asked for a
   * special VFR clearance (see vfrWeather) ...
   */
  svfr?: boolean;
  /** ... and got it (entry, departure). */
  svfrCleared?: boolean;
  /** Departure or destination airfield (ICAO), none for circuits and local flights. */
  airfield?: string;
  /** Circuit runway end and side (the airport's standard side unless told otherwise). */
  runway: string;
  side: 'left' | 'right';
  leg?: CircuitLeg;
  /** Circuits still to fly (circuit training), this one included: a touch-and-go (or stop-and-go, low approach) each, the last one a full stop. */
  circuitsLeft: number;
  /** What the crew does at the end of this circuit. */
  intention: VfrIntention;
  /** Circuit training: the crew flies a stop-and-go or a low approach now and then instead of a touch-and-go. */
  practice?: boolean;
  /** Stop-and-go: braking on the runway (no `until`), or stopped until `until` (sim time) - then the take-off roll. */
  stopAndGo?: { until?: number };
  /** Arrivals: cleared to enter the control zone (FAA: told how to enter the traffic pattern). */
  entryCleared?: boolean;
  /** How the arrival joins the circuit (Tower's instruction; default the downwind). */
  join?: VfrJoin;
  /** Tower asked for a report ("report downwind", "report final", "report ECHO"). */
  report?: 'downwind' | 'base' | 'final' | 'point' | 'overhead';
  /** The point of "report WHISKEY": the entry point or the inner point of its route (default the entry point). */
  reportPoint?: string;
  /**
   * A route with an inner point (Sylt HOTEL - WHISKEY, see VfrPointData.via): an arrival has passed its entry point and
   * flies on to the inner one ...
   */
  toVia?: boolean;
  /** ... a departure has passed the inner point and flies on to its exit point. */
  viaPassed?: boolean;
  /** Reports made in this circuit. */
  reportedDownwind?: boolean;
  reportedFinal?: boolean;
  /** "Cleared touch and go" (or "cleared for the option"). */
  touchAndGoCleared?: boolean;
  /** "Extend downwind": no base turn until "turn base" (or Tower's "cleared to land" / "number 1"). */
  extend?: boolean;
  /** The crew asked for the base turn on the extended downwind. */
  baseAsked?: boolean;
  /** "Follow the A320": the base turn waits until that traffic has passed abeam. */
  follow?: string;
  /** "Make one orbit right" (or holding outside the zone): degrees still to turn and the direction. */
  orbit?: { left: number; dir: 1 | -1; hold?: boolean };
  /** Flying on straight: the point it steers to lies inside its turn circle (see steerTo). */
  straight?: boolean;
  /** Altitude limit given by Tower ("not above 2500 feet"), ft AMSL. */
  notAboveFt?: number;
  /** Along (m from the threshold) of the crosswind line and the base line of the current circuit. */
  crosswindAlong?: number;
  baseAlong?: number;
  /** Departures: the frequency change was asked for / approved. */
  leaveAsked?: boolean;
  leaveApproved?: boolean;
  /** Arrivals: the first call was made. */
  called?: boolean;
  /** Local flights: when the flight comes back (sim time) - set when it leaves the zone. */
  returnsAt?: number;
}

/** Distance of the downwind leg from the runway (m). */
export const DOWNWIND_M = 1500;
/** Base turn: the base leg lies this far before the threshold (m). */
export const BASE_M = 1500;
/** How far outside the downwind (or before the base) a joining flight may be and still count as on the leg. */
const JOIN_SIDE_M = 1200;
/** AGL the crew climbs to before the crosswind turn (ft). */
const CROSSWIND_AGL_FT = 500;
/** Turn rate in the circuit and en route (deg/s). */
const CIRCUIT_TURN_RATE = 6;
const ROUTE_TURN_RATE = 3;
/** Rate-one turn of an orbit (deg/s). */
const ORBIT_TURN_RATE = 3;
/** Cross-track steering: the distance over which a deviation is corrected (m). */
const STEER_M = 350;
/** Steepest intercept angle towards a leg (degrees). */
const MAX_INTERCEPT = 60;
/** Normal descent rate in the circuit (ft/min); on base up to the steeper one. */
const DESCENT_FPM = 500;
const BASE_DESCENT_FPM = 800;
/** Speed changes (kt per second). */
const SPEED_CHANGE_KT_S = 1.5;
/** An arrival appears this far outside its entry point (NM) and calls Tower after a few seconds. */
const SPAWN_BEYOND_NM = 5;
/** A departure asks for the frequency change this close to its exit point (NM). */
const LEAVE_CALL_NM = 0.6;
/** ... and leaves the scope this far beyond the exit point or the zone (NM). */
const GONE_BEYOND_NM = 1.5;
/** On the extended downwind: the crew asks for the base turn this far beyond the threshold (m) ... */
const EXTENDED_ASK_M = 2 * M_PER_NM;
/** ... and turns base on its own here (m). */
export const EXTENDED_MAX_M = 4 * M_PER_NM;
/**
 * The next landing crosses the threshold at least this long after a VFR flight (s): after a touch-and-go, and after a
 * full stop (it rolls on to its exit - at Stuttgart 25 about 1 km to E). The simulator's Tower sequences the circuit by
 * it, and the traffic generator lets an IFR arrival onto the final only behind it.
 */
const VFR_AHEAD_TOUCH_AND_GO_S = 60;
const VFR_AHEAD_FULL_STOP_S = 120;
/** ... after a stop-and-go (it stops on the runway and rolls again) and after a low approach (it does not land). */
const VFR_AHEAD_STOP_AND_GO_S = 100;
const VFR_AHEAD_LOW_APPROACH_S = 40;
/** Circuit training: shares of the circuits ending in a stop-and-go and in a low approach (the rest touch-and-goes). */
const STOP_AND_GO_SHARE = 0.1;
const LOW_APPROACH_SHARE = 0.1;
/** Stop-and-go: braking on the runway (m/s^2) and the time stopped before the take-off roll (s). */
const STOP_AND_GO_DECEL = 1.8;
const STOP_AND_GO_WAIT_S = 15;
/**
 * The simulator's Tower keeps a VFR flight on the downwind while it would land less than this after an IFR arrival (s:
 * the airliner's roll-out to its exit, the light aircraft's go-around check half a mile out, wake turbulence).
 */
const AI_GAP_AFTER_S = 110;
/** Seconds from crossing the threshold to the touchdown (light aircraft, about 350 m), for the traffic to follow. */
const FOLLOW_FLARE_S = 10;
/** What the turn onto base (slowing down) and onto final add to the time to the threshold (s). */
const BASE_TURN_S = 10;
const FINAL_TURN_S = 5;
/**
 * ... and while a departure lines up (or waits lined up) on the runway and it would land in less than this (s: the
 * rest of the line-up, the take-off roll, the light aircraft's go-around check half a mile out).
 */
const AI_LINEUP_GAP_S = 140;
/**
 * ... and while a departure has been ready at the holding point for longer than this (s) and it would land in less than
 * DEPARTURE_GAP_S (at the end of the extended downwind: an orbit) - between the IFR arrivals a busy circuit would
 * otherwise take every gap the departure needs to line up and take off.
 */
const DEPARTURE_PRIORITY_S = 90;
const DEPARTURE_GAP_S = 240;
/** VFR minima of a control zone (ground visibility m, ceiling ft above the aerodrome): ICAO (SERA.5005) and FAA Class D (3 SM, 1000 ft). */
const VMC_ICAO = { visibilityM: 5000, ceilingFt: 1500 };
const VMC_FAA = { visibilityM: 4800, ceilingFt: 1000 };
/** Special VFR minima: ICAO 1500 m (SERA.5010), FAA 1 SM; a ceiling of 600 ft for both. */
const SVFR_VISIBILITY_M = 1500;
const SVFR_VISIBILITY_FAA_M = 1600;
const SVFR_CEILING_FT = 600;
/** Default share of zone crossings in the VFR mix (see VfrData.mix). */
const TRANSIT_SHARE = 1;
/** A zone crossing enters and leaves at points at least this far apart in bearing from the aerodrome (degrees). */
const TRANSIT_MIN_TURN = 90;
/** Special VFR weather: this share of the VFR flights still come (no circuit training, no local flights, no crossings). */
const SVFR_RATE_FACTOR = 0.3;
/** Flights stay this far below the ceiling (ft): clear of cloud. */
const CLEAR_OF_CLOUD_FT = 200;
/** A zone crossing overhead the aerodrome flies at least this far above the circuit (ft). */
const TRANSIT_ABOVE_CIRCUIT_FT = 500;
/** Local flights come back after this many minutes. */
const LOCAL_RETURN_MIN = [20, 45] as const;
/** Circuit training flights fly this many circuits (the last a full stop). */
const CIRCUITS = [2, 4] as const;
/** VFR flights are generated between these local hours. */
const VFR_HOURS = [7, 20] as const;
/** Seed offset of the VFR traffic (its own random numbers: the IFR traffic stays the same with the option). */
const VFR_SEED = 0x5f3759df;

/** The aircraft types of the VFR flights (light single-engine aircraft) and how often they come. */
const VFR_TYPES: [string, number][] = [
  ['C172', 4],
  ['P28A', 2],
  ['DA40', 2],
  ['SR22', 1],
];

// ====================================================================== data helpers

export function vfrDataOf(sim: Simulation): VfrData | undefined {
  return sim.config.airport.vfr;
}

/** The VFR traffic is on (option) and the airport has VFR data. */
export function vfrEnabled(sim: Simulation): boolean {
  return !!sim.config.vfrTraffic && !!sim.config.airport.vfr;
}

/** VFR flying conditions in the control zone: VMC, special VFR only, or no VFR at all. */
export type VfrWeather = 'vmc' | 'svfr' | 'imc';

/**
 * The weather of the latest METAR against the VFR minima of a control zone - ICAO (SERA.5005, .5010): VFR needs a
 * ground visibility of 5 km and a ceiling of 1500 ft, special VFR 1500 m and 600 ft; FAA Class D (14 CFR 91.155,
 * 91.157): 3 SM and 1000 ft, special VFR 1 SM (and the same 600 ft here, to stay clear of cloud in the circuit).
 */
export function vfrWeather(sim: Simulation): VfrWeather {
  const m = sim.met.metar;
  const ceiling = ceilingOf(m) ?? Infinity;
  const vmc = sim.faa ? VMC_FAA : VMC_ICAO;
  if (m.visibilityM >= vmc.visibilityM && ceiling >= vmc.ceilingFt) return 'vmc';
  if (m.visibilityM >= (sim.faa ? SVFR_VISIBILITY_FAA_M : SVFR_VISIBILITY_M) && ceiling >= SVFR_CEILING_FT) return 'svfr';
  return 'imc';
}

/**
 * A special VFR flight in the control zone (other than `except`): cleared for special VFR and airborne in the zone (or
 * cleared in and on its way), or lined up or taking off with the clearance. Special VFR flights are separated from each
 * other - here, one at a time.
 */
export function svfrInZone(sim: Simulation, except?: Aircraft): Aircraft | undefined {
  const d = vfrDataOf(sim);
  if (!d) return undefined;
  return sim.aircraft.find((o) => {
    const v = o.vfr;
    if (o === except || !v?.svfrCleared || o.phase === 'gone') return false;
    if (o.onGround) return o.phase === 'lineup' || o.phase === 'takeoff' || o.takeoffCleared;
    if (v.stage === 'outbound') return !v.leaveApproved && length(o.pos) < d.zoneRadiusNm * M_PER_NM;
    if (v.stage === 'inbound') return !!v.entryCleared;
    return true;
  });
}

/**
 * A special VFR clearance given while another special VFR flight is in the zone: a warning and a penalty (special VFR
 * flights are separated from each other).
 */
function svfrClearanceGiven(sim: Simulation, ac: Aircraft): void {
  const other = svfrInZone(sim, ac);
  if (!other) return;
  sim.stats.svfrConflicts++;
  sim.updateScore();
  sim.system(`Special VFR: ${ac.callsign} cleared while ${other.callsign} is in the control zone under special VFR - special VFR flights are separated, one at a time.`, 'warning', ac.callsign);
}

/** Why a VFR departure cannot take off now (below the VFR minima without a special VFR clearance), if it cannot. */
export function vfrTakeoffUnable(sim: Simulation, ac: Aircraft): string | undefined {
  const w = vfrWeather(sim);
  if (!ac.vfr || w === 'vmc') return undefined;
  if (w === 'imc') return 'unable, the weather is below special VFR minima';
  if (!ac.vfr.svfrCleared) return 'unable, the weather is below VFR minima, request special VFR';
  return undefined;
}

/** A VFR departure was cleared for take-off: under special VFR the separation check (warning if another is in the zone). */
export function vfrTakeoffCleared(sim: Simulation, ac: Aircraft): void {
  if (ac.vfr?.svfrCleared && vfrWeather(sim) !== 'vmc') svfrClearanceGiven(sim, ac);
}

/** The simulator's Tower may line a VFR departure up: in VMC, or under special VFR with no other one in the zone (it gives the clearance then). */
export function aiVfrMayDepart(sim: Simulation, ac: Aircraft): boolean {
  const w = vfrWeather(sim);
  if (!ac.vfr || w === 'vmc') return true;
  if (w === 'imc' || svfrInZone(sim, ac)) return false;
  return true;
}

export function vfrPoint(sim: Simulation, name: string | undefined): VfrPointData | undefined {
  return name ? vfrDataOf(sim)?.points.find((p) => p.name === name.toUpperCase()) : undefined;
}

/** Local position of a reporting point. */
export function pointPos(sim: Simulation, p: VfrPointData): Vec2 {
  return sim.airport.proj.toLocal(p.pos);
}

/** Points usable with the runway in use for entering (`entry`) or leaving the zone. */
export function usablePoints(sim: Simulation, use: 'entry' | 'exit', runway = sim.runway): VfrPointData[] {
  return (vfrDataOf(sim)?.points ?? []).filter((p) => {
    const role = pointRole(p, runway);
    return role === 'both' || role === use;
  });
}

/** The inner point of the route that starts at `name` (Sylt: WHISKEY for HOTEL), if it has one. */
export function viaPoint(sim: Simulation, name: string | undefined): VfrPointData | undefined {
  return vfrPoint(sim, vfrPoint(sim, name)?.via);
}

/** "HOTEL" or, for a route with an inner point, "HOTEL, WHISKEY" (inbound) / "WHISKEY, HOTEL" (outbound). */
export function routeWords(sim: Simulation, name: string, outbound: boolean): string {
  const via = viaPoint(sim, name);
  if (!via) return pointWord(name);
  return outbound ? `${pointWord(via.name)}, ${pointWord(name)}` : `${pointWord(name)}, ${pointWord(via.name)}`;
}

export { pointWord };

/** FAA airports: VFR flights report a direction ("10 miles south") instead of a point. */
function faaDirection(name: string): string {
  return name.toLowerCase();
}

/** The standard circuit side of a runway end (and the other one). */
export function circuitSides(sim: Simulation, runway: string): ('left' | 'right')[] {
  return vfrDataOf(sim)?.circuits[runway] ?? ['left'];
}

/** GA parking positions for light aircraft (`use: 'ga'`, up to 15 m). */
export function gaPositions(sim: Simulation): Stand[] {
  return [...sim.airport.stands.values()].filter((s) => s.use === 'ga' && s.maxWingspanM <= 15);
}

/** A free GA position for a light aircraft (the first of its area, or any). */
export function freeGaPosition(sim: Simulation, ac: Aircraft | undefined, type: AircraftType, area?: string): Stand | undefined {
  const free = sim.freeStands(type.wingspanM, (s) => s.use === 'ga' && s.maxWingspanM <= 15 && (!area || s.area === area), ac);
  return free[0];
}

/** How the controller and the pilots name a stand: "apron GA2", "the FBO", or "stand 14". */
export function standPhrase(sim: Simulation, id: string | undefined): string {
  if (!id) return 'the stand';
  const s = sim.airport.stand(id);
  return s?.phrase ?? `stand ${id}`;
}

/** The area a stand belongs to ("GA2"), or its id: for lists and labels. */
export function standLabel(sim: Simulation, id: string | undefined): string {
  if (!id) return '';
  return sim.airport.stand(id)?.area ?? id;
}

/** Parking areas without numbered positions, by name (upper case): for the parser. */
export function parkingAreaNames(sim: Simulation): string[] {
  return [...new Set([...sim.airport.stands.values()].map((s) => s.area).filter((a): a is string => !!a))].map((a) => a.toUpperCase());
}

/**
 * A stand destination that names an area ("GA2", "FBO"): the aircraft's own position there if it has one, else a free
 * one (the first that is not occupied). Undefined if `id` is no area.
 */
export function resolveArea(sim: Simulation, ac: Aircraft, id: string): Stand | undefined {
  const all = [...sim.airport.stands.values()].filter((s) => s.area?.toUpperCase() === id.toUpperCase());
  if (!all.length) return undefined;
  const own = all.find((s) => s.id === ac.assignedStand || s.id === ac.stand);
  if (own && !sim.standOccupant(own.id, ac)) return own;
  return all.find((s) => !sim.standOccupant(s.id, ac) && s.maxWingspanM >= ac.type.wingspanM) ?? own ?? all[0];
}

export function isAreaName(sim: Simulation, id: string): boolean {
  return [...sim.airport.stands.values()].some((s) => s.area?.toUpperCase() === id.toUpperCase());
}

// ====================================================================== circuit geometry

interface Frame {
  end: RunwayEnd;
  /** Threshold, runway direction, unit normal towards the circuit side. */
  t: Vec2;
  u: Vec2;
  c: Vec2;
  /** Length from the threshold to the far end (m). */
  len: number;
}

function frameOf(sim: Simulation, v: VfrState): Frame {
  const end = sim.tower.endFor(v.runway);
  const u = headingVector(end.heading);
  const left = { x: -u.y, y: u.x };
  const c = v.side === 'left' ? left : scale(left, -1);
  const len = end.length - dot(sub(end.threshold, end.start), u);
  return { end, t: end.threshold, u, c, len };
}

/**
 * The standard traffic circuit of a runway end as the scope draws it: from the crosswind turn round the downwind and
 * the base leg to the final (corners in local metres).
 */
export function circuitOutline(sim: Simulation, runway: string): Vec2[] | undefined {
  if (!vfrDataOf(sim) || !sim.airport.runwayEnd(runway)) return undefined;
  const end = sim.tower.endFor(runway);
  const u = headingVector(end.heading);
  const left = { x: -u.y, y: u.x };
  const c = circuitSides(sim, runway)[0] === 'left' ? left : scale(left, -1);
  const f: Frame = { end, t: end.threshold, u, c, len: end.length - dot(sub(end.threshold, end.start), u) };
  const up = Math.min(f.len, 1800) + 250;
  return [at(f, up, 0), at(f, up, DOWNWIND_M), at(f, -BASE_M, DOWNWIND_M), at(f, -BASE_M, 0)];
}

/** Along (m past the threshold) and lateral (m towards the circuit side) of a position. */
/** Where a VFR flight is in its circuit: along from the threshold (negative before it) and out to the circuit side (m). */
export function circuitPosition(sim: Simulation, ac: Aircraft): { a: number; l: number } | undefined {
  return ac.vfr ? coords(frameOf(sim, ac.vfr), ac.pos) : undefined;
}

function coords(f: Frame, p: Vec2): { a: number; l: number } {
  const d = sub(p, f.t);
  return { a: dot(d, f.u), l: dot(d, f.c) };
}

function at(f: Frame, a: number, l: number): Vec2 {
  return add(f.t, add(scale(f.u, a), scale(f.c, l)));
}

/** The line a circuit leg flies along: a point on it and its direction. */
function legLine(f: Frame, v: VfrState, leg: CircuitLeg): { p: Vec2; d: Vec2 } {
  switch (leg) {
    case 'upwind':
    case 'final':
      return { p: f.t, d: f.u };
    case 'crosswind':
      return { p: at(f, v.crosswindAlong ?? f.len, 0), d: f.c };
    case 'downwind':
      return { p: at(f, 0, DOWNWIND_M), d: scale(f.u, -1) };
    case 'base':
      return { p: at(f, -(v.baseAlong ?? BASE_M), 0), d: scale(f.c, -1) };
  }
}

/** Heading that brings the aircraft onto a line and along it (cross-track steering). */
function steerToLine(ac: Aircraft, line: { p: Vec2; d: Vec2 }): number {
  const r = sub(ac.pos, line.p);
  // Positive: the aircraft is left of the line - it turns right onto it.
  const cross = line.d.x * r.y - line.d.y * r.x;
  const intercept = Math.max(-MAX_INTERCEPT, Math.min(MAX_INTERCEPT, (Math.atan(cross / STEER_M) * 180) / Math.PI));
  return normHeading(headingOf(line.d) + intercept);
}

function turnTowards(ac: Aircraft, desired: number, rate: number, dt: number): void {
  const d = headingDiff(ac.heading, desired);
  const step = rate * dt;
  ac.heading = normHeading(ac.heading + Math.max(-step, Math.min(step, d)));
}

/**
 * Turns towards a point - but flies on straight while the point lies well inside the turn circle on that side
 * (nearer its centre than STEER_INSIDE of the radius): turning at once would only circle round it for good (a point
 * abeam, closer than the turn diameter). Flying on, the point comes out of the circle; once it is STEER_RESUME of the
 * radius from the centre the crew turns, passing it at most (1 - STEER_INSIDE) turn radii away (inside the 400 m
 * of a reporting point). The two limits keep the crew from switching back and forth - which would circle the point
 * just as well.
 */
function steerTo(ac: Aircraft, v: VfrState, target: Vec2, rate: number, dt: number): void {
  const bearing = headingOf(sub(target, ac.pos));
  const turn = headingDiff(ac.heading, bearing);
  const r = turnRadius(ac, rate);
  const centre = add(ac.pos, scale(headingVector(normHeading(ac.heading + (turn >= 0 ? 90 : -90))), r));
  const inside = distance(centre, target) / r;
  v.straight = Math.abs(turn) > 5 && inside < (v.straight ? STEER_RESUME : STEER_INSIDE);
  if (!v.straight) turnTowards(ac, bearing, rate, dt);
}

/** steerTo: a point nearer the centre of the turn circle than this share of its radius cannot be turned onto... */
const STEER_INSIDE = 0.7;
/** ... and the crew turns again once it is this share of the radius from the centre. */
const STEER_RESUME = 0.85;

/** Turn radius at the present speed and turn rate (m). */
function turnRadius(ac: Aircraft, rate = CIRCUIT_TURN_RATE): number {
  return Math.max(150, ac.speed / ((rate * Math.PI) / 180));
}

function setSpeed(ac: Aircraft, kt: number, dt: number): void {
  const now = ac.speed / KT_TO_MS;
  const step = SPEED_CHANGE_KT_S * dt;
  ac.speed = (now + Math.max(-step, Math.min(step, kt - now))) * KT_TO_MS;
}

/** Climbs or descends towards `targetFt` (at most `descentFpm` down). */
function setAltitude(ac: Aircraft, targetFt: number, dt: number, descentFpm = DESCENT_FPM): void {
  const diff = targetFt - ac.altitudeFt;
  const fpm = diff > 0 ? Math.min(ac.type.climbFpm, (diff / Math.max(dt, 1e-3)) * 60) : Math.max(-descentFpm, (diff / Math.max(dt, 1e-3)) * 60);
  ac.verticalSpeedFpm = Math.abs(diff) < 1 ? 0 : fpm;
}

/**
 * The highest altitude clear of cloud (ft AMSL): 200 ft below the ceiling of the latest METAR (Infinity without one).
 * Under a low ceiling (special VFR) the flights stay below it, but at least 500 ft above the aerodrome.
 */
function cloudCapFt(sim: Simulation): number {
  const c = ceilingOf(sim.met.metar);
  return c === undefined ? Infinity : sim.airport.data.elevationFt + Math.max(500, c - CLEAR_OF_CLOUD_FT);
}

/** The circuit altitude: the airport's, lower under a low ceiling (clear of cloud). */
export function circuitAltitude(sim: Simulation): number {
  return Math.min(vfrDataOf(sim)!.circuitAltitudeFt, cloudCapFt(sim));
}

/** The altitude limit of a flight: the zone's (or Tower's "not above"), below the clouds. */
function altitudeLimit(sim: Simulation, v: VfrState): number {
  const d = vfrDataOf(sim)!;
  return Math.min(v.notAboveFt ?? d.maxAltitudeFt, d.maxAltitudeFt, cloudCapFt(sim));
}

/** The altitude the flight keeps in the zone (below the altitude limit): 500 ft below it, at least the circuit. */
function cruiseAltitude(sim: Simulation, v: VfrState): number {
  if (v.kind === 'transit') return transitAltitude(sim, v);
  return Math.max(circuitAltitude(sim), altitudeLimit(sim, v) - 500);
}

/**
 * A zone crossing goes overhead the aerodrome above the circuit: 500 ft below the altitude limit, at least 500 ft
 * above the circuit - never above the limit.
 */
export function transitAltitude(sim: Simulation, v: VfrState): number {
  const limit = altitudeLimit(sim, v);
  return Math.min(limit, Math.max(circuitAltitude(sim) + TRANSIT_ABOVE_CIRCUIT_FT, limit - 500));
}

/** On the glide path (3 degrees) at `toThreshold` metres before the threshold. */
function glideAltitude(f: Frame, toThreshold: number): number {
  return f.end.elevationFt + 50 + (Math.max(0, toThreshold) * Math.tan((3 * Math.PI) / 180)) / M_PER_FT;
}

// ====================================================================== flying

/** Flies a VFR flight in phase 'vfr' (called every step by the Tower code). */
export function updateVfrFlight(sim: Simulation, ac: Aircraft, dt: number): void {
  const v = ac.vfr;
  if (!v) return;
  // The runway changed: arrivals and circuits fly to the runway in use (the circuit of its end).
  if ((v.stage === 'circuit' || v.stage === 'joining' || v.stage === 'inbound') && v.kind !== 'transit' && !sim.isArrivalRunway(v.runway)) {
    const runway = sim.arrivalRunways[0] ?? sim.runway;
    v.runway = runway;
    v.side = circuitSides(sim, runway)[0];
    if (v.stage === 'circuit') {
      v.stage = 'joining';
      v.join = 'downwind';
    }
    v.touchAndGoCleared = false;
    ac.landingCleared = false;
  }
  // Holding outside the zone: the entry clearance ends it (heading for the point again).
  if (v.orbit?.hold && v.entryCleared) v.orbit = undefined;
  if (v.orbit) {
    flyOrbit(ac, v, dt);
  } else if (v.stage === 'outbound') flyOutbound(sim, ac, v, dt);
  else if (v.stage === 'inbound') flyInbound(sim, ac, v, dt);
  else if (v.stage === 'transit') flyTransit(sim, ac, v, dt);
  else if (v.stage === 'joining') flyJoin(sim, ac, v, dt);
  else if (v.stage === 'circuit') flyCircuit(sim, ac, v, dt);
  moveFree(ac, dt);
}

function flyOrbit(ac: Aircraft, v: VfrState, dt: number): void {
  const o = v.orbit!;
  const step = ORBIT_TURN_RATE * dt;
  ac.heading = normHeading(ac.heading + o.dir * step);
  ac.verticalSpeedFpm = 0;
  if (!o.hold) {
    o.left -= step;
    if (o.left <= 0) v.orbit = undefined;
  }
}

/**
 * To the exit point (over the inner point of its route first, if it has one), then out of the zone; the crew asks for
 * the frequency change at the point.
 */
function flyOutbound(sim: Simulation, ac: Aircraft, v: VfrState, dt: number): void {
  const d = vfrDataOf(sim)!;
  const point = vfrPoint(sim, v.point);
  const p = point ? pointPos(sim, point) : scale(headingVector(ac.heading), 50 * M_PER_NM);
  const agl = ac.altitudeFt - sim.airport.data.elevationFt;
  const toPoint = distance(ac.pos, p);
  const fromArp = length(ac.pos);
  const pointNm = length(p) / M_PER_NM;
  const via = v.viaPassed ? undefined : viaPoint(sim, v.point);
  // Climb straight ahead to 500 ft (and as far as the airport asks: climbOutNm), then direct to the inner point and the
  // exit point (beyond it: on the course from the airport).
  const climbOutNm = v.kind === 'transit' ? 0 : (d.climbOutNm?.[v.runway] ?? 0);
  if (v.kind === 'transit' || (agl > CROSSWIND_AGL_FT && fromArp > climbOutNm * M_PER_NM)) {
    if (via) {
      const q = pointPos(sim, via);
      steerTo(ac, v, q, ROUTE_TURN_RATE, dt);
      if (passed(ac, q)) {
        v.viaPassed = true;
        v.straight = false;
      }
    } else {
      const target = fromArp < length(p) ? headingOf(sub(p, ac.pos)) : headingOf(p);
      turnTowards(ac, target, ROUTE_TURN_RATE, dt);
    }
  }
  setSpeed(ac, Math.min(ac.type.cruiseKt ?? 110, ac.type.approachSpeedKt + 50), dt);
  setAltitude(ac, cruiseAltitude(sim, v), dt);
  const leaveNm = Math.min(pointNm, d.zoneRadiusNm);
  const user = sim.userTower && ac.frequency === sim.stationFor('tower');
  if (!v.leaveAsked && !via && (toPoint < LEAVE_CALL_NM * M_PER_NM || fromArp > leaveNm * M_PER_NM)) {
    v.leaveAsked = true;
    if (user) {
      const where = sim.faa ? `leaving the Class Delta to the ${faaDirection(v.point)}` : `${pointWord(v.point)}, leaving the control zone`;
      call(sim, ac, 'vfrLeave', `${sim.tel(ac)}, ${where}, request frequency change`);
    } else v.leaveApproved = true;
  }
  if (fromArp > (Math.max(pointNm, d.zoneRadiusNm) + GONE_BEYOND_NM) * M_PER_NM) leaveZone(sim, ac, v);
}

/** The flight leaves the scope; a local flight is planned to come back. */
function leaveZone(sim: Simulation, ac: Aircraft, v: VfrState): void {
  if (!v.leaveApproved && ac.frequency === sim.stationFor('tower') && sim.userTower) {
    sim.stats.handoffsMissed++;
    sim.updateScore();
    sim.system(`${ac.callsign} (VFR) left the control zone without a frequency change.`, 'warning', ac.callsign);
  }
  sim.frequency.release(ac.callsign);
  if (v.kind === 'local') sim.vfr?.planReturn(ac);
  ac.phase = 'gone';
}

/**
 * To the entry point (and on to the inner point of its route, if it has one); without an entry clearance the arrival
 * orbits outside the zone.
 */
function flyInbound(sim: Simulation, ac: Aircraft, v: VfrState, dt: number): void {
  const point = vfrPoint(sim, v.point);
  if (!point) {
    v.stage = 'joining';
    return;
  }
  const via = viaPoint(sim, v.point);
  if (v.toVia && via) {
    const q = pointPos(sim, via);
    setSpeed(ac, Math.min(ac.type.cruiseKt ?? 110, ac.type.approachSpeedKt + 45), dt);
    setAltitude(ac, cruiseAltitude(sim, v), dt);
    steerTo(ac, v, q, ROUTE_TURN_RATE, dt);
    if (passed(ac, q)) {
      v.stage = v.kind === 'transit' ? 'transit' : 'joining';
      v.straight = false;
      reportAt(sim, ac, v, via.name);
    }
    return;
  }
  const p = pointPos(sim, point);
  const toPoint = distance(ac.pos, p);
  setSpeed(ac, Math.min(ac.type.cruiseKt ?? 110, ac.type.approachSpeedKt + 45), dt);
  setAltitude(ac, cruiseAltitude(sim, v), dt);
  // The AI Tower clears the arrival in (FAA: there is no entry clearance - the instruction how to enter is given).
  if (!v.entryCleared && !(sim.userTower && ac.frequency === sim.stationFor('tower'))) aiClearEntry(sim, ac, v);
  if (!v.entryCleared && toPoint < 0.8 * M_PER_NM) {
    // Holding outside the zone (orbits right) until cleared in.
    v.orbit = { left: 360, dir: 1, hold: true };
    return;
  }
  steerTo(ac, v, p, ROUTE_TURN_RATE, dt);
  if (toPoint < 400) {
    if (via) {
      v.toVia = true;
      v.straight = false;
    } else v.stage = v.kind === 'transit' ? 'transit' : 'joining';
    reportAt(sim, ac, v, point.name);
  }
}

/**
 * A zone crossing from its entry point overhead the aerodrome (above the circuit); there it reports if asked and flies
 * on outbound to its exit point (over the inner point of that route first, if it has one).
 */
function flyTransit(sim: Simulation, ac: Aircraft, v: VfrState, dt: number): void {
  const overhead = { x: 0, y: 0 };
  setSpeed(ac, Math.min(ac.type.cruiseKt ?? 110, ac.type.approachSpeedKt + 45), dt);
  setAltitude(ac, transitAltitude(sim, v), dt);
  steerTo(ac, v, overhead, ROUTE_TURN_RATE, dt);
  if (!passed(ac, overhead)) return;
  v.overhead = true;
  v.straight = false;
  if (v.report === 'overhead' && sim.userTower && ac.frequency === sim.stationFor('tower')) {
    v.report = undefined;
    inform(sim, ac, `${sim.tel(ac)}, overhead`);
  }
  v.stage = 'outbound';
  v.point = v.exit ?? v.point;
  v.viaPassed = false;
}

/** A reporting point counts as passed within 400 m, or once it lies behind the aircraft within a mile (missed a little to the side). */
function passed(ac: Aircraft, q: Vec2): boolean {
  const d = distance(ac.pos, q);
  return d < 400 || (d < M_PER_NM && dot(sub(q, ac.pos), headingVector(ac.heading)) < 0);
}

/** At a reporting point: the report Tower asked for ("report WHISKEY"; the entry point unless another was named). */
function reportAt(sim: Simulation, ac: Aircraft, v: VfrState, name: string): void {
  if (v.report !== 'point' || !(sim.userTower && ac.frequency === sim.stationFor('tower'))) return;
  const want = v.reportPoint ?? v.point;
  // At the entry point a report of the inner point waits; at the inner point any open report is made.
  if (want !== name && name === v.point && viaPoint(sim, v.point)?.name === want) return;
  v.report = undefined;
  v.reportPoint = undefined;
  call(sim, ac, 'vfrReport', `${sim.tel(ac)}, ${pointWord(name)}`);
}

/** The point the arrival flies to before it turns onto its joining leg. */
function joinTarget(f: Frame, join: VfrJoin): Vec2 {
  if (join === 'base') return at(f, -BASE_M, DOWNWIND_M + 700);
  if (join === 'final') return at(f, -2.5 * M_PER_NM, 0);
  // Downwind: a 45-degree entry to the middle of the downwind.
  return at(f, f.len / 2 + 900, DOWNWIND_M + 900);
}

function flyJoin(sim: Simulation, ac: Aircraft, v: VfrState, dt: number): void {
  const f = frameOf(sim, v);
  const join = v.join ?? 'downwind';
  const target = joinTarget(f, join);
  const toTarget = distance(ac.pos, target);
  setSpeed(ac, ac.type.approachSpeedKt + 30, dt);
  setAltitude(ac, join === 'final' ? Math.min(cruiseAltitude(sim, v), circuitAltitude(sim)) : circuitAltitude(sim), dt);
  steerTo(ac, v, target, ROUTE_TURN_RATE, dt);
  // Close to the joining point: onto the leg (also when passing it a little to the side, but not from
  // kilometres away - a flight far out to the side flies to the joining point first).
  const c = coords(f, ac.pos);
  const reached =
    toTarget < 500 ||
    (join === 'downwind' && c.l > DOWNWIND_M * 0.6 && c.l < DOWNWIND_M + JOIN_SIDE_M && c.a < f.len / 2 + 400 && c.a > -BASE_M) ||
    (join === 'base' && c.a < -BASE_M + 300 && c.a > -BASE_M - JOIN_SIDE_M && c.l > 0 && c.l < DOWNWIND_M + JOIN_SIDE_M) ||
    (join === 'final' && Math.abs(c.l) < 600 && c.a < -M_PER_NM && c.a > -3.5 * M_PER_NM);
  if (!reached) return;
  v.stage = 'circuit';
  v.leg = join;
  v.baseAlong = BASE_M;
}

/** The traffic circuit: upwind, crosswind, downwind, base, final. */
function flyCircuit(sim: Simulation, ac: Aircraft, v: VfrState, dt: number): void {
  const f = frameOf(sim, v);
  const c = coords(f, ac.pos);
  const r = turnRadius(ac);
  const agl = ac.altitudeFt - f.end.elevationFt;
  const vapp = ac.type.approachSpeedKt;
  const user = sim.userTower && ac.frequency === sim.stationFor('tower');
  const leg = (v.leg ??= 'downwind');
  switch (leg) {
    case 'upwind':
      setSpeed(ac, vapp + 10, dt);
      setAltitude(ac, circuitAltitude(sim), dt);
      if (agl >= CROSSWIND_AGL_FT && c.a >= Math.min(f.len, 1800)) {
        v.leg = 'crosswind';
        v.crosswindAlong = c.a + r;
      }
      break;
    case 'crosswind':
      setSpeed(ac, vapp + 15, dt);
      setAltitude(ac, circuitAltitude(sim), dt);
      if (c.l >= DOWNWIND_M - r) {
        v.leg = 'downwind';
        v.reportedDownwind = v.reportedFinal = false;
      }
      break;
    case 'downwind': {
      setSpeed(ac, vapp + 25, dt);
      // Level at circuit altitude; abeam the threshold the descent begins.
      setAltitude(ac, c.a < 0 ? circuitAltitude(sim) - 300 : circuitAltitude(sim), dt);
      // The downwind report (ICAO: "downwind"; FAA: "midfield downwind").
      if (!v.reportedDownwind && c.a < f.len / 2 && c.l > DOWNWIND_M * 0.6) {
        v.reportedDownwind = true;
        if (user) downwindCall(sim, ac, v);
      }
      if (!user) aiSequence(sim, ac, v, c.a);
      if (v.orbit) return;
      if (c.a <= -(BASE_M) + r && mayTurnBase(sim, ac, v, c.a)) {
        v.leg = 'base';
        v.baseAlong = Math.max(BASE_M, -c.a + r);
        v.extend = false;
        v.baseAsked = false;
        // Its "request base" (extended downwind) is no longer open once it turns by itself.
        if (ac.request === 'vfrJoin') ac.request = null;
      }
      // Extended far out: the crew asks for the base turn, and turns on its own at last.
      if (user && v.extend && c.a < -EXTENDED_ASK_M && !v.baseAsked) {
        v.baseAsked = true;
        call(sim, ac, 'vfrJoin', `${sim.tel(ac)}, extended downwind runway ${v.runway}, request base`);
      }
      break;
    }
    case 'base': {
      setSpeed(ac, vapp + 10, dt);
      const toThreshold = v.baseAlong ?? BASE_M;
      setAltitude(ac, glideAltitude(f, toThreshold) + 100, dt, BASE_DESCENT_FPM);
      if (c.l <= r) v.leg = 'final';
      break;
    }
    case 'final':
      setSpeed(ac, vapp, dt);
      setAltitude(ac, glideAltitude(f, -c.a), dt, BASE_DESCENT_FPM);
      if (!v.reportedFinal) {
        v.reportedFinal = true;
        if (user) finalCall(sim, ac, v);
      }
      if ((Math.abs(c.l) < 20 && Math.abs(headingDiff(ac.heading, f.end.heading)) < 6) || c.a > -700) {
        toFinalApproach(ac, v, f);
        return;
      }
      break;
  }
  const line = legLine(f, v, v.leg!);
  turnTowards(ac, steerToLine(ac, line), CIRCUIT_TURN_RATE, dt);
}

/** May the flight turn base now (not extending, the traffic to follow has passed, a straight-in arrival not close)? */
function mayTurnBase(sim: Simulation, ac: Aircraft, v: VfrState, along: number): boolean {
  if (along < -EXTENDED_MAX_M) return true;
  if (v.extend) return false;
  if (v.follow) {
    const o = sim.find(v.follow);
    if (o && o.phase !== 'gone' && !followSpaced(sim, ac, v, o, along)) return false;
    v.follow = undefined;
  }
  return true;
}

/**
 * Traffic to follow: the crew turns base once it has passed abeam (closer to the threshold than we are) and far
 * enough ahead that it will be off the runway when we land - as far as the simulator's Tower spaces the circuit
 * (60 s behind a touch-and-go, 120 s behind a full stop, 110 s behind an IFR arrival, counted from its threshold).
 */
function followSpaced(sim: Simulation, ac: Aircraft, v: VfrState, o: Aircraft, along: number): boolean {
  const oc = coords(frameOf(sim, v), o.pos);
  let eta: number | undefined;
  if (o.onGround) {
    // Rolling out (or the touch-and-go roll): it crossed the threshold some seconds before touching down.
    if (o.touchdownAt === undefined || (o.phase !== 'landing' && o.phase !== 'takeoff')) return true;
    eta = o.touchdownAt - sim.time - FOLLOW_FLARE_S;
  } else {
    if (oc.a < along - 300 || (o.phase === 'vfr' && o.vfr?.leg === 'downwind' && oc.a < along + 300)) return false;
    if (o.vfr && o.phase === 'vfr') eta = o.vfr.stage === 'circuit' ? circuitTime(o, o.vfr, coords(frameOf(sim, o.vfr), o.pos)) : undefined;
    else if (o.phase === 'approach') eta = oc.a > 0 ? -oc.a / Math.max(20, o.speed) : sim.tower.timeToThreshold(o);
  }
  if (eta === undefined) return true;
  const own = circuitTime(ac, v, { a: along, l: DOWNWIND_M });
  return own === undefined || own >= eta + (o.vfr ? vfrRunwayTimeS(o.vfr) : AI_GAP_AFTER_S);
}

/** From the circuit onto the final approach (phase 'approach': the Tower code flies the last mile). */
function toFinalApproach(ac: Aircraft, v: VfrState, f: Frame): void {
  const c = coords(f, ac.pos);
  ac.pos = at(f, Math.min(c.a, -650), 0);
  ac.heading = f.end.heading;
  ac.runway = v.runway;
  ac.phase = 'approach';
  ac.towerContact = true;
  ac.shortFinalCall = true;
  ac.weatherChecked = ac.weatherChecked ?? false;
  // Its final report was the request for the landing clearance: no "one mile final" call again.
  ac.landingAsked = true;
  v.leg = 'final';
}

// ====================================================================== take-off, touch-and-go, go-around

/** Lift-off of a VFR flight (take-off or touch-and-go): into the circuit, or out to the exit point. */
export function vfrAirborne(sim: Simulation, ac: Aircraft): void {
  const v = ac.vfr!;
  ac.phase = 'vfr';
  ac.verticalSpeedFpm = ac.type.climbFpm;
  ac.path = null;
  ac.landingCleared = false;
  ac.lineUpCleared = ac.takeoffCleared = false;
  ac.landingAsked = ac.towerContact = ac.shortFinalCall = false;
  ac.approachProfile = undefined;
  v.touchAndGoCleared = false;
  v.reportedDownwind = v.reportedFinal = false;
  v.follow = undefined;
  if (v.kind === 'circuits') {
    v.stage = 'circuit';
    v.leg = 'upwind';
    v.runway = ac.runway ?? sim.runway;
    v.intention = v.circuitsLeft > 1 ? circuitOption(sim, ac, v) : 'fullStop';
  } else {
    v.stage = 'outbound';
  }
}

/** Touchdown of a VFR flight: a touch-and-go when cleared for one (returns true), else the normal landing. */
export function vfrTouchdown(sim: Simulation, ac: Aircraft, end: RunwayEnd): boolean {
  const v = ac.vfr;
  if (!v) return false;
  const cleared = sim.userTower ? v.touchAndGoCleared : v.intention !== 'fullStop';
  if (!cleared || (v.intention !== 'touchAndGo' && v.intention !== 'stopAndGo')) {
    // A full stop: the flight ends here and taxis to a GA position (no longer to the holding point it once taxied to
    // for its circuits - a way out of a conflict on the ground leads to the apron).
    ac.category = 'arrival';
    ac.routeDestination = undefined;
    ac.assignedStand ??= freeGaPosition(sim, ac, ac.type)?.id;
    v.stage = 'ground';
    return false;
  }
  v.circuitsLeft = Math.max(1, v.circuitsLeft - 1);
  v.kind = 'circuits';
  ac.onGround = true;
  ac.altitudeFt = end.elevationFt;
  ac.verticalSpeedFpm = 0;
  ac.phase = 'takeoff';
  // Stop-and-go: brakes to a stop first (see vfrStopAndGo); a touch-and-go reconfigures and applies power - the take-off
  // roll goes on from a little below the touchdown speed.
  if (v.intention === 'stopAndGo') v.stopAndGo = {};
  else ac.speed = Math.min(ac.speed, (ac.type.vrKt - 15) * KT_TO_MS);
  ac.path = new Path([ac.pos, add(ac.pos, scale(headingVector(end.heading), 5000))]);
  ac.s = 0;
  ac.stops = [];
  ac.heading = end.heading;
  ac.runway = end.name;
  sim.stats.touchAndGos += sim.isOnMyFrequency(ac) ? 1 : 0;
  sim.updateScore();
  return true;
}

/**
 * Over the threshold of a low approach (cleared for it - the simulator's Tower clears what the crew asks for): the
 * flight climbs away into the circuit without touching down. Returns true if it did.
 */
export function vfrLowApproach(sim: Simulation, ac: Aircraft): boolean {
  const v = ac.vfr;
  if (!v || v.intention !== 'lowApproach' || !(sim.userTower ? v.touchAndGoCleared : true)) return false;
  v.circuitsLeft = Math.max(1, v.circuitsLeft - 1);
  v.kind = 'circuits';
  sim.stats.touchAndGos += sim.isOnMyFrequency(ac) ? 1 : 0;
  sim.updateScore();
  vfrAirborne(sim, ac);
  return true;
}

/**
 * The stop-and-go on the runway (phase 'takeoff', called by the take-off roll): brakes to a stop, waits, then the roll
 * goes on. Returns true while it brakes or stands.
 */
export function vfrStopAndGo(sim: Simulation, ac: Aircraft, dt: number): boolean {
  const s = ac.vfr?.stopAndGo;
  if (!s) return false;
  if (s.until === undefined) {
    ac.speed = Math.max(0, ac.speed - STOP_AND_GO_DECEL * dt);
    ac.s += ac.speed * dt;
    if (ac.path) ac.pos = ac.path.pointAt(ac.s);
    if (ac.speed <= 0) s.until = sim.time + STOP_AND_GO_WAIT_S;
    return true;
  }
  ac.speed = 0;
  if (sim.time < s.until) return true;
  ac.vfr!.stopAndGo = undefined;
  return false;
}

/**
 * What a circuit training crew does at the end of a circuit that is not its last: a touch-and-go, now and then (crews
 * of the generated traffic) a stop-and-go or a low approach.
 */
function circuitOption(sim: Simulation, ac: Aircraft, v: VfrState): VfrIntention {
  if (!v.practice) return 'touchAndGo';
  const x = sim.variation(`${ac.callsign}:option:${v.circuitsLeft}`);
  return x < STOP_AND_GO_SHARE ? 'stopAndGo' : x < STOP_AND_GO_SHARE + LOW_APPROACH_SHARE ? 'lowApproach' : 'touchAndGo';
}

/** The intention as the crew says it: "touch and go", "stop and go", "low approach", "full stop". */
export function intentionWords(i: VfrIntention): string {
  return i === 'touchAndGo' ? 'touch and go' : i === 'stopAndGo' ? 'stop and go' : i === 'lowApproach' ? 'low approach' : 'full stop';
}

/** A VFR flight goes around: back into the circuit (upwind), it stays with Tower. */
export function vfrGoAround(sim: Simulation, ac: Aircraft, text?: string): void {
  const v = ac.vfr!;
  ac.phase = 'vfr';
  ac.verticalSpeedFpm = ac.type.climbFpm;
  ac.landingCleared = false;
  ac.landingAsked = ac.towerContact = ac.shortFinalCall = false;
  ac.requestedExit = ac.vacateHoldShort = undefined;
  ac.approachProfile = undefined;
  v.stage = 'circuit';
  v.leg = 'upwind';
  v.touchAndGoCleared = false;
  v.reportedDownwind = v.reportedFinal = false;
  v.extend = false;
  v.follow = undefined;
  if (ac.request === 'landing') ac.request = null;
  if (text && sim.isOnMyFrequency(ac)) inform(sim, ac, text);
}

// ====================================================================== AI Tower

/**
 * The simulator's Tower clears an arrival (or a zone crossing) in: via its point, the standard circuit, downwind. Below
 * the VFR minima only with special VFR, one flight at a time: while another special VFR flight is in the zone it waits.
 */
function aiClearEntry(sim: Simulation, ac: Aircraft, v: VfrState): void {
  if (vfrWeather(sim) !== 'vmc') {
    if (svfrInZone(sim, ac)) return;
    v.svfrCleared = true;
  }
  v.entryCleared = true;
  v.join = 'downwind';
  v.side = circuitSides(sim, v.runway)[0];
}

/**
 * Would a VFR flight on the downwind land too close to other traffic if it turned base at the normal point (abeam the
 * threshold or beyond: now)? Too close: less than AI_GAP_AFTER_S after an IFR arrival, less than its runway time before one (or before a VFR
 * flight on base or final behind it), less than the runway time of a VFR flight landing ahead, or within
 * AI_LINEUP_GAP_S while a departure lines up, or within DEPARTURE_GAP_S while one has been ready at the holding point
 * for DEPARTURE_PRIORITY_S. The simulator's Tower extends the downwind then (the scripted controller
 * of the soak test asks it too).
 */
export function circuitConflict(sim: Simulation, ac: Aircraft): boolean {
  const v = ac.vfr;
  if (!v || ac.phase !== 'vfr' || v.stage !== 'circuit' || v.leg !== 'downwind') return false;
  const f = frameOf(sim, v);
  const c = coords(f, ac.pos);
  // Time from here to the threshold: the rest of the downwind, the base leg and the final.
  const tVfr = circuitTime(ac, v, c) ?? 0;
  const before = vfrRunwayTimeS(v);
  return sim.aircraft.some((o) => {
    if (o === ac) return false;
    // A departure ready at the holding point of this runway for a while (and not waiting for its slot): room for it.
    if (o.phase === 'holding' && o.category === 'departure' && o.frequency === sim.stationFor('tower') && sim.time - (o.holdingSince ?? sim.time) > DEPARTURE_PRIORITY_S) {
      return (o.ctot === undefined || sim.time + 60 >= o.ctot - CTOT_EARLY_S) && sim.tower.departureEnd(o).runway === f.end.runway && tVfr < DEPARTURE_GAP_S;
    }
    if (o.vfr) {
      if (o.vfr.runway !== v.runway) return false;
      const t = o.phase === 'landing' ? 0 : etaToLand(sim, o);
      if (t === undefined) return false;
      // A VFR flight landing ahead (in the circuit, on final or still rolling out): far enough behind it ...
      if (t <= tVfr) return tVfr - t < vfrRunwayTimeS(o.vfr);
      // ... and not in front of one already on base or final.
      return (o.phase === 'approach' || o.vfr.leg === 'base' || o.vfr.leg === 'final') && t - tVfr < before;
    }
    // A departure lined up (or lining up) on this runway and not rolling yet: extend until it rolls.
    if (o.phase === 'lineup') return sim.tower.departureEnd(o).runway === f.end.runway && tVfr < AI_LINEUP_GAP_S;
    if (o.phase !== 'approach' || o.runway !== f.end.name) return false;
    const t = sim.tower.timeToThreshold(o);
    return t > tVfr - AI_GAP_AFTER_S && t < tVfr + before;
  });
}

/**
 * The simulator's Tower fits a VFR flight on the downwind between the other traffic: it extends the downwind while
 * the flight would land too close to it (circuitConflict).
 */
function aiSequence(sim: Simulation, ac: Aircraft, v: VfrState, along: number): void {
  if (along > 0) return;
  const conflict = circuitConflict(sim, ac);
  v.extend = conflict;
  // At the end of the extended downwind and still no gap: one orbit (away from the runway), then look again - rather
  // than turn in on a long final in front of an airliner.
  if (conflict && along < -EXTENDED_MAX_M + 200) {
    const f = frameOf(sim, v);
    const back = scale(f.u, -1);
    v.orbit = { left: 360, dir: dot({ x: back.y, y: -back.x }, f.c) > 0 ? 1 : -1 };
  }
}

// ====================================================================== estimates

/** Seconds until a VFR flight in the circuit (downwind unless extended, base, final) crosses the threshold. */
export function vfrLandingEta(sim: Simulation, ac: Aircraft): number | undefined {
  const v = ac.vfr;
  if (!v || ac.phase !== 'vfr' || v.stage !== 'circuit' || v.orbit || (v.leg === 'downwind' && v.extend)) return undefined;
  return circuitTime(ac, v, coords(frameOf(sim, v), ac.pos));
}

/** How long after a VFR flight crosses the threshold the next landing may cross it (s). */
export function vfrRunwayTimeS(v: VfrState): number {
  switch (v.intention) {
    case 'touchAndGo':
      return VFR_AHEAD_TOUCH_AND_GO_S;
    case 'stopAndGo':
      return VFR_AHEAD_STOP_AND_GO_S;
    case 'lowApproach':
      return VFR_AHEAD_LOW_APPROACH_S;
    default:
      return VFR_AHEAD_FULL_STOP_S;
  }
}

/**
 * Seconds from a point of the circuit to the threshold, at the speeds of the legs (downwind, base, final), plus what
 * the turns onto base (slowing down) and final take.
 */
function circuitTime(ac: Aircraft, v: VfrState, c: { a: number; l: number }): number | undefined {
  const speed = (plusKt: number) => (ac.type.approachSpeedKt + plusKt) * KT_TO_MS;
  if (v.leg === 'final') return Math.max(0, -c.a) / speed(0);
  if (v.leg === 'base') return Math.max(0, c.l) / speed(10) + (v.baseAlong ?? BASE_M) / speed(0) + FINAL_TURN_S;
  if (v.leg !== 'downwind') return undefined;
  // (Beyond the base turn, extended: the base turn is here and the final as long.)
  const turn = Math.max(BASE_M, -c.a);
  return (c.a + turn) / speed(25) + DOWNWIND_M / speed(10) + turn / speed(0) + BASE_TURN_S + FINAL_TURN_S;
}

// ====================================================================== pilot calls

/** The type as the crew names it on its first call ("Cessna 172"). */
function typeWords(ac: Aircraft): string {
  return ac.type.radioName ?? ac.type.icao;
}

function pointNmText(sim: Simulation, ac: Aircraft, v: VfrState): string {
  const point = vfrPoint(sim, v.point);
  if (!point) return '';
  const d = distance(ac.pos, pointPos(sim, point)) / M_PER_NM;
  if (sim.faa) return `${Math.max(1, Math.round(length(ac.pos) / M_PER_NM))} miles ${faaDirection(v.point)}`;
  const min = Math.max(1, Math.round((d * M_PER_NM) / Math.max(30, ac.speed) / 60));
  return `${min} minute${min === 1 ? '' : 's'} before ${pointWord(v.point)}`;
}

function altitudeWords(ft: number): string {
  return `${Math.round(ft / 100) * 100} feet`;
}

/** The first call of a VFR arrival (and of a local flight coming back, and of a zone crossing). */
function entryCall(sim: Simulation, ac: Aircraft, v: VfrState): void {
  const station = sim.stationName(ac.frequency);
  const info = `information ${sim.atisLetterOf(ac)}`;
  const alt = altitudeWords(ac.altitudeFt);
  if (v.kind === 'transit') {
    const exit = v.exit ?? v.point;
    // FAA: a transition through the Class D (by direction); ICAO: crossing from one reporting point to another.
    if (sim.faa) call(sim, ac, 'vfrEntry', `${station}, ${sim.tel(ac)}, ${typeWords(ac)}, ${pointNmText(sim, ac, v)}, ${alt}, with ${info}, request transition to the ${faaDirection(exit)}`);
    else {
      const from = v.airfield ? destinationName(v.airfield) : undefined;
      const to = ac.flightPlan.destination !== sim.config.airport.icao ? destinationName(ac.flightPlan.destination) : undefined;
      call(sim, ac, 'vfrEntry', `${station}, ${sim.tel(ac)}, ${typeWords(ac)}, VFR${from ? ` from ${from}` : ''}${to ? ` to ${to}` : ''}, ${pointNmText(sim, ac, v)}, ${alt}, ${info}, request to cross control zone from ${pointWord(v.point)} to ${pointWord(exit)}`);
    }
    return;
  }
  // Below the VFR minima the crew asks for special VFR.
  v.svfr = vfrWeather(sim) !== 'vmc';
  if (sim.faa) {
    // FAA: who, where, altitude, ATIS, intention.
    const what = v.kind === 'local' ? 'returning, full stop' : v.intention !== 'fullStop' ? `for ${intentionWords(v.intention)}` : 'landing';
    call(sim, ac, 'vfrEntry', `${station}, ${sim.tel(ac)}, ${typeWords(ac)}, ${pointNmText(sim, ac, v)}, ${alt}, with ${info}, ${v.svfr ? 'request special VFR, ' : ''}${what}`);
    return;
  }
  const from = v.kind === 'local' ? 'returning from local flight' : `VFR from ${v.airfield ? destinationName(v.airfield) : 'the west'}`;
  call(sim, ac, 'vfrEntry', `${station}, ${sim.tel(ac)}, ${typeWords(ac)}, ${from}, ${pointNmText(sim, ac, v)}, ${alt}, ${info}, request ${v.svfr ? 'special VFR ' : ''}to enter control zone for landing`);
}

function downwindCall(sim: Simulation, ac: Aircraft, v: VfrState): void {
  const what = intentionWords(v.intention);
  const tel = sim.tel(ac);
  if (v.report === 'downwind') v.report = undefined;
  const text = sim.faa ? `${tel}, midfield ${v.side} downwind runway ${v.runway}, ${what}` : `${tel}, downwind runway ${v.runway}, for ${v.intention === 'fullStop' ? 'full stop landing' : what}`;
  // Already cleared (e.g. "cleared to land" on the base before): the report needs no answer.
  if (ac.landingCleared || v.touchAndGoCleared) inform(sim, ac, text);
  else call(sim, ac, 'vfrReport', text);
}

function finalCall(sim: Simulation, ac: Aircraft, v: VfrState): void {
  if (ac.landingCleared || v.touchAndGoCleared) return;
  if (v.report === 'final') v.report = undefined;
  const what = v.intention !== 'fullStop' ? `, ${intentionWords(v.intention)}` : sim.faa ? ', full stop' : '';
  call(sim, ac, 'landing', `${sim.tel(ac)}, final runway ${v.runway}${what}`);
}

/**
 * Calls of a VFR flight on your Tower frequency (pilot.ts asks first). Returns true if it made one.
 */
export function vfrTowerCall(sim: Simulation, ac: Aircraft): boolean {
  const v = ac.vfr;
  if (!v || ac.phase !== 'vfr') return false;
  if (v.stage === 'inbound' && !v.called && sim.time - ac.spawnedAt > 4) {
    v.called = true;
    entryCall(sim, ac, v);
    return true;
  }
  return false;
}

/** The first call of a VFR departure on the ground (Ground, or Tower where Tower works the ground too). */
export function vfrTaxiCall(sim: Simulation, ac: Aircraft, stationName: string, tel: string): void {
  const v = ac.vfr!;
  const where = standPhrase(sim, ac.stand);
  const at = sim.faa ? `at ${where}` : where;
  const info = sim.faa ? `with information ${sim.atisLetterOf(ac)}` : `information ${sim.atisLetterOf(ac)}`;
  // Below the VFR minima the crew asks for special VFR.
  v.svfr = vfrWeather(sim) !== 'vmc';
  const sv = v.svfr ? 'special VFR' : 'VFR';
  let what: string;
  if (v.kind === 'circuits') what = sim.faa ? 'request taxi for closed traffic' : 'request taxi for circuits';
  else if (v.kind === 'local') what = sim.faa ? `local flight, departure to the ${faaDirection(v.point)}, request taxi` : `${sv} local flight via ${routeWords(sim, v.point, true)}, request taxi`;
  else what = sim.faa ? `${sv} to ${destinationName(v.airfield ?? '')}, departure to the ${faaDirection(v.point)}, request taxi` : `${sv} to ${destinationName(v.airfield ?? '')} via ${routeWords(sim, v.point, true)}, request taxi`;
  if (v.svfr && (v.kind === 'circuits' || (sim.faa && v.kind === 'local'))) what += ', special VFR';
  call(sim, ac, 'taxi', `${stationName}, ${tel}, ${typeWords(ac)}, ${at}, ${info}, ${what}`);
}

/** What a VFR departure adds to its "ready for departure" call ("for circuits"). */
export function vfrDepartureWords(sim: Simulation, ac: Aircraft): string {
  const v = ac.vfr;
  if (!v) return '';
  // Below the VFR minima, without the clearance yet: the request for it.
  const sv = vfrWeather(sim) !== 'vmc' && !v.svfrCleared ? ', request special VFR' : '';
  if (v.kind === 'circuits') return `${sim.faa ? ', closed traffic' : ', for circuits'}${sv}`;
  return `${sim.faa ? `, departure to the ${faaDirection(v.point)}` : `, via ${routeWords(sim, v.point, true)}`}${sv}`;
}

/**
 * Why the crew cannot accept a clearance into the zone (entry, crossing, joining) - below the VFR minima without
 * "special VFR" (`svfr`: said in this transmission; or approved before), below the special VFR minima at all.
 */
function svfrUnable(sim: Simulation, ac: Aircraft, svfr: boolean): string | undefined {
  const w = vfrWeather(sim);
  if (w === 'vmc') return undefined;
  if (w === 'imc') return 'unable, the weather is below special VFR minima, we will hold outside';
  if (!svfr && !ac.vfr?.svfrCleared) return 'unable, the weather is below VFR minima, request special VFR';
  return undefined;
}

/** A clearance into the zone with "special VFR" (or after one): sets it, checks the separation; the read-back words. */
function svfrGranted(sim: Simulation, ac: Aircraft, svfr: boolean): string {
  const v = ac.vfr!;
  if (!svfr && !v.svfrCleared) return '';
  if (vfrWeather(sim) !== 'vmc') svfrClearanceGiven(sim, ac);
  v.svfrCleared = true;
  return svfr ? ', special VFR' : '';
}

/**
 * The outer point of a route the controller named: one point, or a point and the inner point of its route in either
 * order ("via HOTEL, WHISKEY"). A string: why the crew cannot take it. Undefined: no point named.
 */
function routeOf(sim: Simulation, a: string | undefined, b: string | undefined): VfrPointData | string | undefined {
  if (!a) return undefined;
  const p = vfrPoint(sim, a);
  if (!p) return `unable, we don't know reporting point ${a}`;
  if (!b) return p;
  const q = vfrPoint(sim, b);
  if (!q) return `unable, we don't know reporting point ${b}`;
  if (p.via === q.name) return p;
  if (q.via === p.name) return q;
  return `unable, ${pointWord(p.name)} and ${pointWord(q.name)} are not one route`;
}

/** Reminders of the VFR requests (pilot.ts). */
export function vfrReminder(sim: Simulation, ac: Aircraft): string | undefined {
  const v = ac.vfr;
  if (!v) return undefined;
  const tel = sim.tel(ac);
  switch (ac.request) {
    case 'vfrEntry':
      if (v.kind === 'transit') return `${sim.stationName(ac.frequency)}, ${tel}, ${pointNmText(sim, ac, v) || 'outside the control zone'}, ${sim.faa ? 'request transition' : 'request to cross control zone'}`;
      return `${sim.stationName(ac.frequency)}, ${tel}, ${pointNmText(sim, ac, v) || 'outside the control zone'}, request ${v.svfr && !v.svfrCleared ? 'special VFR ' : ''}to enter${sim.faa ? '' : ' control zone'}`;
    case 'vfrLeave':
      return `${tel}, request frequency change`;
    case 'vfrReport':
      if (v.kind === 'transit') return `${tel}, ${v.overhead ? 'overhead' : pointWord(v.point)}`;
      if (v.stage === 'inbound' || v.stage === 'joining') return `${tel}, ${pointWord(v.reportPoint ?? v.point)}`;
      return `${tel}, ${v.leg ?? 'downwind'} runway ${v.runway}, ${intentionWords(v.intention)}`;
    case 'vfrJoin':
      return `${tel}, extended downwind, request base`;
    default:
      return undefined;
  }
}

// ====================================================================== the controller's instructions

export interface VfrExec {
  readback?: string;
  unable?: string;
  /** The instruction answers the pending request. */
  answers?: boolean;
  /** Runs once the crew has read back. */
  after?: () => void;
}

/** VFR commands (and the parts of general ones that differ for VFR flights). Undefined: not a VFR matter. */
export function execVfr(sim: Simulation, ac: Aircraft, c: Command): VfrExec | undefined {
  const v = ac.vfr;
  switch (c.type) {
    case 'vfrEnter': {
      if (!v || ac.phase !== 'vfr' || v.stage !== 'inbound') return { unable: 'say again' };
      const route = routeOf(sim, c.point, c.via);
      if (typeof route === 'string') return { unable: route };
      const point = route ?? vfrPoint(sim, v.point);
      // A zone crossing may enter elsewhere, but not leave where it enters.
      if (v.kind === 'transit' && point && point.name === v.exit) return { unable: `unable, we want to leave the control zone via ${pointWord(point.name)}` };
      const svfr = svfrUnable(sim, ac, !!c.svfr);
      if (svfr) return { unable: svfr };
      if (point && point.name !== v.point) {
        v.point = point.name;
        v.toVia = false;
      }
      v.entryCleared = true;
      if (c.notAboveFt) v.notAboveFt = c.notAboveFt;
      const word = c.via ? routeWords(sim, v.point, false) : pointWord(v.point);
      const sv = svfrGranted(sim, ac, !!c.svfr);
      return { readback: sim.faa ? `entering${sv}` : `enter control zone via ${word}${sv}${c.notAboveFt ? `, not above ${altitudeWords(c.notAboveFt)}` : ''}`, answers: ac.request === 'vfrEntry' };
    }
    case 'vfrCross': {
      if (!v || ac.phase !== 'vfr') return { unable: 'say again' };
      if (v.kind !== 'transit') return { unable: v.stage === 'outbound' ? 'unable, we are leaving the control zone' : 'negative, we are landing' };
      if (v.stage !== 'inbound') return { unable: 'we are already crossing the control zone' };
      const from = c.from ? vfrPoint(sim, c.from) : vfrPoint(sim, v.point);
      if (c.from && !from) return { unable: `unable, we don't know reporting point ${c.from}` };
      const to = c.to ? vfrPoint(sim, c.to) : vfrPoint(sim, v.exit);
      if (c.to && !to) return { unable: `unable, we don't know reporting point ${c.to}` };
      if (from?.use === 'via' || to?.use === 'via') return { unable: `unable, ${pointWord((from?.use === 'via' ? from : to)!.name)} is not at the edge of the control zone` };
      if (from && to && from.name === to.name) return { unable: `unable, we want to leave the control zone via ${pointWord(v.exit ?? v.point)}` };
      const svfr = svfrUnable(sim, ac, !!c.svfr);
      if (svfr) return { unable: svfr };
      if (from && from.name !== v.point) {
        v.point = from.name;
        v.toVia = false;
      }
      if (to) v.exit = to.name;
      v.entryCleared = true;
      if (c.notAboveFt) v.notAboveFt = c.notAboveFt;
      const sv = svfrGranted(sim, ac, !!c.svfr);
      const alt = c.notAboveFt ? `, ${sim.faa ? 'at or below' : 'not above'} ${altitudeWords(c.notAboveFt)}` : '';
      return {
        readback: sim.faa || c.transition ? `transition approved${sv}${alt}` : `cleared to cross control zone from ${pointWord(v.point)} to ${pointWord(v.exit ?? v.point)}, overhead${sv}${alt}`,
        answers: ac.request === 'vfrEntry',
      };
    }
    case 'specialVfr': {
      if (!v) return { unable: 'say again' };
      if (v.stage === 'outbound' && !ac.onGround) return { unable: 'say again, we are leaving the control zone' };
      if (ac.onGround && ac.category === 'arrival') return { unable: 'say again, we have landed' };
      v.svfrCleared = true;
      return { readback: 'special VFR approved' };
    }
    case 'vfrJoin': {
      if (!v || ac.onGround) return { unable: 'say again' };
      if (v.kind === 'transit') return { unable: 'negative, we are crossing the control zone, not landing' };
      // As the first clearance in: below the VFR minima only with special VFR.
      if (v.stage === 'inbound' && !v.entryCleared) {
        const svfr = svfrUnable(sim, ac, false);
        if (svfr) return { unable: svfr };
        // (Special VFR given with it - "maintain special VFR conditions": the separation check.)
        svfrGranted(sim, ac, false);
      }
      if (c.runway && c.runway !== v.runway) {
        if (!sim.airport.runwayEnd(c.runway)) return { unable: `unable, confirm runway ${c.runway}` };
        v.runway = c.runway;
      }
      v.side = c.side ?? circuitSides(sim, v.runway)[0];
      v.entryCleared = true;
      v.join = c.leg;
      if (v.stage === 'circuit' && ac.phase === 'vfr') {
        // Already in the circuit: "join base" = turn base now; downwind / final are flown from where it is.
        if (c.leg === 'base' && v.leg === 'downwind') {
          v.extend = false;
          v.follow = undefined;
          const f = frameOf(sim, v);
          v.leg = 'base';
          v.baseAlong = Math.max(800, -coords(f, ac.pos).a + turnRadius(ac));
        } else if (c.leg !== (v.leg === 'crosswind' || v.leg === 'upwind' ? 'downwind' : v.leg)) {
          v.stage = 'joining';
        }
      } else if (v.stage === 'outbound') return { unable: 'unable, we are leaving the control zone' };
      const leg = c.leg === 'final' ? `straight-in runway ${v.runway}` : `${v.side} ${c.leg} runway ${v.runway}`;
      // Also the answer to the report at the point ("DEABC, SIERRA").
      return {
        readback: sim.faa && c.leg !== 'final' ? `enter ${leg}` : c.leg === 'final' ? `make ${leg}` : `join ${leg}`,
        answers: ac.request === 'vfrEntry' || ac.request === 'vfrJoin' || ac.request === 'vfrReport',
      };
    }
    case 'vfrLeave': {
      if (!v) return { unable: 'say again' };
      const point = routeOf(sim, c.point, c.via);
      if (typeof point === 'string') return { unable: point };
      if (!point) return { unable: `unable, we don't know reporting point ${c.point}` };
      if (v.kind === 'circuits') return { unable: 'negative, we stay in the circuit' };
      if (v.kind === 'arrival' || (v.kind === 'local' && ac.category === 'arrival')) return { unable: 'negative, we are landing' };
      if (c.svfr) v.svfrCleared = true;
      const sv = c.svfr ? ', special VFR' : '';
      // A zone crossing before it is overhead: its exit point.
      if (v.kind === 'transit' && v.stage !== 'outbound') {
        if (point.name === v.point) return { unable: `unable, we enter the control zone via ${pointWord(point.name)}` };
        v.exit = point.name;
        return { readback: sim.faa ? `departure to the ${faaDirection(point.name)}` : `leave control zone via ${c.via ? routeWords(sim, point.name, true) : pointWord(point.name)}${sv}` };
      }
      if (point.name !== v.point) {
        v.point = point.name;
        v.viaPassed = false;
      }
      return { readback: sim.faa ? `departure to the ${faaDirection(point.name)}` : `leave control zone via ${c.via ? routeWords(sim, point.name, true) : pointWord(point.name)}${sv}` };
    }
    case 'vfrReport': {
      if (!v) return { unable: 'say again' };
      if (c.what === 'overhead' && (v.kind !== 'transit' || v.overhead)) return { unable: v.kind === 'transit' ? 'we are already past overhead' : 'say again, we are not crossing the aerodrome' };
      v.report = c.what;
      v.reportPoint = undefined;
      if (c.what === 'point' && c.point) {
        const point = vfrPoint(sim, c.point);
        if (!point) return { unable: `unable, we don't know reporting point ${c.point}` };
        // The exit point of a crossing: the crew reports it with its call there anyway ("ECHO, leaving the control zone").
        if (v.kind === 'transit' && point.name === v.exit) {
          v.report = undefined;
          return { readback: `report ${pointWord(point.name)}`, answers: ac.request === 'vfrEntry' };
        }
        v.reportPoint = point.name;
      }
      const what = c.what === 'point' ? pointWord(c.point ?? v.point) : sim.faa && c.what === 'downwind' ? `midfield ${v.side} downwind` : c.what;
      return { readback: `report ${what}`, answers: ac.request === 'vfrEntry' };
    }
    case 'extendDownwind':
      if (!v || ac.phase !== 'vfr' || (v.stage === 'circuit' && v.leg !== 'downwind' && v.leg !== 'crosswind' && v.leg !== 'upwind')) return { unable: v ? 'unable, we are already on base' : 'say again' };
      v.extend = true;
      return { readback: 'extend downwind', answers: ac.request === 'vfrReport' };
    case 'turnBase':
      if (!v || ac.phase !== 'vfr' || v.stage !== 'circuit' || v.leg !== 'downwind') return { unable: 'say again' };
      v.extend = false;
      v.follow = undefined;
      {
        const f = frameOf(sim, v);
        v.leg = 'base';
        v.baseAlong = Math.max(800, -coords(f, ac.pos).a + turnRadius(ac));
      }
      return { readback: 'turning base', answers: ac.request === 'vfrJoin' || ac.request === 'vfrReport' };
    case 'orbit':
      if (!v || ac.phase !== 'vfr') return { unable: 'say again' };
      v.orbit = { left: 360, dir: c.side === 'left' ? -1 : 1 };
      return { readback: sim.faa ? `${c.side ?? 'right'} three sixty` : `orbit ${c.side ?? 'right'}` };
    case 'touchAndGo':
      if (!v || ac.onGround || !(ac.phase === 'vfr' || ac.phase === 'approach')) return { unable: 'say again' };
      if (c.runway && c.runway !== v.runway) return { unable: `confirm runway ${c.runway}, we are in the circuit runway ${v.runway}` };
      // "Cleared for the option": the crew does what it planned (a full stop too); else what it is cleared for.
      if (!c.option) v.intention = c.mode ?? 'touchAndGo';
      v.touchAndGoCleared = true;
      ac.landingCleared = true;
      v.extend = false;
      return {
        readback: c.option ? `cleared for the option runway ${v.runway}` : `cleared ${intentionWords(v.intention)} runway ${v.runway}`,
        answers: ac.request === 'landing' || ac.request === 'vfrReport',
      };
    case 'moreCircuits': {
      if (!v) return { unable: 'say again' };
      if (v.stage === 'outbound' || (v.kind !== 'circuits' && v.stage === 'ground' && ac.category === 'departure')) return { unable: 'negative, we are leaving the control zone' };
      if (ac.onGround && ac.category === 'arrival') return { unable: 'negative, we have landed, full stop' };
      const words = `${countWord(c.count)} more circuit${c.count === 1 ? '' : 's'}`;
      if (v.stage === 'ground') {
        // Circuit training before the take-off: this many circuits.
        v.circuitsLeft = c.count;
        return { readback: words };
      }
      // In the air: this circuit and as many more.
      v.circuitsLeft = c.count + 1;
      if (v.intention === 'fullStop') {
        v.intention = circuitOption(sim, ac, v);
        // A landing clearance does not clear a touch-and-go: the crew asks again on final.
        if (!v.touchAndGoCleared) ac.landingCleared = false;
      }
      return { readback: words, answers: ac.request === 'vfrReport' };
    }
    case 'fullStop':
      if (!v || v.stage === 'outbound') return { unable: 'say again' };
      if (v.stopAndGo) return { unable: 'unable, we are on the runway' };
      v.circuitsLeft = 1;
      v.intention = 'fullStop';
      v.touchAndGoCleared = false;
      return { readback: c.last && !sim.faa ? 'last circuit, full stop' : 'full stop', answers: ac.request === 'vfrReport' };
    case 'circuit': {
      if (!v) return { unable: 'say again' };
      if (c.runway) {
        if (!sim.airport.runwayEnd(c.runway)) return { unable: `unable, confirm runway ${c.runway}` };
        v.runway = c.runway;
      }
      const side = c.side ?? circuitSides(sim, v.runway)[0];
      v.side = side;
      return { readback: sim.faa ? `make ${side} traffic` : `${side}-hand circuit${v.kind === 'circuits' ? 's' : ''}` };
    }
    case 'land':
      // To a flight in the circuit (downwind, base): a full stop landing.
      if (!v || ac.onGround) return undefined;
      if (ac.phase !== 'vfr' && ac.phase !== 'approach') return undefined;
      if (c.runway && c.runway !== v.runway) return { unable: `confirm runway ${c.runway}` };
      v.intention = 'fullStop';
      v.touchAndGoCleared = false;
      v.extend = false;
      ac.landingCleared = true;
      return { readback: `cleared to land runway ${v.runway}${v.kind === 'circuits' && v.circuitsLeft > 1 ? ', full stop' : ''}`, answers: ac.request === 'landing' || ac.request === 'vfrReport' || ac.request === 'vfrJoin' };
    case 'follow': {
      if (!v || ac.onGround || ac.phase !== 'vfr') return undefined;
      const o = c.callsign ? sim.find(c.callsign) : trafficAhead(sim, ac, c.traffic);
      if (!o) return { unable: 'negative contact, say again the traffic' };
      v.follow = o.callsign;
      return { readback: 'traffic in sight', answers: ac.request === 'vfrReport' };
    }
    case 'handoff':
      // "Frequency change approved" to a departure leaving the zone.
      if (!v || ac.onGround || ac.phase !== 'vfr' || v.stage !== 'outbound') return undefined;
      v.leaveApproved = true;
      if (ac.request === 'vfrLeave') {
        sim.stats.vfrReleased++;
        sim.updateScore();
      }
      return { readback: 'frequency change approved', answers: ac.request === 'vfrLeave', after: () => afterVfrRelease(sim, ac) };
    case 'squawk':
      if (!v || ac.onGround) return undefined;
      ac.flightPlan.squawk = c.code;
      return { readback: `squawk ${c.code}` };
    case 'roger':
      if (v && ac.request === 'vfrReport') return { readback: 'roger', answers: true };
      return undefined;
    default:
      return undefined;
  }
}

/** Seconds to the threshold of an aircraft landing (in the circuit or on final), if it is on its way to land. */
function etaToLand(sim: Simulation, o: Aircraft): number | undefined {
  if (o.onGround) return undefined;
  if (o.vfr && o.phase === 'vfr') return vfrLandingEta(sim, o);
  return o.phase === 'approach' ? sim.tower.timeToThreshold(o) : undefined;
}

/**
 * "Follow the Cessna (on downwind)": the aircraft landing directly ahead of this one - of that type, if one is named
 * ("cessna", "piper", "a320").
 */
function trafficAhead(sim: Simulation, ac: Aircraft, word?: string): Aircraft | undefined {
  const own = etaToLand(sim, ac) ?? Infinity;
  const fits = (o: Aircraft) => !word || `${o.type.icao} ${o.type.name} ${o.type.radioName ?? ''}`.toLowerCase().includes(word.toLowerCase());
  let best: { o: Aircraft; eta: number } | undefined;
  for (const o of sim.aircraft) {
    if (o === ac || !fits(o)) continue;
    const eta = etaToLand(sim, o);
    if (eta === undefined || eta >= own) continue;
    if (!best || eta > best.eta) best = { o, eta };
  }
  return best?.o;
}

/** After "frequency change approved": the departure is no longer on Tower (it leaves the scope at the zone edge). */
export function afterVfrRelease(sim: Simulation, ac: Aircraft): void {
  sim.frequency.release(ac.callsign);
  ac.frequency = 'CTR';
  ac.request = null;
}

// ====================================================================== generation

/** One VFR flight about to come: a local flight returning (callsign kept), or new. */
interface Planned {
  at: number;
  kind: VfrKind;
  callsign?: string;
  type?: string;
  /** Reporting point: where an arrival enters, where a departure leaves (if it may there). */
  point?: string;
  /** Zone crossings: the exit point (with `point` the entry point). */
  exit?: string;
}

/**
 * Generates the VFR flights: departures on the GA positions, arrivals outside their entry point, circuit training and
 * local flights. It has its own random numbers - with the option off nothing in the IFR traffic changes.
 */
export class VfrTraffic {
  private readonly rng: Rng;
  private nextAt?: number;
  private readonly planned: Planned[] = [];
  private readonly used = new Set<string>();

  constructor(private readonly sim: Simulation) {
    this.rng = new Rng((sim.seed ^ VFR_SEED) >>> 0);
  }

  private get data(): VfrData | undefined {
    return this.sim.config.airport.vfr;
  }

  /**
   * VFR flights per hour: the airport's own figure (at medium density), scaled with the traffic density and the amount
   * of VFR flights (few 0.5, normal 1, many 2) - not with the airport's IFR rate factor or the scenario's IFR mix (a
   * small airline airport can have plenty of light aircraft).
   */
  get ratePerHour(): number {
    const d = this.data;
    if (!d) return 0;
    const base = DENSITIES[densityIndex(this.sim.config.density)];
    const medium = DENSITIES[densityIndex('medium')];
    const density = Math.min(2, Math.max(0.4, (base.departures + base.arrivals) / (medium.departures + medium.arrivals)));
    return (d.ratePerHour ?? 4) * density * vfrAmountOf(this.sim.config.vfrAmount).factor;
  }

  private inHours(t = this.sim.time): boolean {
    const h = Math.floor(this.sim.localSeconds(t) / 3600) % 24;
    return h >= VFR_HOURS[0] && h < VFR_HOURS[1];
  }

  /**
   * Plans and spawns VFR flights. `newFlights` false (no traffic generator, e.g. a tutorial) only brings back the
   * local flights that left the zone - they are the same flight, not new traffic.
   */
  update(newFlights = true): void {
    const sim = this.sim;
    if (!vfrEnabled(sim)) return;
    const d = this.data!;
    if (newFlights) this.nextAt ??= sim.time + this.rng.range(30, 240);
    if (newFlights && sim.time >= this.nextAt!) {
      this.nextAt = sim.time + this.rng.exponential(3600 / Math.max(0.5, this.ratePerHour));
      // Below the VFR minima few flights come (special VFR: departures and arrivals only), below the special VFR
      // minima none.
      const weather = vfrWeather(sim);
      if (this.inHours() && !sim.storm && weather !== 'imc' && (weather === 'vmc' || this.rng.next() < SVFR_RATE_FACTOR)) {
        const mix = d.mix ?? { departures: 3, arrivals: 3, circuits: 2, local: 2 };
        const kinds: [VfrKind, number][] = [
          ['departure', mix.departures],
          ['arrival', mix.arrivals],
          ...(weather === 'vmc'
            ? ([
                ['circuits', mix.circuits],
                ['local', mix.local],
                ['transit', mix.transits ?? TRANSIT_SHARE],
              ] as [VfrKind, number][])
            : []),
        ];
        const kind = this.rng.weighted(kinds, (k) => k[1])[0];
        this.planned.push({ at: sim.time, kind });
      }
    }
    for (let i = 0; i < this.planned.length; i++) {
      const p = this.planned[i];
      if (sim.time < p.at) continue;
      const inbound = p.kind === 'arrival' || p.kind === 'transit' || (p.kind === 'local' && !!p.callsign);
      if (!newFlights && !p.callsign) continue;
      const ok = p.kind === 'transit' ? this.spawnTransit(p) || null : inbound ? this.spawnArrival(p) : this.spawnDeparture(p);
      // A crossing that finds no route (or no room) is dropped.
      if (ok === null) {
        this.planned.splice(i, 1);
        i--;
        continue;
      }
      // No GA position free (departures) - not again; an arrival (or a local flight coming back) always comes.
      if (ok || !inbound) {
        this.planned.splice(i, 1);
        i--;
      }
    }
  }

  /** A local flight that left the zone comes back later (same callsign and aircraft). */
  planReturn(ac: Aircraft): void {
    const v = ac.vfr!;
    const at = this.sim.time + this.rng.range(LOCAL_RETURN_MIN[0], LOCAL_RETURN_MIN[1]) * 60;
    v.returnsAt = at;
    const entries = usablePoints(this.sim, 'entry');
    // Back via the point it left by when it can enter there, else another one.
    const point = entries.find((p) => p.name === v.point)?.name ?? (entries.length ? this.rng.pick(entries).name : v.point);
    this.planned.push({ at, kind: 'local', callsign: ac.callsign, type: ac.type.icao, point });
  }

  private pickType(): AircraftType {
    return aircraftType(this.rng.weighted(VFR_TYPES, (t) => t[1])[0]);
  }

  private callsign(): string {
    const rng = this.rng;
    for (let k = 0; k < 50; k++) {
      let cs: string;
      if (this.sim.faa) {
        const L = () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[rng.int(0, 23)];
        cs = `N${rng.int(1, 9)}${rng.int(0, 9)}${rng.int(0, 9)}${L()}${L()}`;
      } else {
        const L = () => String.fromCharCode(65 + rng.int(0, 25));
        // German single-engine aircraft up to 2 t: D-E... (written without the hyphen).
        cs = `DE${L()}${L()}${L()}`;
      }
      if (!this.used.has(cs) && !this.sim.find(cs)) {
        this.used.add(cs);
        return cs;
      }
    }
    return `DE${this.used.size}`;
  }

  private flightPlan(dep: string, dest: string, route: string): FlightPlan {
    return { departure: dep, destination: dest, route, cruiseFl: 0, squawk: this.sim.faa ? '1200' : '7000' };
  }

  /** A departure, circuit training or local flight on a free GA position. */
  spawnDeparture(p: Planned): Aircraft | undefined {
    const sim = this.sim;
    const d = this.data!;
    const type = p.type ? aircraftType(p.type) : this.pickType();
    const stand = freeGaPosition(sim, undefined, type);
    if (!stand) return undefined;
    // Not where an aircraft moving close by would hit it.
    if (sim.aircraft.some((o) => o.onGround && ['pushback', 'taxi', 'vacating'].includes(o.phase) && distance(o.pos, stand.pos) < 30)) return undefined;
    const exits = usablePoints(sim, 'exit');
    const airfield = p.kind === 'departure' ? this.rng.pick(d.airfields) : undefined;
    const asked = p.point && exits.some((e) => e.name === p.point) ? p.point : undefined;
    const point = asked ?? (airfield ? this.pointTowards(exits, airfield) : undefined) ?? (exits.length ? this.rng.pick(exits).name : d.points[0].name);
    const icao = sim.config.airport.icao;
    const dest = airfield ?? icao;
    const ac = createAircraft({
      callsign: p.callsign ?? this.callsign(),
      type,
      category: 'departure',
      flightPlan: this.flightPlan(icao, dest, p.kind === 'circuits' ? 'circuits' : `${point} VFR`),
      pos: stand.pos,
      heading: stand.heading,
      altitudeFt: sim.config.airport.elevationFt,
      phase: 'parked',
      frequency: sim.stationFor('ground'),
      now: sim.time,
    });
    const runway = sim.departureRunways[0] ?? sim.runway;
    ac.stand = stand.id;
    ac.runway = runway;
    ac.flightPlan.runway = runway;
    // No IFR clearance, no start-up approval: the crew starts up and calls for taxi.
    ac.cleared = true;
    ac.startupApproved = true;
    ac.readyAt = sim.time + this.rng.range(20, 120);
    ac.taxiPace = 0.85 + 0.3 * this.rng.next();
    ac.atisHeard = sim.atisLetter;
    const circuits = this.rng.int(CIRCUITS[0], CIRCUITS[1]);
    ac.vfr = {
      kind: p.kind,
      stage: 'ground',
      point,
      airfield,
      runway,
      side: circuitSides(sim, runway)[0],
      circuitsLeft: p.kind === 'circuits' ? circuits : 1,
      intention: p.kind === 'circuits' ? 'touchAndGo' : 'fullStop',
      practice: p.kind === 'circuits',
    };
    sim.aircraft.push(ac);
    return ac;
  }

  /** The exit point in the direction of an airfield (or none). */
  private pointTowards(points: VfrPointData[], icao: string): string | undefined {
    const b = this.sim.bearingTo(icao);
    if (b === undefined || !points.length) return undefined;
    const sim = this.sim;
    return [...points].sort((x, y) => Math.abs(headingDiff(b, headingOf(pointPos(sim, x)))) - Math.abs(headingDiff(b, headingOf(pointPos(sim, y)))))[0].name;
  }

  /** An arrival (or a local flight coming back) outside its entry point, calling Tower. */
  spawnArrival(p: Planned): Aircraft | undefined {
    const sim = this.sim;
    const d = this.data!;
    const entries = usablePoints(sim, 'entry');
    if (!entries.length) return undefined;
    const airfield = p.kind === 'arrival' ? this.rng.pick(d.airfields) : undefined;
    const pointName = p.point && entries.some((e) => e.name === p.point) ? p.point : ((airfield ? this.pointTowards(entries, airfield) : undefined) ?? this.rng.pick(entries).name);
    const point = vfrPoint(sim, pointName)!;
    const pp = pointPos(sim, point);
    const out = length(pp) > 1 ? scale(pp, 1 / length(pp)) : headingVector(0);
    const pos = add(pp, scale(out, SPAWN_BEYOND_NM * M_PER_NM));
    if (sim.aircraft.some((o) => !o.onGround && o.phase !== 'gone' && distance(o.pos, pos) < M_PER_NM)) return undefined;
    const type = p.type ? aircraftType(p.type) : this.pickType();
    const runway = sim.arrivalRunways[0] ?? sim.runway;
    const icao = sim.config.airport.icao;
    const ac = createAircraft({
      callsign: p.callsign ?? this.callsign(),
      type,
      category: 'arrival',
      flightPlan: this.flightPlan(airfield ?? icao, icao, `${point.name} VFR`),
      pos,
      heading: headingOf(sub(pp, pos)),
      altitudeFt: Math.min(Math.max(d.circuitAltitudeFt + 200, d.maxAltitudeFt - 500), cloudCapFt(sim)),
      phase: 'vfr',
      frequency: sim.stationFor('tower'),
      now: sim.time,
    });
    ac.speed = Math.min(type.cruiseKt ?? 110, type.approachSpeedKt + 45) * KT_TO_MS;
    ac.runway = runway;
    ac.flightPlan.runway = runway;
    ac.cleared = true;
    ac.atisHeard = sim.atisLetter;
    ac.assignedStand = freeGaPosition(sim, ac, type)?.id;
    ac.vfr = {
      kind: p.kind === 'local' ? 'local' : 'arrival',
      stage: 'inbound',
      point: point.name,
      airfield,
      runway,
      side: circuitSides(sim, runway)[0],
      circuitsLeft: 1,
      intention: 'fullStop',
    };
    sim.aircraft.push(ac);
    return ac;
  }

  /**
   * A zone crossing: from an airfield on one side to one on the other, entering at the point towards the first and
   * leaving at the point towards the second (at least TRANSIT_MIN_TURN degrees apart, seen from the aerodrome).
   * Undefined: no such pair of points, or no room at the entry.
   */
  spawnTransit(p: Planned): Aircraft | undefined {
    const sim = this.sim;
    const d = this.data!;
    const entries = usablePoints(sim, 'entry');
    const exits = usablePoints(sim, 'exit');
    const bearing = (q: VfrPointData) => headingOf(pointPos(sim, q));
    const pairs: [VfrPointData, VfrPointData][] = [];
    for (const a of entries) {
      for (const b of exits) {
        if (a.name === b.name || (p.point && a.name !== p.point) || (p.exit && b.name !== p.exit)) continue;
        // Asked for (a test, a tutorial): any two points; else on opposite sides.
        if ((p.point && p.exit) || Math.abs(headingDiff(bearing(a), bearing(b))) >= TRANSIT_MIN_TURN) pairs.push([a, b]);
      }
    }
    if (!pairs.length) return undefined;
    const [entry, exit] = this.rng.pick(pairs);
    // The airfields: the one in the direction of each point (if any lies within 60 degrees of it).
    const towards = (q: VfrPointData) => {
      const b = bearing(q);
      const near = d.airfields.map((icao) => ({ icao, diff: Math.abs(headingDiff(b, sim.bearingTo(icao) ?? b + 180)) })).filter((x) => x.diff < 60);
      return near.sort((x, y) => x.diff - y.diff)[0]?.icao;
    };
    const from = towards(entry);
    const to = towards(exit);
    const pp = pointPos(sim, entry);
    const out = length(pp) > 1 ? scale(pp, 1 / length(pp)) : headingVector(0);
    const pos = add(pp, scale(out, SPAWN_BEYOND_NM * M_PER_NM));
    if (sim.aircraft.some((o) => !o.onGround && o.phase !== 'gone' && distance(o.pos, pos) < M_PER_NM)) return undefined;
    const type = p.type ? aircraftType(p.type) : this.pickType();
    const icao = sim.config.airport.icao;
    const ac = createAircraft({
      callsign: p.callsign ?? this.callsign(),
      type,
      category: 'arrival',
      flightPlan: this.flightPlan(from ?? icao, to ?? icao, `${entry.name} ${exit.name} VFR`),
      pos,
      heading: headingOf(sub(pp, pos)),
      altitudeFt: 0,
      phase: 'vfr',
      frequency: sim.stationFor('tower'),
      now: sim.time,
    });
    const runway = sim.arrivalRunways[0] ?? sim.runway;
    ac.vfr = { kind: 'transit', stage: 'inbound', point: entry.name, exit: exit.name, airfield: from, runway, side: circuitSides(sim, runway)[0], circuitsLeft: 0, intention: 'fullStop' };
    ac.altitudeFt = transitAltitude(sim, ac.vfr);
    ac.speed = Math.min(type.cruiseKt ?? 110, type.approachSpeedKt + 45) * KT_TO_MS;
    ac.runway = runway;
    ac.cleared = true;
    ac.atisHeard = sim.atisLetter;
    sim.aircraft.push(ac);
    return ac;
  }
}

/** Light aircraft of the VFR traffic (no de-icing, tows, follow-me, start problems, rejected take-offs). */
export function isVfr(ac: Aircraft): boolean {
  return !!ac.vfr;
}

/** Destination positions are needed for the airfields (validate.ts checks them). */
export function airfieldKnown(icao: string): boolean {
  return !!DESTINATION_POSITIONS[icao];
}
