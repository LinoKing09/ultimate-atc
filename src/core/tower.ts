import { approachProfile, stepSpeedKt, targetSpeedKt, timeOnFinalS, type ApproachProfile } from './approach';
import { CTOT_EARLY_S, hhmm, slotIssuer, slotLateS, slotName } from './delivery';
import { wantsFollowMe } from './vehicles';
import type { RunwayEnd, TaxiNode } from './airport/airport';
import { moveFree, type Aircraft } from './aircraft';
import { KT_TO_MS, M_PER_FT, M_PER_NM, add, distance, dot, headingDiff, headingOf, headingVector, length, normalize, projectOnSegment, scale, sub, type Vec2 } from './geo';
import { exitHoldShortCheck, vacateHoldShortCheck, vacateStopS } from './holdShort';
import { findRoute, isRouteError } from './airport/routing';
import { Path } from './path';
import { AIRBORNE_CHANGE_FT, call, changeFrequencyWhen, inform, requiredRunway } from './pilot';
import type { Simulation } from './simulation';
import { departureAllowed } from './night';
import { LVP_ARRIVAL_PROTECTION_S, lvpInForce } from './met';
import { WEATHER_DECISION_NM, takeoffsSuspended, weatherGoAround } from './weather';
import { birdStrikeLanded, onLiftoff, onTouchdown, runwayInspectionBlocks, runwayUnderInspection } from './birdStrike';
import { radarActive } from './radar';
import { clearStopBarsFor, litStopBarAhead } from './stopbars';
import { aiVfrMayDepart, standPhrase, updateVfrFlight, vfrAirborne, vfrGoAround, vfrLandingEta, vfrLowApproach, vfrStopAndGo, vfrTouchdown, vfrWeather } from './vfr';
import { checkWakeCaution } from './wakeCaution';
import { prepareForDeparture, readyForDeparture } from './readiness';

/**
 * AI tower controller. Owns the runway: flies arrivals down the final
 * approach, lands them and picks an exit, lines up and launches the
 * departures that Ground hands over, and sends arrivals around when the
 * runway is not clear. Also detects runway incursions.
 *
 * The separation rules are a simplified model of ICAO PANS-ATM (Doc 4444)
 * practice; see docs/tower-operations.md for the reasoning and sources.
 */

const GLIDE_SLOPE = Math.tan((3 * Math.PI) / 180);
const ROLLOUT_DECEL = 1.6; // m/s^2 normal landing roll-out
/** A light propeller aircraft (wake category L) brakes down to this after touchdown and rolls on to its exit (m/s, 20 kt). */
const LIGHT_ROLL_SPEED = 20 * KT_TO_MS;
/** ... unless its exit is further than LIGHT_FAR_EXIT_M from the touchdown: then it rolls on at this (m/s, 35 kt). */
const LIGHT_FAR_ROLL_SPEED = 35 * KT_TO_MS;
const LIGHT_FAR_EXIT_M = 900;
const REJECT_DECEL = 3.0; // m/s^2 rejected take-off
/** Harder braking (m/s^2, about autobrake MED) for an exit that leads on when the normal one would not. */
const HARD_BRAKING_DECEL = 3.0;
/**
 * Wide-bodies (code E / F) brake harder for it whenever no exit they make normally leads on to their stand: they
 * cannot turn out of a holding area. Aircraft above `HARD_BRAKING_POCKET_WINGSPAN_M` (smaller ones turn on the spot)
 * only when every exit they make normally leads into a pocket from which no stand at all can be reached.
 */
const HARD_BRAKING_MIN_WINGSPAN_M = 52;
const HARD_BRAKING_POCKET_WINGSPAN_M = 25;
/** Firm braking (autobrake medium) for an earlier exit with the standard taxi flows (m/s^2). */
const FIRM_BRAKING_DECEL = 2.5;
/** ... when that exit shortens the way to the stand (roll-out and taxi) by at least this much (m). */
const FIRM_BRAKING_GAIN_M = 400;
/** An exit lane closer than this to a taxiway with a standard flow, about parallel, counts as that taxiway for the flow (m). */
const FLOW_LANE_M = 25;
/** An exit whose way on (roll-out and taxi) is this much longer than from a later one is a detour: the crew rolls on (m). */
const DETOUR_M = 400;
/** An aircraft taxiing faster than this (m/s, about 4 kt) past the end of an exit does not block it. */
const EXIT_BLOCKING_SPEED = 2;
/** Slowing down to taxi speed behind the exit's holding point (m/s^2). */
const EXIT_DECEL = 1.0;
/** After a rejected take-off the crew slows to this speed at once and rolls to the next exit (m/s). */
const REJECT_ROLL_SPEED = 25 * KT_TO_MS;
const TOUCHDOWN_DISTANCE = 350; // metres past the threshold
/** Speed lost in the flare, between the threshold and the touchdown (kt). */
const FLARE_LOSS_KT = 5;
/** Gust increment crews keep to the touchdown, at most (kt). */
const MAX_GUST_INCREMENT_KT = 15;
const LINEUP_DISTANCE = 50; // metres along the runway from the entry point
const TAKEOFF_ACCEL = 2.0; // m/s^2
/**
 * Reasons for a rejected take-off, as the crew gives them, and whether the aircraft has to go back to the stand
 * (inspection, maintenance) or can try again at once.
 */
export const REJECT_REASONS: readonly { text: string; toStand: boolean }[] = [
  { text: 'an engine failure warning', toStand: true },
  { text: 'a bird strike', toStand: true },
  { text: 'an airspeed disagree', toStand: true },
  { text: 'a bleed fault caution', toStand: true },
  { text: 'a tyre pressure warning', toStand: true },
  { text: 'a take-off configuration warning', toStand: false },
  { text: 'a cabin door warning', toStand: false },
  { text: 'a seat that slid back in the cockpit', toStand: false },
];

/**
 * A go-around on the crew's own decision, at the standard ("rare") event level: more often than in reality (one to three
 * in 1000 approaches, see docs/realism.md), so that it happens now and then in a session. At this distance (NM), with
 * these reasons.
 */
const CREW_GO_AROUND_CHANCE = 0.008;
const CREW_GO_AROUND_NM = 1.6;
const CREW_GO_AROUND_REASONS = ['unstable approach', 'flap indication', 'gear indication', 'speed too high', 'birds on final'];

/** Chance of a random rejected take-off at the standard ("rare") event level. */
const REJECTED_TAKEOFF_CHANCE = 0.015;
const LINEUP_SPEED = 9 * KT_TO_MS;
/** Rolling take-off: aligned with the runway within this heading (degrees) and distance from the centre line (m). */
const ROLLING_ALIGNED_DEG = 6;
const ROLLING_LATERAL_M = 3;
/** Share of crews that roll straight into the take-off; the others slow down to 2-3.5 m/s (4-7 kt) first. */
const ROLLING_AT_ONCE_SHARE = 0.5;
const ROLLING_MIN_SPEED = 2;
const ROLLING_SPEED_SPREAD = 1.5;
/** At the latest this far (m) before the line-up point, where it would stop. */
const ROLLING_LATEST_M = 4;
/** Backtrack: taxi speed on the runway, speed in the 180° turn, turn radius, and how far from the runway end the turn starts. */
const BACKTRACK_SPEED = 18 * KT_TO_MS;
const BACKTRACK_TURN_SPEED = 6 * KT_TO_MS;
const BACKTRACK_TURN_RADIUS = 11;
const BACKTRACK_TURN_ALONG = 30;
/** A holding point at least this far from the runway end can be used with a backtrack (metres along the runway). */
const BACKTRACK_MIN_ALONG = 120;
/** Turn onto the runway (degrees) above which a departure enters backwards and turns around on the runway. */
const REVERSE_ENTRY_TURN = 135;
/** Distance a departure entering backwards rolls before its 180° turn (an intersection entry), metres. */
const REVERSE_ENTRY_ROLL = 25;
/** Smallest radius of the turn onto the runway at line-up, metres (the line-up point moves further along for it). */
const LINEUP_MIN_RADIUS = 25;
/** Radius of the turn onto the runway for a backtrack, metres. */
const BACKTRACK_ENTRY_RADIUS = 15;
/** Shape points of a strip this close to the runway node give way to one curve onto the runway, metres. */
const LINEUP_SMOOTH_M = 30;
/** An aircraft standing this far behind a departure's start point is not in its way (metres). */
const BEHIND_MARGIN_M = 30;
/** An aircraft lined up and waiting this far behind a departure's runway entry does not keep it from lining up (metres). */
const ENTRY_BEHIND_M = 100;
/** A departure lines up behind one already rolling once that one is this far past its entry (metres). */
const ROLLING_PAST_ENTRY_M = 50;
/** A landing aircraft may cross the threshold when a preceding departure is airborne and this far down the runway (RRSM). */
const RRSM_DISTANCE = 2400;
/** Short final: from here on the arrival goes around if the runway is not clear. */
const GO_AROUND_CHECK_NM = 0.5;
/** Crossing runways: an aircraft has passed the intersection this far (m) beyond the other runway's centre line. */
const CROSSING_PASSED_M = 100;
/**
 * Crossing runways: a departure must have passed the intersection before an arrival to the other runway reaches
 * 1 NM final (VATSIM Germany Köln/Bonn SOP) - its arrival time counts this much earlier (s).
 */
const CROSSING_FINAL_S = 25;
/** A runway in use may be crossed while the next arrival is further away than this (s). */
const CROSSING_GAP_S = 90;
/** Crossing runways: the arrival to the other runway goes around if the intersection is not clear at this distance (NM). */
const CROSSING_GO_AROUND_NM = 1;
/** Without a landing clearance (you staff Tower) the crew goes around only just before the threshold (NM, about 280 m). */
const NO_CLEARANCE_GO_AROUND_NM = 0.15;
/** An arrival more than this far above the glide path (ft) at this distance (NM) is not stabilised and goes around. */
const UNSTABLE_CHECK_NM = 3;
const UNSTABLE_ABOVE_FT = 400;
/** Approach (simulator) hands arrivals to Tower between these distances from the threshold (NM). */
const APP_HANDOFF_MIN_NM = 8;
const APP_HANDOFF_MAX_NM = 10;
/** Departures leave the scope this far from the airport (metres, 10 NM - about the size of the Stuttgart control zone). */
const CTR_RADIUS_M = 10 * M_PER_NM;

interface DepartureRecord {
  airborneAt: number;
  wake: string;
  fix?: string;
}

/** A landing aircraft waiting this long (s) on the runway for its blocked exit takes another one. */
const EXIT_BLOCKED_S = 15;
/** An aircraft waiting this long (s) to cross a runway gets the next gap before the departures (AI Tower). */
const CROSSING_PRIORITY_S = 120;
/** For this long (s) after a crossing clearance, until the aircraft is on the runway, no departure lines up. */
const CROSSING_CLEARED_S = 30;

/** "Land after" (United Kingdom): the landing aircraft ahead must be this far down the runway when the follower is on short final (m). */
const LAND_AFTER_AHEAD_M = 700;
/** "Take off immediately or hold short": time from the holding point into the take-off roll (s). */
const IMMEDIATE_LINEUP_S = 25;

/** Stands (nearest first) an exit is checked against when the arrival has none assigned. */
const ONWARD_STANDS = 4;

export class TowerAI {
  /** Simulation time of the last take-off roll start. */
  lastTakeoffAt = -Infinity;
  /** The last departure from each runway (by physical runway, e.g. "08L/26R"). */
  private lastDepartures = new Map<string, DepartureRecord>();
  private inRunwayArea = new Set<string>();

  constructor(private readonly sim: Simulation) {}

  /** The runway end in use (with parallel runways: the first one). */
  get end(): RunwayEnd {
    return this.endFor(this.sim.runway);
  }

  /** All runway ends in use. */
  get ends(): RunwayEnd[] {
    return this.sim.runways.map((r) => this.endFor(r));
  }

  /**
   * The runway end a departure takes off from: when you staff Tower, the one in its clearance
   * (its assigned runway, even if the ATIS has changed since); otherwise the runway in use - the one
   * of its holding point, or its assigned one, with parallel runways.
   */
  departureEnd(ac: Aircraft): RunwayEnd {
    if (this.sim.userTower) return this.endFor(ac.runway);
    const hpName = ac.stoppedAt?.holdingPoint ?? (ac.routeDestination?.kind === 'holdingPoint' ? ac.routeDestination.name : undefined);
    const atHp = hpName ? this.sim.activeEndOn(this.sim.airport.holdingPoint(hpName)?.holdingPoint?.runway) : undefined;
    if (atHp) return this.endFor(atHp);
    return this.sim.isRunwayInUse(ac.runway) ? this.endFor(ac.runway) : this.end;
  }

  endFor(name: string | undefined): RunwayEnd {
    return this.sim.airport.runwayEnd(name ?? this.sim.runway) ?? this.sim.airport.runwayEnd(this.sim.runway)!;
  }

  /**
   * True if `p` is between the runway holding positions (runway + protected strip) of the given runway end, or of
   * any runway in use.
   */
  isInRunwayArea(p: { x: number; y: number }, end?: RunwayEnd): boolean {
    if (!end) return this.ends.some((e) => this.isInRunwayArea(p, e));
    const c = this.sim.airport.runwayCoordinates(end, p);
    return c.along > -60 && c.along < end.length + 60 && Math.abs(c.lateral) < 70;
  }

  /** The runway in use whose runway area `p` is in. */
  runwayAt(p: { x: number; y: number }): RunwayEnd | undefined {
    return this.ends.find((e) => this.isInRunwayArea(p, e));
  }

  /** Aircraft on the ground inside the runway area of one runway, or of any in use (optionally excluding one). */
  runwayOccupants(except?: Aircraft, end?: RunwayEnd): Aircraft[] {
    return this.sim.aircraft.filter((a) => a !== except && a.onGround && a.phase !== 'gone' && this.isInRunwayArea(a.pos, end));
  }

  /**
   * Lined up and waiting: standing still on the runway without a take-off clearance. Crossing the runway
   * elsewhere is allowed then (the take-off clearance has to wait until the crossing traffic is clear).
   */
  waitingLinedUp(a: Aircraft): boolean {
    return a.phase === 'lineup' && !a.takeoffCleared && !!a.stoppedAt && a.speed < 0.1;
  }

  /** For a crossing: the runway is busy, apart from aircraft lined up and waiting on it. */
  runwayBusyForCrossing(except: Aircraft, end: RunwayEnd): boolean {
    return (
      this.runwayOccupants(except, end).some((a) => !this.waitingLinedUp(a)) ||
      this.sim.aircraft.some((a) => a !== except && (a.phase === 'takeoff' || a.phase === 'landing' || (a.phase === 'lineup' && !this.waitingLinedUp(a))) && this.sameRunway(a, end))
    );
  }

  /** The physical runway an aircraft takes off from or lands on right now (rolling, landing or on final). */
  private usedRunway(a: Aircraft): string | undefined {
    if (a.phase === 'takeoff' || a.phase === 'lineup') return this.departureEnd(a).runway;
    if (a.phase === 'landing' || a.phase === 'approach') return this.endFor(a.runway).runway;
    return undefined;
  }

  /** True if `a` uses the runway of `end` (any runway when `end` is not given). */
  private sameRunway(a: Aircraft, end: RunwayEnd | undefined): boolean {
    return !end || this.usedRunway(a) === end.runway;
  }

  private crossingCache = new Map<string, number | null>();

  /** Distance along `own` (m from its threshold) where the centre line of the runway of `other` crosses it; undefined if they do not cross. */
  crossingAlong(own: RunwayEnd, other: RunwayEnd): number | undefined {
    const key = `${own.name}>${other.name}`;
    let x = this.crossingCache.get(key);
    if (x === undefined) {
      x = null;
      if (own.runway !== other.runway) {
        const u = headingVector(own.heading);
        const v = headingVector(other.heading);
        const den = u.x * v.y - u.y * v.x;
        if (Math.abs(den) > 0.2) {
          const d = sub(other.threshold, own.threshold);
          const t = (d.x * v.y - d.y * v.x) / den;
          const s = (d.x * u.y - d.y * u.x) / den;
          if (t >= 0 && t <= own.length && s >= 0 && s <= other.length) x = t;
        }
      }
      this.crossingCache.set(key, x);
    }
    return x ?? undefined;
  }

  /**
   * Crossing runways: `a` takes off (cleared or rolling) or lands on a runway in use that crosses the runway of `end`,
   * and has not passed the intersection yet.
   */
  crossingConflict(a: Aircraft, end: RunwayEnd): boolean {
    const rolling = a.phase === 'takeoff' || (a.phase === 'lineup' && a.takeoffCleared);
    if (!rolling && a.phase !== 'landing') return false;
    const own = rolling ? this.departureEnd(a) : this.endFor(a.runway);
    const x = this.crossingAlong(own, end);
    if (x === undefined) return false;
    return this.sim.airport.runwayCoordinates(own, a.pos).along < x + CROSSING_PASSED_M;
  }

  /**
   * Distance (NM) of the closest arrival still on final (to one runway, or any), Infinity if none. With `withinS` only
   * arrivals that reach the threshold within that many seconds (a light aircraft on a slow final counts later).
   */
  nearestArrivalNm(end?: RunwayEnd, withinS = Infinity): number {
    let best = Infinity;
    for (const a of this.sim.aircraft) {
      if (a.phase !== 'approach' || !this.sameRunway(a, end)) continue;
      if (withinS < Infinity && this.timeToThreshold(a) >= withinS) continue;
      best = Math.min(best, distance(a.pos, this.endFor(a.runway).threshold) / M_PER_NM);
    }
    return best;
  }

  /**
   * Seconds until the next arrival crosses its threshold (on one runway, or any; Infinity if none). With `crossing`
   * also the arrivals to a runway in use that crosses this one - counted from 1 NM final (see CROSSING_FINAL_S).
   */
  nextArrivalEta(end?: RunwayEnd, crossing = false): number {
    let best = Infinity;
    for (const a of this.sim.aircraft) {
      // VFR flights in the circuit count from the downwind on (not while told to extend it), then base and final.
      if (a.phase === 'vfr' && a.vfr) {
        const t = vfrLandingEta(this.sim, a);
        if (t !== undefined && (!end || this.sim.airport.runwayNameFor(a.vfr.runway) === end.runway)) best = Math.min(best, t);
        continue;
      }
      if (a.phase !== 'approach') continue;
      if (this.sameRunway(a, end)) best = Math.min(best, this.timeToThreshold(a));
      else if (crossing && end && this.crossingAlong(this.endFor(a.runway), end) !== undefined) best = Math.min(best, this.timeToThreshold(a) - CROSSING_FINAL_S);
    }
    return best;
  }

  /** The approach speed profile of an arrival (see approach.ts). */
  profileOf(ac: Aircraft): ApproachProfile {
    return (ac.approachProfile ??= approachProfile(ac.type.approachSpeedKt, this.sim.variation(`${ac.callsign}:ias`), this.sim.variation(`${ac.callsign}:reduce`)));
  }

  /** Seconds until an arrival crosses its threshold, flying its speed profile. */
  timeToThreshold(ac: Aircraft): number {
    const d = distance(ac.pos, this.endFor(ac.runway).threshold) / M_PER_NM;
    return timeOnFinalS(this.profileOf(ac), d, 0, ac.speed / KT_TO_MS, ac.speedRestriction);
  }

  /**
   * Number of aircraft waiting for a gap on a runway (one, or any): departures holding or about to reach a holding
   * point, and aircraft holding short of it to cross.
   */
  departureDemand(end?: RunwayEnd): number {
    // Crossing runways: a departure from the other runway needs a gap on this one too (to cross it on the way and
    // to pass the intersection on its take-off run - Köln/Bonn 31R + 24).
    const uses = (a: Aircraft) => !end || this.departureEnd(a).runway === end.runway || this.crossingAlong(this.departureEnd(a), end) !== undefined;
    const departures = this.sim.aircraft.filter((a) => a.category === 'departure' && (a.phase === 'holding' || (a.phase === 'taxi' && a.routeDestination?.kind === 'holdingPoint')) && uses(a)).length;
    // Aircraft waiting to cross the runway need a gap too (Tower asks Approach for one).
    const crossings = this.sim.aircraft.filter((a) => a.onGround && a.stoppedAt?.kind === 'runway' && (!end || a.stoppedAt.target === end.runway)).length;
    return departures + crossings;
  }

  /** Somebody on the runway (one, or any in use), or landing or taking off there. */
  runwayBusy(except?: Aircraft, end?: RunwayEnd): boolean {
    return (
      this.runwayOccupants(except, end).length > 0 ||
      // Lining up includes a backtrack that has not reached the runway yet.
      this.sim.aircraft.some((a) => a !== except && (a.phase === 'takeoff' || a.phase === 'landing' || a.phase === 'lineup') && this.sameRunway(a, end)) ||
      (!!end && this.sim.aircraft.some((a) => a !== except && this.crossingConflict(a, end)))
    );
  }

  update(dt: number): void {
    // When you staff Tower, this class only flies the aircraft: every clearance is yours.
    const user = this.sim.userTower;
    for (const ac of this.sim.aircraft) {
      switch (ac.phase) {
        case 'approach':
          this.flyApproach(ac, dt);
          break;
        case 'landing':
          this.checkVacating(ac);
          break;
        case 'holding':
          // Line-up (or take-off) clearance received: enter the runway once any condition ("behind ...") is met.
          // The crew does not enter the runway while another aircraft is lined up or still on the runway near its entry.
          // Nor past a lit stop bar (LVP): it waits until you switch it off.
          if (user && ac.lineUpCleared && !ac.giveWayTo && !ac.holdPosition && ac.frequency === this.sim.stationFor('tower') && !this.entryBlocked(ac) && !litStopBarAhead(this.sim, ac, 6)) {
            const err = this.lineUp(ac);
            if (err) {
              ac.lineUpCleared = ac.takeoffCleared = false;
              call(this.sim, ac, 'departure', `${this.sim.tel(ac)}, unable, ${err}`);
            }
          }
          break;
        case 'lineup':
          if (user) {
            // The crew rolls when cleared - but not with traffic on the runway in front of it.
            if (ac.stoppedAt && ac.takeoffCleared && !ac.holdPosition && !ac.giveWayTo && this.sim.time >= ac.timerUntil && this.runwayClearFor(ac)) this.startTakeoff(ac);
            // Cleared for take-off while lining up: a rolling take-off, without stopping on the runway.
            else if (!ac.stoppedAt && this.rollingTakeoff(ac)) this.startTakeoff(ac);
          } else if (ac.stoppedAt && this.sim.time >= ac.timerUntil && this.canTakeOff(ac)) this.startTakeoff(ac);
          break;
        case 'takeoff':
          this.takeoffRoll(ac, dt);
          break;
        case 'climb':
        case 'goAround':
          this.climbOut(ac, dt);
          break;
        case 'vfr':
          updateVfrFlight(this.sim, ac, dt);
          break;
        case 'taxi':
          // Aircraft already with the tower that hold short of the runway on their route get a crossing.
          if (!user && ac.frequency === this.sim.stationFor('tower') && ac.stoppedAt?.kind === 'runway' && this.crossingFree(ac.stoppedAt.target)) {
            ac.clearedToCross.add(ac.stoppedAt.target);
            clearStopBarsFor(this.sim, ac, false);
            ac.stoppedAt = undefined;
          }
          break;
      }
    }
    if (!user) this.handBackToGround();
    this.sequenceDepartures();
    this.detectIncursions();
  }

  /** A runway (physical name) may be crossed now: not in use, or nobody on it and no arrival within CROSSING_GAP_S. */
  crossingFree(runway: string): boolean {
    const active = this.sim.activeEndOn(runway);
    if (!active) return true;
    const end = this.endFor(active);
    // Nor while a departure on it is cleared for take-off or line-up and not yet airborne.
    // (Also one the AI Tower is lining up: phase 'lineup' without the clearance flag.)
    const cleared = this.sim.aircraft.some((a) => a.onGround && (a.takeoffCleared || a.lineUpCleared || a.phase === 'lineup') && this.sim.airport.runwayNameFor(a.runway ?? '') === runway);
    return !cleared && !this.runwayBusy(undefined, end) && this.nextArrivalEta(end) > CROSSING_GAP_S;
  }

  /**
   * AI Tower (e.g. after you switched the Tower frequency off): arrivals that
   * have vacated and aircraft that have crossed the runway go to Ground.
   */
  private handBackToGround(): void {
    const sim = this.sim;
    const tower = sim.stationFor('tower');
    if (tower === sim.stationFor('ground')) return;
    for (const ac of sim.aircraft) {
      if (ac.frequency !== tower || !ac.onGround || ac.phase !== 'taxi') continue;
      const vacated = ac.category === 'arrival' && !ac.route;
      const crossed = (ac.crossingWithTower === 'crossing' && !this.isInRunwayArea(ac.pos)) || (ac.category !== 'departure' && ac.clearedToCross.size > 0);
      if (!vacated && !crossed) continue;
      ac.crossingWithTower = undefined;
      ac.frequency = sim.stationFor('ground');
      ac.request = null;
      sim.frequency.release(ac.callsign);
    }
  }

  // ------------------------------------------------------------------ arrivals

  /** Places an arrival on the extended centreline `distanceNm` from the threshold. */
  setupApproach(ac: Aircraft, distanceNm: number, runway = this.sim.runway): void {
    const end = this.endFor(runway);
    const back = headingVector((end.heading + 180) % 360);
    const d = distanceNm * M_PER_NM;
    ac.pos = add(end.threshold, scale(back, d));
    ac.heading = end.heading;
    ac.runway = end.name;
    ac.flightPlan.runway = end.name;
    ac.speed = targetSpeedKt(this.profileOf(ac), distanceNm, ac.speedRestriction) * KT_TO_MS;
    ac.altitudeFt = end.elevationFt + 50 + (d * GLIDE_SLOPE) / M_PER_FT;
    ac.onGround = false;
    ac.phase = 'approach';
    // Far out the arrival is still with Approach; it is handed to Tower at 7-9 NM.
    ac.approachHandoffNm = APP_HANDOFF_MIN_NM + (APP_HANDOFF_MAX_NM - APP_HANDOFF_MIN_NM) * this.sim.variation(`${ac.callsign}:app`);
    ac.frequency = distanceNm > ac.approachHandoffNm && this.sim.airport.station('APP') ? 'APP' : this.sim.stationFor('tower');
  }

  private flyApproach(ac: Aircraft, dt: number): void {
    const end = this.endFor(ac.runway);
    // Speed control: the speed profile on final (intercept speed, 160 kt until 4 NM, then the final
    // approach speed), or an instructed speed until the given distance.
    const p = this.profileOf(ac);
    const distNm = this.sim.distanceToThresholdNm(ac);
    const past = this.sim.airport.runwayCoordinates(end, ac.pos).along - this.sim.airport.runwayCoordinates(end, end.threshold).along;
    if (past > 0) {
      // The flare: between the threshold and the touchdown point the ground speed falls to the touchdown speed.
      const left = Math.max(1, TOUCHDOWN_DISTANCE - past);
      ac.speed += (this.touchdownSpeed(ac, end) - ac.speed) * Math.min(1, (ac.speed * dt) / left);
    } else {
      ac.speed = stepSpeedKt(ac.speed / KT_TO_MS, targetSpeedKt(p, distNm, ac.speedRestriction), distNm, p, dt) * KT_TO_MS;
    }
    moveFree(ac, dt);
    // The simulator's Approach hands the arrival to Tower; when you work Approach that is your job (radar.ts).
    if (ac.frequency === 'APP' && !radarActive(this.sim) && this.sim.distanceToThresholdNm(ac) <= (ac.approachHandoffNm ?? APP_HANDOFF_MAX_NM)) ac.frequency = this.sim.stationFor('tower');
    const c = this.sim.airport.runwayCoordinates(end, ac.pos);
    const toThreshold = this.sim.airport.runwayCoordinates(end, end.threshold).along - c.along;
    // On the glide path; an arrival vectored onto the final from below stays level until it meets the glide path, one
    // above it descends up to 1000 ft/min faster than the glide path until it is on it.
    const glide = end.elevationFt + Math.max(0, 50 + (toThreshold * GLIDE_SLOPE) / M_PER_FT);
    const glideFpm = (ac.speed * GLIDE_SLOPE * 60) / M_PER_FT;
    if (ac.altitudeFt > glide) {
      ac.altitudeFt = Math.max(glide, ac.altitudeFt - ((glideFpm + 1000) / 60) * dt);
      ac.verticalSpeedFpm = ac.altitudeFt > glide ? -(glideFpm + 1000) : -glideFpm;
    } else if (ac.altitudeFt < glide - 1) {
      ac.verticalSpeedFpm = 0;
    } else {
      ac.altitudeFt = glide;
      ac.verticalSpeedFpm = -glideFpm;
    }

    // Still no landing clearance at one mile: the crew asks once more (also if it is waiting for an answer).
    const towerFreq = ac.frequency === this.sim.stationFor('tower');
    if (this.sim.userTower && towerFreq && !ac.landingCleared && !ac.landingAsked && toThreshold < M_PER_NM && !this.sim.frequency.hasQueued(ac.callsign)) {
      ac.landingAsked = true;
      call(this.sim, ac, 'landing', `${this.sim.tel(ac)}, one mile final, request landing clearance`);
    }
    // No landing clearance (you staff Tower): the crew goes around only just before the threshold.
    if (toThreshold < NO_CLEARANCE_GO_AROUND_NM * M_PER_NM && toThreshold > 0 && this.sim.userTower && !ac.landingCleared && ac.frequency !== 'APP') {
      this.goAround(ac);
      return;
    }
    // Not stabilised (still far above the glide path at 3 NM, e.g. vectored onto the final too high): go around.
    // (Not a VFR flight out of the circuit: it is on a steep visual final by design.)
    if (toThreshold < UNSTABLE_CHECK_NM * M_PER_NM && toThreshold > 0 && ac.altitudeFt > glide + UNSTABLE_ABOVE_FT && !ac.vfr) {
      this.unstableGoAround(ac);
      return;
    }
    // Thunderstorm overhead: windshear or too much tailwind - the crew goes around (once per approach).
    if (!ac.weatherChecked && toThreshold < WEATHER_DECISION_NM * M_PER_NM && toThreshold > 0) {
      ac.weatherChecked = true;
      const reason = weatherGoAround(this.sim, ac.callsign, end.name);
      if (reason) {
        this.weatherGoAround(ac, reason);
        return;
      }
    }
    // Special event: the crew goes around on its own (not stable at 500-1000 ft, a flap or gear indication ...).
    if (!ac.crewGoAroundChecked && !ac.vfr && toThreshold > 0 && toThreshold < CREW_GO_AROUND_NM * M_PER_NM) {
      ac.crewGoAroundChecked = true;
      const forced = this.sim.forceCrewGoAround && !ac.emergency;
      if (forced) this.sim.forceCrewGoAround = false;
      if (forced || (this.sim.eventFactor > 0 && !ac.emergency && !ac.goneAround && this.sim.variation(`${ac.callsign}:crewGoAround`) < CREW_GO_AROUND_CHANCE * this.sim.eventFactor)) {
        this.crewGoAround(ac, CREW_GO_AROUND_REASONS[Math.floor(this.sim.variation(`${ac.callsign}:crewGoAroundWhy`) * CREW_GO_AROUND_REASONS.length) % CREW_GO_AROUND_REASONS.length]);
        return;
      }
    }
    // Crossing runway in use: the intersection must be clear by 1 NM final, else the crew goes around.
    if (toThreshold < CROSSING_GO_AROUND_NM * M_PER_NM && toThreshold > 0) {
      const crossing = this.sim.aircraft.find((o) => o !== ac && this.crossingConflict(o, end));
      if (crossing) {
        this.goAround(ac, crossing);
        return;
      }
    }
    // Runway inspection after a bird strike: the vehicle is on the runway - go around (no penalty).
    if (toThreshold < GO_AROUND_CHECK_NM * M_PER_NM && toThreshold > 0 && runwayUnderInspection(this.sim, end.runway)) {
      this.inspectionGoAround(ac);
      return;
    }
    // Short final with the runway not clear: go around.
    if (toThreshold < GO_AROUND_CHECK_NM * M_PER_NM && toThreshold > 0) {
      const blocker = this.landingBlocker(ac, end);
      if (blocker) {
        this.goAround(ac, blocker);
        return;
      }
    }
    // A VFR flight cleared for a low approach climbs away over the threshold (50 ft) into the circuit.
    if (ac.vfr && toThreshold < 0 && ac.vfr.intention === 'lowApproach' && vfrLowApproach(this.sim, ac)) {
      checkWakeCaution(this.sim, ac, end, 'flew a low approach');
      return;
    }
    if (toThreshold < -TOUCHDOWN_DISTANCE) this.touchdown(ac);
  }

  /**
   * Returns the aircraft that prevents a landing, if any:
   *  - any aircraft on the ground inside the runway area, except
   *  - a departure that is already rolling and far enough down the runway to be airborne
   *    and beyond 2400 m when the arrival crosses the threshold (reduced runway separation).
   */
  private landingBlocker(ac: Aircraft, end: RunwayEnd): Aircraft | undefined {
    // "Land after": the crew keeps its own distance from that aircraft once it has rolled well down the runway.
    const ownDistance = (o: Aircraft) =>
      ac.landAfter === o.callsign && ['landing', 'vacating', 'taxi'].includes(o.phase) && this.sim.airport.runwayCoordinates(end, o.pos).along > LAND_AFTER_AHEAD_M;
    for (const o of this.runwayOccupants(ac, end)) {
      if (ownDistance(o)) continue;
      if (o.phase === 'takeoff') {
        const along = this.sim.airport.runwayCoordinates(end, o.pos).along;
        if (along > RRSM_DISTANCE / 2 || o.speed > 100 * KT_TO_MS) continue;
      }
      return o;
    }
    // An arrival just ahead on the same final that has not touched down yet (a VFR flight that turned in close in
    // front): it will still be on the runway.
    const toThreshold = (p: { x: number; y: number }) => this.sim.airport.runwayCoordinates(end, end.threshold).along - this.sim.airport.runwayCoordinates(end, p).along;
    const own = toThreshold(ac.pos);
    return this.sim.aircraft.find(
      (o) =>
        o !== ac &&
        !ownDistance(o) &&
        ((o.phase === 'landing' && this.sameRunway(o, end)) ||
          (o.phase === 'approach' && o.runway === end.name && toThreshold(o.pos) < own && toThreshold(o.pos) > -TOUCHDOWN_DISTANCE - 100) ||
          this.crossingConflict(o, end))
    );
  }

  /** The crew goes around on its own: runway occupied, or (you staff Tower) no landing clearance. */
  private goAround(ac: Aircraft, culprit?: Aircraft): void {
    ac.phase = 'goAround';
    ac.verticalSpeedFpm = 2000;
    ac.landingCleared = false;
    const quiet = this.sim.heardOnly(ac);
    if (ac.goAroundExpected) {
      // "Prepare for possible go-around": you had it in mind - it counts like one you instructed.
      this.sim.stats.goAroundsInstructed++;
      this.sim.updateScore();
      if (!quiet) this.sim.system(`${ac.callsign} went around - ${culprit ? `runway occupied by ${culprit.callsign}` : 'no landing clearance'} (you had prepared the crew for it).`, 'warning', ac.callsign);
    } else if (culprit) this.sim.incident('goAround', `${ac.callsign} went around - runway occupied by ${culprit.callsign}.`, [ac.callsign, culprit.callsign], quiet);
    else this.sim.incident('goAround', `${ac.callsign} went around - no landing clearance.`, [ac.callsign], quiet);
    // A VFR flight goes around into the circuit and stays with Tower.
    if (ac.vfr) return vfrGoAround(this.sim, ac, `${this.sim.tel(ac)}, going around${culprit ? '' : ', no landing clearance received'}`);
    if (this.sim.isOnMyFrequency(ac)) call(this.sim, ac, 'radar', `${this.sim.tel(ac)}, going around${culprit ? '' : ', no landing clearance received'}`);
    this.missedApproach(ac);
  }

  /** The missed approach of an IFR flight: its stand is given back, and it returns for another approach (traffic.ts). */
  private missedApproach(ac: Aircraft): void {
    ac.assignedStand = undefined;
    ac.handoffWhen = undefined;
    ac.landAfter = undefined;
    ac.goAroundExpected = undefined;
    this.sim.traffic.returnAfterGoAround(ac);
  }

  /** Go-around in a thunderstorm (windshear, tailwind): the weather's fault, not the controller's. */
  private weatherGoAround(ac: Aircraft, reason: 'windshear' | 'tailwind'): void {
    const sim = this.sim;
    ac.phase = 'goAround';
    ac.verticalSpeedFpm = 2000;
    ac.landingCleared = false;
    sim.stats.weatherGoArounds++;
    const why = reason === 'windshear' ? 'windshear' : `tailwind out of limits on runway ${ac.runway ?? this.end.name}`;
    if (!sim.heardOnly(ac)) sim.system(`${ac.callsign} went around - ${why} (weather, no penalty).`, 'warning', ac.callsign);
    const text = `${sim.tel(ac)}, going around, ${reason === 'windshear' ? 'windshear' : 'tailwind out of limits'}`;
    if (ac.vfr) return vfrGoAround(sim, ac, text);
    if (sim.isOnMyFrequency(ac)) call(sim, ac, 'radar', text);
    this.missedApproach(ac);
  }

  /** Go-around because the runway is being inspected after a bird strike: not the controller's fault. */
  private inspectionGoAround(ac: Aircraft): void {
    const sim = this.sim;
    ac.phase = 'goAround';
    ac.verticalSpeedFpm = 2000;
    ac.landingCleared = false;
    if (!sim.heardOnly(ac)) sim.system(`${ac.callsign} went around - runway inspection in progress (no penalty).`, 'warning', ac.callsign);
    const text = `${sim.tel(ac)}, going around, vehicle on the runway`;
    if (ac.vfr) return vfrGoAround(sim, ac, text);
    if (sim.isOnMyFrequency(ac)) call(sim, ac, 'radar', text);
    this.missedApproach(ac);
  }

  /** Unstable approach (too high on final): the crew goes around - the fault of whoever vectored it. */
  private unstableGoAround(ac: Aircraft): void {
    ac.phase = 'goAround';
    ac.verticalSpeedFpm = 2000;
    ac.landingCleared = false;
    this.sim.incident('goAround', `${ac.callsign} went around - unstable approach, too high on final.`, [ac.callsign], this.sim.heardOnly(ac));
    if (this.sim.isOnMyFrequency(ac)) call(this.sim, ac, 'radar', `${this.sim.tel(ac)}, going around, unstable approach`);
    this.missedApproach(ac);
  }

  /** A go-around the crew decides on its own (special event): nobody's fault. */
  private crewGoAround(ac: Aircraft, reason: string): void {
    const sim = this.sim;
    ac.phase = 'goAround';
    ac.verticalSpeedFpm = 2000;
    ac.landingCleared = false;
    sim.stats.crewGoArounds++;
    if (!sim.heardOnly(ac)) sim.system(`${ac.callsign} went around - ${reason} (the crew's decision, no penalty).`, 'warning', ac.callsign);
    if (sim.isOnMyFrequency(ac)) call(sim, ac, 'radar', `${sim.tel(ac)}, going around, ${reason}`);
    this.missedApproach(ac);
  }

  /** "Go around" from Tower: costs less than a go-around the crew has to make on its own. */
  instructGoAround(ac: Aircraft): void {
    ac.phase = 'goAround';
    ac.verticalSpeedFpm = 2000;
    ac.landingCleared = false;
    this.sim.stats.goAroundsInstructed++;
    this.sim.updateScore();
    if (ac.vfr) return vfrGoAround(this.sim, ac);
    this.missedApproach(ac);
  }

  /**
   * Another aircraft on the runway within 400 m of this departure's entry (and not rolling away). An
   * aircraft lined up elsewhere does not block it: departures from different entries (full length A,
   * intersection B) may line up at the same time.
   */
  private entryBlocked(ac: Aircraft): boolean {
    const end = this.departureEnd(ac);
    const here = this.sim.airport.runwayCoordinates(end, ac.pos).along;
    const near = (p: { x: number; y: number }) => Math.abs(this.sim.airport.runwayCoordinates(end, p).along - here) < 400;
    // Lined up and waiting behind this entry (e.g. at the full-length entry B1 while this one enters at the
    // intersection B2) without a take-off clearance: no obstacle - this departure goes first, and the one behind
    // does not roll while it is on the runway in front of it (runwayBusyForDeparture).
    const waitingBehind = (o: Aircraft) =>
      o.phase === 'lineup' && !!o.stoppedAt && !o.takeoffCleared && o.speed < 0.5 && this.sim.airport.runwayCoordinates(end, o.pos).along < here - ENTRY_BEHIND_M;
    // Also an aircraft that is just lining up from the other side (K / Y share the same runway point):
    // it may not have reached the runway yet, but its line-up point is.
    if (this.sim.aircraft.some((o) => o !== ac && o.phase === 'lineup' && !waitingBehind(o) && this.sameRunway(o, end) && o.path && near(o.path.pointAt(o.path.length)))) return true;
    // Taking off from behind this entry (it will roll past it) - or about to (lined up with its take-off clearance):
    // not in front of it. Only one already past the entry rolls away from it.
    const along = (p: { x: number; y: number }) => this.sim.airport.runwayCoordinates(end, p).along;
    if (this.sim.aircraft.some((o) => o !== ac && this.sameRunway(o, end) && ((o.phase === 'takeoff' && o.onGround) || (o.phase === 'lineup' && o.takeoffCleared)) && along(o.pos) < here)) return true;
    return this.runwayOccupants(ac, end).some((o) => {
      if (o.phase === 'takeoff' || waitingBehind(o)) return false;
      return near(o.pos);
    });
  }

  /** Runway free in front of a departure: nobody on the runway ahead of it, nobody landing or taking off. */
  private runwayClearFor(ac: Aircraft): boolean {
    return !this.runwayBusyForDeparture(ac);
  }

  /** Where a departure starts its take-off run, along the runway (metres from the start of the departure end). */
  private departureStartAlong(ac: Aircraft): number {
    const end = this.departureEnd(ac);
    const hpName = ac.stoppedAt?.holdingPoint ?? (ac.routeDestination?.kind === 'holdingPoint' ? ac.routeDestination.name : undefined);
    const hp = ac.phase === 'lineup' || ac.phase === 'takeoff' ? undefined : hpName ? this.sim.airport.holdingPoint(hpName) : undefined;
    return this.sim.airport.runwayCoordinates(end, hp?.pos ?? ac.pos).along;
  }

  /**
   * The runway is occupied for this departure: somebody landing or taking off, or an aircraft on the
   * runway ahead of its start point. Aircraft standing behind it (e.g. lined up at the full-length
   * entry A while it departs from intersection B) do not count - its take-off run is in front of them.
   */
  runwayBusyForDeparture(ac: Aircraft): boolean {
    const end = this.departureEnd(ac);
    if (this.sim.aircraft.some((a) => a !== ac && (((a.phase === 'takeoff' || a.phase === 'landing') && this.sameRunway(a, end)) || this.crossingConflict(a, end)))) return true;
    const start = this.departureStartAlong(ac);
    // Somebody lining up in front of it (e.g. at an intersection) - perhaps not on the runway yet, but its line-up point is.
    const along = (p: { x: number; y: number }) => this.sim.airport.runwayCoordinates(end, p).along;
    if (this.sim.aircraft.some((o) => o !== ac && o.phase === 'lineup' && !o.stoppedAt && this.sameRunway(o, end) && o.path && along(o.path.pointAt(o.path.length)) >= start - BEHIND_MARGIN_M)) return true;
    return this.runwayOccupants(ac, end).some((o) => {
      const standing = o.phase === 'lineup' || o.phase === 'holding' || o.speed < 1;
      return !(standing && this.sim.airport.runwayCoordinates(end, o.pos).along < start - BEHIND_MARGIN_M);
    });
  }

  /**
   * Ground speed at the touchdown (m/s): the final approach speed less what the flare costs and the headwind component
   * of the surface wind (a tailwind adds to it), with the gust increment kept to the touchdown. The final approach
   * itself is flown without wind.
   */
  private touchdownSpeed(ac: Aircraft, end: RunwayEnd): number {
    const wind = this.sim.observedWind;
    const head = this.sim.windComponents(end.name, wind).headwind;
    const gust = Math.min(MAX_GUST_INCREMENT_KT, Math.max(0, (wind.gustKt ?? 0) - wind.speedKt));
    const kt = ac.type.approachSpeedKt - FLARE_LOSS_KT - head + gust;
    return Math.max(ac.type.approachSpeedKt * 0.6, kt) * KT_TO_MS;
  }

  private touchdown(ac: Aircraft): void {
    const end = this.endFor(ac.runway);
    checkWakeCaution(this.sim, ac, end, 'landed');
    ac.touchdownAt = this.sim.time;
    // A touch-and-go of a VFR flight in the circuit: the take-off roll goes on from here.
    if (ac.vfr && vfrTouchdown(this.sim, ac, end)) return;
    ac.onGround = true;
    ac.altitudeFt = end.elevationFt;
    ac.verticalSpeedFpm = 0;
    onTouchdown(this.sim, ac, end);
    // Every crew brakes a little differently: 1.2-2.0 m/s^2, and now and then rolls on to the next exit.
    const v = (k: string) => this.sim.variation(`${ac.callsign}:${k}:${Math.round(this.sim.time)}`);
    const preferSouth = this.sim.rng.chance(0.15);
    // "Expedite vacating": firm braking for the first exit, no long landing roll.
    if (ac.expediteVacating) this.planRollout(ac, end, FIRM_BRAKING_DECEL, preferSouth);
    else this.planRollout(ac, end, ROLLOUT_DECEL * (0.75 + 0.5 * v('decel')), preferSouth, v('long') < 0.2);
  }

  /** "Expedite vacating" (on final or while rolling out). */
  expediteVacating(ac: Aircraft): void {
    ac.expediteVacating = true;
    this.replanExit(ac);
  }

  /** Plans the exit of a landing aircraft again after an instruction (still on the runway centre line only). */
  replanExit(ac: Aircraft): void {
    if (ac.phase !== 'landing') return;
    const end = this.endFor(ac.runway);
    if (Math.abs(this.sim.airport.runwayCoordinates(end, ac.pos).lateral) > 8) return;
    this.planRollout(ac, end, ac.expediteVacating ? FIRM_BRAKING_DECEL : ROLLOUT_DECEL, false);
  }

  /**
   * Plans the roll-out to the first exit that can be reached at the given
   * deceleration and puts the aircraft into phase 'landing'.
   */
  private onwardCache = new Map<string, number>();

  /** True if an aircraft can taxi from the end of this exit to its stand (or a free one that fits) without turning around. */
  private leadsToStand(path: string[], ac: Aircraft): boolean {
    return this.onwardLength(path, ac) < Infinity;
  }

  /**
   * True if the exit itself (behind the runway holding point) and the taxi from its end to the stand follow the
   * standard taxi flows of the runway in use (always where there are none). The end of an exit that runs right beside
   * a taxiway with a flow (closer than FLOW_LANE_M, about parallel) is on that taxiway for the traffic on it: San Diego
   * 27, the angled exits B6, B8 and B9 end beside B heading west - against the departures - so they do not.
   */
  private followsFlows(path: string[], ac: Aircraft): boolean {
    const runway = this.sim.isRunwayInUse(ac.runway) ? ac.runway! : this.sim.runway;
    const flows = this.sim.airport.flowVectors(runway);
    if (!flows.size) return true;
    for (let i = 2; i < path.length; i++) {
      const a = this.sim.airport.node(path[i - 1]);
      const b = this.sim.airport.node(path[i]);
      const dir = normalize(sub(b.pos, a.pos));
      const edge = a.edges.find((e) => e.from === b || e.to === b);
      const flow = edge ? flows.get(edge.name.toUpperCase()) : undefined;
      if (flow && dot(flow, dir) < -0.5) return false;
      const mid = scale(add(a.pos, b.pos), 0.5);
      for (const lane of this.flowLanes(runway)) {
        if (dot(lane.flow, dir) < -0.5 && Math.abs(dot(lane.dir, dir)) > 0.85 && projectOnSegment(mid, lane.a, lane.b).dist < FLOW_LANE_M) return false;
      }
    }
    return this.onwardLength(path, ac, runway) < Infinity;
  }

  private flowLaneCache = new Map<string, { a: Vec2; b: Vec2; dir: Vec2; flow: Vec2 }[]>();

  /** The straight pieces of the taxiways with a standard flow when this runway is in use, with their flow direction. */
  private flowLanes(runway: string): { a: Vec2; b: Vec2; dir: Vec2; flow: Vec2 }[] {
    let lanes = this.flowLaneCache.get(runway);
    if (lanes) return lanes;
    lanes = [];
    const flows = this.sim.airport.flowVectors(runway);
    for (const e of this.sim.airport.edges) {
      const flow = flows.get(e.name.toUpperCase());
      if (!flow) continue;
      const pts = [e.from.pos, ...e.shape, e.to.pos];
      for (let k = 1; k < pts.length; k++) if (distance(pts[k - 1], pts[k]) > 0.5) lanes.push({ a: pts[k - 1], b: pts[k], dir: normalize(sub(pts[k], pts[k - 1])), flow });
    }
    this.flowLaneCache.set(runway, lanes);
    return lanes;
  }

  /**
   * Length of the taxi route from the end of this exit to the stand without turning around (Infinity: none; 0: no
   * stand fits at all). Without an assigned stand: to the nearest of the free stands that fit - or, with none free,
   * of all stands that fit (it waits for one of them). With `flowRunway`: only along the standard taxi flows of
   * that runway.
   */
  private onwardLength(path: string[], ac: Aircraft, flowRunway?: string): number {
    const sim = this.sim;
    const assigned = ac.assignedStand ? sim.airport.stand(ac.assignedStand) : undefined;
    const end = sim.airport.node(path[path.length - 1]).pos;
    let stands = assigned ? [assigned] : sim.freeStands(ac.type.wingspanM, undefined, ac);
    if (!stands.length) stands = [...sim.airport.stands.values()].filter((s) => s.maxWingspanM >= ac.type.wingspanM);
    if (!stands.length) return 0;
    stands = [...stands].sort((a, b) => distance(a.pos, end) - distance(b.pos, end)).slice(0, ONWARD_STANDS);
    let best = Infinity;
    for (const stand of stands) {
      const key = `${path.join('>')}|${stand.id}|${ac.type.wingspanM}|${flowRunway ?? ''}`;
      let ok = this.onwardCache.get(key);
      if (ok === undefined) {
        const before = sim.airport.node(path[path.length - 2]).pos;
        const heading = (Math.atan2(end.x - before.x, end.y - before.y) * 180) / Math.PI;
        const flows = flowRunway ? { flows: sim.airport.flowVectors(flowRunway), strictFlows: true } : {};
        const r = findRoute(sim.airport, { position: end, heading: (heading + 360) % 360 }, stand.node, [], { wingspanM: ac.type.wingspanM, allowUTurn: ac.type.wingspanM <= 25, ...flows });
        ok = isRouteError(r) || r.requiresUTurn ? Infinity : r.length;
        this.onwardCache.set(key, ok);
      }
      best = Math.min(best, ok);
    }
    return best;
  }

  private planRollout(ac: Aircraft, end: RunwayEnd, decel: number, preferSouth: boolean, longRoll = false, brakeNow = false): void {
    const sim = this.sim;
    // A rejected take-off: the clearances are used up (a new departure needs new ones).
    if (brakeNow) ac.lineUpCleared = ac.takeoffCleared = ac.backtrackCleared = ac.immediateTakeoff = false;
    ac.phase = 'landing';
    const here = sim.airport.runwayCoordinates(end, ac.pos).along;
    const v0 = ac.speed;
    let all = sim.airport
      .exits(end.name)
      // Closed taxiways (construction works) cannot be used to vacate.
      .filter((ex) => !sim.airport.closedTaxiways.has(ex.name.toUpperCase()))
      // Nor exits too narrow for the aircraft.
      .filter((ex) => this.exitFits(ex.path, ac.type.wingspanM))
      .map((ex) => {
        const node = sim.airport.node(ex.path[0]);
        const along = sim.airport.runwayCoordinates(end, node.pos).along;
        const vary = ac.expediteVacating ? 1 : sim.variation(`${ac.callsign}:${ex.name}:${Math.round(sim.time)}`);
        const vExit = (ex.rapid ? 20 + 8 * vary : 11 + 5 * vary) * KT_TO_MS;
        const needed = (v0 * v0 - vExit * vExit) / (2 * decel);
        return { ex, node, along, vExit, ok: along - here >= needed, south: ex.path[1].endsWith('2') };
      });
    // Don't take an exit that is blocked by an aircraft waiting behind its holding point, or by a departure
    // holding at it (an exit that is also a departure entry) - not by one taxiing past, it is gone before the arrival
    // gets there - unless every exit the aircraft could still make, even braking hard, is blocked: then it rolls on to
    // one of them rather than plan one it cannot make (Jackson Hole 19: a light aircraft waiting behind A1 for Ground
    // and a departure taxiing past A2 left only A3, already behind an A321 touching down - it turned off there at
    // 70 kt on paper and taxied back round B1 against the departures).
    const unblocked = all.filter((c) => {
      const stop = sim.airport.node(c.ex.path[c.ex.path.length - 1]).pos;
      const hp = sim.airport.node(c.ex.path[1]);
      return !sim.aircraft.some((o) => o !== ac && o.onGround && ((distance(o.pos, stop) < 70 && o.speed < EXIT_BLOCKING_SPEED) || o.stoppedAt?.nodeId === hp.id));
    });
    const makeable = (c: (typeof all)[number]) => c.along > here + 5 && (brakeNow || c.along - here >= (v0 * v0 - c.vExit * c.vExit) / (2 * HARD_BRAKING_DECEL));
    if (unblocked.some(makeable) || !all.some(makeable)) all = unblocked;
    // Nor one whose taxiway leads head-on into an aircraft taxiing out along it towards the runway (Memmingen 24: a
    // departure on its way to holding point N) - Tower has the arrival roll on to another exit, if there is one ahead.
    const clear = all.filter((c) => !this.exitAgainstTaxiing(c.ex.path, ac));
    if (clear.some((c) => c.along > here + 5)) all = clear;
    // Tower: "hold short of B" - not an exit from which the crew could not stop clear of B, if another one is left.
    const hs = ac.vacateHoldShort;
    if (hs) {
      const fits = all.filter((c) => exitHoldShortCheck(sim.airport, c.ex.path, hs, ac.type.lengthM) !== 'noRoom');
      if (fits.some((c) => c.along > here + 5)) all = fits;
    }
    const candidates = all.filter((c) => c.along > here + 5).sort((a, b) => a.along - b.along);
    let usable = candidates.filter((c) => c.ok);
    // A long landing roll: the first exit that could be made is passed.
    if (longRoll && usable.length > 1) usable = usable.slice(1);
    // Tower: "vacate via E" - taken if it can still be reached.
    // "Take first left": the first exit on that side it can make (counting the places on the runway, not the branches).
    const bySide = ac.requestedExitSide;
    const sideOf = (c: (typeof all)[number]) => (sim.airport.runwayCoordinates(end, sim.airport.node(c.ex.path[1]).pos).lateral > 0 ? 'left' : 'right');
    const onSide = bySide?.side ? usable.filter((c) => sideOf(c) === bySide.side).filter((c, i, list) => list.findIndex((d) => d.node === c.node) === i) : [];
    const requested = ac.requestedExit ? usable.find((c) => c.ex.name.toUpperCase() === ac.requestedExit) : bySide?.side ? onSide[Math.min(bySide.nth, onSide.length) - 1] : undefined;
    // Crews take an exit from which they can taxi on to their stand without turning around (some lead only
    // to taxiways too narrow for them).
    // ... but not one from which the way on (roll-out and taxi) is a detour, much longer than from a later exit (Jackson
    // Hole 19: the northern fillet of A2 leads round the loop at B1 back to the terminal while the southern one is
    // blocked by a departure starting up there - the crew rolls on to A1).
    const leading = usable.filter((c) => this.leadsToStand(c.ex.path, ac));
    const wayOn = (c: (typeof usable)[number]) => c.along + this.onwardLength(c.ex.path, ac);
    const shortest = Math.min(...leading.map(wayOn));
    // A light aircraft turns off at the first exit it makes that leads on to its parking position (it slows down
    // quickly; rolling on at taxi speed would only keep the runway occupied for the traffic behind it in the circuit).
    const light = ac.type.wake === 'L' && ac.type.silhouette !== 'bizjet';
    // (Where the airport has standard taxi flows: the first from which it taxis on with them, if it makes one - Jackson
    // Hole 19: on to A1 for the FBO rather than off at A3 and back south on A against the departures.)
    const lightWithFlow = light ? leading.filter((c) => this.followsFlows(c.ex.path, ac)).slice(0, 1) : [];
    const onward = light ? (lightWithFlow.length ? lightWithFlow : leading.slice(0, 1)) : leading.filter((c) => wayOn(c) <= shortest + DETOUR_M);
    // Where the airport has standard taxi flows, they plan an exit from which they taxi on with the flows, if they
    // can make one (San Diego, runway 27: Terminal 2 arrivals roll on to B9 or B10 instead of turning off early and
    // taxiing back west on B against the departures).
    const withFlow = light ? onward : onward.filter((c) => this.followsFlows(c.ex.path, ac));
    // Backtrack: to an exit behind the stopping point (exits marked for it) when the requested exit is
    // behind, when no exit ahead can be made, or when none ahead leads on to the stand.
    if (!requested && !brakeNow) {
      const stopAlong = Math.min(end.length - BACKTRACK_TURN_ALONG - 20, here + (v0 * v0) / (2 * decel) + 30);
      const behind = all.filter((c) => c.ex.backtrack && c.along < stopAlong - 40).sort((a, b) => b.along - a.along);
      const target = ac.requestedExit
        ? behind.find((c) => c.ex.name.toUpperCase() === ac.requestedExit)
        : !usable.length
          ? // The one with the shortest way on to the stand (St. Maarten: wide-bodies back to C).
            ([...behind].filter((c) => this.leadsToStand(c.ex.path, ac)).sort((a, b) => this.onwardLength(a.ex.path, ac) - this.onwardLength(b.ex.path, ac))[0] ?? behind[0])
          : !onward.length
            ? behind.find((c) => this.leadsToStand(c.ex.path, ac))
            : undefined;
      if (target) {
        this.planBacktrack(ac, end, decel, Math.max(stopAlong, here + 60), target.ex.path, target.ex.name);
        return;
      }
    }
    // Of the branches of one exit (the same runway node, e.g. a rapid exit forking to both sides of the parallel
    // taxiway) the one towards the stand.
    // None can be made: the last ones (at the runway end), the one towards the stand first.
    const last = candidates.filter((c) => c.along >= (candidates.at(-1)?.along ?? 0) - 1);
    // None of the exits it makes with normal braking leads on to a stand (a wide-body would end up in a pocket it
    // cannot turn out of, e.g. a holding area at the runway end): the crew brakes harder for the first one that does.
    // So does every crew that cannot make any exit at all with its normal braking (rather than roll on into a pocket
    // at the runway end, e.g. an airliner at Sylt onto L when D at the end is blocked).
    const pocket = (c: (typeof usable)[number]) => this.onwardLength(c.ex.path, { ...ac, assignedStand: undefined }) === Infinity;
    const brakeHarder = ac.type.wingspanM > HARD_BRAKING_MIN_WINGSPAN_M || !usable.length || (ac.type.wingspanM > HARD_BRAKING_POCKET_WINGSPAN_M && usable.every(pocket));
    // (The first of them from which it taxis on with the flows, if one is.)
    // Without any exit it can make normally, braking harder pays off only for an exit from which the way on (roll-out
    // and taxi) is shorter than from the exits at the runway end (Jackson Hole 19: on to A1 rather than hard for the
    // northern fillet of A2 and round the loop at B1 back to the terminal; Sylt: hard for C rather than into L).
    const endTotal = Math.min(...last.map((c) => c.along + this.onwardLength(c.ex.path, ac)));
    const pays = (c: (typeof usable)[number]) => usable.length > 0 || ac.type.wingspanM > HARD_BRAKING_MIN_WINGSPAN_M || c.along + this.onwardLength(c.ex.path, ac) < endTotal;
    const reachHard = onward.length || brakeNow || !brakeHarder ? [] : candidates.filter((c) => c.along - here >= (v0 * v0 - c.vExit * c.vExit) / (2 * HARD_BRAKING_DECEL) && this.leadsToStand(c.ex.path, ac) && pays(c));
    const hard = reachHard.filter((c) => this.followsFlows(c.ex.path, ac)).slice(0, 1);
    // None of them with the flows, but an exit at the runway end is: the crew rolls on to it rather than brake hard for
    // an earlier one and taxi back against the flow (Jackson Hole 19: an A321 for stand 3 on to A1, not hard for A2
    // and south on A head-on into the departures).
    const endWithFlow = sim.airport.flowVectors(sim.isRunwayInUse(ac.runway) ? ac.runway! : sim.runway).size > 0 && last.some((c) => this.leadsToStand(c.ex.path, ac) && this.followsFlows(c.ex.path, ac));
    if (!hard.length && !endWithFlow) hard.push(...reachHard.slice(0, 1));
    // With standard taxi flows crews plan their exit by their stand: when the first exit they make normally from
    // which they taxi on with the flows means a much longer way (roll-out and taxi) than an earlier one with the
    // flows, they brake firmly (autobrake medium) for that one if they can make it (San Diego 27: Terminal 1 arrivals
    // make the rapid exit B7 rather than roll on to B10 and taxi all the way back). Not on a long landing roll.
    let firm: (typeof candidates)[number] | undefined;
    const flowRunway = sim.isRunwayInUse(ac.runway) ? ac.runway! : sim.runway;
    if (!requested && !brakeNow && !longRoll && usable.length && sim.airport.flowVectors(flowRunway).size) {
      const total = (c: (typeof candidates)[number]) => c.along + this.onwardLength(c.ex.path, ac, flowRunway);
      let best = (withFlow.length ? total(withFlow[0]) : Infinity) - FIRM_BRAKING_GAIN_M;
      for (const c of candidates) {
        if (withFlow.length && c.along >= withFlow[0].along) break;
        if (c.along - here < (v0 * v0 - c.vExit * c.vExit) / (2 * FIRM_BRAKING_DECEL) || !this.followsFlows(c.ex.path, ac)) continue;
        const t = total(c);
        if (t < best) [firm, best] = [c, t];
      }
    }
    const lastOnward = last.filter((c) => this.leadsToStand(c.ex.path, ac)).sort((a, b) => this.onwardLength(a.ex.path, ac) - this.onwardLength(b.ex.path, ac));
    const pool0 = firm ? [firm] : withFlow.length ? withFlow : onward.length ? onward : hard.length ? hard : usable.length ? usable : [...lastOnward, ...last].slice(0, 1);
    const pool = pool0.filter((c) => !pool0.some((d) => d !== c && d.node === c.node && this.onwardLength(d.ex.path, ac) < this.onwardLength(c.ex.path, ac)));
    // Parallel runways: vacate on the side of the stand (not back across the runway).
    const stand = ac.assignedStand ? sim.airport.stand(ac.assignedStand) : undefined;
    const side = (p: { x: number; y: number }) => Math.sign(sim.airport.runwayCoordinates(end, p).lateral);
    const sameSide = stand && sim.config.airport.parallelRunways ? pool.find((c) => side(sim.airport.node(c.ex.path[1]).pos) === side(stand.pos)) : undefined;
    const chosen = requested ?? sameSide ?? pool.find((c) => c.south === preferSouth) ?? pool.find((c) => !c.south) ?? pool[0];
    if (!chosen) {
      ac.phase = 'gone';
      return;
    }
    ac.exitName = chosen.ex.name;
    const nodes: TaxiNode[] = chosen.ex.path.map((id) => sim.airport.node(id));
    const line = sim.airport.polyline(nodes);
    const path = new Path([ac.pos, ...line.points], [null, ...line.ids], 40);
    const sExit = path.marker(chosen.node.id)?.s ?? path.length;
    const vExit = chosen.vExit;
    ac.path = path;
    ac.s = 0;
    ac.reverse = false;
    ac.route = null;
    ac.stops = [{ s: vacateStopS(sim.airport, path, chosen.ex.path, ac.type.lengthM), kind: 'destination', target: 'vacated' }];
    ac.stoppedAt = undefined;
    // A rejected take-off brakes at once down to runway taxi speed, then rolls on to the exit; a landing
    // brakes as needed for its exit.
    // (A light aircraft brakes at once too, down to its speed for rolling on to the exit.)
    // (... faster to an exit far down the runway, e.g. when the first one is blocked by a departure holding at it.)
    const rollOn = brakeNow ? REJECT_ROLL_SPEED : light ? (sExit > LIGHT_FAR_EXIT_M ? LIGHT_FAR_ROLL_SPEED : LIGHT_ROLL_SPEED) : undefined;
    const braking = (s: number) => (rollOn !== undefined ? Math.sqrt(Math.max(rollOn * rollOn, v0 * v0 - 2 * decel * s)) : Infinity);
    // On the exit the crew keeps its exit speed until it is behind the runway holding point (the runway
    // is then vacated), then slows down gently to taxi speed.
    const sHp = path.marker(chosen.ex.path[1])?.s ?? path.length;
    const taxi = 10 * KT_TO_MS;
    const profileDecel = chosen === firm ? FIRM_BRAKING_DECEL : decel;
    ac.speedLimit = (s) => {
      // Not faster than now - but at least taxi speed: an aircraft that re-plans standing still (its exit was
      // blocked) must get going again (with v0 = 0 it never moved).
      if (s < sExit) return Math.min(Math.max(v0, taxi), Math.sqrt(vExit * vExit + 2 * profileDecel * (sExit - s)), braking(s));
      const v = Math.min(vExit, braking(s));
      if (s < sHp) return Math.max(taxi, v);
      return Math.sqrt(Math.max(taxi * taxi, v * v - 2 * EXIT_DECEL * (s - sHp)));
    };
  }

  /**
   * An aircraft taxiing (or vacating) on the ground will move along the exit path the other way: its path ahead,
   * from the segment it is on, runs through two nodes of the exit in the opposite order.
   */
  private exitAgainstTaxiing(path: string[], ac: Aircraft): boolean {
    const pairs = new Set(path.slice(1).map((id, i) => `${path[i]}>${id}`));
    return this.sim.aircraft.some((o) => {
      if (o === ac || !o.onGround || !o.path || (o.phase !== 'taxi' && o.phase !== 'vacating')) return false;
      const markers = o.path.markers;
      const next = markers.findIndex((m) => m.s >= o.s - 1);
      const ids = markers.slice(next < 0 ? markers.length - 1 : Math.max(0, next - 1)).map((m) => m.id);
      return ids.some((id, i) => i > 0 && pairs.has(`${id}>${ids[i - 1]}`));
    });
  }

  /** Every edge of an exit path takes this wingspan. */
  private exitFits(path: string[], wingspanM: number): boolean {
    for (let i = 0; i < path.length - 1; i++) {
      const a = this.sim.airport.node(path[i]);
      const e = a.edges.find((x) => (x.from === a ? x.to : x.from).id === path[i + 1]);
      if (e && e.maxWingspanM < wingspanM) return false;
    }
    return true;
  }

  /**
   * Landing roll with a backtrack: the aircraft slows down on the runway, turns around on it at
   * `stopAlong` and taxis back along the runway to the exit `exitPath` (runway node, holding point, ...).
   */
  private planBacktrack(ac: Aircraft, end: RunwayEnd, decel: number, stopAlong: number, exitPath: string[], exitName: string): void {
    const sim = this.sim;
    const v0 = ac.speed;
    const u = headingVector(end.heading);
    const centre = add(end.start, scale(u, stopAlong));
    const turn = this.uTurn(centre, u);
    const nodes = exitPath.map((id) => sim.airport.node(id));
    const before = add(end.start, scale(u, stopAlong - 20));
    const line = sim.airport.polyline(nodes);
    const path = new Path([ac.pos, before, ...turn, ...line.points], [null, null, ...turn.map(() => null), ...line.ids], 8);
    const sTurn = path.closestS(turn[0], 0);
    const sTurnEnd = path.closestS(turn[turn.length - 1], sTurn);
    const sExit = path.marker(nodes[0].id)?.s ?? path.length;
    const sHp = path.marker(exitPath[1])?.s ?? path.length;
    const vExit = 10 * KT_TO_MS;
    const taxi = 10 * KT_TO_MS;
    ac.exitName = exitName;
    ac.path = path;
    ac.s = 0;
    ac.reverse = false;
    ac.route = null;
    ac.stops = [{ s: vacateStopS(sim.airport, path, exitPath, ac.type.lengthM), kind: 'destination', target: 'vacated' }];
    ac.stoppedAt = undefined;
    ac.speedLimit = (s) => {
      if (s < sTurn) return Math.min(Math.max(v0, BACKTRACK_TURN_SPEED), Math.sqrt(BACKTRACK_TURN_SPEED ** 2 + 2 * decel * (sTurn - s)));
      if (s < sTurnEnd) return BACKTRACK_TURN_SPEED;
      if (s < sExit) return Math.min(BACKTRACK_SPEED, Math.sqrt(vExit * vExit + 2 * 0.8 * (sExit - s)));
      if (s < sHp) return vExit;
      return Math.max(3, Math.sqrt(Math.max(taxi * taxi, vExit * vExit - 2 * EXIT_DECEL * (s - sHp))));
    };
  }

  private checkVacating(ac: Aircraft): void {
    if (!ac.path) return;
    // markers: [runway node, holding point, stop point]
    const hp = ac.path.markers[1];
    if (hp && ac.s >= hp.s) {
      ac.phase = 'vacating';
      return;
    }
    // Still on the runway and the exit blocked by an aircraft that stopped at its holding point (for example
    // one waiting to cross there): the crew takes another exit instead of waiting on the runway.
    const blocker = ac.blockedBy ? this.sim.find(ac.blockedBy) : undefined;
    const hpNode = hp?.id;
    if (blocker && hpNode && ac.speed < 1 && this.sim.time - (ac.blockedSince ?? this.sim.time) > EXIT_BLOCKED_S && blocker.stoppedAt?.nodeId === hpNode) {
      this.planRollout(ac, this.endFor(ac.runway), ROLLOUT_DECEL, false);
    }
  }

  /** Called when an aircraft has stopped behind the holding position of its exit. */
  onVacated(ac: Aircraft): void {
    const sim = this.sim;
    birdStrikeLanded(sim, ac);
    ac.phase = 'taxi';
    ac.speedLimit = undefined;
    ac.route = null;
    // "When vacated, contact Ground": the crew changes without another word to Tower.
    if (changeFrequencyWhen(sim, ac, 'vacated')) {
      if (!ac.monitoring) this.callGround(ac);
      return;
    }
    if (sim.userTower && ac.frequency === sim.stationFor('tower')) {
      // You staff Tower: the crew reports vacated and waits for "contact ground" - after a rejected take-off with what
      // it needs (back to the stand for an inspection, or another departure): without a Ground of its own, Tower taxis it.
      const what = ac.rejectedTakeoff ? `${rejectedPhrase(ac)}, ` : ac.emergency === 'medical' ? 'PAN PAN, medical emergency, ' : '';
      const next = ac.rejectedTakeoff ? (this.rejectedBackToStand(ac) ? ', we need to return to the stand' : ', problem solved, request taxi for another departure') : '';
      call(sim, ac, 'vacated', `${sim.tel(ac)}, ${what}runway ${ac.runway ?? this.end.name} vacated via ${ac.exitName ?? ''}${this.holdingShortText(ac)}${next}`);
      return;
    }
    ac.frequency = sim.stationFor('ground');
    this.callGround(ac);
  }

  /** ", holding short of B" after vacating on Tower's "hold short of B" (if the crew could stop clear of it). */
  private holdingShortText(ac: Aircraft): string {
    const N = ac.vacateHoldShort;
    if (!N || !ac.path) return '';
    return vacateHoldShortCheck(this.sim.airport, ac.path, ac.path.markers.map((m) => m.id), N, ac.type.lengthM, ac.s) === 'clear' ? `, holding short of ${N}` : '';
  }

  /** After a rejected take-off: true if the crew has to go back to the stand (an inspection); it then has one allocated. */
  private rejectedBackToStand(ac: Aircraft): boolean {
    if (!(ac.rejectReason?.toStand ?? true)) return false;
    ac.returnToStand = true;
    ac.assignedStand ??= this.sim.traffic.allocateStand(ac)?.id;
    return true;
  }

  /**
   * The first call of an aircraft that has vacated the runway on Ground frequency (when you
   * staff Ground): request taxi to the stand (or back, or for another departure).
   */
  callGround(ac: Aircraft): void {
    const sim = this.sim;
    if (!sim.isOnMyFrequency(ac)) return;
    const head = `${sim.stationName(ac.frequency)}, ${sim.tel(ac)}`;
    const via = `vacated runway ${ac.runway ?? this.end.name} via ${ac.exitName ?? ''}${this.holdingShortText(ac)}`;
    if (ac.rejectedTakeoff) {
      if (this.rejectedBackToStand(ac)) {
        call(sim, ac, 'taxiIn', `${head}, ${rejectedPhrase(ac)}, ${via}, request taxi back to the stand`);
      } else {
        call(sim, ac, 'taxi', `${head}, ${rejectedPhrase(ac)}, problem solved, ${via}, request taxi for another departure`);
      }
      return;
    }
    if (ac.emergency === 'medical') {
      // Ground's part starts now: the bonus clock runs from this call.
      ac.emergencySince = sim.time;
      call(sim, ac, 'taxiIn', `${head}, PAN PAN, medical emergency on board, ${via}, request expedited taxi to the stand, ambulance requested`);
      return;
    }
    // Crews unfamiliar with the airport ask for a follow-me.
    ac.wantsFollowMe = wantsFollowMe(sim, ac);
    call(sim, ac, 'taxiIn', `${head}, ${via}${ac.wantsFollowMe ? ', request follow-me to the stand' : ac.vfr ? `, request taxi to ${standPhrase(sim, ac.assignedStand)}` : ''}`);
  }

  // ------------------------------------------------------------------ departures

  /**
   * The departure the next one (from the same runway) has to be separated from: one still rolling, else the last
   * airborne one. Departures from parallel runways are independent (AIP: independent parallel departures).
   */
  private precedingDeparture(ac: Aircraft): DepartureRecord | undefined {
    const end = this.departureEnd(ac);
    const rolling = this.sim.aircraft.find((a) => a !== ac && a.phase === 'takeoff' && !a.rejectedTakeoff && this.sameRunway(a, end));
    if (rolling) {
      const toVr = Math.max(0, (rolling.type.vrKt * KT_TO_MS - rolling.speed) / TAKEOFF_ACCEL);
      return {
        airborneAt: this.sim.time + toVr,
        wake: rolling.type.wake,
        fix: this.sim.config.airport.sids.find((x) => x.name === rolling.flightPlan.sid)?.fix,
      };
    }
    return this.lastDepartures.get(end.runway);
  }

  /** Seconds until `ac` may start its take-off roll as far as departure separation is concerned. */
  spacingRemaining(ac: Aircraft): number {
    const prev = this.precedingDeparture(ac);
    if (!prev) return 0;
    return prev.airborneAt + this.departureSpacing(ac, prev) - this.sim.time;
  }

  /** Minimum time (s) between the previous departure becoming airborne and the next take-off roll. */
  departureSpacing(ac: Aircraft, prev = this.precedingDeparture(ac)): number {
    if (!prev) return 0;
    const fix = this.sim.config.airport.sids.find((s) => s.name === ac.flightPlan.sid)?.fix;
    // Wake turbulence: 2 minutes behind a heavy, 3 behind a super (a heavy 2); one more from an intersection.
    const intersection = ac.intersectionDeparture ? 60 : 0;
    if (prev.wake === 'J' && ac.type.wake !== 'J') return (ac.type.wake === 'H' ? 120 : 180) + intersection;
    if (prev.wake === 'H' && ac.type.wake !== 'J') return 120 + intersection;
    // A light aircraft behind a medium one: 2 minutes too (ICAO PANS-ATM 8.7.4).
    if (prev.wake === 'M' && ac.type.wake === 'L') return 120;
    // Radar/route separation: 2 minutes on the same departure route (radar vectors count as one route, fix ''),
    // 1 minute on diverging routes.
    return prev.fix !== undefined && prev.fix === fix ? 120 : 60;
  }

  /** Time (s) from start of roll until the aircraft is airborne and well down the runway. */
  private rollTime(ac: Aircraft): number {
    return (ac.type.vrKt * KT_TO_MS) / TAKEOFF_ACCEL + 12;
  }

  /**
   * CTOT (ATFM slot): take-off is only allowed from CTOT -5 to CTOT +10
   * minutes. A flight that misses its window needs a new slot.
   */
  private checkSlots(): void {
    const sim = this.sim;
    for (const a of sim.aircraft) {
      if (a.category !== 'departure' || a.ctot === undefined || !a.onGround || ['takeoff', 'climb', 'gone'].includes(a.phase)) continue;
      // A flight ready at the holding point (a "ready" message to the Network Manager) gets an earlier slot.
      const ready = a.phase === 'holding' || a.phase === 'lineup';
      // Its new slot came while it was still taxiing: the ready message follows once it is at the holding point (it
      // would block the queue there for half an hour otherwise).
      if (ready && a.ctotReadyPending) {
        a.ctotReadyPending = false;
        const earlier = Math.round((sim.time + sim.rng.range(8 * 60, 15 * 60)) / 60) * 60;
        if (earlier < a.ctot) {
          a.ctot = earlier;
          sim.system(`${a.callsign} is ready at the holding point: new ${slotName(sim)} ${hhmm(sim, a.ctot)} from ${slotIssuer(sim)}.`, 'system', a.callsign);
        }
      }
      if (sim.time <= a.ctot + slotLateS(sim)) continue;
      const old = hhmm(sim, a.ctot);
      a.ctot = Math.round((sim.time + (ready ? sim.rng.range(8 * 60, 15 * 60) : sim.rng.range(20 * 60, 40 * 60))) / 60) * 60;
      a.ctotReadyPending = !ready && a.phase !== 'parked';
      sim.stats.slotsMissed++;
      sim.updateScore();
      sim.system(`${a.callsign} missed its ${slotName(sim)} ${old} (window -${CTOT_EARLY_S / 60}/+${slotLateS(sim) / 60} min). New ${slotName(sim)} ${hhmm(sim, a.ctot)} from ${slotIssuer(sim)}.`, 'warning', a.callsign);
    }
  }

  private sequenceDepartures(): void {
    const sim = this.sim;
    this.checkSlots();
    if (sim.userTower) return;
    // Thunderstorm overhead: nobody takes off.
    if (takeoffsSuspended(sim)) return;
    // One departure at a time on each runway in use.
    for (const end of this.ends) {
      if (sim.aircraft.some((a) => a.phase === 'lineup' && this.sameRunway(a, end))) continue;
      // Runway inspection after a bird strike: nobody lines up.
      if (runwayInspectionBlocks(sim, end.runway)) continue;
      // A departure with a CTOT is only lined up when it can be airborne inside its window; others go first.
      const queue = sim.aircraft
        .filter((a) => a.frequency === sim.stationFor('tower') && a.phase === 'holding' && this.departureEnd(a).runway === end.runway)
        .filter((a) => a.ctot === undefined || sim.time + 35 + this.rollTime(a) >= a.ctot - CTOT_EARLY_S)
        // Night curfew: no departure subject to it that would be airborne after it starts.
        .filter((a) => departureAllowed(sim, a, sim.time + 35 + this.rollTime(a)))
        // Below the VFR minima: a VFR departure only with special VFR, one at a time in the zone.
        .filter((a) => aiVfrMayDepart(sim, a))
        // The crew has reported ready (cabin, take-off data, engine run-up: readiness.ts).
        .filter((a) => {
          prepareForDeparture(sim, a);
          return readyForDeparture(sim, a);
        })
        .sort((a, b) => (a.holdingSince ?? 0) - (b.holdingSince ?? 0));
      const next = queue[0];
      // An aircraft that has waited long to cross this runway goes first (the next gap is kept for it).
      // So does one being cleared to cross right now (its read-back pending) or just cleared (it may not have
      // entered the runway yet).
      const crossingWaits = sim.aircraft.some(
        (a) =>
          (a.stoppedAt?.kind === 'runway' &&
            a.stoppedAt.target === end.runway &&
            a.request === 'crossing' &&
            (sim.time - a.requestSince > CROSSING_PRIORITY_S || sim.frequency.awaitingReplyFrom(sim.time) === a.callsign)) ||
          (a.onGround && a.clearedToCross.has(end.runway) && a.crossClearedAt !== undefined && sim.time - a.crossClearedAt < CROSSING_CLEARED_S && !this.isInRunwayArea(a.pos)),
      );
      if (next && !crossingWaits && this.canLineUp(next)) {
        clearStopBarsFor(sim, next, false);
        this.lineUp(next);
        if (next.vfr && vfrWeather(sim) !== 'vmc') next.vfr.svfrCleared = true;
      }
    }
  }

  /**
   * Line-up ("line up and wait") is given when the runway entry is free and
   * the departure can be airborne before the next arrival reaches the
   * threshold. It may line up behind a landing aircraft that has passed its
   * entry point, or behind a departure that is already rolling.
   */
  private canLineUp(ac: Aircraft): boolean {
    const end = this.departureEnd(ac);
    const entry = ac.pos;
    const entryAlong = this.sim.airport.runwayCoordinates(end, entry).along;
    // Time until a landing aircraft we line up behind has vacated (take-off must wait for it).
    let landingRemaining = 0;
    for (const o of this.runwayOccupants(ac, end)) {
      // Behind a departure that is already rolling, once it has passed the entry - not in front of one that rolls
      // towards it from further up the runway (an intersection departure).
      if (o.phase === 'takeoff' && this.sim.airport.runwayCoordinates(end, o.pos).along > entryAlong + ROLLING_PAST_ENTRY_M) continue;
      if (o.phase === 'landing' && this.sim.airport.runwayCoordinates(end, o.pos).along > entryAlong + 300) {
        const rest = o.path ? o.path.length - o.s : 0;
        landingRemaining = Math.max(landingRemaining, rest / Math.max(o.speed, 6) + 10);
        continue;
      }
      return false;
    }
    const remainingSpacing = this.spacingRemaining(ac);
    if (remainingSpacing > 45) return false;
    // Emergency arrivals (to this runway) get priority.
    if (this.sim.aircraft.some((a) => a.phase === 'approach' && a.emergency && this.sameRunway(a, end) && distance(a.pos, this.endFor(a.runway).threshold) < 8 * M_PER_NM)) return false;
    // Low visibility procedures: from the CAT II/III holding position further back, and airborne earlier.
    const lvp = lvpInForce(this.sim);
    const lead = lvp && ac.path && ac.stoppedAt?.nodeId ? Math.max(0, (ac.path.marker(ac.stoppedAt.nodeId)?.s ?? ac.s) - ac.s) / LINEUP_SPEED : 0;
    const lineupTime = 35 + this.backtrackTime(ac) + lead;
    const needed = lineupTime + Math.max(5, remainingSpacing, landingRemaining) + this.rollTime(ac) + 15 + (lvp ? LVP_ARRIVAL_PROTECTION_S : 0);
    return this.nextArrivalEta(end, true) > needed;
  }

  private canTakeOff(ac: Aircraft): boolean {
    const end = this.departureEnd(ac);
    // Previous departure airborne, preceding landing vacated, nobody crossing.
    if (this.runwayOccupants(ac, end).length > 0) return false;
    if (this.sim.aircraft.some((a) => a !== ac && (((a.phase === 'takeoff' || a.phase === 'landing') && this.sameRunway(a, end)) || this.crossingConflict(a, end)))) return false;
    if (this.spacingRemaining(ac) > 0) return false;
    return this.nextArrivalEta(end, true) > this.rollTime(ac) + 8 + (lvpInForce(this.sim) ? LVP_ARRIVAL_PROTECTION_S : 0);
  }

  /** "Take off immediately or hold short": the crew could be away before the next arrival and nobody is on the runway. */
  canGoNow(ac: Aircraft): boolean {
    const end = this.departureEnd(ac);
    return !this.runwayBusyForDeparture(ac) && this.nextArrivalEta(end, true) > IMMEDIATE_LINEUP_S + this.rollTime(ac);
  }

  /** Lines a departure up from its holding point. Returns why not, if it cannot. */
  private lineUp(ac: Aircraft): string | undefined {
    const sim = this.sim;
    const end = this.departureEnd(ac);
    const hp = ac.stoppedAt?.nodeId ? sim.airport.node(ac.stoppedAt.nodeId) : undefined;
    const strip = hp?.edges.find((e) => e.kind === 'runwayStrip');
    if (!hp || !strip) return 'we are not at a runway holding point';
    const rwyNode = strip.from === hp ? strip.to : strip.from;
    // Waiting at the CAT II/III holding position (low visibility procedures): along its taxi route to the holding
    // point first.
    const lead = this.leadToHoldingPoint(ac, hp);
    // Shape points of a curved strip, from the holding point towards the runway - without those close to the runway
    // node: the turn onto the runway is drawn as one curve from there (short last segments made a sharp kink).
    const shape = strip.from === hp ? strip.shape : [...strip.shape].reverse();
    let keep = shape.length;
    while (keep > 0 && distance(shape[keep - 1], rwyNode.pos) < LINEUP_SMOOTH_M) keep--;
    const bend = shape.slice(0, keep);
    // The turn onto the runway, as one curve; the line-up point lies beyond its end.
    const last = bend.length ? bend[bend.length - 1] : hp.pos;
    const turnDeg = Math.abs(((headingOf(sub(rwyNode.pos, last)) - end.heading + 540) % 360) - 180);
    const onto = curveAt(last, rwyNode.pos, headingVector(end.heading), LINEUP_MIN_RADIUS);
    const lineupPt = add(rwyNode.pos, scale(headingVector(end.heading), Math.max(LINEUP_DISTANCE, onto.tangent + 15)));
    const remaining = end.length - sim.airport.runwayCoordinates(end, lineupPt).along;
    const entry = sim.airport.runwayOps(end.name)?.departureEntries.find((e) => e.holdingPoint === hp.holdingPoint?.name);
    // Backtrack: on your instruction, or (AI Tower) where the entry is used that way.
    const backtrack = (sim.userTower ? !!ac.backtrackCleared : !!entry?.backtrack) && this.canBacktrackFrom(hp.holdingPoint?.name ?? '', ac);
    // Enough runway ahead: the published take-off run from this entry for what this crew needs (St. Maarten 28 from E:
    // 962 m, enough for a Twin Otter), else at least 1500 m (an entry at the wrong end of the runway).
    const enough = entry?.toraM !== undefined && !entry.fullLength ? entry.toraM >= requiredRunway(sim, ac) : entry?.backtrack ? (entry.toraM ?? remaining) >= requiredRunway(sim, ac) : remaining >= 1500;
    if (!enough && !backtrack) {
      if (sim.userTower) return `not enough runway at ${hp.holdingPoint?.name ?? ''} for departure ${end.name}`;
      // Wrong end of the runway: send the aircraft back to Ground.
      ac.frequency = sim.stationFor('ground');
      ac.holdingSince = sim.time + 1e9;
      call(sim, ac, 'route', `${sim.stationName(sim.stationFor('ground'))}, ${sim.tel(ac)}, tower sent us back, not enough runway at ${hp.holdingPoint?.name ?? ''} for departure ${end.name}, request taxi`);
      return undefined;
    }
    ac.intersectionDeparture = backtrack ? false : entry ? !entry.fullLength : remaining < end.length - 300;
    ac.phase = 'lineup';
    ac.s = 0;
    ac.stoppedAt = undefined;
    if (backtrack) {
      // Along the runway to its end, a 180° turn on the runway, then lined up at the start.
      const u = headingVector(end.heading);
      const turn = this.uTurn(add(end.start, scale(u, BACKTRACK_TURN_ALONG)), scale(u, -1));
      // Back onto the centre line, then lined up straight along it.
      const merge = add(end.start, scale(u, BACKTRACK_TURN_ALONG + 30));
      const linePt = add(end.start, scale(u, BACKTRACK_TURN_ALONG + 50));
      // Onto the runway towards its start: one curve, or - where the taxiway points the take-off way - a 180° turn first.
      const fromLeft = (rwyNode.pos.x - last.x) * u.y - (rwyNode.pos.y - last.y) * u.x > 0;
      const first = turnDeg < 180 - REVERSE_ENTRY_TURN ? this.uTurn(add(rwyNode.pos, scale(u, REVERSE_ENTRY_ROLL)), u, fromLeft ? -1 : 1) : [];
      const back = first.length ? { points: [rwyNode.pos], ids: (id: string) => [id] } : curveAt(last, rwyNode.pos, scale(u, -1), BACKTRACK_ENTRY_RADIUS);
      const path = new Path(
        [...lead.points, ...bend, ...back.points, ...first, add(end.start, scale(u, BACKTRACK_TURN_ALONG + 15)), ...turn, merge, linePt],
        [...lead.ids, ...bend.map(() => null), ...back.ids(rwyNode.id), ...first.map(() => null), null, ...turn.map(() => null), null, null],
        8,
      );
      ac.path = path;
      ac.stops = [{ s: path.length, kind: 'destination', target: 'lineup' }];
      const sFirst = first.length ? path.closestS(first[0], 0) : 0;
      const sFirstEnd = first.length ? path.closestS(first[first.length - 1], sFirst) : 0;
      const sTurn = path.closestS(turn[0], sFirstEnd);
      ac.speedLimit = (s) => (s < sFirst ? Math.min(LINEUP_SPEED, Math.sqrt(BACKTRACK_TURN_SPEED ** 2 + 2 * 0.8 * (sFirst - s))) : s < sFirstEnd ? BACKTRACK_TURN_SPEED : s < sTurn ? Math.min(BACKTRACK_SPEED, Math.sqrt(BACKTRACK_TURN_SPEED ** 2 + 2 * 0.8 * (sTurn - s))) : BACKTRACK_TURN_SPEED);
      ac.backtrackCleared = false;
      return undefined;
    }
    if (turnDeg > REVERSE_ENTRY_TURN) {
      // The taxiway meets the runway pointing backwards (an angled exit used as an entry): along the runway a little -
      // to its start from a full-length entry - then a 180° turn on the runway, swinging out to the far side first.
      const u = headingVector(end.heading);
      const along = sim.airport.runwayCoordinates(end, rwyNode.pos).along;
      const roll = Math.max(10, entry?.fullLength ? along - BACKTRACK_TURN_RADIUS - 5 : Math.min(REVERSE_ENTRY_ROLL, along - BACKTRACK_TURN_RADIUS - 5));
      const centre = add(rwyNode.pos, scale(u, -roll));
      const fromLeft = (last.x - rwyNode.pos.x) * u.y - (last.y - rwyNode.pos.y) * u.x > 0;
      const turn = this.uTurn(centre, scale(u, -1), fromLeft ? -1 : 1);
      const merge = add(centre, scale(u, 25));
      const linePt = add(centre, scale(u, 45));
      const path = new Path([...lead.points, ...bend, rwyNode.pos, ...turn, merge, linePt], [...lead.ids, ...bend.map(() => null), rwyNode.id, ...turn.map(() => null), null, null], 20);
      ac.path = path;
      ac.stops = [{ s: path.length, kind: 'destination', target: 'lineup' }];
      const sTurn = path.closestS(turn[0], 0);
      const sTurnEnd = path.closestS(turn[turn.length - 1], sTurn);
      ac.speedLimit = (s) => (s < sTurn ? Math.min(LINEUP_SPEED, Math.sqrt(BACKTRACK_TURN_SPEED ** 2 + 2 * 0.8 * (sTurn - s))) : s < sTurnEnd ? BACKTRACK_TURN_SPEED : LINEUP_SPEED);
      return undefined;
    }
    const path = new Path([...lead.points, ...bend, ...onto.points, lineupPt], [...lead.ids, ...bend.map(() => null), ...onto.ids(rwyNode.id), null], 35);
    ac.path = path;
    ac.stops = [{ s: path.length, kind: 'destination', target: 'lineup' }];
    // "Cleared for immediate take-off": a brisk line-up.
    ac.speedLimit = () => (ac.immediateTakeoff && ac.takeoffCleared ? LINEUP_SPEED * 1.5 : LINEUP_SPEED);
    return undefined;
  }

  /**
   * The start of a line-up path: the aircraft at its holding point, or - waiting at the CAT II/III holding position
   * further back (low visibility procedures) - its taxi route from there to the holding point.
   */
  private leadToHoldingPoint(ac: Aircraft, hp: TaxiNode): { points: Vec2[]; ids: (string | null)[] } {
    const at = ac.path?.marker(hp.id)?.s;
    if (!ac.path || at === undefined || at - ac.s < 5) return { points: [ac.pos], ids: [hp.id] };
    const points = [ac.pos];
    for (let s = ac.s + 10; s < at - 5; s += 10) points.push(ac.path.pointAt(s));
    points.push(hp.pos);
    return { points, ids: [...points.slice(1).map(() => null), hp.id] };
  }

  /** Extra time a departure needs to backtrack from its holding point (AI Tower, entries used with a backtrack), seconds. */
  private backtrackTime(ac: Aircraft): number {
    const name = ac.stoppedAt?.holdingPoint;
    const end = this.departureEnd(ac);
    const entry = name ? this.sim.airport.runwayOps(end.name)?.departureEntries.find((e) => e.holdingPoint === name) : undefined;
    if (!entry?.backtrack || !name || !this.canBacktrackFrom(name, ac)) return 0;
    const hp = this.sim.airport.holdingPoint(name)!;
    return this.sim.airport.runwayCoordinates(end, hp.pos).along / (BACKTRACK_SPEED * 0.8) + 40;
  }

  /** A departure at this holding point can backtrack (its runway node is far enough from the start of the runway in use). */
  canBacktrackFrom(holdingPoint: string, ac: Aircraft): boolean {
    const hp = this.sim.airport.holdingPoint(holdingPoint);
    const strip = hp?.edges.find((e) => e.kind === 'runwayStrip');
    if (!hp || !strip) return false;
    const rwyNode = strip.from === hp ? strip.to : strip.from;
    return this.sim.airport.runwayCoordinates(this.departureEnd(ac), rwyNode.pos).along >= BACKTRACK_MIN_ALONG;
  }

  /**
   * Points of a 180° turn on the runway: starting at `centre` offset to the left of the direction of
   * travel `dir` (to the right with `side` -1), ending on the other side, travelling in the opposite direction.
   */
  private uTurn(centre: { x: number; y: number }, dir: { x: number; y: number }, side = 1): { x: number; y: number }[] {
    const n = { x: -dir.y * side, y: dir.x * side };
    const r = BACKTRACK_TURN_RADIUS;
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const phi = (k * Math.PI) / 8;
      pts.push(add(centre, add(scale(n, r * Math.cos(phi)), scale(dir, r * Math.sin(phi)))));
    }
    return pts;
  }

  onLinedUp(ac: Aircraft): void {
    // "Ready for immediate departure": keep the time lined up short.
    ac.timerUntil = ac.immediateTakeoff || ac.readyImmediate ? this.sim.time + 0.5 : this.sim.time + this.sim.rng.range(this.sim.userTower ? 2 : 3, this.sim.userTower ? 5 : 8);
  }

  /** "Stop immediately" from Tower during the take-off roll (below 80 kt). */
  stopTakeoff(ac: Aircraft): void {
    ac.rejectAtSpeed = undefined;
    ac.rejectedTakeoff = true;
    ac.rejectReason = { text: 'Tower instruction', toStand: false, atc: true };
    ac.takeoffCleared = false;
    this.sim.system(`Tower: ${ac.callsign} stopped its take-off on your instruction - runway blocked until vacated.`, 'warning', ac.callsign);
    this.planRollout(ac, this.departureEnd(ac), REJECT_DECEL, false, false, true);
  }

  /**
   * Cleared for take-off while still lining up: the crew starts the take-off roll from the line-up, once aligned with
   * the centre line - some at once, others slow down a little first (each crew its own way), none stops.
   */
  private rollingTakeoff(ac: Aircraft): boolean {
    if (!ac.takeoffCleared || ac.holdPosition || ac.giveWayTo || !ac.path) return false;
    const end = this.departureEnd(ac);
    const c = this.sim.airport.runwayCoordinates(end, ac.pos);
    if (Math.abs(headingDiff(ac.heading, end.heading)) > ROLLING_ALIGNED_DEG || Math.abs(c.lateral) > ROLLING_LATERAL_M) return false;
    // At once (and always for an immediate take-off), or once slowed down to this speed (or nearly at the line-up point).
    const v = this.sim.variation(`${ac.callsign}:rolling`);
    const slowTo = ac.immediateTakeoff || v < ROLLING_AT_ONCE_SHARE ? Infinity : ROLLING_MIN_SPEED + (1 - v) * ROLLING_SPEED_SPREAD;
    if (ac.speed > slowTo && ac.path.length - ac.s > ROLLING_LATEST_M) return false;
    return this.runwayClearFor(ac);
  }

  private startTakeoff(ac: Aircraft): void {
    const sim = this.sim;
    const end = this.departureEnd(ac);
    // Along the centre line (from a rolling take-off a few metres beside it: converging onto it).
    const far = add(end.start, scale(headingVector(end.heading), end.length + 5000));
    ac.path = new Path([ac.pos, far]);
    ac.s = 0;
    ac.stops = [];
    ac.stoppedAt = undefined;
    ac.speedLimit = undefined;
    ac.heading = end.heading;
    if (sim.userTower) {
      // Your take-off clearance: check the departure separation (wake turbulence / same route).
      const early = this.spacingRemaining(ac);
      if (early > 5) {
        sim.stats.separationLosses++;
        sim.updateScore();
        sim.system(`Separation: ${ac.callsign} started its take-off ${Math.round(early)} s too early behind the previous departure (wake turbulence / departure route).`, 'warning', ac.callsign);
      }
      // Slot compliance is the controller's job: the crew takes off when cleared, an early take-off breaks the CTOT.
      if (ac.ctot !== undefined && sim.time < ac.ctot - CTOT_EARLY_S) {
        sim.stats.slotsMissed++;
        sim.updateScore();
        sim.system(`${ac.callsign} took off before its ${slotName(sim)} window (${slotName(sim)} ${hhmm(sim, ac.ctot)}, window from ${hhmm(sim, ac.ctot - CTOT_EARLY_S)}): slot violation.`, 'warning', ac.callsign);
      }
      ac.takeoffCleared = false;
      ac.immediateTakeoff = false;
    }
    checkWakeCaution(sim, ac, this.departureEnd(ac), 'took off');
    ac.phase = 'takeoff';
    this.lastTakeoffAt = sim.time;
    // Special event: rejected take-off.
    const forced = sim.forceRejectedTakeoff && !ac.rejectedTakeoff;
    if (forced) sim.forceRejectedTakeoff = false;
    // (Not with the light aircraft of the VFR traffic.)
    if (!ac.vfr && (forced || (sim.eventFactor > 0 && !ac.rejectedTakeoff && sim.rng.chance(REJECTED_TAKEOFF_CHANCE * sim.eventFactor)))) {
      ac.rejectAtSpeed = sim.rng.range(60, Math.min(110, ac.type.vrKt - 15)) * KT_TO_MS;
    }
  }

  private takeoffRoll(ac: Aircraft, dt: number): void {
    // A stop-and-go brakes to a stop on the runway and waits before it rolls again.
    if (ac.vfr?.stopAndGo && vfrStopAndGo(this.sim, ac, dt)) return;
    ac.speed += TAKEOFF_ACCEL * dt;
    ac.s += ac.speed * dt;
    if (ac.path) ac.pos = ac.path.pointAt(ac.s);
    if (ac.rejectAtSpeed && ac.speed >= ac.rejectAtSpeed) {
      this.rejectTakeoff(ac);
      return;
    }
    if (ac.speed >= ac.type.vrKt * KT_TO_MS) {
      ac.onGround = false;
      ac.phase = 'climb';
      ac.verticalSpeedFpm = ac.type.climbFpm;
      ac.path = null;
      ac.airborneAt = this.sim.time;
      onLiftoff(this.sim, ac, this.departureEnd(ac));
      this.lastDepartures.set(this.departureEnd(ac).runway, {
        airborneAt: this.sim.time,
        wake: ac.type.wake,
        fix: this.sim.config.airport.sids.find((s) => s.name === ac.flightPlan.sid)?.fix,
      });
      // VFR: into the circuit, or out to the exit point.
      if (ac.vfr) vfrAirborne(this.sim, ac);
    }
  }

  private rejectTakeoff(ac: Aircraft): void {
    const sim = this.sim;
    ac.rejectAtSpeed = undefined;
    ac.rejectedTakeoff = true;
    const reason = (ac.rejectReason = sim.rng.pick(REJECT_REASONS));
    sim.stats.rejectedTakeoffs++;
    // Voice only: you hear "stopping" - nothing else tells you.
    if (!sim.heardOnly(ac)) sim.system(`Tower: ${ac.callsign} rejected the take-off on runway ${this.departureEnd(ac).name} (${reason.text}) - runway blocked until vacated.`, 'warning', ac.callsign);
    this.planRollout(ac, this.departureEnd(ac), REJECT_DECEL, false, false, true);
    // On your frequency the crew says "stopping" at once (ICAO), the reason follows once it has vacated the runway
    // (or when asked: "say reason").
    if (sim.isOnMyFrequency(ac)) inform(sim, ac, `${sim.tel(ac)}, stopping`);
  }

  private climbOut(ac: Aircraft, dt: number): void {
    const sim = this.sim;
    // "When airborne, contact Radar": the crew changes by itself a few hundred feet up.
    if (ac.phase === 'climb' && ac.handoffWhen?.when === 'airborne' && ac.altitudeFt - sim.airport.data.elevationFt > AIRBORNE_CHANGE_FT) changeFrequencyWhen(sim, ac, 'airborne');
    // Under your radar control (radar.ts flies it): only the Tower's hand-off check.
    if (ac.radar) {
      if (!ac.leftTowerAirspace && ac.phase === 'climb' && (ac.altitudeFt - sim.airport.data.elevationFt > 4000 || length(ac.pos) > 15000)) {
        ac.leftTowerAirspace = true;
        if (sim.userTower && ac.frequency === sim.stationFor('tower')) {
          sim.stats.handoffsMissed++;
          sim.updateScore();
          sim.system(`${ac.callsign} left the control zone without a frequency change to Radar - it calls Radar on its own.`, 'warning', ac.callsign);
          sim.frequency.release(ac.callsign);
          ac.request = null;
          ac.frequency = 'APP';
        }
      }
      return;
    }
    ac.speed = Math.min(ac.speed + 1.2 * dt, 200 * KT_TO_MS);
    if (ac.phase === 'goAround') {
      ac.speed = Math.max(ac.speed, ac.type.approachSpeedKt * KT_TO_MS);
      // Tower's exit instructions were for the landing that did not happen.
      ac.requestedExit = undefined;
      ac.requestedExitSide = undefined;
      ac.expediteVacating = undefined;
      ac.vacateHoldShort = undefined;
    }
    moveFree(ac, dt);
    // Passing 4000 ft (or 8 NM) still on Tower frequency: a missed hand-off. The aircraft stays on the
    // scope until it leaves the control zone.
    if (!ac.leftTowerAirspace && (ac.altitudeFt - sim.airport.data.elevationFt > 4000 || length(ac.pos) > 15000)) {
      ac.leftTowerAirspace = true;
      if (ac.phase === 'climb' && sim.userTower && ac.frequency === sim.stationFor('tower')) {
        sim.stats.handoffsMissed++;
        sim.updateScore();
        sim.system(`${ac.callsign} left the control zone without a frequency change to Radar.`, 'warning', ac.callsign);
      }
    }
    if (length(ac.pos) > CTR_RADIUS_M) {
      if (ac.phase === 'climb') sim.stats.departuresAirborne++;
      ac.phase = 'gone';
    }
  }

  // ------------------------------------------------------------------ safety nets

  private detectIncursions(): void {
    const sim = this.sim;
    const now = new Set<string>();
    for (const ac of sim.aircraft) {
      if (!ac.onGround || ac.phase === 'gone') continue;
      const end = this.runwayAt(ac.pos);
      if (!end) continue;
      now.add(ac.callsign);
      if (this.inRunwayArea.has(ac.callsign)) continue;
      // Newly entered the runway area. Only taxiing traffic can cause an incursion.
      if (ac.phase !== 'taxi') continue;
      // An arrival within 2.5 NM - unless it is still further away in time than a crossing may be cleared
      // (a light aircraft on a slow final: 2 NM at 65 kt is almost two minutes).
      const arrival = this.nearestArrivalNm(end, CROSSING_GAP_S);
      // An aircraft lined up and waiting (no take-off clearance) does not make a crossing an incursion.
      const rolling = sim.aircraft.find((a) => a !== ac && (a.phase === 'takeoff' || a.phase === 'landing' || (a.phase === 'lineup' && !this.waitingLinedUp(a))) && this.sameRunway(a, end));
      if (arrival < 2.5 || rolling) {
        const reason = rolling ? `${rolling.callsign} is using the runway` : `traffic on ${arrival.toFixed(1)} NM final`;
        sim.incident('incursion', `RUNWAY INCURSION: ${ac.callsign} entered runway ${end.runway} while ${reason}.`, [ac.callsign]);
      }
    }
    this.inRunwayArea = now;
  }
}

/**
 * The turn at `corner` from the leg coming from `prev` into the direction `dirOut`, as points of one curve (a quadratic
 * Bézier) of about `radius` - tighter where the leg is short. `tangent` is how far the curve reaches along each leg;
 * `ids` labels the middle point with the corner's id.
 */
function curveAt(prev: Vec2, corner: Vec2, dirOut: Vec2, radius: number): { points: Vec2[]; tangent: number; ids: (id: string) => (string | null)[] } {
  const lin = distance(prev, corner);
  const dirIn = lin > 0 ? scale(sub(corner, prev), 1 / lin) : dirOut;
  const defl = Math.acos(Math.max(-1, Math.min(1, dirIn.x * dirOut.x + dirIn.y * dirOut.y)));
  if (defl < 0.05 || lin === 0) return { points: [corner], tangent: 0, ids: (id) => [id] };
  const tangent = Math.min(radius * Math.tan(Math.min(defl, 2.4) / 2), lin * 0.9);
  const p1 = add(corner, scale(dirIn, -tangent));
  const p2 = add(corner, scale(dirOut, tangent));
  const steps = 2 * Math.max(2, Math.ceil((defl * 180) / Math.PI / 16));
  const points: Vec2[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    points.push({ x: (1 - t) * (1 - t) * p1.x + 2 * (1 - t) * t * corner.x + t * t * p2.x, y: (1 - t) * (1 - t) * p1.y + 2 * (1 - t) * t * corner.y + t * t * p2.y });
  }
  return { points, tangent, ids: (id) => points.map((_, k) => (k === steps / 2 ? id : null)) };
}

/** "we rejected take-off due to a bird strike" / "we stopped the take-off on your instruction". */
export function rejectedPhrase(ac: Aircraft): string {
  const r = ac.rejectReason;
  if (!r) return 'we rejected take-off';
  return r.atc ? 'we stopped the take-off on Tower instruction' : `we rejected take-off due to ${r.text}`;
}
