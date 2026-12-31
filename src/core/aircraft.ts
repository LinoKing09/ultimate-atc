import type { ApproachProfile } from './approach';
import type { AircraftType } from '../data/aircraftTypes';
import type { Compass, StationType } from './airport/types';
import type { TaxiRoute } from './airport/routing';
import { KT_TO_MS, headingVector, normHeading, type Vec2 } from './geo';
import type { Path } from './path';
import type { StripMarks } from './strips';
import type { RadarState } from './radar';
import type { Command, HandoffWhen, TaxiDestination } from './phraseology/commands';
import { telephonyCallsign } from './phraseology/speech';
import type { VfrState } from './vfr';

/** `tow`: an aircraft without crew towed by a tug (callsign of the tug, e.g. TUG5). */
export type FlightCategory = 'departure' | 'arrival' | 'tow';

export type Phase =
  // departures
  | 'parked' // on stand, not ready yet or waiting for push approval
  | 'pushback' // being pushed back
  | 'startup' // starting engines after pushback
  | 'taxi' // on a taxi route (moving or holding)
  | 'holding' // stopped at the runway holding point, waiting for line-up
  | 'lineup'
  | 'takeoff'
  | 'climb'
  // arrivals
  | 'inbound' // airborne under radar control (Approach you staff) before the final approach
  | 'approach'
  | 'landing'
  | 'vacating'
  | 'arrived' // parked on stand after arrival, shutting down
  // VFR flights in the air (outside the final approach), flown by core/vfr.ts
  | 'vfr'
  // both
  | 'goAround'
  | 'gone';

export interface FlightPlan {
  departure: string;
  destination: string;
  route: string;
  sid?: string;
  runway?: string;
  cruiseFl: number;
  /** The code the transponder shows (set by the crew when they read it back; empty before the clearance). */
  squawk: string;
  /** Filed: alternate aerodrome (ICAO) and remarks (field 18), amended by the controller in the flight plan window. */
  alternate?: string;
  remarks?: string;
  /**
   * Assigned by you in the flight plan window, not yet said (EuroScope: the ASSR / SID / CFL of the strip): your next
   * clearance uses them. The crew acts only on what you say - the transponder keeps its code until then.
   */
  assignedSid?: string;
  assignedClimbFt?: number;
  assignedSquawk?: string;
  /** The initial climb of the clearance the crew read back (ft) - the departure climbs to it after take-off. */
  clearedClimbFt?: number;
}

/** Points along the current path where the aircraft has to stop. */
export interface PathStop {
  s: number;
  kind: 'runway' | 'holdShort' | 'destination';
  /** Runway name for runway stops ("07/25"), taxiway name for hold-short stops. */
  target: string;
  /** Holding point name, if the stop is at one. */
  holdingPoint?: string;
  /** Node id the stop belongs to. */
  nodeId?: string;
}

/** What the pilot is currently waiting for from ATC. */
export type PilotRequest =
  | 'pushback'
  | 'taxi' // ready for taxi after pushback / start-up
  | 'taxiIn' // arrival vacated, needs taxi to stand
  | 'handoff' // at the holding point, expects to be handed to tower
  | 'crossing' // holding short of a runway on the route
  | 'blocked' // stuck behind traffic for a long time
  | 'route' // route was unclear / taxi ended without destination
  | 'clearance' // departure on Delivery asks for its IFR clearance (voice or DCL)
  | 'startup' // cleared departure ready, asks for start-up (A-CDM: at its TSAT)
  | 'frequency' // start-up approved, waits for "contact Ground"
  | 'tow' // tug driver asks to tow an aircraft from one stand to another
  | 'departure' // Tower: at the holding point, ready for departure
  | 'landing' // Tower: arrival on final, expects a landing clearance
  | 'wind' // Tower: arrival on final asks for the current surface wind ("wind check")
  | 'vacated' // Tower: runway vacated (after landing or crossing), expects "contact ground"
  | 'radar' // Tower: departure airborne, expects "contact radar"
  | 'checkIn' // Radar: first call on your frequency, expects "identified" or an instruction
  | 'vectors'
  | 'lower' // Radar: arrival kept high near the airport asks for descent // Radar: arrival at the end of its STAR (holding), expects vectors or an approach clearance
  | 'vfrEntry' // Tower: VFR arrival outside the control zone, expects an entry clearance (FAA: how to enter the pattern)
  | 'vfrJoin' // Tower: VFR flight on an extended downwind asks for the base turn
  | 'vfrReport' // Tower: VFR position report in the circuit ("downwind runway 25 for touch and go")
  | 'vfrLeave'; // Tower: VFR departure at its exit point, asks for the frequency change

export interface Aircraft {
  callsign: string;
  type: AircraftType;
  category: FlightCategory;
  flightPlan: FlightPlan;

  // --- kinematics
  pos: Vec2;
  heading: number;
  /** Ground speed in m/s (always >= 0, see `reverse`). */
  speed: number;
  /** True while being pushed back (moving tail first). */
  reverse: boolean;
  altitudeFt: number;
  verticalSpeedFpm: number;
  onGround: boolean;

  // --- state
  phase: Phase;
  /** Station the pilot is currently listening to. */
  frequency: StationType;
  stand?: string;
  /** Stand allocated to an arrival (suggestion shown to the controller). */
  assignedStand?: string;
  /** Arrival without a stand: when the stand plan is checked again (sim time). */
  standRetryAt?: number;
  /**
   * The crew saw on approach that its destination stand is not usable
   * (occupied, or a neighbour too close) and stopped: `reported` once it has
   * asked for another stand, otherwise it waits for an aircraft leaving it.
   */
  standBlocked?: { stand: string; reported: boolean };
  /** Departure runway end / landing runway end. */
  runway?: string;

  // --- path following
  path: Path | null;
  s: number;
  stops: PathStop[];
  route: TaxiRoute | null;
  routeDestination?: TaxiDestination;
  /** Taxi instruction received during pushback/start-up, executed once the aircraft is ready. */
  pendingTaxi?: Extract<Command, { type: 'taxi' }>;
  /** The crew read back a wrong holding point (`said` instead of `correct`); not corrected, it taxis there. */
  taxiReadbackError?: { correct: string; said: string; runway?: string; at: number };
  /** "Start-up at 1435": the time (simulation seconds) the crew was approved for. */
  startupAt?: number;
  /** The crew left "hold short of runway ..." out of its read-back (crewMistakes.ts). */
  holdShortOmitted?: { runway: string; at: number };
  /** The crew read back a wrong frequency; from `backAt` on it is back from it (it has left when `backAt` is set). */
  frequencyError?: { station: StationType; correct: string; said: string; at: number; backAt?: number };
  /** It has come back from a wrong frequency once (no second time); the one it tried, until it gets the right one. */
  lostContact?: boolean;
  triedFrequency?: { said: string; station: StationType };
  /** The crew will take a wrong turn on its next taxi route / has taken one onto `taxiway`. */
  wrongTurn?: { planned?: boolean; taxiway?: string };
  /**
   * A blocked taxiway (special event, taxiwayBlock.ts) lies on the route: the aircraft stops short of it. `since`: when
   * it stopped there (it then waits for a new route).
   */
  blockedAhead?: { taxiway: string; since?: number };
  /** Radio mishaps: when the crew last asked for a long instruction again. */
  repeatAskedAt?: number;
  /**
   * Engine start problem after the pushback (special event, see startProblems.ts): a delay of a few minutes, or the
   * tow back onto `stand`. Stage: planned (at the end of the start-up), waiting (fixed at `timerUntil`), fixed,
   * towRequested (asks for the tow back), towing.
   */
  startProblem?: { kind: 'delay' | 'return'; stage: 'planned' | 'waiting' | 'fixed' | 'towRequested' | 'towing'; engine: number; stand: string };
  /** Runways the aircraft is cleared to cross on its current route. */
  clearedToCross: Set<string>;
  /** When the last runway crossing clearance was read back (the AI Tower keeps the runway free for it). */
  crossClearedAt?: number;
  holdPosition: boolean;
  giveWayTo?: string;
  giveWaySince?: number;
  /**
   * Opposite traffic on the same taxiway seen in time: the crew stops short of the junction between
   * them (path distance `s`), keeping it free so one of them can turn off there, and asks Ground.
   */
  /** `narrow`: waiting short of a narrow part (no junction between) until the other one has passed. */
  /** `standing`: the other one stands on our way facing us, without a route yet (e.g. an arrival at its vacate point). */
  oppositeStop?: { s: number; path: Path; other: string; junction: string; taxiway: string; since: number; called?: boolean; narrow?: boolean; standing?: boolean };
  expedite: boolean;
  /** Speed limit for the current path segment (m/s), e.g. landing roll-out profile. */
  speedLimit?: (s: number) => number;
  /** The node the aircraft stopped at (holding point, stand...). */
  stoppedAt?: PathStop;
  /** Callsign of the aircraft currently blocking the path, if any. */
  blockedBy?: string;
  blockedSince?: number;
  /** The slot flight whose holding point the crew asked to avoid (asked once). */
  slotPassAsked?: string;
  /** Since when the aircraft stands lined up on the runway (simulation time). */
  linedUpAt?: number;
  /** Distance along the path the aircraft may still move before reaching traffic ahead. */
  blockDistance?: number;
  /** Give-way bookkeeping: last and smallest distance to the traffic so far. */
  giveWayLastDist?: number;
  giveWayMinDist?: number;

  // --- pilot communication
  request: PilotRequest | null;
  /** Simulation time of the first call for the current request. */
  requestSince: number;
  /** When the pilot's last call ended (the frequency is free again): the controller answers from then on. */
  lastCallAt: number;
  callCount: number;
  standbyUntil: number;
  /** The crew's own taxi pace: factor on taxi speed, acceleration and braking (0.85-1.15). */
  taxiPace?: number;
  /** Asked for the landing clearance again at one mile. */
  landingAsked?: boolean;
  /** Distance from the threshold at which Approach hands the arrival to Tower (NM). */
  approachHandoffNm?: number;
  /** Passed 4000 ft / 8 NM after take-off: the Tower hand-off check is done. */
  leftTowerAirspace?: boolean;
  /** The controller acknowledged the current request ("roger" / "standby"): no flashing until the pilot calls again. */
  requestAck?: boolean;
  /** Time the pilot will make the next spontaneous call (e.g. departure ready to push). */
  readyAt: number;
  /** Time the crew asks Delivery for its IFR clearance (default: 10 minutes before `readyAt`). */
  clearanceAt?: number;
  startupApproved: boolean;
  /** IFR clearance (Delivery). `cleared` = the crew has it and read it back. */
  cleared: boolean;
  clearance?: { sid?: string; climb?: string; squawk?: string };
  /** A wrong readback of the IFR clearance the controller still has to catch: squawk digits swapped, a wrong level. */
  readbackError?: { kind: 'squawk' | 'climb'; correct: string; said: string };
  /** The ATIS letter the crew has (listened to before the first call, or told by the controller). */
  atisHeard?: string;
  /** The crew reported an ATIS letter that is no longer current and nobody has told them the current one. */
  atisOutdated?: boolean;
  /** The crew requests the clearance by datalink (DCL) instead of voice. */
  dcl?: boolean;
  /** A-CDM: target start-up approval time (sim seconds). */
  tsat?: number;
  /** Calculated take-off time from the Network Manager (ATFM slot), sim seconds. */
  ctot?: number;
  /** The CTOT was given again after a missed slot, while the flight was not yet ready at the holding point (its ready message is still to come). */
  ctotReadyPending?: boolean;
  pushFacing?: Compass;
  /** Time at which a timed activity (engine start, shutdown, pushback tug) finishes. */
  timerUntil: number;
  /** Last transmission of this pilot, for "say again". */
  lastTransmission?: string;
  /** Exit chosen by the tower for an arrival. */
  exitName?: string;
  /** Simulation time the aircraft reached the holding point. */
  holdingSince?: number;
  /** Simulation time at which the aircraft entered the simulation. */
  spawnedAt: number;
  /** Incident flags. */
  incident?: 'collision';
  /** Emergency declared by the crew (PAN PAN): medical, or a departure returning after a bird strike. */
  emergency?: 'medical' | 'birdStrike';
  /** Simulation time the emergency was declared. */
  emergencySince?: number;
  /** Special situation: the take-off was rejected (aborted) on the runway. */
  rejectedTakeoff?: boolean;
  /** Cleared onto or across a runway but held by a lit stop bar since (s); the bar it reported (stopbars.ts). */
  stopBarSince?: number;
  stopBarReported?: string;
  /**
   * Why the take-off was rejected (`text` as the crew says it after "due to"), and whether the crew must taxi back
   * to the stand (`toStand`) or can depart again; `atc`: stopped on Tower's "stop immediately". Given on the radio,
   * and on "say reason".
   */
  rejectReason?: { text: string; toStand: boolean; atc?: boolean };
  /** Speed (m/s) at which a planned take-off rejection happens. */
  rejectAtSpeed?: number;
  /** Departure that wants to return to a stand (technical problem, medical emergency, night curfew). */
  returnToStand?: boolean;
  /** Tower said "continue approach" (it need not be said again). */
  continueApproachGiven?: boolean;
  /** Delivery confirmed the clearance readback ("readback correct" or a squawk correction). */
  readbackConfirmed?: boolean;
  /** Night rules: the jet was still on the ground when the departure curfew started. */
  missedCurfew?: boolean;
  /** Thunderstorm: the arrival has passed the windshear / tailwind check on final. */
  weatherChecked?: boolean;
  /** Being towed back onto the stand after "cancel pushback" during the push. */
  towingIn?: boolean;
  /** Waiting for a tug to turn the aircraft around (until this simulation time). */
  tugUntil?: number;
  /** Tow (category 'tow'): the towed aircraft and the requested stands. */
  tow?: { aircraft: string; operator: string; from: string; to: string };
  /** The crew asked for a follow-me (unfamiliar with the airport). */
  wantsFollowMe?: boolean;
  /** Tower (user): line-up clearance received (lines up on reaching the holding point). */
  lineUpCleared?: boolean;
  /** Tower (user): "backtrack runway 24": the line-up goes along the runway to its end and turns around there. */
  backtrackCleared?: boolean;
  /** Tower (user): take-off clearance received. */
  takeoffCleared?: boolean;
  /** Tower (user): landing clearance received. */
  landingCleared?: boolean;
  /** Simulation time of the last touchdown (a full stop or a touch-and-go). */
  touchdownAt?: number;
  /** Simulation time of your last "caution wake turbulence" to this aircraft (for its next landing or take-off). */
  wakeCautionAt?: number;
  /** Traffic information received: the crew looks out for the traffic (`callsign`, if it knows which) since `since`. */
  lookout?: { callsign?: string; since: number };
  /** Traffic it got traffic information about (callsigns; counted once each). */
  trafficInfoAbout?: string[];
  /** Tower (user): "cleared for immediate take-off" / "no delay": line up briskly and roll at once. */
  immediateTakeoff?: boolean;
  /** Speed control on final: fly `kt` until `untilNm` from the threshold, then slow to the approach speed. */
  speedRestriction?: { kt: number; untilNm: number };
  /** Speed profile on final (intercept speed, 160 kt until 4 NM, Vapp), set when the approach starts. */
  approachProfile?: ApproachProfile;
  /** Tower: exit to vacate by ("vacate via E"). */
  requestedExit?: string;
  /** Tower: "hold short of B" to a landing aircraft - after vacating it stops with its nose clear of this taxiway. */
  vacateHoldShort?: string;
  /** Tower: "take first left" - the exit to take after landing, by its side of the runway and count. */
  requestedExitSide?: { side?: 'left' | 'right'; nth: number };
  /** Tower: "expedite vacating": the crew brakes for the first exit it can make and leaves the runway briskly. */
  expediteVacating?: boolean;
  /** Tower (United Kingdom): "land after the A320" - the landing aircraft ahead the crew keeps its own distance from. */
  landAfter?: string;
  /** Tower: "prepare for possible go-around" - the crew expects one (it counts as instructed, not as a surprise). */
  goAroundExpected?: boolean;
  /**
   * Silent hand-off ("monitor Tower", "standby for Tower"): the crew listens on the new frequency since `since` and
   * waits to be called.
   */
  monitoring?: { since: number };
  /** "When vacated / airborne / ready, contact ...": the frequency change the crew makes by itself then. */
  handoffWhen?: { when: HandoffWhen; station: StationType; frequency: string; mode?: 'monitor' | 'standbyFor' };
  /**
   * Ready for departure (core/readiness.ts): not before `until` (simulation time; 0 = ready), why not, and whether the
   * crew has told the controller. Undefined until the crew first thinks about it (close to the holding point).
   */
  departurePrep?: { until: number; reason: string; reported?: boolean };
  /** First time the departure moved under its own power (short taxi: the cabin may not be ready yet). */
  taxiOutAt?: number;
  /** When it parked on its stand (s). */
  parkedAt?: number;
  /** Parked arrival on its turn-around: when it will be ready for its next flight (turnaround.ts). */
  turnaround?: { parkedAt: number; readyAt: number };
  /** Departure: the flight this aircraft came in with (turn-around). */
  inbound?: { callsign: string; from: string; parkedAt: number };
  /** The station this aircraft has called with "heavy" or "super" after its callsign (first contact only, see pilot.ts). */
  wakeSaidTo?: StationType;
  /** Special event: the approach has passed the check for a go-around on the crew's own decision. */
  crewGoAroundChecked?: boolean;
  /** This arrival has gone around before (it is on another approach). */
  goneAround?: boolean;
  /** The crew has decided whether to ask for the wind on final. */
  windAsked?: boolean;
  /** "Expedite crossing": taxis faster until it is clear of the runway. */
  expediteCrossing?: 'cleared' | 'crossing';
  /** "Be ready for immediate departure": the crew rolls without delay once cleared for take-off. */
  readyImmediate?: boolean;
  /** "Report airborne": the crew reports it once after take-off. */
  reportAirborne?: boolean;
  /** Ground: "taxi slower". */
  taxiSlower?: boolean;
  /** Ground: "follow the A320 ahead": the aircraft in front on the way. */
  following?: string;
  /** Tower: after a runway crossing on Tower frequency, the aircraft reports vacated. */
  crossingWithTower?: 'cleared' | 'crossing';
  /** Tower: first contact on final made / short-final call made. */
  towerContact?: boolean;
  shortFinalCall?: boolean;
  /** Last time a head-on conflict involving this aircraft was resolved (AI Ground), to resolve each pair once. */
  resolvedAt?: number;
  /** The last instruction that resolved one of its conflicts: not given again if the conflict is still there. */
  resolvedWith?: string;
  /** Follow-me ordered: `vehicle` once one is assigned, `leading` once it is in front of the aircraft. */
  followMe?: { vehicle?: string; leading: boolean };
  /** Time since when the AI Tower sees this departure stranded short of the holding point. */
  towerStuckSince?: number;
  /** Pre-rolled special event: medical emergency while taxiing out. */
  plannedMedical?: boolean;
  /** Simulation time the current taxi route was started. */
  taxiStartedAt?: number;
  /** Queue position given by the controller ("number 2 for pushback"). */
  sequence?: { number: number; for: string };
  /** Simulation time the aircraft became airborne (departures). */
  airborneAt?: number;
  /** True if the take-off started from an intersection (not full length). */
  intersectionDeparture?: boolean;
  /** Take-off run the crew needs today (metres), decided on first use. */
  requiredRunwayM?: number;
  /** Answers given to "are you able intersection X?" (intersection name -> able). */
  ableIntersection?: Record<string, boolean>;
  /** Earliest intersection the crew accepts ("FULL" = full length only), asked by Ground on your request (COORD). */
  earliestIntersection?: string;
  /**
   * De-icing (scenario option): `inProgress` while the de-icing trucks work on a pad (until
   * `deicingUntil`), `done` afterwards. Undefined = not de-iced yet (see deicing.ts).
   */
  deicing?: 'inProgress' | 'done';
  /** De-icing pad the aircraft is taxiing to, standing on or just leaving. */
  deicingPad?: string;
  deicingUntil?: number;
  /** Tag offset on screen in pixels (UI state kept with the aircraft for convenience). */
  tagOffset?: { x: number; y: number };
  /**
   * Realistic control mode: what the controller entered in the lists by hand (ground state, request, clearance
   * flag, cleared-to, landing clearance) - see core/strips.ts. Never changed by the simulation itself.
   */
  strip?: StripMarks;
  /** Approach / Departure you staff: what the crew was told on the radar frequency and flies (see core/radar.ts). */
  radar?: RadarState;
  /** VFR flight (light aircraft, see core/vfr.ts): its kind, route, circuit and what Tower told it. */
  vfr?: VfrState;
}

export function createAircraft(init: {
  callsign: string;
  type: AircraftType;
  category: FlightCategory;
  flightPlan: FlightPlan;
  pos: Vec2;
  heading: number;
  altitudeFt: number;
  phase: Phase;
  frequency: StationType;
  now: number;
}): Aircraft {
  return {
    ...init,
    speed: 0,
    reverse: false,
    verticalSpeedFpm: 0,
    onGround: init.phase !== 'approach' && init.phase !== 'inbound' && init.phase !== 'vfr',
    path: null,
    s: 0,
    stops: [],
    route: null,
    clearedToCross: new Set(),
    holdPosition: false,
    expedite: false,
    request: null,
    requestSince: 0,
    lastCallAt: -Infinity,
    callCount: 0,
    standbyUntil: 0,
    readyAt: Infinity,
    startupApproved: false,
    cleared: false,
    timerUntil: 0,
    spawnedAt: init.now,
  };
}

export function telephony(ac: Aircraft): string {
  return telephonyCallsign(ac.callsign);
}

/** The word a heavy or super aircraft adds to its callsign (wake turbulence categories H and J), else ''. */
export function wakeWord(ac: Aircraft): string {
  return ac.type.wake === 'J' ? 'super' : ac.type.wake === 'H' ? 'heavy' : '';
}

export function groundSpeedKt(ac: Aircraft): number {
  return ac.speed / KT_TO_MS;
}

export function isOnTaxiPath(ac: Aircraft): boolean {
  return ac.path !== null && ac.onGround;
}

/** Remaining distance to the next stop on the path (or to the end of the path). */
export function nextStop(ac: Aircraft): PathStop | undefined {
  return ac.stops.find((st) => st.s >= ac.s - 0.5);
}

/** Moves an aircraft that is not on a path (airborne) in a straight line. */
export function moveFree(ac: Aircraft, dt: number): void {
  const v = headingVector(ac.heading);
  ac.pos = { x: ac.pos.x + v.x * ac.speed * dt, y: ac.pos.y + v.y * ac.speed * dt };
  ac.altitudeFt += (ac.verticalSpeedFpm / 60) * dt;
}

/** Heading of the aircraft's nose given the path direction. */
export function noseHeading(pathHeading: number, reverse: boolean): number {
  return reverse ? normHeading(pathHeading + 180) : pathHeading;
}
