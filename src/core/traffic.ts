import { approachProfile, targetSpeedKt, timeOnFinalS, wakeSpacingNm } from './approach';
import { M_PER_NM, distance } from './geo';
import { aircraftType, type AircraftType } from '../data/aircraftTypes';
import { AIRLINES, type Airline } from '../data/airlines';
import type { Stand } from './airport/airport';
import type { DailyTraffic } from './airport/types';
import { createAircraft, type Aircraft, type FlightPlan } from './aircraft';
import { CLEARANCE_LEAD_S, prepareDeparture, sidsForDestination } from './delivery';
import type { Simulation } from './simulation';
import { DENSITIES, HEAVY_SHARES, MIXES, clampLevel, densityIndex, mixIndex } from './levels';
import { NON_PRECISION_SPACING_NM } from './systems';
import { DELAYED_ARRIVAL_SHARE, NIGHT_APPROACH_ESTIMATE_S, landingStatus, nightRules, plannedReadyIn } from './night';
import { minutesToHhmm } from './time';
import { STORM_ARRIVAL_RATE, STORM_ARRIVAL_SPACING_NM } from './weather';
import { INSPECTION_ARRIVAL_SPACING_NM, inspectionPlanned } from './birdStrike';
import { LVP_ARRIVAL_SPACING_NM, LVP_DEPARTURE_GAP_NM, lvpInForce } from './met';
import { ENTRY_INTERVAL_S, radarActive, setupInbound } from './radar';
import { freeGaPosition, vfrLandingEta, vfrRunwayTimeS } from './vfr';
import { departTurnaround, makeRoom } from './turnaround';

const SPAWN_DISTANCE_NM = 12;
/** From this density step on ("medium to heavy", 3) a session with an empty airport starts busy. */
const BUSY_START_DENSITY = 3;
/** Busy start: departures on the stands (share of the hourly rate), their ready times spread over this long (s). */
const BUSY_START_DEPARTURES = 0.7;
const BUSY_START_SPREAD_S = 15 * 60;
/** Busy start: the arrivals already on final, this far apart (NM). */
const BUSY_START_ARRIVAL_GAP_NM = 7;
/** A new departure does not appear on a stand where a moving aircraft is closer than half the two wingspans plus this (m). */
const APPEAR_CLEARANCE_M = 10;
/** Largest wingspan of a code D stand (m): stands up to this size are used by all aircraft up to code D. */
const NARROW_STAND_MAX_M = 52;
/** Chance that a generated arrival declares a medical emergency (with special events on). */
const ARRIVAL_MEDICAL_CHANCE = 0.02;
/** Chance that a departure declares a medical emergency while taxiing (with special events on). */
const DEPARTURE_MEDICAL_CHANCE = 0.01;
/** Traffic by time of day: the session starts with an arrival on final only from this arrival factor of the hour on. */
const FIRST_ARRIVAL_MIN_FACTOR = 0.2;


/**
 * Generates traffic: departures that appear on free stands and call for
 * pushback after "boarding", and arrivals that appear on the final approach.
 */
export class TrafficGenerator {
  private nextDepartureAt = 0;
  private nextArrivalAt = 0;
  /**
   * The gaps drawn for the next departure and arrival (seconds at the density's rate, from `from`): with traffic by
   * time of day they are spread over the local hours by their factors - planned again when the option changes.
   */
  private departureGap?: { from: number; gapS: number };
  private arrivalGap?: { from: number; gapS: number };
  private dailyOn = false;
  private usedCallsigns = new Set<string>();
  /** Radar: when the last arrival was handed over at each entry fix (Center delivers them spaced out). */
  private lastAtEntry = new Map<string, number>();

  constructor(private readonly sim: Simulation) {}

  /** Movements per hour, adjusted by the scenario's traffic mix (and a thunderstorm: fewer arrivals). */
  get rates(): { departures: number; arrivals: number } {
    const base = DENSITIES[densityIndex(this.sim.config.density)];
    const mix = MIXES[mixIndex(this.sim.config.scenario?.mix ?? 'balanced')];
    const f = this.sim.config.airport.traffic?.rateFactor ?? 1;
    const r = { departures: base.departures * mix.departures * f, arrivals: base.arrivals * mix.arrivals * f };
    return this.sim.storm ? { departures: r.departures, arrivals: r.arrivals * STORM_ARRIVAL_RATE } : r;
  }

  /** The airport's traffic by time of day, if the option is on. */
  private get daily(): DailyTraffic | undefined {
    return this.sim.config.dailyTraffic ? this.sim.config.airport.traffic?.daily : undefined;
  }

  /** Traffic by time of day: the factors of the local hour at sim time `t` (undefined when the option is off). */
  dailyFactors(t = this.sim.time): { departures: number; arrivals: number; cargo?: number } | undefined {
    const p = this.daily;
    if (!p) return undefined;
    const h = Math.floor(this.sim.localSeconds(t) / 3600) % 24;
    return { departures: p.departures[h], arrivals: p.arrivals[h], cargo: p.cargo?.[h] };
  }

  /**
   * When a gap of `gapS` seconds at the density's rate, drawn at `from`, has passed: without traffic by time of day
   * `from + gapS`; with it, each local hour counts by its factor - a wave brings the next flight sooner, a quiet hour
   * later, an hour with 0 (a curfew) passes without any.
   */
  private dueAfter(kind: 'departures' | 'arrivals', from: number, gapS: number): number {
    const p = this.daily;
    if (!p) return from + gapS;
    let t = from;
    let left = gapS;
    // At most two days ahead (a profile always has some traffic in the day, see validate.ts).
    for (let i = 0; i < 48 && left > 0; i++) {
      const local = this.sim.localSeconds(t);
      const f = p[kind][Math.floor(local / 3600) % 24];
      const span = 3600 - (local % 3600);
      if (f > 0 && f * span >= left) return t + left / f;
      left -= f * span;
      t += span;
    }
    return t + Math.max(0, left);
  }

  private scheduleDeparture(gapS: number): void {
    this.departureGap = { from: this.sim.time, gapS };
    this.nextDepartureAt = this.dueAfter('departures', this.sim.time, gapS);
  }

  private scheduleArrival(gapS: number): void {
    this.arrivalGap = { from: this.sim.time, gapS };
    this.nextArrivalAt = this.dueAfter('arrivals', this.sim.time, gapS);
  }

  /** Arrivals: try again in `s` seconds (no gap on final, no stand free, the landing curfew). */
  private retryArrival(s: number): void {
    this.arrivalGap = undefined;
    this.nextArrivalAt = this.sim.time + s;
  }

  /** The option was switched (settings): the gaps drawn are planned again with or without the profile. */
  private replanGaps(): void {
    if (this.departureGap) this.nextDepartureAt = this.dueAfter('departures', this.departureGap.from, this.departureGap.gapS);
    if (this.arrivalGap) this.nextArrivalAt = this.dueAfter('arrivals', this.arrivalGap.from, this.arrivalGap.gapS);
  }

  /**
   * Picks operator and type. With a scenario share of heavies (10-50 %),
   * that share of the flights is a wide-body. (The extra random draw only happens
   * with that option, so plain seeds keep giving the same traffic.)
   */
  private pickSpec(): { airline: Airline; type: AircraftType } {
    const rng = this.sim.rng;
    const share = HEAVY_SHARES[clampLevel(this.sim.config.scenario?.heavyLevel ?? 0)].share;
    const heavy = (a: Airline) => a.types.some((t) => aircraftType(t).wake === 'H');
    // Airports without wide-body operators (Sylt) get their normal traffic.
    if (share > 0 && rng.chance(share) && this.operators.some(heavy)) {
      const airline = this.pickAirline(heavy);
      const type = aircraftType(rng.pick(airline.types.filter((t) => aircraftType(t).wake === 'H')));
      // Only while a stand for it is free (a few wide-body stands, as at San Diego); else the normal traffic.
      if (this.sim.freeStands(type.wingspanM).length) return { airline, type };
    }
    const airline = this.pickAirline();
    return { airline, type: aircraftType(rng.pick(airline.types)) };
  }

  /** Creates the initial traffic situation. */
  populateInitial(): void {
    const sim = this.sim;
    const r = this.rates;
    // Departures already at their stands, ready times spread over the first ~25 minutes. The square root
    // makes them denser towards the end, so the workload builds up instead of starting with a rush. From "medium to
    // heavy" on the session starts busy: more departures, spread evenly over the first 15 minutes.
    const busy = densityIndex(sim.config.density) >= BUSY_START_DENSITY;
    // Traffic by time of day: as many as the hour of the start has (none at night, more in a wave).
    this.dailyOn = !!this.daily;
    const f = this.dailyFactors();
    const count = Math.round(r.departures * (f?.departures ?? 1) * (busy ? BUSY_START_DEPARTURES : 0.55));
    const initial: Aircraft[] = [];
    for (let i = 0; i < count; i++) {
      const readyIn = i === 0 ? sim.rng.range(5, 20) : busy ? 30 + sim.rng.next() * (BUSY_START_SPREAD_S - 30) : 30 + Math.sqrt(sim.rng.next()) * (25 * 60 - 30);
      const ac = this.spawnDeparture(readyIn);
      if (ac) initial.push(ac);
    }
    staggerInitialCalls(sim, initial, busy ? BUSY_START_CALL_SPACING_S : INITIAL_CALL_SPACING_S);
    // A couple of arrivals already inbound (none in the landing curfew).
    const firstArrival = sim.rng.range(4, 6);
    if (landingStatus(sim, sim.time + 120) === 'open' && (f?.arrivals ?? 1) >= FIRST_ARRIVAL_MIN_FACTOR) {
      // You work Approach: the first arrival is handed over by Center at its entry fix, not already on final.
      if (radarActive(sim)) this.spawnInbound();
      else {
        this.spawnArrival(firstArrival);
        // A busy start: more arrivals already in the sequence on final - 2 or 3, one per 8 arrivals an hour at most
        // (small airports none), 7 NM apart or the airport's required spacing if larger.
        const more = busy ? Math.min(densityIndex(sim.config.density) - 2, Math.floor((r.arrivals * (f?.arrivals ?? 1)) / 8)) : 0;
        const gap = Math.max(BUSY_START_ARRIVAL_GAP_NM, this.requiredArrivalSpacingNm('M'));
        for (let i = 1; i <= more; i++) {
          if (this.standReserve && sim.freeStands(0).length <= this.standReserve) break;
          this.spawnArrival(firstArrival + i * gap);
        }
      }
    }
    this.scheduleArrival(sim.rng.range(60, 180));
    this.scheduleDeparture(sim.rng.exponential(3600 / r.departures));
  }

  update(): void {
    const sim = this.sim;
    const r = this.rates;
    if (!!this.daily !== this.dailyOn) {
      this.dailyOn = !this.dailyOn;
      this.replanGaps();
    }
    if (sim.time >= this.nextDepartureAt) {
      // An aircraft that has finished its turn-around leaves on its next flight; else another one appears on a stand.
      if (!departTurnaround(sim)) this.spawnDeparture(sim.rng.range(4 * 60, 15 * 60));
      this.scheduleDeparture(sim.rng.exponential(3600 / r.departures));
    }
    // Approach holds arrivals on your request.
    if (sim.flow.arrivalsStopped && sim.time >= this.nextArrivalAt) this.retryArrival(10);
    // Night rules: no arrivals in the landing curfew, only some delayed ones until it is fully closed.
    if (sim.time >= this.nextArrivalAt && !this.pendingArrival && nightRules(sim)) {
      const status = landingStatus(sim, sim.time + NIGHT_APPROACH_ESTIMATE_S);
      const slot = Math.floor(this.nextArrivalAt);
      if (status === 'closed' || (status === 'delayed' && sim.variation(`night-arrival:${slot}`) >= DELAYED_ARRIVAL_SHARE)) {
        if (status === 'closed') this.retryArrival(60);
        else this.scheduleArrival(sim.rng.exponential(3600 / r.arrivals));
        return;
      }
    }
    // You work Approach: Center hands the arrivals over at their entry fixes; the spacing on final is yours.
    if (sim.time >= this.nextArrivalAt && radarActive(sim)) {
      this.pendingArrival ??= this.pickArrivalSpec();
      const pending = this.pendingArrival;
      makeRoom(sim, pending.type.wingspanM);
      const standFree = !this.standReserve || this.sim.freeStands(pending.type.wingspanM).length > 0;
      const ac = standFree ? this.spawnInbound(pending) : undefined;
      if (ac) {
        if (landingStatus(sim, sim.time + NIGHT_APPROACH_ESTIMATE_S) === 'delayed') this.announceDelayed(ac);
        this.pendingArrival = undefined;
        this.scheduleArrival(sim.rng.exponential(3600 / r.arrivals));
      } else this.retryArrival(20);
      return;
    }
    // An arrival that went around comes back first.
    if (this.updateReturning()) return;
    if (sim.time >= this.nextArrivalAt) {
      // Pick the next arrival first: the required gap depends on its wake category.
      this.pendingArrival ??= this.pickArrivalSpec();
      const pending = this.pendingArrival;
      // Small airports (stand reserve): Approach releases an arrival only when a stand is free for it.
      makeRoom(sim, pending.type.wingspanM);
      const standFree = !this.standReserve || this.sim.freeStands(pending.type.wingspanM).length > 0;
      const runway = standFree ? this.arrivalRunway(pending) : undefined;
      if (runway) {
        const ac = this.spawnArrival(SPAWN_DISTANCE_NM, { airline: pending.airline, type: pending.type.icao, stand: pending.stand, runway, origin: pending.origin });
        if (ac && landingStatus(sim, sim.time + NIGHT_APPROACH_ESTIMATE_S) === 'delayed') this.announceDelayed(ac);
        this.pendingArrival = undefined;
        this.scheduleArrival(sim.rng.exponential(3600 / r.arrivals));
      } else {
        this.retryArrival(10);
      }
    }
  }

  /**
   * Approach spacing: the new arrival must be at least the wake turbulence
   * minimum behind the last one; when departures are waiting, Approach
   * provides wider gaps so departures can go in between (6 NM, 8 NM with a
   * long queue).
   */
  requiredArrivalSpacingNm(followerWake: string, runway = this.sim.runway): number {
    const sim = this.sim;
    const end = sim.tower.endFor(runway);
    const last = this.lastArrivalOnFinal(runway);
    const wake = last ? wakeSpacingNm(last.type.wake, followerWake) : 3;
    const demand = sim.tower.departureDemand(sim.runways.length > 1 ? end : undefined);
    const gap = demand >= 4 ? 8 : demand >= 1 ? 6 : 4;
    // Non-precision approaches (localizer only, RNP) get more room on final.
    const approach = sim.approachTypeFor(runway) === 'ILS' ? 0 : NON_PRECISION_SPACING_NM;
    // Thunderstorm: Approach spaces the arrivals out.
    const storm = sim.storm ? STORM_ARRIVAL_SPACING_NM : 0;
    // Runway inspection after a bird strike: Approach spaces the arrivals out until it is over.
    const inspection = inspectionPlanned(sim, end.runway) ? INSPECTION_ARRIVAL_SPACING_NM : 0;
    // Runways used with backtracks (landing or departing aircraft taxi on the runway): more room on final.
    const ops = sim.airport.runwayOps(runway);
    const backtrack = ops?.exits.some((x) => x.backtrack) ? BACKTRACK_ARRIVAL_SPACING_NM : ops?.departureEntries.some((e) => e.backtrack) ? BACKTRACK_DEPARTURE_SPACING_NM : 0;
    // Low visibility procedures: the ILS sensitive area must be clear - wider spacing, wider gaps for departures.
    const lvp = lvpInForce(sim) ? (demand >= 1 ? LVP_DEPARTURE_GAP_NM : LVP_ARRIVAL_SPACING_NM) : 0;
    return Math.max(wake, gap, approach, storm, inspection, backtrack, lvp, ops?.arrivalSpacingNm ?? 0);
  }

  /** Night rules: a delayed arrival after the landing curfew (its schedule was before it). */
  private announceDelayed(ac: Aircraft): void {
    const r = nightRules(this.sim);
    if (!r?.landings) return;
    const scheduled = minutesToHhmm(r.landings.from - 5 - Math.round(40 * this.sim.variation(`${ac.callsign}:sta`)));
    this.sim.system(`Approach: ${ac.callsign} is a delayed flight (scheduled arrival ${scheduled} local) - landing permitted until ${minutesToHhmm(r.delayedLandingsUntil ?? r.landings.from)} local.`, 'system', ac.callsign);
  }

  /** The arrival furthest out on the final of a runway (any runway when not given). */
  private lastArrivalOnFinal(runway?: string): Aircraft | undefined {
    const physical = runway ? this.sim.airport.runwayEnd(runway)?.runway : undefined;
    let best: Aircraft | undefined;
    for (const a of this.sim.aircraft) {
      if (a.phase !== 'approach') continue;
      if (physical && this.sim.airport.runwayEnd(a.runway ?? this.sim.runway)?.runway !== physical) continue;
      if (!best || this.sim.distanceToThresholdNm(a) > this.sim.distanceToThresholdNm(best)) best = a;
    }
    return best;
  }

  /**
   * The spacing applies when the last arrival crosses the threshold: the follower, flying its speed
   * profile from the spawn point, must not reach the spacing distance before that (the leader slows
   * down to its final approach speed first, which compresses the spacing on final).
   */
  private arrivalGapAvailable(follower: AircraftType, runway = this.sim.runway): boolean {
    const sim = this.sim;
    const behind = (last: Aircraft | undefined, required: number): boolean => {
      if (!last) return true;
      if (SPAWN_DISTANCE_NM - sim.distanceToThresholdNm(last) < required) return false;
      const p = approachProfile(follower.approachSpeedKt);
      const followerTime = timeOnFinalS(p, SPAWN_DISTANCE_NM, required, targetSpeedKt(p, SPAWN_DISTANCE_NM));
      return followerTime >= sim.tower.timeToThreshold(last);
    };
    if (!behind(this.lastArrivalOnFinal(runway), this.requiredArrivalSpacingNm(follower.wake, runway))) return false;
    // A VFR flight in the circuit landing on this runway first (on its base or final, or on the downwind): the
    // arrival crosses the threshold after it has rolled on to its exit (or taken off again).
    const physical = sim.airport.runwayEnd(runway)?.runway;
    const p0 = approachProfile(follower.approachSpeedKt);
    const ownTime = timeOnFinalS(p0, SPAWN_DISTANCE_NM, 0, targetSpeedKt(p0, SPAWN_DISTANCE_NM));
    for (const a of sim.aircraft) {
      if (!a.vfr || sim.airport.runwayEnd(a.vfr.runway)?.runway !== physical) continue;
      const eta = a.phase === 'approach' ? sim.tower.timeToThreshold(a) : vfrLandingEta(sim, a);
      if (eta !== undefined && ownTime < eta + vfrRunwayTimeS(a.vfr)) return false;
    }
    // Parallel runways: the diagonal radar separation to the arrivals on the adjacent finals (dependent 1.5 NM,
    // staggered 3 NM; none for independent approaches). Far enough apart, there is no wake turbulence between them.
    const mode = sim.parallelUse?.approaches;
    if (!mode || mode === 'independent') return true;
    const diagonal = mode === 'dependent' ? DEPENDENT_DIAGONAL_NM : STAGGERED_DIAGONAL_NM;
    const end = sim.airport.runwayEnd(runway)!;
    for (const other of sim.arrivalRunways) {
      const o = sim.airport.runwayEnd(other)!;
      if (o.runway === end.runway) continue;
      const c = sim.airport.runwayCoordinates(end, o.threshold);
      const lateralNm = Math.abs(c.lateral) / M_PER_NM;
      // The gap is measured to each aircraft's own threshold: where the thresholds are staggered (Leipzig 0.5 NM)
      // the real distance along the finals differs by the stagger, either way round - add it.
      const staggerNm = Math.abs(c.along) / M_PER_NM;
      if (!behind(this.lastArrivalOnFinal(other), Math.sqrt(Math.max(0, diagonal * diagonal - lateralNm * lateralNm)) + staggerNm)) return false;
    }
    return true;
  }

  /**
   * The runway Approach puts the next arrival on: the one of its stand (parallel runways), else the other if
   * only that one has a gap; undefined while there is no gap.
   */
  private arrivalRunway(pending: { airline: Airline; type: AircraftType; stand?: string; origin?: string }): string | undefined {
    const sim = this.sim;
    const arrivals = sim.arrivalRunways;
    if (arrivals.length === 1) return this.arrivalGapAvailable(pending.type, arrivals[0]) ? arrivals[0] : undefined;
    // With parallel runways the stand decides the runway: allocate it now.
    pending.stand ??= this.pickStand(pending.type, pending.airline)?.id ?? '';
    // Runways by the direction of the origin (München): pick the origin now (only there, so other airports keep
    // their random sequence).
    if (sim.parallelOps?.arrivalSectors) pending.origin ??= sim.rng.pick(pending.airline.destinations);
    const preferred = sim.runwayFor(pending.stand || undefined, pending.type, 'arrival', pending.origin ? sim.bearingTo(pending.origin) : undefined);
    const p = sim.parallelOps;
    // Aircraft bound to a runway by their size (e.g. the B747-8) wait for a gap there.
    const fixed = !!p?.largeAircraft && pending.type.wingspanM >= p.largeAircraft.minWingspanM;
    // Nor onto a runway too small for it (Cologne/Bonn 31L: code C).
    const fits = (r: string) => pending.type.wingspanM <= (p?.maxWingspanM?.[r] ?? Infinity);
    const order = fixed ? [preferred] : [preferred, ...arrivals.filter((r) => r !== preferred && fits(r))];
    return order.find((r) => this.arrivalGapAvailable(pending.type, r));
  }

  private pendingArrival?: { airline: Airline; type: AircraftType; stand?: string; origin?: string };

  private pickArrivalSpec(): { airline: Airline; type: AircraftType } {
    return this.pickSpec();
  }

  /** Arrivals that went around and come back for another approach (see returnAfterGoAround). */
  private returning: { callsign: string; type: AircraftType; origin: string; at: number; medical: boolean; pending: { airline: Airline; type: AircraftType; stand?: string; origin?: string } }[] = [];

  /** Callsigns of the arrivals on their way round for another approach. */
  get returningCallsigns(): string[] {
    return this.returning.map((r) => r.callsign);
  }

  /**
   * An IFR flight that went around: it flies the missed approach, Approach vectors it round, and it comes back on final
   * after 8 to 12 minutes, in the next gap. (When you work Approach it stays on your scope: radar.ts.)
   */
  returnAfterGoAround(ac: Aircraft): void {
    const sim = this.sim;
    if (ac.radar || radarActive(sim) || ac.vfr || this.returning.some((r) => r.callsign === ac.callsign)) return;
    const airline = this.operators.find((a) => ac.callsign.startsWith(a.icao)) ?? AIRLINES.find((a) => ac.callsign.startsWith(a.icao)) ?? AIRLINES.find((a) => a.callsignStyle === 'reg')!;
    const after = RETURN_MIN_S + (RETURN_MAX_S - RETURN_MIN_S) * sim.variation(`${ac.callsign}:return:${Math.round(sim.time)}`);
    this.returning.push({
      callsign: ac.callsign,
      type: ac.type,
      origin: ac.flightPlan.departure,
      at: sim.time + after,
      medical: ac.emergency === 'medical',
      pending: { airline, type: ac.type, origin: ac.flightPlan.departure },
    });
  }

  /** The next arrival on its second approach enters the final when there is a gap. True if one is due (it goes first). */
  private updateReturning(): boolean {
    const sim = this.sim;
    const r = this.returning.find((x) => sim.time >= x.at);
    if (!r) return false;
    if (sim.find(r.callsign)) return true; // still climbing out
    // Its approach waits while Approach holds the arrivals, and over the landing curfew.
    if (sim.flow.arrivalsStopped || landingStatus(sim, sim.time + NIGHT_APPROACH_ESTIMATE_S) === 'closed') return false;
    const runway = this.arrivalRunway(r.pending);
    if (!runway) return true;
    const ac = this.spawnArrival(SPAWN_DISTANCE_NM, { callsign: r.callsign, airline: r.pending.airline, type: r.type.icao, stand: r.pending.stand, runway, origin: r.origin, medical: r.medical });
    if (!ac) return true;
    ac.goneAround = true;
    this.returning = this.returning.filter((x) => x !== r);
    return true;
  }

  /** Allocates a free stand for an aircraft that needs one (arrival, returning departure). */
  allocateStand(ac: Aircraft): Stand | undefined {
    // VFR flights park on the GA positions.
    if (ac.vfr) return freeGaPosition(this.sim, ac, ac.type);
    const airline = this.operators.find((a) => ac.callsign.startsWith(a.icao)) ?? AIRLINES.find((a) => ac.callsign.startsWith(a.icao)) ?? AIRLINES.find((a) => a.callsignStyle === 'reg')!;
    return this.pickStand(ac.type, airline, ac);
  }

  // ------------------------------------------------------------------ helpers

  /** Stands kept free for arrivals (airport traffic data, default none). */
  private get standReserve(): number {
    return this.sim.config.airport.traffic?.standReserve ?? 0;
  }

  /** Operators of this airport (airport traffic data merged with the global operator table). */
  private get operators(): Airline[] {
    if (!this.operatorCache) {
      const traffic = this.sim.config.airport.traffic;
      this.operatorCache = traffic
        ? traffic.operators.map((o) => {
            const base = AIRLINES.find((a) => a.icao === o.airline);
            if (!base) throw new Error(`Unknown operator ${o.airline} in the traffic of ${this.sim.config.airport.icao}`);
            return { ...base, weight: o.weight, types: o.types ?? base.types, destinations: o.destinations ?? base.destinations };
          })
        : AIRLINES;
    }
    return this.operatorCache;
  }
  private operatorCache?: Airline[];

  private pickAirline(filter?: (a: Airline) => boolean): Airline {
    let list = filter ? this.operators.filter(filter) : this.operators;
    // Traffic by time of day at a night cargo hub (Leipzig/Halle, Cologne/Bonn): the hour's share of cargo flights.
    const share = filter ? undefined : this.dailyFactors()?.cargo;
    if (share !== undefined) {
      const cargo = this.sim.rng.chance(share);
      const part = list.filter((a) => !!a.cargo === cargo);
      if (part.length) list = part;
    }
    return this.sim.rng.weighted(list, (a) => a.weight);
  }

  makeCallsign(airline: Airline): string {
    const rng = this.sim.rng;
    for (let attempt = 0; attempt < 50; attempt++) {
      let cs: string;
      if (airline.callsignStyle === 'reg') {
        const L = () => String.fromCharCode(65 + rng.int(0, 25));
        // US registrations: N, three digits and two letters (no I or O).
        const N = () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[rng.int(0, 23)];
        cs = airline.regPrefix === 'N' ? `N${rng.int(1, 9)}${rng.int(0, 9)}${rng.int(0, 9)}${N()}${N()}` : `DC${L()}${L()}${L()}`;
      } else if (airline.callsignStyle === 'numeric') {
        cs = `${airline.icao}${rng.int(1, 9)}${rng.int(0, 9)}${rng.chance(0.6) ? rng.int(0, 9) : ''}${rng.chance(0.3) ? rng.int(0, 9) : ''}`;
      } else {
        const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
        const L = () => letters[rng.int(0, letters.length - 1)];
        cs = `${airline.icao}${rng.int(1, 9)}${rng.chance(0.4) ? rng.int(0, 9) : ''}${L()}${L()}`;
      }
      if (!this.usedCallsigns.has(cs) && !this.sim.find(cs)) {
        this.usedCallsigns.add(cs);
        return cs;
      }
    }
    throw new Error('Could not generate a unique callsign');
  }

  private squawk(): string {
    const rng = this.sim.rng;
    let s: string;
    do {
      s = `${rng.int(1, 6)}${rng.int(0, 7)}${rng.int(0, 7)}${rng.int(1, 7)}`;
    } while (['7500', '7600', '7700', '2000', '1000'].includes(s));
    return s;
  }

  private pickStand(type: AircraftType, airline: Airline, except?: Aircraft, appearNow = false): Stand | undefined {
    const any = this.standCandidates(type, airline, except).filter((s) => !appearNow || !this.movingNear(s, type));
    if (!any.length) return undefined;
    // Keep the wide-body stands (code E-F) and the alternative positions (e.g. 40D over 40) available:
    // aircraft up to code D take any other stand up to code D, larger ones the smallest stand that fits.
    const narrow = any.filter((s) => s.maxWingspanM <= NARROW_STAND_MAX_M && !this.sim.airport.alternativeStands.has(s.id.toUpperCase()));
    if (type.wingspanM <= NARROW_STAND_MAX_M && narrow.length) return this.sim.rng.pick(narrow);
    const minSpan = Math.min(...any.map((s) => s.maxWingspanM));
    return this.sim.rng.pick(any.filter((s) => s.maxWingspanM === minSpan));
  }

  /**
   * An aircraft moving on the ground (pushing back, starting up, taxiing) whose wings reach over the stand: a
   * departure must not appear there now (a wide-body pushed back from the stand next to it sweeps over it).
   */
  private movingNear(s: Stand, type: AircraftType): boolean {
    return this.sim.aircraft.some(
      (o) => o.onGround && ['pushback', 'startup', 'taxi', 'vacating'].includes(o.phase) && distance(o.pos, s.pos) < (o.type.wingspanM + type.wingspanM) / 2 + APPEAR_CLEARANCE_M,
    );
  }

  private standCandidates(type: AircraftType, airline: Airline, except?: Aircraft): Stand[] {
    const ga = airline.callsignStyle === 'reg';
    // Business jets prefer the GA stands, cargo airlines the cargo stands, airlines the airline stands; when those
    // are full, the remote (overflow) positions come next; others take cargo stands only when nothing else is free
    // (cargo airlines the other way round).
    const use = (s: Stand) => s.use ?? 'airline';
    const kind = ga ? 'ga' : airline.cargo ? 'cargo' : 'airline';
    const preferred = this.sim.freeStands(type.wingspanM, (s) => use(s) === kind, except);
    if (preferred.length) return preferred;
    const remote = this.sim.freeStands(type.wingspanM, (s) => use(s) === 'remote', except);
    if (remote.length) return remote;
    const notCargo = () => this.sim.freeStands(type.wingspanM, (s) => use(s) !== 'cargo', except);
    const cargo = () => this.sim.freeStands(type.wingspanM, (s) => use(s) === 'cargo', except);
    return kind === 'cargo' ? notCargo() : notCargo().concat(cargo());
  }

  // ------------------------------------------------------------------ spawning

  spawnDeparture(readyIn: number, opts: { stand?: string; callsign?: string; type?: string; airlineIcao?: string; destination?: string; replaces?: Aircraft } = {}): Aircraft | undefined {
    const sim = this.sim;
    let airline: Airline;
    let type: AircraftType;
    if (opts.type) {
      airline = (opts.airlineIcao && (this.operators.find((a) => a.icao === opts.airlineIcao) ?? AIRLINES.find((a) => a.icao === opts.airlineIcao))) || this.pickAirline();
      type = aircraftType(opts.type);
    } else {
      ({ airline, type } = this.pickSpec());
    }
    // Night rules: no departure subject to the curfew that could not be airborne before it; the morning wave is ready
    // for its end.
    const planned = plannedReadyIn(sim, type, readyIn, `dep${Math.round(sim.time)}:${this.usedCallsigns.size}`);
    if (planned === undefined) return undefined;
    readyIn = planned;
    // Small airports: the last free stands are kept for arrivals.
    if (!opts.stand && this.standReserve && sim.freeStands(type.wingspanM).length <= this.standReserve) return undefined;
    // A new departure appears on its stand: not where an aircraft moving close by would hit it.
    const stand = opts.stand ? sim.airport.stand(opts.stand) : this.pickStand(type, airline, undefined, true);
    if (!stand) return undefined;
    const callsign = opts.callsign ?? this.makeCallsign(airline);
    const destination = opts.destination ?? sim.rng.pick(airline.destinations);
    // Parallel runways: the runway for the direction of the destination, of the stand's apron, or the nearest one.
    const rwy = sim.runwayFor(stand.id, type, 'departure', sim.bearingTo(destination));
    // The SID towards the destination (exit fix by direction, or a SID filed for this destination only).
    const sids = sidsForDestination(sim.config.airport, rwy, destination, type);
    const sid = sids.length ? sim.rng.pick(sids) : undefined;
    const fp: FlightPlan = {
      departure: sim.config.airport.icao,
      destination,
      route: sid?.fix ? `${sid.fix} DCT ${destination}` : `DCT ${destination}`,
      sid: sid?.name,
      runway: rwy,
      cruiseFl: type.silhouette === 'turboprop' ? sim.rng.int(17, 25) * 10 : sim.rng.int(28, 39) * 10,
      squawk: this.squawk(),
    };
    const ac = createAircraft({
      callsign,
      type,
      category: 'departure',
      flightPlan: fp,
      pos: stand.pos,
      heading: stand.heading,
      altitudeFt: sim.config.airport.elevationFt,
      phase: 'parked',
      frequency: sim.stationFor('ground'),
      now: sim.time,
    });
    ac.stand = stand.id;
    ac.runway = rwy;
    ac.readyAt = sim.time + readyIn;
    ac.plannedMedical = sim.eventFactor > 0 && sim.rng.chance(DEPARTURE_MEDICAL_CHANCE * sim.eventFactor);
    prepareDeparture(sim, ac);
    ac.taxiPace = 0.85 + 0.3 * sim.variation(`${ac.callsign}:pace`);
    // The same aircraft on its next flight (turnaround.ts).
    if (opts.replaces) sim.aircraft = sim.aircraft.filter((a) => a !== opts.replaces);
    sim.aircraft.push(ac);
    return ac;
  }

  /**
   * An arrival handed over by Center at its entry fix (you work Approach, see radar.ts). Returns undefined while the
   * entry fix of its origin had an arrival less than ENTRY_INTERVAL_S ago.
   */
  spawnInbound(pending?: { airline: Airline; type: AircraftType; stand?: string; origin?: string }): Aircraft | undefined {
    const sim = this.sim;
    const as = sim.airspace!;
    const airline = pending?.airline ?? this.pickAirline();
    if (pending) pending.origin ??= sim.rng.pick(airline.destinations);
    const origin = pending?.origin ?? sim.rng.pick(airline.destinations);
    const entry = as.entryFor(sim.bearingTo(origin) ?? 0);
    if (sim.time - (this.lastAtEntry.get(entry.fix) ?? -Infinity) < ENTRY_INTERVAL_S) return undefined;
    const runway = sim.runwayFor(pending?.stand, pending?.type ?? aircraftType(sim.rng.pick(airline.types)), 'arrival', sim.bearingTo(origin));
    const ac = this.spawnArrival(SPAWN_DISTANCE_NM, { airline, type: pending?.type.icao, stand: pending?.stand, runway, origin });
    if (!ac) return undefined;
    setupInbound(sim, ac, origin);
    this.lastAtEntry.set(entry.fix, sim.time);
    return ac;
  }

  spawnArrival(distanceNm: number, opts: { callsign?: string; type?: string; airline?: Airline; medical?: boolean; stand?: string; runway?: string; origin?: string } = {}): Aircraft | undefined {
    const sim = this.sim;
    const airline = opts.airline ?? this.pickAirline();
    const type = aircraftType(opts.type ?? sim.rng.pick(airline.types));
    // The stand allocated when Approach picked the runway (parallel runways), if it is still free; else a new one.
    const reserved = opts.stand ? sim.airport.stand(opts.stand) : undefined;
    const stand = reserved && sim.freeStands(type.wingspanM, (s) => s === reserved).length ? reserved : this.pickStand(type, airline);
    const callsign = opts.callsign ?? this.makeCallsign(airline);
    const origin = opts.origin ?? sim.rng.pick(airline.destinations);
    const runway = opts.runway ?? sim.runwayFor(stand?.id, type, 'arrival', sim.bearingTo(origin));
    const fp: FlightPlan = {
      departure: origin,
      destination: sim.config.airport.icao,
      route: `DCT ${sim.config.airport.icao}`,
      runway,
      cruiseFl: sim.rng.int(28, 39) * 10,
      squawk: this.squawk(),
    };
    const ac = createAircraft({
      callsign,
      type,
      category: 'arrival',
      flightPlan: fp,
      pos: { x: 0, y: 0 },
      heading: 0,
      altitudeFt: 3000,
      phase: 'approach',
      frequency: sim.stationFor('tower'),
      now: sim.time,
    });
    ac.assignedStand = stand?.id;
    const forced = sim.forceMedicalArrival && opts.medical === undefined;
    if (forced) sim.forceMedicalArrival = false;
    if (forced || (opts.medical ?? (sim.eventFactor > 0 && sim.rng.chance(ARRIVAL_MEDICAL_CHANCE * sim.eventFactor)))) {
      ac.emergency = 'medical';
      ac.emergencySince = sim.time;
      // Voice only: the crew declares it on its first call to you (PAN PAN), nothing else tells you.
      if (!sim.voiceOnly) sim.system(`Approach: ${callsign} has declared PAN PAN (medical emergency) and will land with priority.`, 'warning', callsign);
    }
    sim.tower.setupApproach(ac, distanceNm, runway);
    ac.taxiPace = 0.85 + 0.3 * sim.variation(`${ac.callsign}:pace`);
    sim.aircraft.push(ac);
    return ac;
  }
}

/** Time from a go-around until the arrival is back on final (s): the missed approach and vectors for another one. */
export const RETURN_MIN_S = 8 * 60;
export const RETURN_MAX_S = 12 * 60;
/** Minimum time between the first calls of the initial departures at session start (seconds). */
const INITIAL_CALL_SPACING_S = 90;
/** ... in a busy start (medium to heavy, heavy): the calls come twice as often. */
const BUSY_START_CALL_SPACING_S = 45;
/** Diagonal radar separation between arrivals on adjacent finals to parallel runways (NM): dependent / staggered. */
export const DEPENDENT_DIAGONAL_NM = 1.5;
export const STAGGERED_DIAGONAL_NM = 3;
/** Minimum spacing on final when arrivals backtrack after landing / departures backtrack before take-off (NM). */
export const BACKTRACK_ARRIVAL_SPACING_NM = 10;
export const BACKTRACK_DEPARTURE_SPACING_NM = 8;
/** The first initial departure calls this long after the session starts. */
const INITIAL_FIRST_CALL_S = 15;
/** Time a crew needs between its clearance and being ready for start-up / pushback (seconds). */
const CLEARANCE_TO_READY_S = 4 * 60;

/**
 * At session start the initial departures would all ask for their clearance
 * (or pushback) at once, because many are due within the first minutes. Their
 * first calls are staggered: at least 90 s apart, in the order of their ready
 * times; ready times move back where needed.
 */
function staggerInitialCalls(sim: Simulation, initial: Aircraft[], spacing: number): void {
  const delivery = sim.stationFor('delivery');
  const onDelivery = !!sim.airport.station(delivery) && sim.userControls(delivery);
  let next = sim.time + INITIAL_FIRST_CALL_S;
  for (const ac of [...initial].sort((a, b) => a.readyAt - b.readyAt)) {
    if (onDelivery) {
      ac.clearanceAt = Math.max(ac.readyAt - CLEARANCE_LEAD_S, next);
      ac.readyAt = Math.max(ac.readyAt, ac.clearanceAt + CLEARANCE_TO_READY_S);
      next = ac.clearanceAt + spacing;
    } else {
      ac.readyAt = Math.max(ac.readyAt, next);
      next = ac.readyAt + spacing;
    }
  }
}
