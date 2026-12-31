import { formatAltitude } from '../src/core/phraseology/format';
import { allocateSquawk, initialClimb, sendDcl, suggestedSid } from '../src/core/delivery';
import { routeHeadOn } from '../src/core/conflicts';
import { conflictResolution, pushInWay, reachableFreeStand, routeAgainstTraffic } from '../src/core/groundAI';
import { autoRoute, medicalWayBack, previewTaxi } from '../src/core/pilot';
import { distance, dot, headingVector, projectOnSegment, sub } from '../src/core/geo';
import type { Aircraft } from '../src/core/aircraft';
import type { TaxiDestination } from '../src/core/phraseology/commands';
import type { Simulation } from '../src/core/simulation';
import { BASE_M, EXTENDED_MAX_M, circuitConflict, circuitPosition, pointWord, standPhrase, svfrInZone, vfrWeather } from '../src/core/vfr';
import { runwayInspectionBlocks, runwayUnderInspection } from '../src/core/birdStrike';
import { readyForDeparture } from '../src/core/readiness';

/**
 * The scripted controller of the soak tests: answers every call on the staffed positions with the shortest
 * instruction, the way a careful but simple controller would. Delivery clears; Ground pushes back and taxis when no
 * traffic is close by or coming the other way (at most 4 minutes' wait), sends arrivals to a stand they can reach
 * without opposite traffic, holds slot (CTOT) flights on the stand and resolves conflicts the way the AI Ground does
 * (the aircraft menu's "Resolve conflict"); Tower clears take-offs when the runway and the spacing allow (a backtrack
 * only on an empty runway), landings, crossings and frequency changes.
 */
/** A departure with a CTOT is pushed back at the earliest this long (s) before it. */
const CTOT_LEAD_S = 15 * 60;
/** A crossing waiting this long (s) gets the next gap: no take-off on that runway meanwhile. */
const CROSSING_PRIORITY_S = 120;
/** How far (m) beyond the runway holding point a crossing is checked for opposite traffic. */
const CROSSING_LOOK_M = 400;
/** A pushback or taxi waits at most this long (s) for opposite traffic on its way out. */
const HEAD_ON_WAIT_S = 240;
/** Departures taxiing out or waiting at the runway at most (more wait on the stand: gate hold). */
const QUEUE_MAX = 4;
/** Under gate hold, pushbacks are approved one at a time, this far apart (s). */
const GATE_HOLD_SPACING_S = 30;

/**
 * Head-on traffic on a planned route - every aircraft, not only the first one met. Traffic that waits because of us
 * (blocked by us, e.g. by our tail at the vacate point) is no reason to wait: we have to move first - unless it stands
 * in front of us, facing us: then our way leads into it (nose to nose).
 */
function headOnTraffic(sim: Simulation, ac: Aircraft, pts: { x: number; y: number }[]): Aircraft | undefined {
  const behindUs = (o: Aircraft) => o.blockedBy === ac.callsign && dot(sub(o.pos, ac.pos), headingVector(ac.heading)) < 0;
  return routeHeadOn(sim, ac, pts, behindUs)?.other;
}

export function createBot(sim: Simulation): () => void {
  /** Last crossing clearance per runway: no take-off on it for 90 s after. */
  const crossed = new Map<string, number>();
  const answered = new Map<string, number>();
  /** Since when a pushback / taxi waits for opposite traffic (per call). */
  const held = new Map<string, number>();
  const staffed = (role: 'DEL' | 'GND' | 'TWR') => [sim.config.position, ...(sim.config.positions ?? [])].includes(role);
  const tower = staffed('TWR');
  /** Last pushback approved while departures were queueing (gate hold: one at a time). */
  let lastHeldPush = -Infinity;
  /** Without head-on traffic on the way: the arrival's stand, or else the nearest free one it can reach without (a careful Ground). */
  const standFor = (ac: Aircraft): string | undefined => {
    // A stand the crew reported blocked (occupied, or a parked neighbour too close) is given up, like the AI Ground does.
    const blocked = ac.standBlocked?.reported ? ac.standBlocked.stand : undefined;
    // ... and so is one it cannot reach from where it is (a taxiway on the way too narrow for it).
    const reachable = (stand: string | undefined) => !!stand && !!autoRoute(sim, ac, { kind: 'stand', stand });
    const assigned = ac.assignedStand !== blocked && reachable(ac.assignedStand) ? ac.assignedStand : undefined;
    const own = assigned ?? reachableFreeStand(sim, ac, (s) => s.id !== blocked && s.id !== ac.assignedStand)?.id;
    const clear = (stand: string) => {
      const r = previewTaxi(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand }, via: [], holdShort: [], cross: [] });
      if ('error' in r || r.route.requiresUTurn) return false;
      const pts = sim.airport.polyline(r.route.nodes).points;
      // An aircraft pushing back or starting up on the way: it will taxi towards us.
      const pushing = sim.aircraft.some((o) => (o.phase === 'pushback' || o.phase === 'startup') && pts.some((p) => distance(p, o.pos) < (o.type.wingspanM + ac.type.wingspanM) * 0.38 + 6));
      return !pushing && !headOnTraffic(sim, ac, pts);
    };
    if (!own || clear(own)) return own;
    // (VFR flights only to the GA positions, like the AI Ground.)
    const others = sim.freeStands(ac.type.wingspanM, (s) => s.id !== own && (!ac.vfr || s.use === 'ga'), ac).sort((a, b) => distance(a.pos, ac.pos) - distance(b.pos, ac.pos)).slice(0, 5);
    const other = others.find((s) => clear(s.id))?.id;
    if (other) return other;
    // Nothing clear: the crew waits where it is (at most HEAD_ON_WAIT_S), then gets its stand anyway.
    const key = `${ac.callsign}:${ac.request}:${ac.requestSince}`;
    held.set(key, held.get(key) ?? sim.time);
    return sim.time - held.get(key)! < HEAD_ON_WAIT_S ? undefined : own;
  };
  /** The crew can taxi there forwards. */
  const canTaxiTo = (ac: Aircraft, stand: string): boolean => !('error' in previewTaxi(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand }, via: [], holdShort: [], cross: [] }));
  /** Its stand cannot be reached forwards (it stopped facing a dead end, e.g. a wide-body in a holding area): a tug turns it. */
  const turnAroundToStand = (ac: Aircraft): void => {
    const near = sim.freeStands(ac.type.wingspanM, undefined, ac).sort((a, b) => distance(a.pos, ac.pos) - distance(b.pos, ac.pos)).slice(0, 10).map((s) => s.id);
    for (const stand of [ac.assignedStand, ...near]) {
      if (!stand) continue;
      const r = previewTaxi(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand }, via: [], holdShort: [], cross: [], turnAround: true });
      if ('error' in r) continue;
      sim.transmit(`${ac.callsign} turn around, taxi to ${standPhrase(sim, stand)}`);
      return;
    }
  };
  /**
   * Below the VFR minima: a VFR flight is cleared in or out only with special VFR, one at a time (none while another is
   * in the zone; none at all below the special VFR minima). Undefined: wait. Otherwise the words to add ("" in VMC or
   * when it has the special VFR clearance already).
   */
  const svfrWords = (ac: Aircraft, faaWords = false): string | undefined => {
    const wx = vfrWeather(sim);
    if (!ac.vfr || wx === 'vmc') return '';
    if (wx === 'imc' || svfrInZone(sim, ac)) return undefined;
    return ac.vfr.svfrCleared ? '' : faaWords ? ', maintain special VFR conditions' : ', special VFR';
  };
  /** A VFR flight in the circuit: the touch-and-go (stop-and-go, low approach) it wants, or the landing. */
  const vfrLanding = (ac: Aircraft): string => {
    const v = ac.vfr;
    const what = v?.intention === 'touchAndGo' ? 'touch and go' : v?.intention === 'stopAndGo' ? 'stop and go' : v?.intention === 'lowApproach' ? 'low approach' : undefined;
    return what ? `${ac.callsign} cleared ${what} runway ${v!.runway}` : `${ac.callsign} runway ${v?.runway ?? ac.runway} cleared to land`;
  };
  /**
   * Its way across the runway and on (CROSSING_LOOK_M) meets traffic coming the other way - or, further on, traffic
   * that is on its way towards it (two crossings towards each other on a single taxiway, Sylt D between runway 14 at L
   * and runway 24 at A2, meet nose to nose; of two waiting to cross, the one that asked first goes first): it waits (at
   * most HEAD_ON_WAIT_S).
   */
  const crossingIntoTraffic = (ac: Aircraft): boolean => {
    if (!ac.path) return false;
    const pts = [];
    for (let s = ac.s; s <= Math.min(ac.path.length, ac.s + CROSSING_LOOK_M); s += 10) pts.push(ac.path.pointAt(s));
    const all = [];
    for (let s = ac.s; s <= ac.path.length; s += 10) all.push(ac.path.pointAt(s));
    const behindUs = (o: Aircraft) => o.blockedBy === ac.callsign && dot(sub(o.pos, ac.pos), headingVector(ac.heading)) < 0;
    const waitsAfterUs = (o: Aircraft) => o.request === 'crossing' && o.requestSince > ac.requestSince;
    const ignore = (o: Aircraft) => behindUs(o) || waitsAfterUs(o);
    if (!routeHeadOn(sim, ac, pts, ignore) && !routeHeadOn(sim, ac, all, ignore)) return false;
    const key = `${ac.callsign}:cross:${ac.requestSince}`;
    held.set(key, held.get(key) ?? sim.time);
    return sim.time - held.get(key)! < HEAD_ON_WAIT_S;
  };
  return () => {
    const t = sim.time;
    // Radio mishaps: two stations blocked each other - they are asked to call again as soon as the frequency is free.
    if (sim.frequency.hasBlockedWaiting(t) && !sim.frequency.isBusy(t)) sim.transmit('blocked, say again');
    // One take-off clearance per runway and round: the aircraft cleared has not moved yet (two backtracks at once).
    const clearedNow = new Set<string>();
    for (const ac of sim.aircraft) {
      const cs = ac.callsign;
      if (!sim.isOnMyFrequency(ac)) continue;
      // Only at the holding point or lined up (a crew still taxiing in the queue would keep the runway closed to crossings).
      // (A crew that only monitors the frequency - a silent hand-off - does not call: it is seen at the holding point.)
      if (tower && (ac.request === 'departure' || ac.request === 'handoff' || ac.monitoring) && readyForDeparture(sim, ac) && (ac.phase === 'holding' || ac.phase === 'lineup') && ac.frequency === sim.stationFor('tower') && t - ac.lastCallAt >= 3 && Math.floor(t) % 5 === 0) {
        const rwy = sim.airport.runwayNameFor(ac.runway!) ?? '';
        // A backtrack needs the whole runway (and more time before the next arrival).
        const backtrack = /backtrack/.test(ac.lastTransmission ?? '');
        const free = backtrack ? !sim.tower.runwayBusy(ac, sim.tower.departureEnd(ac)) : !sim.tower.runwayBusyForDeparture(ac);
        // An aircraft waiting long to cross this runway gets the next gap (as the AI Tower does): no take-off meanwhile.
        const crossingWaits = sim.aircraft.some((o) => o.request === 'crossing' && o.stoppedAt?.kind === 'runway' && o.stoppedAt.target === rwy && t - o.requestSince > CROSSING_PRIORITY_S);
        // Runway inspection after a bird strike: no take-off clearance (one lined up before it was due may go).
        const inspected = runwayUnderInspection(sim, rwy) || (runwayInspectionBlocks(sim, rwy) && ac.phase !== 'lineup');
        // An emergency on final (PAN PAN) lands first.
        const emergency = sim.aircraft.some((o) => o.phase === 'approach' && o.emergency && sim.airport.runwayNameFor(o.runway ?? '') === rwy && sim.distanceToThresholdNm(o) < 8);
        // Special VFR: the clearance with the take-off clearance - not while another special VFR flight is in the zone.
        const sv = svfrWords(ac);
        if (sv !== undefined && !inspected && !emergency && !crossingWaits && !clearedNow.has(rwy) && t - (crossed.get(rwy) ?? -999) > 90 && free && sim.tower.spacingRemaining(ac) <= 0 && sim.tower.nextArrivalEta(sim.tower.departureEnd(ac), true) > (backtrack ? 180 : 90)) {
          sim.transmit(`${cs} ${sv ? 'special VFR approved, ' : ''}${backtrack ? 'backtrack ' : ''}runway ${ac.runway}, cleared for take-off`);
          clearedNow.add(rwy);
          continue;
        }
      }
      // Conflicts: the same way out as the AI Ground gives (the aircraft menu's "Resolve conflict").
      // As a last resort across a runway too (Ground then asks Tower for the crossing).
      const way = conflictResolution(sim, ac, true);
      if (way && sim.isOnMyFrequency(way.aircraft)) {
        sim.transmit(`${way.aircraft.callsign} ${way.instruction}`);
        way.done();
        continue;
      }
      // VFR circuit (Tower): the same sequencing as the simulator's Tower - extend the downwind while turning base would
      // bring the flight too close to other traffic, the base turn once it would not (beyond the normal base turn).
      const v = ac.vfr;
      if (tower && v && v.stage === 'circuit' && v.leg === 'downwind' && !v.orbit && ac.phase === 'vfr' && ac.frequency === sim.stationFor('tower') && Math.floor(t) % 5 === 0 && !sim.frequency.isBusy(t)) {
        const conflict = circuitConflict(sim, ac);
        if (conflict && !v.extend) {
          sim.transmit(`${cs} extend downwind`);
          continue;
        }
        // At the end of the extended downwind (where the crew would turn base on its own) and still no gap: one orbit
        // away from the runway, as the simulator's Tower has it fly.
        if (conflict && v.extend && (circuitPosition(sim, ac)?.a ?? 0) < -EXTENDED_MAX_M + 600) {
          sim.transmit(`${cs} make one orbit ${v.side === 'left' ? 'right' : 'left'}`);
          continue;
        }
        if (!conflict && v.extend && (circuitPosition(sim, ac)?.a ?? 0) < -BASE_M) {
          sim.transmit(`${cs} turn base now`);
          continue;
        }
      }
      // ... and on base or final the landing (touch-and-go) clearance, if the downwind report was answered otherwise.
      if (tower && v && v.stage === 'circuit' && (v.leg === 'base' || v.leg === 'final') && !ac.landingCleared && !ac.onGround && ac.frequency === sim.stationFor('tower') && Math.floor(t) % 5 === 0 && !sim.frequency.isBusy(t)) {
        sim.transmit(vfrLanding(ac));
        continue;
      }
      // A wrong squawk in the read-back is corrected.
      if (ac.readbackError && t - ac.lastCallAt >= 3 && t - ac.lastCallAt < 4) sim.transmit(`${cs} negative, ${ac.readbackError.kind === 'climb' ? 'climb' : 'squawk'} ${ac.readbackError.correct}`);
      // Each call is answered once 3 s after it; a call that could not be answered yet (traffic, runway busy) is
      // checked again every 5 s, and an answer the crew did not take is repeated after a minute.
      if (!ac.request || t - ac.lastCallAt < 3) continue;
      const key = `${cs}:${ac.request}:${ac.requestSince}`;
      const last = answered.get(key);
      // A crew that asked for the instruction again ("say again the taxi instructions") gets it again at once.
      const askedAgain = /^Say again\b/.test(ac.lastTransmission ?? '');
      if (last !== undefined ? t - last < (askedAgain ? 4 : 60) : Math.floor(t - ac.lastCallAt) % 5 !== 3) continue;
      let sent = false;
      const say = (text: string) => {
        sim.transmit(text);
        sent = true;
      };
      // A departure with a slot (CTOT) is pushed back and taxied only in time for it, not to block the holding point.
      const early = ac.ctot !== undefined && t < ac.ctot - CTOT_LEAD_S;
      // Opposite traffic on the way out (CATC): the pushback / taxi waits for it (at most HEAD_ON_WAIT_S).
      // Arrivals likewise on the way in: an aircraft pushing back or taxiing out comes the other way.
      // Departures also wait, as with the AI Ground, for an aircraft landing or rolling out - or an arrival less than 4
      // minutes out - whose exits lead along the way out the other way (Jackson Hole: A is the only taxiway).
      const headOn = (destination: TaxiDestination = { kind: 'runway', runway: sim.departureRunwayOf(ac) }) => {
        const r = previewTaxi(sim, ac, { type: 'taxi', destination, via: [], holdShort: [], cross: [] });
        if ('error' in r) return false;
        const pts = sim.airport.polyline(r.route.nodes).points;
        // Also waits for an aircraft pushing back or starting up on its way (it has no route yet) - where it stands, or
        // where its pushback ends.
        const near = (o: Aircraft, q: { x: number; y: number }) => pts.some((p, i) => i > 0 && projectOnSegment(q, pts[i - 1], p).dist < (o.type.wingspanM + ac.type.wingspanM) * 0.38 + 6);
        const pushing = sim.aircraft.some((o) => o !== ac && ['pushback', 'startup'].includes(o.phase) && (near(o, o.pos) || (o.phase === 'pushback' && !!o.path && near(o, o.path.pointAt(o.path.length)))));
        // A crew waiting on our way out to return to its stand (a medical emergency at the holding point): it goes first.
        const returning =
          destination.kind !== 'stand' &&
          sim.aircraft.some((o) => o !== ac && o.onGround && o.category === 'departure' && o.request === 'taxiIn' && pts.some((p, i) => i > 0 && projectOnSegment(o.pos, pts[i - 1], p).dist < (o.type.wingspanM + ac.type.wingspanM) * 0.38 + 6));
        if (!pushing && !returning && !headOnTraffic(sim, ac, pts) && !(destination.kind !== 'stand' && routeAgainstTraffic(sim, ac, r.route))) return false;
        // An aircraft on the way being towed back onto its stand (an engine that will not start): wait until it is in -
        // the tug can take longer than HEAD_ON_WAIT_S, and taxiing up to it would block its way back.
        if (sim.aircraft.some((o) => o !== ac && o.towingIn && o.phase === 'pushback' && near(o, o.pos))) return true;
        // Per request: a new call (after a cancelled pushback, say) waits again.
        const key = `${cs}:${ac.request}:${ac.requestSince}`;
        held.set(key, held.get(key) ?? t);
        return t - held.get(key)! < HEAD_ON_WAIT_S;
      };
      // Traffic taxiing past the stand or the lane in front of it (its whole route ahead): no pushback into its way.
      const inWay = () => pushInWay(sim, ac, Infinity, true);
      // Gate hold: the runway queue is long enough already.
      const queueFull = () => {
        const n = sim.aircraft.filter((o) => o.category === 'departure' && ['pushback', 'taxi', 'holding', 'lineup'].includes(o.phase)).length;
        return n >= QUEUE_MAX || (n >= QUEUE_MAX - 1 && t - lastHeldPush < GATE_HOLD_SPACING_S);
      };
      const nearTaxi = () => sim.aircraft.some((o) => o !== ac && o.phase === 'taxi' && distance(o.pos, ac.pos) < 250);
      // Holding short of a runway on its way, whatever it called last ("ready for departure" on the way): it needs the crossing.
      switch (ac.stoppedAt?.kind === 'runway' ? 'crossing' : ac.request) {
        case 'clearance': {
          const sid = suggestedSid(sim, ac) ?? ac.flightPlan.sid;
          const squawk = allocateSquawk(sim);
          if (!sid) break;
          if (ac.dcl) sendDcl(sim, ac, sid, squawk);
          else say(`${cs} cleared to ${ac.flightPlan.destination} via ${sid} departure, climb ${formatAltitude(initialClimb(sim))}, squawk ${squawk}`);
          break;
        }
        case 'startup':
          say(`${cs} start-up approved`);
          break;
        case 'frequency':
          // Back from a wrong frequency (crew mistake): the same station again.
          // Without a Ground (St. Maarten) Delivery hands the crews to the Tower.
          say(`${cs} contact ${ac.triedFrequency ? sim.stationName(ac.triedFrequency.station).split(' ').at(-1)!.toLowerCase() : sim.stationFor('ground') === 'TWR' ? 'tower' : 'ground'}`);
          break;
        case 'pushback':
          if (!nearTaxi() && !early && !queueFull() && !headOn() && !inWay()) {
            say(`${cs} push and start approved`);
            lastHeldPush = t;
          }
          break;
        case 'tow':
          // Not into traffic coming the other way on the tow's route (at most HEAD_ON_WAIT_S).
          if (!nearTaxi() && !(ac.tow && headOn({ kind: 'stand', stand: ac.tow.to }))) say(`${cs} tow approved`);
          break;
        case 'taxi':
          // A slot flight is held on its stand - not once it has pushed back (its slot changed meanwhile): it would
          // block the apron lane; it waits at the holding point instead (others pass it there).
          // From a taxi-out position (light aircraft at a GA apron) like a pushback: not while another aircraft taxis close
          // by or past it (two neighbours leaving at once block each other on the apron lane).
          if ((early && ac.phase === 'parked') || (ac.phase === 'parked' && (nearTaxi() || inWay())) || headOn()) break;
          say(`${cs} taxi to runway ${sim.departureRunwayOf(ac)}`);
          break;
        case 'taxiIn': {
          // A medical emergency on its way out (PAN PAN): back to its stand at once (waiting, it would taxi on into the
          // holding point, with the queue behind it), the way that keeps clear of the traffic - turned around on the
          // spot when the way ahead meets the departure taxiing right behind it on a single taxiway; else forwards
          // (Jackson Hole: round the loop of D while the one behind passes).
          const home = ac.returnToStand && ac.emergency === 'medical' && ac.phase === 'taxi' ? ac.assignedStand : undefined;
          if (home) {
            const turn = !medicalWayBack(sim, ac, home, false) && medicalWayBack(sim, ac, home, true);
            if (turn || canTaxiTo(ac, home)) {
              say(`${cs} ${turn ? 'turn around, ' : ''}taxi to ${standPhrase(sim, home)}`);
              break;
            }
          }
          const stand = standFor(ac);
          if (stand && canTaxiTo(ac, stand) && !headOn({ kind: 'stand', stand })) say(`${cs} taxi to ${standPhrase(sim, stand)}`);
          else if (stand && !canTaxiTo(ac, stand)) turnAroundToStand(ac);
          break;
        }
        case 'route':
          // An engine that will not start (special event): the tug tows the aircraft back onto its stand (traffic
          // waiting behind it is no reason to wait: it can only move on once the aircraft is out of its way).
          if (ac.startProblem?.stage === 'towRequested') say(`${cs} tow back onto stand ${ac.startProblem.stand} approved`);
          // (A departure returning to a stand - medical emergency, rejected take-off - is routed like an arrival.)
          else if (ac.category === 'arrival' || (ac.category === 'departure' && ac.returnToStand)) {
            // (Facing the wrong way after a wrong turn, say: a tug turns it.)
            const stand = standFor(ac);
            if (stand && canTaxiTo(ac, stand) && !headOn({ kind: 'stand', stand })) say(`${cs} taxi to ${standPhrase(sim, stand)}`);
            else if (stand && !canTaxiTo(ac, stand)) turnAroundToStand(ac);
          }
          else if (ac.category === 'departure') {
            // (Stopped short of a blocked taxiway with no way round ahead: a tug turns it.)
            const runway = sim.departureRunwayOf(ac);
            const r = previewTaxi(sim, ac, { type: 'taxi', destination: { kind: 'runway', runway }, via: [], holdShort: [], cross: [] });
            const forwards = !('error' in r) && !r.route.requiresUTurn;
            say(`${cs} ${forwards ? '' : 'turn around, '}taxi to runway ${runway}`);
          }
          // A tow that could not find its way after the pushback: to its stand again.
          else if (ac.category === 'tow' && ac.tow) say(`${cs} taxi to stand ${ac.tow.to}`);
          break;
        // Stopped at a runway it has to cross: a "blocked, request instructions" there asks for the crossing too.
        case 'blocked':
        case 'crossing':
          // Not into traffic coming the other way just behind the runway: the crew would stop on the runway (CATC).
          if (ac.stoppedAt?.kind === 'runway' && sim.tower.crossingFree(ac.stoppedAt.target) && !crossingIntoTraffic(ac)) {
            const target = ac.stoppedAt.target;
            say(`${cs} cross runway ${sim.activeEndOn(target) ?? target.split('/')[0]}`);
            crossed.set(target, t);
          }
          break;
        case 'handoff':
          // On Tower's frequency already (Tower-only airports): the take-off clearance above answers it.
          if (ac.frequency !== sim.stationFor('tower')) say(`${cs} contact tower`);
          break;
        case 'wind': {
          const w = sim.observedWind;
          say(`${cs} wind ${String(w.direction).padStart(3, '0')} degrees ${w.speedKt} knots${w.gustKt ? ` gusting ${w.gustKt}` : ''}`);
          break;
        }
        case 'landing':
          say(ac.vfr ? vfrLanding(ac) : `${cs} runway ${ac.runway} cleared to land`);
          break;
        // VFR flights (Tower): in via the reporting point (FAA: straight into the pattern), then the circuit as the crew
        // flies it, touch-and-go or landing on the downwind, the frequency change at the edge of the zone. A zone
        // crossing: from its entry point to its exit point, overhead the aerodrome (FAA: the Class D transition).
        case 'vfrEntry': {
          const v = ac.vfr;
          const sv = svfrWords(ac, sim.faa);
          if (!v || sv === undefined) break;
          if (v.kind === 'transit') say(sim.faa ? `${cs} transition approved${sv}` : `${cs} cleared to cross control zone from ${pointWord(v.point).toLowerCase()} to ${pointWord(v.exit ?? v.point).toLowerCase()}, overhead${sv}`);
          else say(sim.faa ? `${cs} enter ${v.side} downwind runway ${v.runway}${sv}` : `${cs} enter control zone via ${pointWord(v.point).toLowerCase()}${sv}`);
          break;
        }
        case 'vfrReport':
          // (On the downwind with traffic to fit in: extended first - the landing clearance follows on base.)
          if (ac.vfr && ac.vfr.kind !== 'transit') say(ac.vfr.stage !== 'circuit' ? `${cs} join ${ac.vfr.side} downwind runway ${ac.vfr.runway}` : circuitConflict(sim, ac) ? `${cs} extend downwind` : vfrLanding(ac));
          break;
        case 'vfrJoin':
          // "Extended downwind, request base" - once the gap is there.
          if (ac.vfr?.leg === 'downwind' && !circuitConflict(sim, ac)) say(`${cs} turn base now`);
          break;
        case 'vfrLeave':
          say(`${cs} ${sim.faa ? '' : 'squawk VFR, '}frequency change approved`);
          break;
        case 'vacated':
          // Without a Ground of its own (or Ground staffed by the same controller) Tower gives the taxi instruction.
          if (!sim.airport.station('GND') || staffed('GND')) {
            // An arrival - or a departure back to its stand after a rejected take-off - to a stand.
            if (ac.category === 'arrival' || ac.returnToStand) {
              const stand = standFor(ac);
              if (stand && canTaxiTo(ac, stand) && !headOn({ kind: 'stand', stand })) say(`${cs} taxi to ${standPhrase(sim, stand)}`);
              else if (stand && !canTaxiTo(ac, stand)) turnAroundToStand(ac);
            } else if (ac.category === 'departure' && !headOn()) say(`${cs} taxi to runway ${sim.departureRunwayOf(ac)}`);
          } else say(`${cs} contact ground`);
          break;
        case 'radar':
          say(`${cs} contact radar`);
          break;
      }
      if (sent) answered.set(key, t);
    }
  };
}
