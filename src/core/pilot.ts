import { STABILISED_NM, finalReductionNm } from './approach';
import { READBACK_PRIORITY, READBACK_WAIT_S } from './radio';
import { routeAgainstTraffic } from './groundAI';
import { otherEnd, type TaxiEdge, type TaxiNode } from './airport/airport';
import { findRoute, isRouteError, type RouteStart, type TaxiRoute } from './airport/routing';
import type { Compass } from './airport/types';
import { wakeWord, type Aircraft, type PathStop, type PilotRequest } from './aircraft';
import { KT_TO_MS, distance, headingDiff, headingOf, normalize, scale, add, sub, type Vec2 } from './geo';
import { Path } from './path';
import type { Command, HoldShortTarget, ParsedTransmission, TaxiDestination } from './phraseology/commands';
import { HANDOFF_WHEN, STATION_WORD, capitalize, formatCommand, formatDestination, formatHoldShort, formatWindReport, landAfterWords } from './phraseology/format';
import { CLEARANCE_LEAD_S, CTOT_EARLY_S, departureFrequency, execClearance, execCtot, execInitialClimb, execReadbackCorrect, execSquawk, fromHhmm, hhmm, missReadbackError, startupDue } from './delivery';
import { aircraftType } from '../data/aircraftTypes';
import { destinationName } from '../data/destinations';
import type { Simulation, TransmitResult } from './simulation';
import { TOW_PARK_MAX_S, TOW_PARK_MIN_S, locationOf, maybeStartTow } from './vehicles';
import { curfewDepartures, curfewName } from './curfewText';
import { curfewCall, departureAllowed, needsCurfewRoute, nightRules } from './night';
import { minutesToHhmm } from './time';
import { lvpInForce } from './met';
import { apronClosed, takeoffsSuspended } from './weather';
import { exitHoldShortCheck, holdShortS, vacateHoldShortCheck } from './holdShort';
import { checkInText, checkTransfer, execRadar, radarActive } from './radar';
import { deicingMinutesLeft, freePads, needsDeicing, onPad, padUser, startDeicing, updateDeicing } from './deicing';
import { clearStopBarsFor } from './stopbars';
import { askToRepeat } from './radioMishaps';
import { execTowBack, onStartupDone, onTowedBack, planStartProblem, startProblemUnable } from './startProblems';
import { toSpoken } from './phraseology/speech';
import { execTrafficInfo, updateLookout } from './trafficInfo';
import { execWakeCaution } from './wakeCaution';
import { execVfr, isAreaName, resolveArea, standPhrase, vfrDepartureWords, vfrReminder, vfrTakeoffCleared, vfrTakeoffUnable, vfrTaxiCall, vfrTowerCall } from './vfr';
import { blockText, onBlockedStop } from './taxiwayBlock';
import { runwayInspectionBlocks, runwayUnderInspection } from './birdStrike';
import { isDaylight } from './daylight';
import { followPlan, followTraffic } from './follow';
import { omittedHoldShort, readBackHoldShort, updateCrewMistakes, wrongFrequency } from './crewMistakes';
import { startTurnaround } from './turnaround';
import { RUNUP_REASON, moreMinutes, prepareForDeparture, readyForDeparture, taxiTimeLeft } from './readiness';

/**
 * AI pilots: execute controller instructions, read them back, and make their
 * own calls (requests, reports, reminders when nobody answers).
 */

type TaxiCommand = Extract<Command, { type: 'taxi' }>;

/** "Report position": where the aircraft is on the ground. */
function rbPosition(sim: Simulation, ac: Aircraft): ExecResult {
  const where = ac.phase === 'holding' && ac.stoppedAt?.holdingPoint ? `holding point ${ac.stoppedAt.holdingPoint}` : locationOf(sim, ac);
  return { readback: `${ac.phase === 'parked' ? 'on' : ac.speed > 0.5 ? 'taxiing on' : 'holding on'} ${where}`.replace('on holding point', 'at holding point').replace('on stand', 'at stand'), answers: false };
}

interface ExecResult {
  readback?: string;
  unable?: string;
  /** Executed once the read-back has actually been transmitted. */
  after?: () => void;
  /** True if the instruction answers the pilot's pending request. */
  answers?: boolean;
}

/** Medical emergencies parked within this time (s) after the call earn a bonus. */
const MEDICAL_BONUS_TIME = 360;

const COMPASS_BEARING: Record<Compass, number> = { north: 0, east: 90, south: 180, west: 270 };

function compassOf(heading: number): Compass {
  const all: Compass[] = ['north', 'east', 'south', 'west'];
  return all.reduce((best, c) =>
    Math.abs(headingDiff(heading, COMPASS_BEARING[c])) < Math.abs(headingDiff(heading, COMPASS_BEARING[best])) ? c : best,
  );
}

// ====================================================================== transmissions

/** Queues a spontaneous pilot call that represents a request. */
/** A crew holding short of a runway on its way that has not asked for the crossing asks after this long (s). */
const RUNWAY_STOP_CALL_S = 20;
/** A crew told to hold short of a taxiway asks to continue after this long (s; times the option of the settings). */
const HOLD_SHORT_RECALL_S = 120;
/** An arrival listening on Ground ("monitor Ground") asks for its taxi route after this long (s). */
const MONITOR_ARRIVAL_S = 60;
/**
 * Head start (s) of an arrival's calls to Tower (initial call, short final) on a busy frequency: they go ahead of the
 * calls made up to this long before them (start-up, pushback, taxi can wait - an aircraft on final cannot), but not
 * of calls waiting longer, so no call waits for good. Read-backs and urgent reports still go first.
 */
const LANDING_CALL_HEAD_START_S = 120;

/**
 * "Heavy" or "super" right after the callsign in the first call to a station (ICAO PANS-ATM 4.9.2, SERA.14090(c)). US crews
 * say it in every transmission (sim.tel).
 */
function withWakeWord(sim: Simulation, ac: Aircraft, text: string): string {
  const word = wakeWord(ac);
  if (!word || sim.faa || ac.category === 'tow' || ac.wakeSaidTo === ac.frequency) return text;
  const tel = sim.tel(ac);
  return text.includes(tel) ? text.replace(tel, `${tel} ${word}`) : text;
}

export function call(sim: Simulation, ac: Aircraft, request: PilotRequest, text: string): void {
  // A call still waiting for a gap that no longer applies (the aircraft has moved on since) gives way to this one: the
  // one about where it is now must not be lost (e.g. after a wrong turn, made only once).
  sim.frequency.dropStale(ac.callsign);
  if (sim.frequency.hasQueued(ac.callsign)) return;
  ac.lastCallAt = sim.time;
  const phase = ac.phase;
  const stoppedAt = ac.stoppedAt;
  const frequency = ac.frequency;
  text = withWakeWord(sim, ac, text);
  sim.frequency.pilotTransmit(sim.time, ac.callsign, text, {
    delay: sim.rng.range(0.3, 2.5),
    headStart: request === 'landing' ? LANDING_CALL_HEAD_START_S : 0,
    ttl: 45,
    // Still waiting where it called from, on the same frequency, and not yet asked: the call stays queued.
    stillValid: () => ac.phase === phase && ac.stoppedAt === stoppedAt && ac.frequency === frequency && ac.request !== request && !ac.phase.startsWith('gone'),
    onTransmit: () => {
      if (ac.request !== request) {
        ac.request = request;
        ac.requestSince = sim.time;
        ac.callCount = 0;
      }
      // Every call (also a reminder) wants an answer again.
      ac.requestAck = false;
      ac.callCount++;
      // The end of the call (its airtime): reminders and answers count from there.
      ac.lastCallAt = sim.frequency.freeAt;
      ac.lastTransmission = text;
      ac.wakeSaidTo = frequency;
    },
  });
}

/** A report that needs no answer ("stopping"): no request, nothing flashes. */
export function inform(sim: Simulation, ac: Aircraft, text: string): void {
  text = withWakeWord(sim, ac, text);
  const frequency = ac.frequency;
  sim.frequency.pilotTransmit(sim.time, ac.callsign, text, {
    delay: sim.rng.range(0.3, 1),
    priority: 5,
    ttl: 20,
    onTransmit: () => {
      ac.lastTransmission = text;
      ac.wakeSaidTo = frequency;
    },
  });
}


/**
 * The stand a departure with a medical emergency goes back to (the simulator runs Ground): the one allocated for it,
 * or another free one that fits nearby, whose way does not run head-on into traffic taxiing the other way - on a
 * single taxiway full of departures there would be no way out for anybody. Undefined if there is none now.
 */
function medicalReturnStand(sim: Simulation, ac: Aircraft): { stand: string; turnAround: boolean } | undefined {
  const allocated = sim.traffic.allocateStand(ac)?.id;
  const candidates = [...new Set([allocated, ...sim.freeStands(ac.type.wingspanM, undefined, ac).sort((a, b) => distance(a.pos, ac.pos) - distance(b.pos, ac.pos)).slice(0, MEDICAL_STAND_TRIES).map((s) => s.id)])].filter((s): s is string => !!s);
  for (const stand of candidates) {
    for (const turnAround of [false, true]) {
      if (medicalWayBack(sim, ac, stand, turnAround)) return { stand, turnAround };
    }
  }
  return undefined;
}

/**
 * The way back of a medical emergency to `stand` - forwards, or turned around on the spot - that does not run head-on
 * into traffic (the departure taxiing right behind it on a single taxiway, say). The AI Ground and the soak test's
 * controller take the one that does not.
 */
export function medicalWayBack(sim: Simulation, ac: Aircraft, stand: string, turnAround: boolean): boolean {
  const r = previewTaxi(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand }, via: [], holdShort: [], cross: [], turnAround });
  return !('error' in r) && !routeAgainstTraffic(sim, ac, r.route);
}
/** Free stands tried for the way back of a medical emergency (nearest first). */
const MEDICAL_STAND_TRIES = 8;

function readback(sim: Simulation, ac: Aircraft, text: string, after?: () => void): void {
  // Nobody else calls until this pilot has answered.
  sim.frequency.expectReply(ac.callsign, Math.max(sim.time, sim.frequency.freeAt) + READBACK_WAIT_S);
  sim.frequency.pilotTransmit(sim.time, ac.callsign, text, {
    delay: sim.rng.range(0.8, 2.2),
    priority: READBACK_PRIORITY,
    ttl: 60,
    onTransmit: () => {
      ac.lastTransmission = text;
      after?.();
    },
  });
}

export function executeTransmission(sim: Simulation, parsedIn: ParsedTransmission, raw: string): TransmitResult {
  let parsed = parsedIn;
  const ac = sim.find(parsed.callsign);
  // "continue" to an aircraft on final means "continue approach", not "continue taxi".
  if (ac && ac.phase === 'approach') parsed = { ...parsed, commands: parsed.commands.map((c) => (c.type === 'continue' ? { type: 'continueApproach' } : c)) };
  const condText = parsed.condition ? `${parsed.condition.text}, ` : '';
  const canonical =
    ac && parsed.commands.length && parsed.unparsed.length === 0
      ? `${sim.tel(ac)}, ${parsed.wind ? `${formatWindReport(parsed.wind)}, ` : ''}${condText}${parsed.commands.map((c) => (sim.faa && c.type === 'vfrJoin' && c.leg !== 'final' ? formatCommand(c).replace(/^join /, 'enter ') : formatCommand(c))).join(', ')}`
      : raw;
  sim.frequency.controllerTransmit(sim.time, canonical, ac?.callsign);

  if (!parsed.callsign) return { ok: false, hint: 'No callsign recognised and no aircraft selected.' };
  if (!ac) return { ok: false, callsign: parsed.callsign, hint: `No aircraft with callsign ${parsed.callsign}.` };
  if (!sim.isOnMyFrequency(ac)) {
    return { ok: false, callsign: ac.callsign, hint: `${ac.callsign} is not on your frequency.` };
  }

  // Anything the pilot was about to say is dropped - they listen first.
  sim.frequency.cancel(ac.callsign);

  if (parsed.commands.length === 0) {
    sim.stats.sayAgains++;
    sim.updateScore();
    readback(sim, ac, `Say again, ${sim.tel(ac)}?`);
    return { ok: false, callsign: ac.callsign, hint: 'Instruction not understood.' };
  }

  // Conditional clearance: the pilot must identify the traffic first.
  let conditionTraffic: Aircraft | undefined;
  if (parsed.condition) {
    conditionTraffic = resolveConditionTraffic(sim, ac, parsed.condition);
    if (!conditionTraffic) {
      const what = parsed.condition.callsign ? sim.tel(sim.find(parsed.condition.callsign) ?? ac) : `the ${parsed.condition.type}`;
      readback(sim, ac, `Negative contact with ${what}, say again, ${sim.tel(ac)}`);
      return { ok: false, callsign: ac.callsign, hint: 'The pilot cannot identify the traffic of the conditional clearance.' };
    }
  }

  // Radio mishaps: now and then a crew does not get all of a long instruction and asks for it again.
  const repeat = askToRepeat(sim, ac, parsed, toSpoken(`${condText}${parsed.commands.map(formatCommand).join(', ')}`));
  if (repeat) {
    readback(sim, ac, repeat);
    return { ok: true, callsign: ac.callsign };
  }

  // A crew that only monitored the frequency has been called now.
  ac.monitoring = undefined;
  byController = true;
  const results = parsed.commands.map((c) => execute(sim, ac, c));
  byController = false;
  if (conditionTraffic && parsed.commands.some((c) => ['pushback', 'taxi', 'cross', 'continue', 'lineUp', 'takeoff'].includes(c.type))) {
    // Wait for the traffic to pass, then go (same mechanism as "give way").
    ac.giveWayTo = conditionTraffic.callsign;
    ac.giveWaySince = sim.time;
    ac.giveWayLastDist = distance(ac.pos, conditionTraffic.pos);
    ac.giveWayMinDist = undefined;
  }
  const parts: string[] = [];
  if (parsed.condition && conditionTraffic) {
    parts.push(parsed.condition.callsign ? parsed.condition.text.replace(parsed.condition.callsign, sim.tel(conditionTraffic)) : parsed.condition.text);
  }
  let ok = true;
  for (const r of results) {
    if (r.readback) parts.push(r.readback);
    if (r.unable) {
      parts.push(r.unable);
      ok = false;
    }
  }
  const afters = results.map((r) => r.after).filter((f): f is () => void => !!f);
  if (results.some((r) => r.answers)) {
    sim.recordAnswer(ac);
    ac.request = null;
    ac.sequence = undefined;
  }
  if (parts.length) {
    readback(sim, ac, `${capitalize(parts.join(', '))}, ${sim.tel(ac)}`, () => afters.forEach((f) => f()));
  } else {
    afters.forEach((f) => f());
  }
  return { ok, callsign: ac.callsign };
}

/** True while the instructions of your transmission are executed (crews make mistakes only with yours, not the AI's). */
let byController = false;

function execute(sim: Simulation, ac: Aircraft, c: Command): ExecResult {
  // VFR flights: the VFR instructions, and what differs for them in general ones (cleared to land on the downwind,
  // frequency change approved at the exit point...).
  if (ac.vfr) {
    const r = execVfr(sim, ac, c);
    if (r) return r;
  }
  switch (c.type) {
    case 'pushback':
      return execPushback(sim, ac, c.facing, c.startup);
    case 'startup':
      if (ac.phase !== 'parked' && ac.phase !== 'pushback') return { unable: 'we are already running' };
      if (!ac.cleared) return { unable: 'negative, we have no clearance yet' };
      ac.startupApproved = true;
      if (c.at) {
        // "Start-up at 1435": the crew starts then - and asks for the push (or the Ground frequency) no earlier.
        const at = fromHhmm(sim, c.at);
        if (at === undefined) return { unable: 'say again the time' };
        ac.startupAt = at;
        ac.standbyUntil = Math.max(ac.standbyUntil, at - 60);
      } else ac.startupAt = undefined;
      return { readback: formatCommand(c), answers: ac.request === 'startup' };
    case 'taxi':
      return ac.category === 'tow' ? execTow(sim, ac, c) : execTaxi(sim, ac, c);
    case 'followMe':
      return execFollowMe(sim, ac);
    case 'proceed':
      // Vehicle phraseology: a tug may be told to "proceed" instead of "tow approved".
      if (ac.category === 'tow' && !c.target && !c.base) return execTow(sim, ac, { type: 'taxi', destination: c.destination, via: c.via, holdShort: [], cross: [], tow: true });
      return { unable: 'confirm taxi instructions' };
    case 'returnToBase':
      return { unable: 'say again' };
    case 'reportPosition':
      if (!ac.onGround) return { unable: 'say again' };
      return rbPosition(sim, ac);
    case 'holdShort':
      return execHoldShort(sim, ac, c.target);
    case 'cross':
      return execCross(sim, ac, c.runway);
    case 'holdPosition':
      if (!ac.onGround) return { unable: 'say again' };
      // On the runway with a take-off clearance, "hold position" / "stop immediately" cancels the take-off.
      if (ac.phase === 'takeoff' || (ac.phase === 'lineup' && ac.takeoffCleared)) return execCancelTakeoff(sim, ac);
      ac.holdPosition = true;
      return { readback: 'holding position', answers: ac.request === 'blocked' };
    case 'continue':
      return execContinue(sim, ac);
    case 'giveWay': {
      const other = sim.find(c.callsign);
      if (!other || other === ac) return { unable: 'confirm traffic, we do not see it' };
      giveWay(sim, ac, other);
      return { readback: `give way to ${sim.tel(other)}`, answers: ac.request === 'blocked' };
    }
    case 'follow':
      return execFollow(sim, ac, c);
    case 'handoff':
      return execHandoff(sim, ac, c);
    case 'cancelPushback':
      return execCancelPushback(sim, ac);
    case 'stopPushback':
      if (ac.phase !== 'pushback') return { unable: 'we are not pushing back' };
      ac.holdPosition = true;
      return { readback: 'stopping pushback' };
    case 'sequence':
    case 'expect': {
      const at = c.type === 'expect' && c.at ? fromHhmm(sim, c.at) : undefined;
      const waitS = c.type === 'sequence' ? 60 + 45 * c.number : at !== undefined ? Math.max(20, at - sim.time) : c.minutes * 60 + 20;
      ac.standbyUntil = sim.time + waitS;
      if (c.type === 'sequence') ac.sequence = { number: c.number, for: c.for ?? 'pushback' };
      if (ac.request) {
        sim.recordAnswer(ac);
        ac.requestSince = sim.time;
        // Heard: it stops flashing (like "standby") until the crew calls again.
        ac.requestAck = true;
      }
      return { readback: formatCommand(c) };
    }
    case 'caution':
      // Information: heard.
      return { readback: 'roger' };
    case 'standby':
      // Acknowledged: the pilot waits 2 minutes and stops flashing.
      ac.standbyUntil = sim.time + 120;
      if (ac.request) {
        sim.recordAnswer(ac);
        ac.requestSince = sim.time;
        ac.requestAck = true;
      }
      return {};
    case 'roger':
      // Heard, but not answered: the aircraft stops flashing and the pilot waits 4 minutes before calling
      // again. The request stays open, so its waiting time runs on (and counts once it is answered).
      ac.standbyUntil = sim.time + 240;
      if (ac.request) ac.requestAck = true;
      return {};
    case 'expedite':
      if (c.what === 'vacating') {
        if (ac.category !== 'arrival' || !['approach', 'landing', 'vacating'].includes(ac.phase)) return { unable: 'say again' };
        sim.tower.expediteVacating(ac);
        return { readback: 'expediting vacating' };
      }
      ac.expedite = true;
      ac.taxiSlower = false;
      if (c.what === 'crossing') {
        ac.expediteCrossing = 'cleared';
        return { readback: 'expediting crossing' };
      }
      return { readback: 'expediting' };
    case 'taxiSlower':
      if (!ac.onGround) return { unable: 'say again' };
      ac.taxiSlower = !c.resume;
      ac.expedite = false;
      return { readback: c.resume ? 'normal taxi speed' : 'slowing down' };
    case 'reportReady':
      if (ac.category !== 'departure' || !ac.onGround || ac.phase === 'takeoff') return { unable: 'say again' };
      // The crew calls by itself as soon as it is ready (it would anyway - but now also after "standby").
      ac.standbyUntil = 0;
      return { readback: 'wilco' };
    case 'askReady':
      return execAskReady(sim, ac, !!c.immediate);
    case 'reportVacated':
      if (ac.category !== 'arrival' && ac.clearedToCross.size === 0) return { unable: 'say again' };
      return { readback: 'wilco' };
    case 'wind': {
      const asked = ac.request === 'wind';
      return { readback: asked ? 'roger, thank you' : 'roger', answers: asked };
    }
    case 'sayAgain':
      if (ac.lastTransmission) readback(sim, ac, ac.lastTransmission);
      return {};
    case 'askIntersection':
      return execAskIntersection(sim, ac, c.name);
    case 'sayReason':
      return execSayReason(ac);
    case 'clearance':
      return execClearance(sim, ac, c);
    case 'squawk': {
      const caught = ac.readbackError?.kind === 'squawk' && ac.readbackError.correct === c.code;
      const r = execSquawk(sim, ac, c.code);
      ac.readbackConfirmed = true;
      if (caught) {
        sim.stats.readbackErrorsCaught++;
        sim.updateScore();
      }
      return r;
    }
    case 'information': {
      // The crew can listen to the ATIS: a letter that is not broadcast is queried.
      if (c.letter !== sim.atisLetter) return { unable: `confirm information ${c.letter}, the ATIS is broadcasting information ${sim.atisLetter}` };
      sim.tellAtis(ac);
      return { readback: formatCommand(c) };
    }
    case 'qnh':
      return { readback: formatCommand(c) };
    case 'readbackCorrect':
      return execReadbackCorrect(sim, ac);
    case 'readBackHoldShort': {
      const hold = readBackHoldShort(sim, ac);
      return hold ? { readback: hold } : { unable: 'negative, no hold short instructions' };
    }
    case 'ctot':
      return execCtot(sim, ac, c.time);
    case 'lineUp':
    case 'takeoff':
    case 'land':
    case 'continueApproach':
    case 'goAround':
    case 'cancelTakeoff':
    case 'vacate':
      return execTower(sim, ac, c);
    case 'speed':
      // On the radar frequency the speed is Approach's (also on final while still with you).
      if (ac.radar && ac.frequency === 'APP') return execRadar(sim, ac, c);
      return execTower(sim, ac, c);
    case 'level':
      // On the ground: the initial climb of the clearance ("negative, climb 5000 feet").
      if (ac.onGround && ac.category === 'departure' && ac.phase !== 'takeoff') return execInitialClimb(sim, ac, c.altitude);
      return execRadar(sim, ac, c);
    case 'heading':
    case 'direct':
    case 'holdAt':
    case 'approachClearance':
    case 'identified':
    case 'reportEstablished':
    case 'transition':
      return execRadar(sim, ac, c);
    case 'vfrEnter':
    case 'vfrCross':
    case 'specialVfr':
    case 'vfrJoin':
    case 'vfrLeave':
    case 'vfrReport':
    case 'extendDownwind':
    case 'turnBase':
    case 'orbit':
    case 'touchAndGo':
    case 'circuit':
    case 'moreCircuits':
    case 'fullStop':
      // Not a VFR flight (VFR flights are handled above).
      return { unable: 'say again, we are IFR' };
    case 'trafficInfo':
      return execTrafficInfo(sim, ac, c);
    case 'wakeCaution':
      return execWakeCaution(sim, ac);
  }
}

// ====================================================================== intersection departures

/** "1 mile final", "4 miles final". */
function milesFinal(nm: number): string {
  return `${nm} ${nm === 1 ? 'mile' : 'miles'} final`;
}

/** The departure entry at a holding point of a runway in use (with its runway end), if it is one. */
function entryAt(sim: Simulation, holdingPoint: string) {
  const end = sim.activeEndOn(sim.airport.holdingPoint(holdingPoint)?.holdingPoint?.runway);
  const entry = end ? sim.airport.runwayOps(end)?.departureEntries.find((e) => e.holdingPoint.toUpperCase() === holdingPoint.toUpperCase()) : undefined;
  return { end, entry };
}

/** Take-off run available from a holding point on a runway in use, or undefined if it is not an entry. */
export function takeoffRunAvailable(sim: Simulation, holdingPoint: string): number | undefined {
  const active = sim.activeEndOn(sim.airport.holdingPoint(holdingPoint)?.holdingPoint?.runway);
  const end = active ? sim.airport.runwayEnd(active) : undefined;
  const hp = sim.airport.holdingPoint(holdingPoint);
  const strip = hp?.edges.find((e) => e.kind === 'runwayStrip');
  if (!end || !hp || !strip) return undefined;
  const published = entryAt(sim, holdingPoint).entry?.toraM;
  if (published !== undefined) return published;
  const rwyNode = strip.from === hp ? strip.to : strip.from;
  return end.tora - sim.airport.runwayCoordinates(end, rwyNode.pos).along;
}

/** ", request backtrack" when the crew needs one from this holding point. */
function backtrackWords(sim: Simulation, ac: Aircraft, hp: string | undefined): string {
  if (!hp || !backtrackEntry(sim, hp)) return '';
  const tora = takeoffRunAvailable(sim, hp);
  return tora !== undefined && tora < requiredRunway(sim, ac) ? ', request backtrack' : '';
}

/** The departure entry at this holding point is normally used with a backtrack (runway in use). */
export function backtrackEntry(sim: Simulation, holdingPoint: string): boolean {
  return !!entryAt(sim, holdingPoint).entry?.backtrack;
}

/** Take-off run this crew needs today (type figure varied per flight, -10 % / +15 %). */
export function requiredRunway(sim: Simulation, ac: Aircraft): number {
  // From the session seed, not from `rng`: menus ask for it too, and a saved session must replay the same.
  ac.requiredRunwayM ??= Math.round(ac.type.minRunwayM * (0.9 + 0.25 * sim.variation(`${ac.callsign}:runway`)));
  return ac.requiredRunwayM;
}

/** True if the crew accepts a departure from this holding point (full length, or enough take-off run from it). */
export function ableFrom(sim: Simulation, ac: Aircraft, holdingPoint: string): boolean {
  if (entryAt(sim, holdingPoint).entry?.fullLength) return true;
  const tora = takeoffRunAvailable(sim, holdingPoint);
  return tora !== undefined && tora >= requiredRunway(sim, ac);
}

/** True if the full-length entry is the only one this aircraft accepts at this holding point. */
function isIntersection(sim: Simulation, holdingPoint: string): boolean {
  const entry = entryAt(sim, holdingPoint).entry;
  return !!entry && !entry.fullLength;
}

/**
 * The intersection with the least take-off run this crew still accepts on the runway in use (the
 * one reached first from the aprons), "FULL" if it needs the full length. Records the answers.
 */
export function earliestIntersection(sim: Simulation, ac: Aircraft): string {
  const entries = sim.airport.runwayOps(sim.departureRunwayOf(ac))?.departureEntries.filter((e) => !e.fullLength) ?? [];
  let best: { name: string; tora: number } | undefined;
  for (const e of entries) {
    const tora = takeoffRunAvailable(sim, e.holdingPoint);
    if (tora === undefined) continue;
    const able = tora >= requiredRunway(sim, ac);
    ac.ableIntersection = { ...ac.ableIntersection, [e.holdingPoint.toUpperCase()]: able };
    if (able && (!best || tora < best.tora)) best = { name: e.holdingPoint.toUpperCase(), tora };
  }
  return best?.name ?? 'FULL';
}

/**
 * "Advise able for departure from intersection D": the crew checks the
 * take-off run available from that intersection against what they need.
 */
function execAskIntersection(sim: Simulation, ac: Aircraft, name: string): ExecResult {
  if (ac.category !== 'departure' || !ac.onGround || ['lineup', 'takeoff', 'climb'].includes(ac.phase)) return { unable: 'say again' };
  const available = takeoffRunAvailable(sim, name);
  if (available === undefined) return { unable: `confirm intersection ${name}, it is not an entry to runway ${sim.departureRunwayOf(ac)}` };
  const able = available >= requiredRunway(sim, ac);
  ac.ableIntersection = { ...ac.ableIntersection, [name.toUpperCase()]: able };
  return { readback: able ? `affirm, able intersection ${name}` : 'negative, we require full length' };
}

// ====================================================================== AI controllers

/**
 * An instruction from an AI controller (a position the user doesn't staff).
 * It is executed like a radio instruction, but nothing is transmitted on
 * the user's frequency. Returns false if the pilot can't comply.
 */
export function aiInstruct(sim: Simulation, ac: Aircraft, c: Command): boolean {
  const r = execute(sim, ac, c);
  if (r.unable) return false;
  r.after?.();
  if (r.answers) ac.request = null;
  return true;
}

// ====================================================================== conditional clearances

/** Type designators a word in a conditional clearance may refer to. */
function typeMatches(word: string, icao: string): boolean {
  const w = word.toUpperCase();
  if (w === icao) return true;
  if (w === 'AIRBUS') return /^A[23]/.test(icao);
  if (w === 'BOEING') return icao.startsWith('B');
  if (w === 'EMBRAER') return icao.startsWith('E');
  if (w === 'BOMBARDIER' || w.startsWith('CRJ')) return icao.startsWith('CRJ') || icao === 'CL35';
  if (w === 'DASH' || w === 'Q400') return icao === 'DH8D';
  if (w === 'ATR' || w.startsWith('AT')) return icao.startsWith('AT');
  if (w === 'JET' || w === 'BIZJET' || w === 'CITATION' || w === 'CHALLENGER') return icao === 'C56X' || icao === 'CL35';
  if (w === 'HEAVY' || w === 'SUPER') return aircraftType(icao).wake === (w === 'SUPER' ? 'J' : 'H');
  if (/^7\d7$/.test(w)) return icao.startsWith(`B${w[0]}${w[1]}`) || icao.startsWith(`B${w[0]}`);
  // "A320" also matches the neo, "B737" the 737 family
  return icao.slice(0, 3) === w.slice(0, 3);
}

/** Landing traffic a conditional clearance may refer to ("behind landing DLH5AB"): on final within this distance (NM). */
const CONDITION_FINAL_NM = 8;

/** On final (or rolling out) and close enough to be seen from the ground. */
function landingTraffic(sim: Simulation, o: Aircraft): boolean {
  return (o.phase === 'approach' && sim.distanceToThresholdNm(o) < CONDITION_FINAL_NM) || o.phase === 'landing';
}

/** Finds the traffic a conditional clearance refers to: on the ground nearby, or landing ("behind landing ..."). */
function resolveConditionTraffic(sim: Simulation, ac: Aircraft, cond: NonNullable<ParsedTransmission['condition']>): Aircraft | undefined {
  if (cond.callsign) {
    const o = sim.find(cond.callsign);
    return o && o !== ac && (o.onGround || landingTraffic(sim, o)) ? o : undefined;
  }
  if (!cond.type) return undefined;
  const landing = /\b(landing|arriving)\b/.test(cond.text);
  const candidates = sim.aircraft
    .filter((o) => o !== ac && typeMatches(cond.type!, o.type.icao))
    .filter((o) => (landing ? landingTraffic(sim, o) : o.onGround && !['parked', 'arrived'].includes(o.phase) && distance(o.pos, ac.pos) < 1500))
    .sort((a, b) => (landing ? sim.distanceToThresholdNm(a) - sim.distanceToThresholdNm(b) : distance(a.pos, ac.pos) - distance(b.pos, ac.pos)));
  return candidates[0];
}

/**
 * Has the traffic of a conditional clearance (or "give way to") passed? Landing traffic: once it has rolled
 * past the point where this aircraft enters the runway, or has left the runway. Traffic on the ground: once it
 * came closest and is moving away again, and its way ahead no longer comes near this aircraft.
 */
function conditionPassed(sim: Simulation, ac: Aircraft, o: Aircraft, d: number): boolean {
  if (!o.onGround) return false;
  const clearance = (ac.type.wingspanM + o.type.wingspanM) / 2 + 40;
  if (o.phase === 'landing') {
    const end = sim.tower.endFor(o.runway);
    const along = (p: Vec2) => sim.airport.runwayCoordinates(end, p).along;
    return along(o.pos) > along(ac.pos) + clearance;
  }
  if (d - (ac.giveWayMinDist ?? d) <= 40 || d <= clearance) return false;
  if (!o.path || o.speed < 0.2) return true;
  for (let s = o.s; s < Math.min(o.path.length, o.s + 600); s += 20) if (distance(o.path.pointAt(s), ac.pos) < clearance) return false;
  return true;
}

function execCancelPushback(sim: Simulation, ac: Aircraft): ExecResult {
  const back = execTowBack(sim, ac);
  if (back) return back;
  if (ac.phase === 'pushback' && ac.s < 1) {
    // Tug not moving yet: back to the stand, the pilot will call again later.
    ac.phase = 'parked';
    ac.path = null;
    ac.reverse = false;
    ac.stops = [];
    ac.pendingTaxi = undefined;
    ac.request = null;
    ac.readyAt = sim.time + sim.rng.range(60, 150);
    return { readback: 'pushback cancelled' };
  }
  // Its stand taken meanwhile by a new departure: there is no way back onto it.
  if (ac.phase === 'pushback' && ac.path && !ac.towingIn && ac.stand && sim.standOccupant(ac.stand, ac)) return { unable: `unable, stand ${ac.stand} is occupied now` };
  if (ac.phase === 'pushback' && ac.path && !ac.towingIn) {
    // Already moving: the tug pulls the aircraft back onto the stand.
    const pts: Vec2[] = [ac.pos];
    for (let i = ac.path.points.length - 1; i >= 0; i--) if (ac.path.cum[i] < ac.s - 0.5) pts.push(ac.path.points[i]);
    const back = new Path(pts, [], 18);
    ac.path = back;
    ac.s = 0;
    ac.reverse = false;
    ac.towingIn = true;
    ac.holdPosition = false;
    ac.stoppedAt = undefined;
    ac.stops = [{ s: back.length, kind: 'destination', target: 'stand' }];
    ac.pendingTaxi = undefined;
    ac.timerUntil = sim.time + 4;
    return { readback: 'pushback cancelled, we are towed back onto the stand' };
  }
  if (ac.phase === 'parked') return { readback: 'roger, pushback cancelled', answers: ac.request === 'pushback' };
  return { unable: 'we are not pushing back' };
}

// ====================================================================== pushback

interface PushPlan {
  path: Path;
  facing: Compass;
  end: Vec2;
  noseHeading: number;
}

function planPushback(sim: Simulation, ac: Aircraft, facing?: Compass): PushPlan | { error: string } {
  const stand = ac.stand ? sim.airport.stand(ac.stand) : undefined;
  if (!stand) return { error: 'we are not on a stand' };
  const lane = stand.lane;
  const options = lane.edges
    .filter((e) => e.kind === 'taxilane' || e.kind === 'taxiway')
    .map((e) => {
      const other = otherEnd(e, lane);
      const dir = normalize(sub(other.pos, lane.pos));
      const len = Math.min(45, e.length * 0.9);
      const end = add(lane.pos, scale(dir, len));
      return { end, nose: headingOf(scale(dir, -1)) };
    });
  if (!options.length) return { error: 'unable to push from this stand' };

  let choice = options[0];
  if (facing) {
    const target = COMPASS_BEARING[facing];
    choice = options.reduce((b, o) => (Math.abs(headingDiff(o.nose, target)) < Math.abs(headingDiff(b.nose, target)) ? o : b));
    if (Math.abs(headingDiff(choice.nose, target)) > 60) return { error: `unable to face ${facing} from this stand` };
  } else if (stand.defaultPushFacing) {
    return planPushback(sim, ac, stand.defaultPushFacing);
  } else {
    // Face the direction that gives the shortest taxi to the departure runway.
    const rwy = ac.runway ?? sim.runway;
    const entry = sim.airport.runwayOps(rwy)?.departureEntries[0];
    const hp = entry ? sim.airport.holdingPoint(entry.holdingPoint) : undefined;
    if (hp) {
      // Along the standard taxi flows if any way out allows it (an apron lane used one way), else the shortest.
      for (const strictFlows of [true, false]) {
        let bestLen = Infinity;
        for (const o of options) {
          const r = findRoute(sim.airport, { position: o.end, heading: o.nose }, hp, [], { flows: sim.airport.flowVectors(rwy), strictFlows });
          // A way out that needs a 180 degree turn (e.g. pushed towards the dead end of a taxilane) only if nothing else works.
          const len = isRouteError(r) ? Infinity : r.length + (r.requiresUTurn ? UTURN_PUSH_PENALTY_M : 0);
          if (len < bestLen) {
            bestLen = len;
            choice = o;
          }
        }
        if (bestLen < Infinity) break;
      }
    }
  }
  const path = new Path([stand.pos, lane.pos, choice.end], [stand.node.id, lane.id, null], 18);
  return { path, facing: compassOf(choice.nose), end: choice.end, noseHeading: choice.nose };
}

function execPushback(sim: Simulation, ac: Aircraft, facing: Compass | undefined, startup: boolean): ExecResult {
  if (ac.category === 'tow') return { unable: 'we are a tow, request tow approval' };
  if (ac.category !== 'departure' || ac.phase !== 'parked') {
    return { unable: ac.phase === 'pushback' ? 'we are already pushing' : 'unable, we are not on a stand' };
  }
  const stand = sim.airport.stand(ac.stand ?? '');
  if (stand && !stand.pushback) return { unable: 'no pushback required, we can taxi out from this stand' };
  if (apronClosed(sim)) return { unable: LIGHTNING_UNABLE };
  if (ac.request !== 'pushback' && ac.readyAt - sim.time > 90) {
    return { unable: 'negative, we are still boarding, we will call you when ready' };
  }
  const plan = planPushback(sim, ac, facing);
  if ('error' in plan) return { unable: plan.error };

  ac.phase = 'pushback';
  ac.path = plan.path;
  ac.s = 0;
  ac.reverse = true;
  ac.pushFacing = plan.facing;
  ac.stops = [{ s: plan.path.length, kind: 'destination', target: 'pushback' }];
  ac.stoppedAt = undefined;
  ac.startupApproved = ac.startupApproved || startup;
  ac.timerUntil = sim.time + sim.rng.range(6, 15); // tug connects
  const text = `${startup ? 'push and start approved' : 'pushback approved'}${facing ? `, facing ${facing}` : ''}`;
  return { readback: text, answers: true };
}

// ====================================================================== Tower

/** "Runway 07" when the controller names a runway that is not the one in use. */
function wrongRunway(sim: Simulation, ac: Aircraft, runway: string | undefined): string | undefined {
  const expected = ac.runway ?? sim.runway;
  if (!runway || runway === expected) return undefined;
  return `confirm runway ${runway}, we are ${ac.category === 'arrival' ? 'landing' : 'departing'} runway ${expected}`;
}

/** US: a landing clearance further out than this (NM) anticipates that the traffic ahead will be off the runway. */
const ANTICIPATED_LANDING_NM = 1.5;

/** Tower instructions: line-up, take-off and landing clearances, go-around, exits. */
function execTower(sim: Simulation, ac: Aircraft, c: Command): ExecResult {
  const tower = sim.stationFor('tower');
  if (ac.frequency !== tower || !sim.userTower) {
    return { unable: `confirm, we are on ${STATION_WORD[ac.frequency] ?? 'your'} frequency, contact Tower?` };
  }
  const rb = (text: string, answers = true): ExecResult => ({ readback: text, answers });
  switch (c.type) {
    case 'lineUp':
    case 'takeoff': {
      if (ac.category !== 'departure') return { unable: 'say again, we are not a departure' };
      const wrong = wrongRunway(sim, ac, c.runway);
      if (wrong) return { unable: wrong };
      if (ac.phase === 'takeoff' || ac.phase === 'climb') return { unable: 'we are already departing' };
      const atOrToHp = ac.phase === 'holding' || ac.phase === 'lineup' || (ac.phase === 'taxi' && ac.routeDestination?.kind === 'holdingPoint');
      if (!atOrToHp) return { unable: 'negative, we are not at the holding point' };
      // Not every crew is ready on reaching the runway (readiness.ts).
      prepareForDeparture(sim, ac, taxiTimeLeft(ac));
      if (!readyForDeparture(sim, ac)) {
        reportedNotReady(ac);
        return { unable: `negative, we are not ready yet, ${ac.departurePrep!.reason}, ${moreMinutes(sim, ac)}` };
      }
      // Night curfew: no departure (of a jet, at some airports) in it - the crew knows the airport rules.
      if (!departureAllowed(sim, ac)) {
        const r = nightRules(sim);
        return { unable: `unable, ${r ? curfewName(r) : 'night curfew'}, ${r ? curfewDepartures(r) : 'departures'} are not permitted until ${r ? minutesToHhmm(r.departures.until) : '0600'} local` };
      }
      // Runway inspection after a bird strike: the vehicle is on the runway, or about to enter it.
      const inspected = sim.tower.departureEnd(ac).runway;
      if (runwayUnderInspection(sim, inspected)) return { unable: 'unable, there is a vehicle on the runway, the runway inspection is in progress' };
      if (runwayInspectionBlocks(sim, inspected) && ac.phase !== 'lineup') return { unable: 'unable, runway inspection due, the vehicle is waiting to enter the runway' };
      // Thunderstorm overhead: no take-off into windshear; the crew waits until it has passed.
      if (c.type === 'takeoff' && takeoffsSuspended(sim)) {
        ac.standbyUntil = Math.max(ac.standbyUntil, sim.storm?.until ?? sim.time);
        return { unable: 'unable, thunderstorm overhead with windshear, we will wait until it has passed' };
      }
      // Below the VFR minima a VFR departure takes off only with a special VFR clearance.
      if (c.type === 'takeoff') {
        const svfr = vfrTakeoffUnable(sim, ac);
        if (svfr) return { unable: svfr };
      }
      // An entry used with a backtrack (no taxiway to the runway end): the crew asks for it if the runway ahead is too short.
      const hpName = ac.stoppedAt?.holdingPoint ?? (ac.routeDestination?.kind === 'holdingPoint' ? ac.routeDestination.name : undefined);
      if (c.backtrack) {
        if (ac.phase === 'lineup') return { unable: 'we are already lined up' };
        if (hpName && !sim.tower.canBacktrackFrom(hpName, ac)) return { unable: `unable to backtrack from ${hpName}, we are at the runway end` };
      } else if (ac.phase !== 'lineup' && hpName && backtrackEntry(sim, hpName)) {
        const tora = takeoffRunAvailable(sim, hpName);
        if (tora !== undefined && tora < requiredRunway(sim, ac)) return { unable: `unable, we require a backtrack for departure, ${Math.round(tora)} metres available from ${hpName}` };
      }
      // "Take off immediately or hold short of runway": the crew judges whether it can be away before the traffic on final.
      if (c.type === 'takeoff' && c.otherwise === 'holdShort' && ac.phase !== 'lineup' && !sim.tower.canGoNow(ac)) {
        return { readback: `holding short${ac.stoppedAt?.holdingPoint ? ` at ${ac.stoppedAt.holdingPoint}` : ''}`, answers: true };
      }
      ac.lineUpCleared = true;
      ac.monitoring = undefined;
      clearStopBarsFor(sim, ac, sim.userControls(ac.frequency));
      ac.backtrackCleared = !!c.backtrack || (ac.phase === 'lineup' ? ac.backtrackCleared : false);
      ac.holdPosition = false;
      const rwy = ac.runway ?? sim.runway;
      const bt = c.backtrack ? `backtrack runway ${rwy}, ` : '';
      if (c.type === 'lineUp') {
        if (c.beReady) ac.readyImmediate = true;
        const ready = c.beReady ? ', ready for immediate departure' : '';
        return rb((c.backtrack ? `backtrack runway ${rwy}, line up and wait` : `line up and wait runway ${rwy}`) + ready);
      }
      ac.takeoffCleared = true;
      ac.immediateTakeoff = !!c.immediate;
      if (c.reportAirborne) ac.reportAirborne = true;
      if (ac.vfr) vfrTakeoffCleared(sim, ac);
      if (sim.systemOn('rmca') && sim.tower.runwayBusyForDeparture(ac)) {
        sim.system(`RMCA: take-off clearance for ${ac.callsign} while runway ${rwy} is occupied!`, 'warning', ac.callsign);
      }
      if (c.otherwise) return rb(`taking off runway ${rwy}`);
      return rb(`${bt}cleared for ${c.immediate ? 'immediate ' : ''}take-off runway ${rwy}${c.reportAirborne ? ', wilco' : ''}`);
    }
    case 'land': {
      if (ac.phase !== 'approach') return { unable: ac.onGround ? 'we have already landed' : 'say again' };
      const wrong = wrongRunway(sim, ac, c.runway);
      if (wrong) return { unable: wrong };
      if (c.after) return execLandAfter(sim, ac, c.after);
      ac.landingCleared = true;
      ac.landAfter = undefined;
      // (US: "number two, cleared to land" is normal behind landing or departing traffic, FAA JO 7110.65 3-10-6.)
      const anticipated = sim.faa && sim.distanceToThresholdNm(ac) > ANTICIPATED_LANDING_NM;
      if (sim.systemOn('rmca') && !anticipated && sim.tower.runwayBusy(ac, sim.tower.endFor(ac.runway))) {
        sim.system(`RMCA: landing clearance for ${ac.callsign} while runway ${ac.runway ?? sim.runway} is occupied!`, 'warning', ac.callsign);
      }
      return rb(`cleared to land runway ${ac.runway ?? sim.runway}`);
    }
    case 'continueApproach':
      if (ac.phase !== 'approach') return { unable: 'say again' };
      ac.continueApproachGiven = true;
      if (c.goAround) ac.goAroundExpected = true;
      return rb(`continue approach${c.lateLanding ? ', expect late landing clearance' : ''}${c.goAround ? ', prepared for go-around' : ''}`);
    case 'goAround':
      if (ac.phase !== 'approach') return { unable: ac.onGround ? 'unable, we are on the ground' : 'say again' };
      sim.tower.instructGoAround(ac);
      return rb('going around');
    case 'cancelTakeoff':
      return execCancelTakeoff(sim, ac);
    case 'speed': {
      if (ac.phase !== 'approach') return { unable: ac.onGround ? 'say again' : 'unable' };
      if (c.resume) {
        // Back to the normal speeds on final (160 kt until 4 NM, then the final approach speed).
        ac.speedRestriction = undefined;
        return rb('resuming normal speed', false);
      }
      if (c.final) {
        // From now on: no profile speed (160 kt until 4 NM) any more.
        ac.speedRestriction = { kt: ac.type.approachSpeedKt, untilNm: 0 };
        return rb('reducing to final approach speed', false);
      }
      const kt = c.kt ?? 0;
      const min = ac.type.approachSpeedKt;
      if (kt < min) return { unable: `unable, our minimum speed is ${min} knots` };
      if (kt > 210) return { unable: `unable ${kt} knots on final` };
      const untilNm = c.untilNm ?? 4;
      if (sim.distanceToThresholdNm(ac) < untilNm + 0.5) return { unable: `unable, we are inside ${untilNm} miles` };
      // The crew must be able to slow down to its final approach speed before it has to be stabilised.
      if (untilNm - finalReductionNm(kt, min) < STABILISED_NM) return { unable: `unable ${kt} knots until ${untilNm} miles, we could not be stabilised` };
      ac.speedRestriction = { kt, untilNm };
      return rb(`${kt} knots until ${untilNm} miles`, false);
    }
    case 'vacate': {
      // A departure standing on the runway leaves it again ("vacate runway via B"): it needs a new clearance afterwards.
      if (ac.category === 'departure' && ac.phase === 'lineup' && ac.stoppedAt) {
        ac.requestedExit = c.exit || undefined;
        sim.tower.stopTakeoff(ac);
        return rb(c.exit ? `vacating via ${c.exit}` : 'vacating', false);
      }
      if (ac.category !== 'arrival' || !['approach', 'landing'].includes(ac.phase)) return { unable: 'say again' };
      // "Take first left": by the side of the runway.
      if (!c.exit) {
        const nth = c.nth ?? 1;
        ac.requestedExit = undefined;
        ac.requestedExitSide = { side: c.side, nth };
        if (ac.phase === 'landing') sim.tower.replanExit(ac);
        return rb(`${['first', 'second', 'third'][nth - 1] ?? 'next'} ${c.side ?? 'convenient exit'}`, false);
      }
      const ok = sim.airport.exits(ac.runway ?? sim.runway).some((e) => e.name.toUpperCase() === c.exit);
      if (!ok) return { unable: `unable to vacate via ${c.exit}` };
      if (sim.airport.closedTaxiways.has(c.exit.toUpperCase())) return { unable: `unable, taxiway ${c.exit.toUpperCase()} closed` };
      ac.requestedExit = c.exit;
      ac.requestedExitSide = undefined;
      return rb(`${c.backtrack ? 'backtrack, ' : ''}vacate via ${c.exit}`, false);
    }
    default:
      return { unable: 'say again' };
  }
}

/** The crew has said that it is not ready yet: the open call for the departure is settled until it calls again. */
function reportedNotReady(ac: Aircraft): void {
  if (ac.departurePrep) ac.departurePrep.reported = true;
  if (ac.request === 'departure' || ac.request === 'handoff') ac.request = null;
}

/** "Are you ready for (immediate) departure?" - the crew answers truthfully and is prepared to roll without delay then. */
function execAskReady(sim: Simulation, ac: Aircraft, immediate: boolean): ExecResult {
  if (ac.category !== 'departure' || !ac.onGround || ac.phase === 'takeoff') return { unable: 'say again' };
  if (['parked', 'pushback', 'startup'].includes(ac.phase)) return { unable: 'negative, we are not taxiing yet' };
  prepareForDeparture(sim, ac, taxiTimeLeft(ac));
  if (!readyForDeparture(sim, ac)) {
    reportedNotReady(ac);
    return { readback: `negative, ${ac.departurePrep!.reason}, we need ${moreMinutes(sim, ac)}`, answers: false };
  }
  if (immediate) ac.readyImmediate = true;
  const reaching = ac.phase === 'taxi' && taxiTimeLeft(ac) > 15 ? ' on reaching' : '';
  return { readback: `affirm, ready${immediate ? ' for immediate departure' : ''}${reaching}`, answers: false };
}

/**
 * "Runway 26L, land after the A320" (United Kingdom, CAP 493 / CAP 413 4.6): by day, with the runway in sight, a crew may
 * land behind a landing aircraft that has not vacated yet; it keeps its own distance.
 */
/** "Land after" is a United Kingdom procedure, by day and in good visibility only. */
export function landAfterUsable(sim: Simulation): boolean {
  return sim.config.airport.icao.startsWith('EG') && isDaylight(sim) && !lvpInForce(sim);
}

function execLandAfter(sim: Simulation, ac: Aircraft, t: { callsign?: string; type?: string }): ExecResult {
  if (!sim.config.airport.icao.startsWith('EG')) return { unable: 'negative, confirm cleared to land' };
  if (!landAfterUsable(sim)) return { unable: 'unable, not by night or in low visibility' };
  const own = sim.distanceToThresholdNm(ac);
  const ahead = sim.aircraft
    .filter((o) => o !== ac && o.runway === ac.runway && (o.phase === 'landing' || (o.phase === 'approach' && sim.distanceToThresholdNm(o) < own)))
    .filter((o) => (t.callsign ? o.callsign === t.callsign : !t.type || t.type.split(' ').some((w) => typeMatches(w, o.type.icao))))
    .sort((a, b) => Number(a.phase === 'landing') - Number(b.phase === 'landing') || sim.distanceToThresholdNm(b) - sim.distanceToThresholdNm(a));
  const lead = ahead.at(0);
  if (!lead) return { unable: 'negative contact with the traffic ahead' };
  ac.landingCleared = true;
  ac.landAfter = lead.callsign;
  return { readback: `land after ${landAfterWords(t)}`, answers: true };
}

/** "Say reason": why the take-off was rejected, and what the crew wants to do now. */
function execSayReason(ac: Aircraft): ExecResult {
  const r = ac.rejectReason;
  if (!ac.rejectedTakeoff || !r) return { unable: 'negative, no problem on board' };
  if (r.atc) return { readback: 'we stopped on your instruction, no problem on board, we can depart again', answers: false };
  const next = r.toStand ? 'we need to return to the stand for an inspection' : 'problem solved, we can depart again';
  return { readback: `rejected take-off due to ${r.text}, ${next}`, answers: false };
}

/** "Hold position, cancel take-off" (lined up) or "stop immediately" (rolling, below 80 kt). */
function execCancelTakeoff(sim: Simulation, ac: Aircraft): ExecResult {
  if (ac.phase === 'takeoff') {
    if (ac.speed > 80 * KT_TO_MS) return { unable: 'unable, we are taking off' };
    sim.tower.stopTakeoff(ac);
    return { readback: 'stopping', answers: true };
  }
  if (!ac.takeoffCleared && !ac.lineUpCleared) return { unable: 'say again' };
  ac.takeoffCleared = false;
  if (ac.phase !== 'lineup') ac.lineUpCleared = false;
  return { readback: 'holding position, take-off cancelled', answers: true };
}

/**
 * Calls on Tower frequency (when you staff Tower): ready for departure,
 * first contact on final, short final without landing clearance, request
 * frequency change after take-off, runway vacated after a crossing.
 */
/**
 * A departure waiting at the holding point without an open request calls Tower again after this time (s). This and
 * the waiting times below are for the normal crews: the option of the settings (patient, impatient) multiplies them.
 */
const DEPARTURE_RECALL_S = 150;
/** A departure lined up without a take-off clearance says so after this long on the runway (s; each crew differently). */
const LINED_UP_CALL_MIN_S = 120;
const LINED_UP_CALL_MAX_S = 180;

/** Wind check: between these distances from the threshold (NM), above this crosswind (kt) or in gusts, this share of crews. */
const WIND_CHECK_FROM_NM = 4;
const WIND_CHECK_TO_NM = 2.2;
const WIND_CHECK_CROSS_KT = 14;
const WIND_CHECK_SHARE = 0.35;
/** "Report airborne": the report comes at this height (ft). */
const AIRBORNE_REPORT_FT = 400;

/** A crew that monitors the frequency (silent hand-off) and is first in line speaks up after this long at the holding point (s). */
const MONITOR_RECALL_S = 240;

function towerCall(sim: Simulation, ac: Aircraft, stationName: string, tel: string): boolean {
  const now = sim.time;
  if (ac.vfr && vfrTowerCall(sim, ac)) return true;
  // Not every crew is ready for departure when it gets to the runway (readiness.ts): it says so with its first call (also
  // when it only monitors the frequency), and calls again once it is.
  const toHp = ac.phase === 'taxi' && ac.category === 'departure' && ac.routeDestination?.kind === 'holdingPoint';
  if ((toHp || ac.phase === 'holding') && ac.category === 'departure' && !ac.lineUpCleared) {
    if (!ac.departurePrep && (toHp ? !ac.towerContact || taxiTimeLeft(ac) < 30 : now - (ac.holdingSince ?? now) > 4)) prepareForDeparture(sim, ac, taxiTimeLeft(ac));
    const prep = ac.departurePrep;
    if (prep && !readyForDeparture(sim, ac)) {
      if (prep.reported) return false;
      const hp = ac.stoppedAt?.holdingPoint ?? (ac.routeDestination?.kind === 'holdingPoint' ? ac.routeDestination.name : '');
      // A light aircraft that only monitors does its run-up without a word.
      const first = !ac.towerContact;
      ac.towerContact = true;
      prep.reported = true;
      if (first || prep.reason !== RUNUP_REASON) {
        const where = ac.phase === 'holding' ? 'holding point' : 'approaching holding point';
        inform(sim, ac, `${stationName}, ${tel}, ${where} ${hp}, ${prep.reason}, we need ${moreMinutes(sim, ac)}`);
      }
      return true;
    }
    if (prep?.reported && prep.until > 0 && ac.phase === 'holding') {
      ac.departurePrep = { until: 0, reason: '' };
      call(sim, ac, 'departure', `${stationName}, ${tel}, holding point ${ac.stoppedAt?.holdingPoint ?? ''}, now ready for departure${vfrDepartureWords(sim, ac)}${backtrackWords(sim, ac, ac.stoppedAt?.holdingPoint)}`);
      return true;
    }
  }
  // Handed over while still taxiing: first call on the way to the holding point.
  if (ac.phase === 'taxi' && ac.category === 'departure' && ac.routeDestination?.kind === 'holdingPoint' && !ac.towerContact && !ac.lineUpCleared) {
    ac.towerContact = true;
    const far = !!ac.path && ac.path.length - ac.s > 400;
    call(sim, ac, 'departure', `${stationName}, ${tel}, ${far ? 'taxiing to' : 'approaching'} holding point ${ac.routeDestination.name}, ready for departure${vfrDepartureWords(sim, ac)}${backtrackWords(sim, ac, ac.routeDestination.name)}`);
    return true;
  }
  if (ac.phase === 'holding' && ac.category === 'departure' && !ac.lineUpCleared && !ac.towerContact && now - (ac.holdingSince ?? now) > 4) {
    ac.towerContact = true;
    call(sim, ac, 'departure', `${stationName}, ${tel}, holding point ${ac.stoppedAt?.holdingPoint ?? ''}, ready for departure${vfrDepartureWords(sim, ac)}${backtrackWords(sim, ac, ac.stoppedAt?.holdingPoint)}`);
    return true;
  }
  // Still waiting at the holding point without an open request (e.g. a take-off refused in a thunderstorm,
  // or a "roger" that has run out): the crew reminds Tower that it is ready.
  // (A crew that only monitors the frequency waits longer before it speaks up.)
  const recallS = ac.monitoring ? MONITOR_RECALL_S : DEPARTURE_RECALL_S;
  const quietSince = ac.monitoring ? Math.max(ac.lastCallAt, ac.monitoring.since, ac.holdingSince ?? now) : ac.lastCallAt;
  if (ac.phase === 'holding' && ac.category === 'departure' && !ac.lineUpCleared && ac.towerContact && ac.request === null && now > ac.standbyUntil && now - quietSince > recallS * sim.reminderFactor && !inDepartureSequence(sim, ac)) {
    ac.monitoring = undefined;
    call(sim, ac, 'departure', `${stationName}, ${tel}, holding point ${ac.stoppedAt?.holdingPoint ?? ''}, ready for departure${vfrDepartureWords(sim, ac)}${backtrackWords(sim, ac, ac.stoppedAt?.holdingPoint)}`);
    return true;
  }
  // Lined up and forgotten (e.g. lined up by the simulator before you took over): after 2-3 minutes on the
  // runway (each crew differently, times the option of the settings) the crew reminds Tower - not sooner, and then
  // again only after as long.
  const linedUpWait = (LINED_UP_CALL_MIN_S + (LINED_UP_CALL_MAX_S - LINED_UP_CALL_MIN_S) * sim.variation(`${ac.callsign}:linedUp`)) * sim.reminderFactor;
  if (ac.phase === 'lineup' && ac.category === 'departure' && !ac.takeoffCleared && ac.linedUpAt !== undefined && ac.request === null && now > ac.standbyUntil && now - ac.linedUpAt >= linedUpWait && now - ac.lastCallAt >= linedUpWait) {
    call(sim, ac, 'departure', `${stationName}, ${tel}, lined up runway ${ac.runway ?? sim.runway}, ready for departure`);
    return true;
  }
  // Gusts or a strong crosswind: some crews ask for the current wind on final (ICAO "request wind", "wind check").
  if (ac.phase === 'approach' && ac.towerContact && !ac.windAsked && !ac.vfr) {
    const nm = sim.distanceToThresholdNm(ac);
    if (nm < WIND_CHECK_FROM_NM && nm > WIND_CHECK_TO_NM) {
      ac.windAsked = true;
      const w = sim.observedWind;
      const gusty = (w.gustKt ?? 0) - w.speedKt >= 8 || Math.abs(sim.windComponents(ac.runway ?? sim.runway, w).crosswind) >= WIND_CHECK_CROSS_KT || !!sim.storm;
      if (gusty && sim.variation(`${ac.callsign}:windCheck`) < WIND_CHECK_SHARE) {
        call(sim, ac, 'wind', `${tel}, wind check`);
        return true;
      }
    }
  }
  if (ac.phase === 'approach' && !ac.landingCleared) {
    const nm = sim.distanceToThresholdNm(ac);
    if (!ac.towerContact) {
      ac.towerContact = true;
      // A medical emergency on board: the crew declares it (PAN PAN three times, ICAO Annex 10 Vol II 5.3.3).
      if (ac.emergency === 'medical') call(sim, ac, 'landing', `PAN PAN, PAN PAN, PAN PAN, ${stationName}, ${tel}, medical emergency on board, ${sim.approachName(ac.runway)}, request priority landing, ambulance required`);
      else if (ac.emergency === 'birdStrike') call(sim, ac, 'landing', `PAN PAN, PAN PAN, PAN PAN, ${stationName}, ${tel}, returning after a bird strike, engine vibrations, ${sim.approachName(ac.runway)}, request priority landing`);
      else call(sim, ac, 'landing', `${stationName}, ${tel}, ${sim.approachName(ac.runway)}`);
      return true;
    }
    if (nm < 2 && !ac.shortFinalCall) {
      ac.shortFinalCall = true;
      call(sim, ac, 'landing', `${tel}, short final runway ${ac.runway ?? sim.runway}`);
      return true;
    }
  }
  if (ac.phase === 'climb' && ac.reportAirborne && ac.altitudeFt - sim.airport.data.elevationFt > AIRBORNE_REPORT_FT) {
    ac.reportAirborne = false;
    inform(sim, ac, `${tel}, airborne, passing ${Math.round(ac.altitudeFt / 100) * 100} feet`);
    return true;
  }
  if (ac.phase === 'climb' && ac.category === 'departure' && !ac.handoffWhen && ac.altitudeFt - sim.airport.data.elevationFt > 1500) {
    call(sim, ac, 'radar', `${tel}, passing ${Math.round(ac.altitudeFt / 100) * 100} feet, request frequency change`);
    return true;
  }
  if (ac.onGround && ac.phase === 'taxi' && ac.stoppedAt?.kind === 'runway') {
    call(sim, ac, 'crossing', `${stationName}, ${tel}, holding short runway ${runwayEndsText(sim, ac.stoppedAt.target)} at ${ac.stoppedAt.holdingPoint ?? ''}, request crossing`);
    return true;
  }
  // Landed and vacated, still on Tower frequency (the first call may have been lost on a busy frequency).
  // (Also a departure after a rejected take-off - it waits for its instructions there too.)
  if (ac.onGround && ac.phase === 'taxi' && (ac.category === 'arrival' || ac.rejectedTakeoff) && !ac.route && ac.stoppedAt && now - ac.lastCallAt > 20) {
    call(sim, ac, 'vacated', `${tel}, runway ${ac.runway ?? sim.runway} vacated via ${ac.exitName ?? ''}`);
    return true;
  }
  if (ac.crossingWithTower === 'cleared' && sim.tower.isInRunwayArea(ac.pos)) ac.crossingWithTower = 'crossing';
  if (ac.crossingWithTower === 'crossing' && ac.onGround && !sim.tower.isInRunwayArea(ac.pos)) {
    ac.crossingWithTower = undefined;
    // "Cross runway 25, when vacated contact Ground": it changes without a word.
    if (changeFrequencyWhen(sim, ac, 'vacated')) return true;
    call(sim, ac, 'vacated', `${tel}, runway ${ac.runway ?? sim.runway} vacated`);
    return true;
  }
  return false;
}

// ====================================================================== tows and follow-me

/**
 * "Tow approved [to stand 45] via ...": the tug pushes the aircraft off a
 * stand that needs a pushback, then tows it along the route (at towing speed).
 * Without a destination the tow goes to the stand it asked for.
 */
function execTow(sim: Simulation, ac: Aircraft, c: TaxiCommand): ExecResult {
  const t = ac.tow;
  const hasLimit = c.holdShort.length > 0 && c.via.length > 0;
  const destination: TaxiDestination | undefined = c.destination ?? (hasLimit ? undefined : t ? { kind: 'stand', stand: t.to } : undefined);
  if (destination && destination.kind !== 'stand' && destination.kind !== 'holdShort') return { unable: 'negative, we are a tow, we can only tow to a stand' };
  const cmd: TaxiCommand = { ...c, destination, tow: true };
  if (destination?.kind === 'stand' && t) {
    t.to = destination.stand;
    ac.assignedStand = destination.stand;
  }
  const verb = (rb: string | undefined) => rb?.replace(/^taxi/, 'tow approved');
  if (ac.phase === 'parked') {
    const stand = sim.airport.stand(ac.stand ?? '');
    if (stand?.pushback) {
      // Push off the stand first; the tow route is resolved when the tug has repositioned.
      const plan = planPushback(sim, ac, undefined);
      if ('error' in plan) return { unable: plan.error };
      if (destination?.kind === 'stand') {
        const target = sim.airport.stand(destination.stand);
        if (!target) return { unable: `confirm stand ${destination.stand}, we can't find it` };
        if (target.maxWingspanM < ac.type.wingspanM) return { unable: `stand ${destination.stand} is too small for the ${ac.type.icao}` };
      }
      ac.phase = 'pushback';
      ac.path = plan.path;
      ac.s = 0;
      ac.reverse = true;
      ac.pushFacing = plan.facing;
      ac.stops = [{ s: plan.path.length, kind: 'destination', target: 'pushback' }];
      ac.stoppedAt = undefined;
      ac.timerUntil = sim.time + sim.rng.range(6, 15);
      ac.pendingTaxi = cmd;
      return { readback: formatCommand(cmd), answers: true };
    }
  }
  const res = execTaxi(sim, ac, { ...cmd });
  return { ...res, readback: verb(res.readback) };
}

/** "Follow the follow-me": a follow-me car comes and leads the aircraft (see vehicles.ts). */
function execFollowMe(sim: Simulation, ac: Aircraft): ExecResult {
  if (!ac.onGround || !['taxi', 'pushback', 'startup', 'holding'].includes(ac.phase)) return { unable: 'unable, say again' };
  ac.wantsFollowMe = false;
  if (!ac.followMe) ac.followMe = { leading: false };
  // Without a route of its own (e.g. just vacated), the follow-me leads to the allocated stand.
  // A taxi instruction in the same transmission replaces that route.
  const stand = ac.assignedStand;
  if (!ac.route && ac.phase === 'taxi' && stand) {
    const dest: TaxiDestination = { kind: 'stand', stand };
    const r = autoRoute(sim, ac, dest);
    if (r) {
      applyRoute(sim, ac, r, dest);
      return { readback: `follow the follow-me to stand ${stand}`, answers: true };
    }
  }
  return { readback: 'follow the follow-me', answers: !!ac.route && ac.request === 'taxiIn' };
}

// ====================================================================== taxi

function resolveDestination(
  sim: Simulation,
  ac: Aircraft,
  dest: TaxiDestination | undefined,
  start: RouteStart,
  via: string[],
  holdShort: HoldShortTarget[] = [],
  forceUTurn = false,
): { route: TaxiRoute; dest: TaxiDestination } | { error: string } {
  const res = resolveRoute(sim, ac, dest, start, via, holdShort, forceUTurn);
  // A route that could only follow a blocked taxiway (special event) through the closed stretch: the crew knows of it.
  const b = sim.taxiwayBlock;
  if ('error' in res && b && via.some((v) => v.toUpperCase() === b.taxiway) && /^unable(,| to follow route)/.test(res.error) && !/closed$/.test(res.error)) {
    return { error: `unable, ${blockText(b)}` };
  }
  return res;
}

function resolveRoute(
  sim: Simulation,
  ac: Aircraft,
  dest: TaxiDestination | undefined,
  start: RouteStart,
  via: string[],
  holdShort: HoldShortTarget[],
  forceUTurn: boolean,
): { route: TaxiRoute; dest: TaxiDestination } | { error: string } {
  // A closed taxiway in the instruction: the crew knows it from the ATIS / NOTAM.
  const closedVia = via.find((v) => sim.airport.closedTaxiways.has(v.toUpperCase()));
  if (closedVia) return { error: `unable, taxiway ${closedVia.toUpperCase()} closed` };
  if (!forceUTurn && !routeOptions(sim, ac).allowUTurn) {
    const res = resolveDestination(sim, ac, dest, start, via, holdShort, true);
    if ('error' in res || !res.route.requiresUTurn) return res;
    // The only way would be a 180° turn on the taxiway, which an airliner can't do.
    const heading = start.heading ?? ac.heading;
    return { error: `unable, we are facing ${compassOf(heading)} and cannot turn around here, say again route` };
  }
  if (!dest && holdShort.length && via.length) {
    return resolveClearanceLimit(sim, ac, start, via, holdShort[holdShort.length - 1], forceUTurn);
  }
  if (!dest) {
    if (ac.routeDestination && via.length) dest = ac.routeDestination;
    else return { error: 'say again clearance limit' };
  }
  const opts = { ...routeOptions(sim, ac), allowUTurn: forceUTurn || routeOptions(sim, ac).allowUTurn };
  const tryRoute = (node: Parameters<typeof findRoute>[2]) => {
    // Automatic routes (no via list) follow the standard taxi flows strictly; only if that is impossible
    // (e.g. the aircraft already stands on a taxiway against the flow) they may use it against the flow.
    // Not turning around matters more than the flow.
    if (!via.length) {
      const strict = findRoute(sim.airport, start, node, via, { ...opts, strictFlows: true });
      const soft = findRoute(sim.airport, start, node, via, opts);
      // Not at the price of crossing a runway more often (a detour round the other side of the airport).
      const crossings = (r: TaxiRoute) => r.edges.filter((e) => e.kind === 'runwayStrip').length;
      if (!isRouteError(strict) && !strict.requiresUTurn && (isRouteError(soft) || crossings(strict) <= crossings(soft))) return strict;
      if (!isRouteError(soft) && !soft.requiresUTurn) return soft;
      return isRouteError(strict) ? soft : strict;
    }
    return viaRoute(sim, start, node, via, opts);
  };

  switch (dest.kind) {
    case 'holdingPoint': {
      const hp = sim.airport.holdingPoint(dest.name);
      if (!hp) return { error: `confirm holding point ${dest.name}, we can't find it` };
      const closedAt = hp.edges.find((e) => e.kind !== 'stand' && sim.airport.closedTaxiways.has(e.name.toUpperCase()));
      if (closedAt && hp.edges.every((e) => e.kind === 'runwayStrip' || sim.airport.closedTaxiways.has(e.name.toUpperCase()))) {
        return { error: `unable, taxiway ${closedAt.name.toUpperCase()} closed` };
      }
      if (dest.runway && hp.holdingPoint && sim.airport.runwayNameFor(dest.runway) !== hp.holdingPoint.runway) {
        return { error: `holding point ${dest.name} is not for runway ${dest.runway}` };
      }
      const r = tryRoute(hp);
      if (isRouteError(r)) return { error: routeErrorText(r.error, via) };
      return { route: r, dest };
    }
    case 'runway': {
      const ops = sim.airport.runwayOps(dest.runway);
      if (!ops) return { error: `confirm runway ${dest.runway}` };
      let best: TaxiRoute | undefined;
      let bestFull = false;
      let lastErr = '';
      for (const entry of ops.departureEntries) {
        const hp = sim.airport.holdingPoint(entry.holdingPoint);
        if (!hp) continue;
        const r = tryRoute(hp);
        if (isRouteError(r)) {
          lastErr = r.error;
          continue;
        }
        // The route as given before one with taxiways the crew adds; then full length; among equals the shortest.
        const rank = (x: TaxiRoute, full: boolean) => (x.filled?.length ? 2 : 0) + (full ? 0 : 1);
        if (!best || rank(r, entry.fullLength) < rank(best, bestFull) || (rank(r, entry.fullLength) === rank(best, bestFull) && r.length < best.length)) {
          best = r;
          bestFull = entry.fullLength;
        }
      }
      if (!best) return { error: routeErrorText(lastErr || 'no route', via) };
      const hpNode = best.nodes[best.nodes.length - 1];
      return {
        route: best,
        dest: { kind: 'holdingPoint', name: hpNode.holdingPoint?.name ?? '?', runway: dest.runway },
      };
    }
    case 'holdShort':
      return resolveClearanceLimit(sim, ac, start, via, { kind: 'taxiway', name: dest.name }, forceUTurn);
    case 'entry': {
      // An apron entry: its holding position line at the apron boundary (the nearest one where the link forks).
      const X = dest.name.toUpperCase();
      const lines = [...sim.airport.nodes.values()].filter((n) => (n.intermediateHold || n.holdLine) && !n.holdingPoint && n.edges.some((e) => e.name.toUpperCase() === X));
      if (!lines.length) return { error: `confirm ${X}, we can't find it` };
      let best: TaxiRoute | undefined;
      let lastErr = '';
      for (const n of lines) {
        const r = tryRoute(n);
        if (isRouteError(r)) lastErr = r.error;
        else if (r.edges.length && (!best || r.length < best.length)) best = r;
      }
      if (!best) return { error: routeErrorText(lastErr || 'no route', via) };
      return { route: best, dest: { kind: 'entry', name: X } };
    }
    case 'deicing': {
      if (!sim.airport.deicingPads.length) return { error: 'negative, there are no de-icing pads here' };
      if (ac.category !== 'departure') return { error: 'negative, we do not need de-icing' };
      let pads = freePads(sim, ac);
      if (dest.pad) {
        const pad = sim.airport.deicingPad(dest.pad);
        if (!pad) return { error: `confirm de-icing pad ${dest.pad.toUpperCase()}, we can't find it` };
        if (pad.maxWingspanM < ac.type.wingspanM) return { error: `de-icing pad ${pad.name} is too small for us` };
        if (padUser(sim, pad, ac)) return { error: `de-icing pad ${pad.name} is occupied, request another pad` };
        pads = [pad];
      } else if (!pads.length) {
        return { error: 'all de-icing pads are occupied, request instructions' };
      }
      // Without a named pad: the free pad with the shortest route.
      let best: { route: TaxiRoute; name: string } | undefined;
      let lastErr = '';
      for (const pad of pads) {
        const r = tryRoute(pad.node);
        if (isRouteError(r)) {
          lastErr = r.error;
          continue;
        }
        if (!best || r.length < best.route.length) best = { route: r, name: pad.name };
      }
      if (!best) return { error: routeErrorText(lastErr || 'no route', via) };
      return { route: best.route, dest: { kind: 'deicing', pad: best.name } };
    }
    case 'stand': {
      // A parking area without numbered positions ("taxi to apron GA2"): the crew takes its position there, or a
      // free one.
      const area = !sim.airport.stand(dest.stand) && isAreaName(sim, dest.stand) ? resolveArea(sim, ac, dest.stand) : undefined;
      const stand = area ?? sim.airport.stand(dest.stand);
      if (!stand) return { error: `confirm stand ${dest.stand}, we can't find it` };
      const name = area ? standPhrase(sim, area.id) : `stand ${dest.stand}`;
      // The crew knows from its stand charts whether its aircraft fits the stand - but not
      // whether the stand is free: that it only sees when taxiing in (checkStandAhead).
      if (stand.maxWingspanM < ac.type.wingspanM) return { error: `${name} is too small for us` };
      const r = tryRoute(stand.node);
      if (isRouteError(r)) return { error: routeErrorText(r.error, via) };
      return { route: r, dest: area ? { kind: 'stand', stand: area.id, label: name } : dest };
    }
  }
}

/**
 * Longest stretch (m) of taxiways a crew adds between the taxiways of a `via` list; after the last one it
 * follows the taxiway to the destination however long it is ("via N, E7" to runway 08L: on along C).
 */
const GAP_FILL_MAX_M = 600;
/** At most this many taxiways are added. */
const GAP_FILL_MAX_TAXIWAYS = 2;

/**
 * The route of a `via` list. A list that leaves out a short connecting taxiway (e.g. "via T, N" where S5 and
 * H5 link them) is not refused: the crew takes the obvious connection and reads back the whole route.
 */
function viaRoute(sim: Simulation, start: RouteStart, node: Parameters<typeof findRoute>[2], via: string[], opts: Parameters<typeof findRoute>[4]): TaxiRoute | { error: string } {
  const r = findRoute(sim.airport, start, node, via, opts);
  if (!isRouteError(r) || !r.error.startsWith('no route')) return r;
  const filled = findRoute(sim.airport, start, node, via, { ...opts, fillGaps: true });
  if (isRouteError(filled) || (filled.filledLength ?? 0) > GAP_FILL_MAX_M || (filled.filled?.length ?? 0) > GAP_FILL_MAX_TAXIWAYS || (filled.filledTail?.length ?? 0) > 1) return r;
  return filled;
}

/**
 * Incomplete taxi instruction: "taxi via N, hold short of F" (or "... hold
 * short of runway 25"). The clearance limit is where the last via taxiway
 * meets the hold-short target.
 */
function resolveClearanceLimit(
  sim: Simulation,
  ac: Aircraft,
  start: RouteStart,
  via: string[],
  target: HoldShortTarget,
  forceUTurn = false,
): { route: TaxiRoute; dest: TaxiDestination } | { error: string } {
  const opts = { ...routeOptions(sim, ac), allowUTurn: forceUTurn || routeOptions(sim, ac).allowUTurn };
  const last = via[via.length - 1].toUpperCase();
  let best: { route: TaxiRoute; dest: TaxiDestination } | undefined;
  if (target.kind === 'runway') {
    const rwy = sim.airport.runwayNameFor(target.runway);
    for (const hp of sim.airport.holdingPoints.values()) {
      if (hp.holdingPoint?.runway !== rwy) continue;
      if (!hp.edges.some((e) => e.name.toUpperCase() === last)) continue;
      const r = viaRoute(sim, start, hp, via, opts);
      if (isRouteError(r) || r.edges.some((e) => e.kind === 'runwayStrip')) continue;
      if (!best || r.length < best.route.length) best = { route: r, dest: { kind: 'holdingPoint', name: hp.holdingPoint!.name, runway: target.runway } };
    }
  } else {
    const X = target.name.toUpperCase();
    for (const n of sim.airport.nodes.values()) {
      if (!n.edges.some((e) => e.name.toUpperCase() === X) || !n.edges.some((e) => e.name.toUpperCase() === last)) continue;
      const r = viaRoute(sim, start, n, via, opts);
      if (isRouteError(r) || r.edges.length === 0) continue;
      if (r.edges[r.edges.length - 1].name.toUpperCase() === X) continue;
      if (!best || r.length < best.route.length) best = { route: r, dest: { kind: 'holdShort', name: X } };
    }
  }
  if (!best) return { error: `unable to reach ${target.kind === 'runway' ? `runway ${target.runway}` : `taxiway ${target.name}`} via ${via.join(', ')}, say again route` };
  return best;
}

/** Extra length (m) for a pushback direction that would need a 180 degree turn afterwards. */
const UTURN_PUSH_PENALTY_M = 5000;

/** Largest wingspan (m) that can turn around on the spot on a taxiway. */
const UTURN_MAX_WINGSPAN = 25;

/**
 * Routing options for an aircraft: standard flows for the runway in use, and
 * whether it may turn around. Airliners can't make a 180° turn on a taxiway;
 * small business jets can, and so can an aircraft waiting at a holding point
 * (it turns on the wide runway entry).
 */
function routeOptions(sim: Simulation, ac: Aircraft): { flows: Map<string, Vec2>; allowUTurn: boolean; wingspanM: number } {
  const atHoldingPoint = ac.phase === 'holding' || !!ac.stoppedAt?.holdingPoint;
  return {
    wingspanM: ac.type.wingspanM,
    flows: sim.airport.flowVectors(ac.category === 'departure' ? sim.departureRunwayOf(ac) : sim.isRunwayInUse(ac.runway) ? ac.runway! : sim.runway),
    // A towed aircraft turns wherever the tug can turn it.
    allowUTurn: ac.type.wingspanM <= UTURN_MAX_WINGSPAN || atHoldingPoint || isStuck(sim, ac) || ac.category === 'tow',
  };
}

/** Time a tug needs to arrive, connect and turn an airliner around (seconds). */
export const TUG_MIN_S = 300;
export const TUG_MAX_S = 600;

/** Stuck nose-to-nose (or reported blocked, or stopped short of a blocked taxiway): the pilot accepts a turn-around with a tug. */
function isStuck(sim: Simulation, ac: Aircraft): boolean {
  if (ac.request === 'blocked') return true;
  if (ac.blockedAhead?.since !== undefined && ac.speed < 0.2) return true;
  return !!ac.blockedBy && ac.blockedSince !== undefined && sim.time - ac.blockedSince > 30 && ac.speed < 0.2;
}

function routeErrorText(err: string, via: string[]): string {
  if (err.startsWith('unknown taxiway')) return `confirm taxiway ${err.slice(16)}, we can't find it`;
  if (/^taxiway \S+ closed$/.test(err)) return `unable, ${err}`;
  if (via.length) return `unable to follow route via ${via.join(', ')}, say again route`;
  return 'unable, say again route';
}

/** Start position/heading for route planning (after pushback if still pushing). */
function routeStart(sim: Simulation, ac: Aircraft): { position: Vec2; heading: number; node?: string } {
  // On a de-icing pad: leave it along its lead-out line.
  const pad = onPad(sim, ac);
  if (pad) return { position: pad.node.pos, heading: ac.heading, node: pad.node.id };
  if (ac.phase === 'pushback' && ac.path) {
    const end = ac.path.pointAt(ac.path.length);
    return { position: end, heading: (ac.path.headingAt(ac.path.length) + 180) % 360 };
  }
  if (ac.phase === 'parked') {
    const stand = sim.airport.stand(ac.stand ?? '');
    // Drive-through stands can only be left forwards; pushback stands are left backwards (planned separately).
    if (stand) return { position: stand.pos, heading: stand.pushback ? (stand.heading + 180) % 360 : stand.heading, node: stand.node.id };
  }
  return { position: ac.pos, heading: ac.heading };
}

function toRouteStart(sim: Simulation, s: { position: Vec2; heading: number; node?: string }): RouteStart {
  return s.node ? { node: sim.airport.node(s.node), heading: s.heading } : { position: s.position, heading: s.heading };
}

/** A crew's answer while lightning has stopped the ground handling. */
const LIGHTNING_UNABLE = 'unable, ground handling has stopped, lightning alert';

function execTaxi(sim: Simulation, ac: Aircraft, c: TaxiCommand): ExecResult {
  if (!ac.onGround || ['lineup', 'takeoff', 'climb', 'landing'].includes(ac.phase)) return { unable: 'say again' };
  // An engine that will not start: "tow back approved" brings the tug, a taxi instruction cannot be followed.
  if (c.tow) {
    const back = execTowBack(sim, ac);
    if (back) return back;
  }
  const noEngine = startProblemUnable(ac);
  if (noEngine) return { unable: noEngine };
  if (ac.phase === 'parked') {
    const stand = sim.airport.stand(ac.stand ?? '');
    if (stand?.pushback) return { unable: 'negative, we need pushback first' };
    if (apronClosed(sim)) return { unable: LIGHTNING_UNABLE };
    if (ac.request !== 'taxi' && ac.readyAt - sim.time > 90) return { unable: 'negative, we are not ready yet' };
  }
  if (ac.phase === 'arrived') return { unable: 'we are already parked' };
  if (ac.deicing === 'inProgress') return { unable: `negative, de-icing in progress, about ${deicingMinutesLeft(sim, ac)} more minutes` };
  if (c.destination?.kind === 'deicing' && ac.deicing === 'done') return { unable: 'negative, we are already de-iced' };

  if (c.destination?.kind === 'holdingPoint' && ac.category === 'departure' && isIntersection(sim, c.destination.name)) {
    const available = takeoffRunAvailable(sim, c.destination.name);
    if (available !== undefined && available < requiredRunway(sim, ac)) {
      return { unable: `unable intersection ${c.destination.name.toUpperCase()}, we require full length` };
    }
  }
  const here = routeStart(sim, ac);
  // "Turn around": the route starts the other way round (on the spot; an airliner needs a tug for it).
  const turn = !!c.turnAround && ac.phase === 'taxi';
  const start = turn ? { position: ac.pos, heading: (ac.heading + 180) % 360 } : here;
  const res = resolveDestination(sim, ac, c.destination, toRouteStart(sim, start), c.via, c.holdShort);
  if ('error' in res) return { unable: res.error };
  if (turn) res.route.requiresUTurn = true;
  // Winter operations: not to the runway before the de-icing.
  if (res.dest.kind === 'holdingPoint' && needsDeicing(sim, ac)) return { unable: 'negative, we require de-icing first' };
  const atHoldingPoint = ac.phase === 'holding' || !!ac.stoppedAt?.holdingPoint;

  // Parallel runways: taxied to a holding point of the other runway in use, the departure now leaves from there.
  if (ac.category === 'departure' && res.dest.kind === 'holdingPoint') {
    const end = sim.activeEndOn(sim.airport.holdingPoint(res.dest.name)?.holdingPoint?.runway);
    if (end && end !== ac.runway) changeDepartureRunway(sim, ac, end);
  }
  const resolved: TaxiCommand = { ...c, destination: res.dest };
  // A wrong holding point in the last read-back, corrected by this instruction.
  const rbError = ac.taxiReadbackError;
  if (rbError) {
    ac.taxiReadbackError = undefined;
    if (res.dest.kind === 'holdingPoint' && res.dest.name.toUpperCase() === rbError.correct.toUpperCase()) {
      sim.stats.readbackErrorsCaught++;
      sim.updateScore();
    }
  }
  const mistake = byController ? planTaxiMistakes(sim, ac, res.dest, res.route, rbError !== undefined) : {};
  if (ac.phase === 'pushback' || ac.phase === 'startup') {
    ac.pendingTaxi = resolved;
  } else {
    applyRoute(sim, ac, res.route, res.dest, c.holdShort, c.cross);
    takeWrongTurn(sim, ac);
    if (ac.phase === 'parked') ac.phase = 'taxi';
    if (ac.phase === 'holding') ac.phase = 'taxi';
  }

  // Read-back: destination, route, conditions.
  let rb = res.dest.kind === 'holdShort' ? 'taxi' : `taxi to ${formatDestination(res.dest)}`;
  // A route with taxiways the crew added: they read back the whole route, so you hear what they will do.
  const via = res.route.filled?.length ? [...new Set(res.route.edges.filter((e) => e.kind === 'taxiway' && e.name).map((e) => e.name))] : c.via;
  // ... without the taxiway of the holding point it was cleared to ("to holding point A via S", not "via S, A").
  if (res.route.filled?.length && res.dest.kind === 'holdingPoint' && via[via.length - 1]?.toUpperCase() === res.dest.name.toUpperCase()) via.pop();
  if (via.length) rb += ` via ${via.join(', ')}`;
  if (mistake.said && res.dest.kind === 'holdingPoint') rb = rb.replace(`holding point ${res.dest.name}`, `holding point ${mistake.said}`);
  // Now and then the crew leaves "hold short of runway ..." out: it must be read back.
  const omitted = byController && !mistake.said ? omittedHoldShort(sim, ac, c.holdShort) : undefined;
  for (const h of c.holdShort) if (h.kind !== 'runway' || h.runway !== omitted) rb += `, ${formatHoldShort(h)}`;
  for (const r of c.cross) rb += `, cross runway ${r}`;
  if (res.route.requiresUTurn && ac.type.wingspanM > UTURN_MAX_WINGSPAN && !atHoldingPoint && ac.category !== 'tow') {
    // An airliner can only turn around with a tug.
    // Ordering a tug, connecting it and turning the aircraft takes several minutes.
    const wait = sim.rng.range(TUG_MIN_S, TUG_MAX_S);
    ac.tugUntil = sim.time + wait;
    rb += `, we need a tug to turn around, expect about ${Math.round(wait / 60)} minutes`;
  }
  return { readback: rb, answers: true };
}

/**
 * A departure changes to another runway in use (parallel runways): it takes the SID of that runway to the same
 * exit fix, as Delivery would re-clear it.
 */
function changeDepartureRunway(sim: Simulation, ac: Aircraft, end: string): void {
  const sids = sim.config.airport.sids;
  const fix = sids.find((s) => s.name === ac.flightPlan.sid)?.fix;
  const sid = sids.find((s) => s.runway === end && s.fix === fix);
  ac.runway = end;
  ac.flightPlan.runway = end;
  ac.earliestIntersection = undefined;
  if (sid && sid.name !== ac.flightPlan.sid) {
    ac.flightPlan.sid = sid.name;
    if (ac.clearance) ac.clearance.sid = sid.name;
    sim.system(`${ac.callsign} now departs from runway ${end}: SID ${sid.name} (re-cleared by Delivery).`, 'system', ac.callsign);
  }
}

/** Installs a taxi route on an aircraft and computes where it has to stop. */
// ====================================================================== crew mistakes on the ground

/** Share of taxi clearances to a holding point whose read-back names a neighbouring holding point instead. */
export const TAXI_READBACK_ERROR_CHANCE = 0.04;
/** A wrong holding point not corrected within this time (s): the crew taxis there. */
export const TAXI_READBACK_CATCH_S = 40;
/** The holding point the crew mixes up is on its way: at most this many nodes off the cleared route at the end. */
const WRONG_HP_SPUR_NODES = 4;
/** Share of taxi routes on which the crew takes a wrong turn (times the special-event factor). */
export const WRONG_TURN_CHANCE = 0.03;
/** A wrong turn: onto a taxiway this long (m) at least / at most, turning off by at most this much (degrees). */
const WRONG_TURN_MIN_M = 30;
const WRONG_TURN_MAX_M = 400;
const WRONG_TURN_MAX_DEG = 90;

/**
 * Mistakes a crew makes with your taxi clearance (only with random read-back errors on - tutorials switch them
 * off): a wrong holding point in the read-back (a neighbouring entry of the same runway), and a wrong turn on the
 * way (with special events). Returns the holding point the crew reads back instead, if any.
 */
function planTaxiMistakes(sim: Simulation, ac: Aircraft, dest: TaxiDestination, route: TaxiRoute, justCorrected: boolean): { said?: string } {
  const forced = sim.forceCrewMistake;
  // Only when chosen (start dialog / settings: crew mistakes on the ground), never in tutorials.
  if ((!forced && (!sim.config.crewMistakes || sim.readbackErrors !== 'random')) || !sim.isOnMyFrequency(ac)) return {};
  const out: { said?: string } = {};
  const key = `${ac.callsign}:${Math.floor(sim.time)}`;
  if (forced === 'wrongTurn' || (!forced && sim.eventFactor > 0 && sim.variation(`${key}:wrongTurn`) < WRONG_TURN_CHANCE * sim.eventFactor)) {
    ac.wrongTurn = { planned: true };
    if (forced) sim.forceCrewMistake = undefined;
  }
  if (dest.kind !== 'holdingPoint' || ac.category !== 'departure' || justCorrected) return out;
  if (forced !== 'taxiReadback' && (forced || sim.variation(`${key}:taxiRb`) >= TAXI_READBACK_ERROR_CHANCE)) return out;
  const hp = sim.airport.holdingPoint(dest.name);
  const ops = hp?.holdingPoint ? sim.airport.runwayOps(sim.activeEndOn(hp.holdingPoint.runway) ?? '') : undefined;
  const names = ops?.departureEntries.map((e) => e.holdingPoint) ?? [];
  const i = names.findIndex((n) => n.toUpperCase() === dest.name.toUpperCase());
  // The neighbouring entry the crew mixes up: one it passes on its way (the route there is the cleared one up to a
  // short spur at the end, no turning around), on this side of the runway (a spur across it would need a crossing
  // clearance - no crew takes that for its holding point) and could depart from (enough take-off run).
  const onTheWay = (n: string): boolean => {
    if (isIntersection(sim, n)) {
      const run = takeoffRunAvailable(sim, n);
      if (run !== undefined && run < requiredRunway(sim, ac)) return false;
    }
    const r = resolveDestination(sim, ac, { kind: 'holdingPoint', name: n }, toRouteStart(sim, routeStart(sim, ac)), [], []);
    if ('error' in r || r.route.requiresUTurn) return false;
    let common = 0;
    while (common < r.route.nodes.length && common < route.nodes.length && r.route.nodes[common] === route.nodes[common]) common++;
    if (r.route.nodes.slice(common).some((node) => node.edges.some((e) => e.kind === 'runway'))) return false;
    return common >= 2 && r.route.nodes.length - common <= WRONG_HP_SPUR_NODES;
  };
  const alt = [names[i + 1], names[i - 1]].find((n) => n && n !== names[i] && onTheWay(n));
  if (!alt) return out;
  ac.taxiReadbackError = { correct: dest.name, said: alt, runway: dest.runway, at: sim.time };
  if (forced) sim.forceCrewMistake = undefined;
  out.said = alt;
  return out;
}

/** A wrong holding point not corrected in time: the crew taxis to the one it read back. */
function checkTaxiReadback(sim: Simulation, ac: Aircraft): void {
  const e = ac.taxiReadbackError;
  if (!e || sim.time - e.at < TAXI_READBACK_CATCH_S) return;
  ac.taxiReadbackError = undefined;
  sim.stats.readbackErrorsMissed++;
  sim.updateScore();
  sim.system(`${ac.callsign} read back holding point ${e.said} instead of ${e.correct} and is taxiing there - listen to the read-back and correct it ("negative, taxi to holding point ${e.correct}").`, 'warning', ac.callsign);
  const dest: TaxiDestination = { kind: 'holdingPoint', name: e.said };
  if (ac.pendingTaxi) {
    ac.pendingTaxi = { ...ac.pendingTaxi, destination: dest, via: [] };
    return;
  }
  if (!ac.onGround || ac.phase !== 'taxi') return;
  const res = resolveDestination(sim, ac, dest, toRouteStart(sim, routeStart(sim, ac)), [], []);
  // The way there would run head-on into traffic: the crew notices its mistake on the signs and stays on its route.
  if (!('error' in res) && !routeAgainstTraffic(sim, ac, res.route)) applyRoute(sim, ac, res.route, res.dest);
}

/**
 * The crew takes a wrong turn on the route it was just given: at a junction on the way it turns onto another
 * taxiway (no more than 90 degrees off, not towards a runway, a stand or a closed taxiway, nobody on it) and stops
 * at its next junction, then owns up and asks for instructions. The destination stays what it was cleared to.
 */
function takeWrongTurn(sim: Simulation, ac: Aircraft): void {
  if (!ac.wrongTurn?.planned) return;
  ac.wrongTurn = undefined;
  const route = ac.route;
  const dest = ac.routeDestination;
  if (!route || !dest || route.nodes.length < 5) return;
  const pos = (n: TaxiNode) => n.pos;
  const dirDeg = (a: TaxiNode, b: TaxiNode) => (Math.atan2(pos(b).x - pos(a).x, pos(b).y - pos(a).y) * 180) / Math.PI;
  const diff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  const options: { j: number; e: TaxiEdge; to: TaxiNode }[] = [];
  for (let j = 2; j < route.nodes.length - 2; j++) {
    const J = route.nodes[j];
    if (J.holdingPoint || sim.tower.isInRunwayArea(J.pos)) continue;
    const inEdge = route.edges[j - 1];
    const outEdge = route.edges[j];
    if (inEdge.kind === 'runwayStrip' || outEdge.kind === 'runwayStrip') continue;
    const inDir = dirDeg(route.nodes[j - 1], J);
    for (const e of J.edges) {
      if (e === inEdge || e === outEdge || !e.name || e.closed || (e.kind !== 'taxiway' && e.kind !== 'taxilane')) continue;
      if (e.name === outEdge.name || e.maxWingspanM < ac.type.wingspanM || sim.airport.closedTaxiways.has(e.name.toUpperCase())) continue;
      const to = e.from === J ? e.to : e.from;
      if (e.oneWay && e.from !== J) continue;
      if (e.length < WRONG_TURN_MIN_M || e.length > WRONG_TURN_MAX_M || to.holdingPoint || route.nodes.includes(to)) continue;
      if (to.id.startsWith('STAND_') || to.edges.some((x) => x.kind === 'runwayStrip' || x.kind === 'runway' || x.kind === 'stand')) continue;
      if (diff(dirDeg(J, to), inDir) > WRONG_TURN_MAX_DEG) continue;
      if (sim.aircraft.some((o) => o !== ac && o.onGround && distance(o.pos, to.pos) < 120)) continue;
      options.push({ j, e, to });
    }
  }
  // From where it stops it must get on to its destination forwards (no dead end, no tug needed).
  const goesOn = (o: (typeof options)[number]): boolean => {
    const heading = dirDeg(route.nodes[o.j], o.to);
    const r = resolveDestination(sim, ac, dest, { node: o.to, heading: (heading + 360) % 360 }, [], []);
    return !('error' in r) && !r.route.requiresUTurn;
  };
  const usable = options.filter(goesOn);
  if (!usable.length) return;
  const pick = usable[Math.floor(sim.variation(`${ac.callsign}:wrongTurnAt:${Math.floor(sim.time)}`) * usable.length)];
  const nodes = [...route.nodes.slice(0, pick.j + 1), pick.to];
  const edges = [...route.edges.slice(0, pick.j), pick.e];
  const wrong: TaxiRoute = {
    nodes,
    edges,
    startPosition: route.startPosition,
    requiresUTurn: route.requiresUTurn,
    length: edges.reduce((s, e) => s + e.length, 0),
    taxiways: [...new Set(edges.map((e) => e.name).filter(Boolean))],
  };
  applyRoute(sim, ac, wrong, dest);
  ac.wrongTurn = { taxiway: pick.e.name };
}

export function applyRoute(
  sim: Simulation,
  ac: Aircraft,
  route: TaxiRoute,
  dest: TaxiDestination,
  holdShort: HoldShortTarget[] = [],
  cross: string[] = [],
): void {
  const points: Vec2[] = [];
  const ids: (string | null)[] = [];
  if (route.startPosition) {
    points.push(route.startPosition);
    ids.push(null);
  }
  const line = sim.airport.polyline(route.nodes);
  points.push(...line.points);
  ids.push(...line.ids);
  const path = new Path(points, ids, 30);
  ac.path = path;
  ac.s = 0;
  ac.reverse = false;
  ac.route = route;
  ac.routeDestination = dest;
  // A new route before the crew noticed its wrong turn: it follows that one (takeWrongTurn marks the wrong turn again).
  if (ac.wrongTurn?.taxiway) ac.wrongTurn = undefined;
  // The de-icing pad is reserved from the taxi clearance on; a de-iced aircraft keeps it until it has left.
  if (dest.kind === 'deicing') ac.deicingPad = dest.pad;
  else if (ac.deicing !== 'done') ac.deicingPad = undefined;
  ac.stoppedAt = undefined;
  ac.holdPosition = false;
  ac.standBlocked = undefined;
  ac.blockDistance = undefined;
  ac.blockedAhead = undefined;
  ac.clearedToCross = new Set(cross.map((r) => sim.airport.runwayNameFor(r)).filter((r): r is string => !!r));
  for (const h of holdShort) {
    if (h.kind === 'runway') {
      const name = sim.airport.runwayNameFor(h.runway);
      if (name) ac.clearedToCross.delete(name);
    }
  }
  ac.stops = computeStops(sim, ac, holdShort);
  ac.taxiStartedAt = sim.time;
  ac.following = undefined;
  if (ac.category === 'departure') ac.taxiOutAt ??= sim.time;
  if (dest.kind === 'holdShort') {
    // The clearance limit itself becomes the destination stop, ~40 m before the junction.
    const limit = ac.stops.find((st) => st.kind === 'holdShort' && st.target === dest.name) ?? holdShortStop(sim, ac, dest.name, 0);
    const end = ac.stops.find((st) => st.kind === 'destination');
    if (limit && end) {
      ac.stops = ac.stops.filter((st) => st !== limit && st !== end && st.s < limit.s);
      ac.stops.push({ s: limit.s, kind: 'destination', target: dest.name, nodeId: limit.nodeId });
    }
  }
}

function computeStops(sim: Simulation, ac: Aircraft, holdShort: HoldShortTarget[]): PathStop[] {
  const route = ac.route!;
  const path = ac.path!;
  const stops: PathStop[] = [];
  const sOf = (id: string) => path.marker(id)?.s ?? 0;
  // Low visibility procedures: at the CAT II/III holding position of a holding point, where the route passes it.
  const lvp = lvpInForce(sim);
  const lvpS = (hp: TaxiNode): number | undefined => {
    const nodes = lvp && hp.holdingPoint ? sim.airport.lvpHoldingPoints.get(hp.holdingPoint.name.toUpperCase()) : undefined;
    // The line on the taxiway the route comes along (where taxiways join behind the holding point, each has one).
    for (const n of nodes ?? []) {
      const s = path.marker(n.id)?.s;
      if (s !== undefined && s < sOf(hp.id)) return s;
    }
    return undefined;
  };

  for (let i = 0; i < route.edges.length; i++) {
    const e = route.edges[i];
    const from = route.nodes[i];
    if (e.kind === 'runwayStrip' && from.holdingPoint && !ac.clearedToCross.has(from.holdingPoint.runway)) {
      stops.push({ s: lvpS(from) ?? sOf(from.id), kind: 'runway', target: from.holdingPoint.runway, holdingPoint: from.holdingPoint.name, nodeId: from.id });
    }
  }
  for (const h of holdShort) {
    if (h.kind !== 'taxiway') continue;
    const st = holdShortStop(sim, ac, h.name, 0);
    if (st) stops.push(st);
  }
  const last = route.nodes[route.nodes.length - 1];
  stops.push({
    s: lvpS(last) ?? path.length,
    kind: 'destination',
    target: last.id,
    holdingPoint: last.holdingPoint?.name,
    nodeId: last.id,
  });
  return stops.sort((a, b) => a.s - b.s);
}

/**
 * Stop position before the route joins or crosses taxiway `name`, searching from arc length `fromS`: at the
 * intermediate holding position before the junction, else with the nose clear of the taxiway (holdShort.ts).
 */
function holdShortStop(sim: Simulation, ac: Aircraft, name: string, fromS: number): PathStop | undefined {
  const route = ac.route;
  const path = ac.path;
  if (!route || !path) return undefined;
  const N = name.toUpperCase();
  for (let i = 1; i < route.nodes.length; i++) {
    const n = route.nodes[i];
    if (route.edges[i - 1].name.toUpperCase() === N) continue;
    if (!n.edges.some((e) => e.name.toUpperCase() === N)) continue;
    const s = holdShortS(sim.airport, route, path, i, N, ac.type.lengthM, fromS);
    if (s === undefined) continue;
    return { s, kind: 'holdShort', target: N, nodeId: n.id };
  }
  return undefined;
}

function execHoldShort(sim: Simulation, ac: Aircraft, target: HoldShortTarget): ExecResult {
  const landing = ['approach', 'landing', 'vacating'].includes(ac.phase) || (ac.phase === 'taxi' && !ac.route && ac.request === 'vacated');
  if (target.kind === 'taxiway' && ac.category === 'arrival' && landing) return execVacateHoldShort(sim, ac, target.name);
  if (!ac.path || !ac.route) return { unable: 'we are not taxiing' };
  if (target.kind === 'runway') {
    const name = sim.airport.runwayNameFor(target.runway);
    if (!name) return { unable: `confirm runway ${target.runway}` };
    ac.clearedToCross.delete(name);
    const keep = ac.stops.filter((s) => s.kind === 'holdShort');
    ac.stops = [...computeStops(sim, ac, []).filter((s) => s.s >= ac.s - 0.5), ...keep].sort((a, b) => a.s - b.s);
    // "Roger" is no read-back of it.
    if (byController && omittedHoldShort(sim, ac, [target])) return { readback: 'roger' };
    return { readback: formatHoldShort(target) };
  }
  const st = holdShortStop(sim, ac, target.name, ac.s + 5);
  if (!st) return { unable: `taxiway ${target.name} is not on our route` };
  ac.stops = [...ac.stops, st].sort((a, b) => a.s - b.s);
  return { readback: formatHoldShort(target) };
}

/**
 * Tower's "hold short of B" to a landing arrival ("turn left at B7, hold short of B"): after vacating it stops with its
 * nose clear of B - if its exit leads there and it fits between the runway holding point and B. San Diego's B lies
 * 46-59 m behind the holding points: no aircraft fits, the crew says unable.
 */
function execVacateHoldShort(sim: Simulation, ac: Aircraft, name: string): ExecResult {
  const N = name.toUpperCase();
  const L = ac.type.lengthM;
  let exit = ac.requestedExit;
  let results: ('clear' | 'noRoom' | 'notOnExit')[];
  if (ac.phase === 'approach') {
    // Before touch-down: the exit Tower gave, or any the crew could take.
    const exits = sim.airport.exits(ac.runway ?? sim.runway).filter((e) => !exit || e.name.toUpperCase() === exit);
    results = exits.map((e) => exitHoldShortCheck(sim.airport, e.path, N, L));
  } else {
    if (!ac.path) return { unable: 'say again' };
    exit = ac.exitName;
    const stopS = ac.phase === 'taxi' ? ac.s : (ac.stops.find((s) => s.kind === 'destination')?.s ?? ac.path.length);
    results = [vacateHoldShortCheck(sim.airport, ac.path, ac.path.markers.map((m) => m.id), N, L, stopS)];
  }
  if (results.includes('clear')) {
    ac.vacateHoldShort = N;
    return { readback: formatHoldShort({ kind: 'taxiway', name: N }) };
  }
  if (results.includes('noRoom')) return { unable: `unable to hold short of ${N}${exit ? ` at ${exit}` : ''}, we would not be clear of the runway` };
  return { unable: `confirm hold short of ${N}, ${exit ? `${exit} does not lead to it` : 'it is not on our way off the runway'}` };
}

function execCross(sim: Simulation, ac: Aircraft, runway: string): ExecResult {
  const name = sim.airport.runwayNameFor(runway);
  if (!name) return { unable: `confirm runway ${runway}` };
  const onRoute = ac.stoppedAt?.kind === 'runway' || ac.stops.some((s) => s.kind === 'runway' && s.target === name);
  if (!onRoute) return { unable: `confirm cross runway ${runway}, it is not on our route` };
  ac.clearedToCross.add(name);
  ac.crossClearedAt = sim.time;
  clearStopBarsFor(sim, ac, sim.userControls(ac.frequency));
  // The clearance is for this crossing only: holding short there, or else the next one on the route. A route that
  // crosses the same runway again later (out and back) needs another crossing clearance there.
  if (ac.stoppedAt?.kind === 'runway' && ac.stoppedAt.target === name) ac.stoppedAt = undefined;
  else {
    const next = ac.stops.filter((s) => s.kind === 'runway' && s.target === name).sort((a, b) => a.s - b.s)[0];
    ac.stops = ac.stops.filter((s) => s !== next);
  }
  // Crossing on Tower frequency: the crew reports the runway vacated afterwards.
  if (sim.userTower && ac.frequency === sim.stationFor('tower') && ac.category !== 'departure') ac.crossingWithTower = 'cleared';
  return { readback: `cross runway ${runway}`, answers: ac.request === 'crossing' };
}

/** Waits until `other` has passed ("give way to", conditional clearances, "follow"). */
function giveWay(sim: Simulation, ac: Aircraft, other: Aircraft): void {
  ac.giveWayTo = other.callsign;
  ac.giveWaySince = sim.time;
  ac.giveWayLastDist = distance(ac.pos, other.pos);
  ac.giveWayMinDist = undefined;
}

/**
 * "Follow the A320 ahead (to holding point ...)": a departure taxis behind that traffic along its way (follow.ts); anybody
 * else keeps its own route and gives way until the traffic is in front of it.
 */
function execFollow(sim: Simulation, ac: Aircraft, c: Extract<Command, { type: 'follow' }>): ExecResult {
  if (!ac.onGround) return { unable: 'say again' };
  const word = c.traffic;
  const other = c.callsign ? sim.find(c.callsign) : followTraffic(sim, ac, (icao) => !word || typeMatches(word, icao));
  if (!other || other === ac) return { unable: 'confirm traffic, we do not see it' };
  const words = c.callsign ? sim.tel(other) : formatCommand(c).replace(/^follow /, '');
  const open = ac.request === 'taxi' || ac.request === 'route' || ac.request === 'blocked';
  const canGo = ac.phase === 'taxi' || ac.phase === 'startup' || ac.phase === 'pushback';
  const noEngine = startProblemUnable(ac);
  if (noEngine) return { unable: noEngine };
  if (ac.category === 'departure' && canGo && !ac.returnToStand && !(ac.phase === 'taxi' && runwayAhead(ac))) {
    const plan = followPlan(sim, ac, toRouteStart(sim, routeStart(sim, ac)), routeOptions(sim, ac), other);
    if (plan && !plan.passed && plan.inItsWay) return { unable: `negative, ${words} is behind us and cannot pass, request taxi` };
    if (plan) {
      const hp = plan.dest.kind === 'holdingPoint' ? plan.dest.name : undefined;
      if (hp && needsDeicing(sim, ac)) return { unable: 'negative, we require de-icing first' };
      if (hp && !ableFrom(sim, ac, hp)) return { unable: `unable, we require more runway than from ${hp.toUpperCase()}` };
      const end = hp ? sim.activeEndOn(sim.airport.holdingPoint(hp)?.holdingPoint?.runway) : undefined;
      if (end && end !== ac.runway) changeDepartureRunway(sim, ac, end);
      if (ac.phase === 'taxi') {
        applyRoute(sim, ac, plan.route, plan.dest);
        if (!plan.passed) giveWay(sim, ac, other);
      } else {
        // Still pushing back or starting up: the way of the traffic, once ready to taxi.
        ac.pendingTaxi = { type: 'taxi', destination: plan.dest, via: plan.route.taxiways, holdShort: [], cross: [] };
      }
      ac.following = other.callsign;
      return { readback: `follow ${words}`, answers: open };
    }
  }
  // No way of its own yet, and none to follow.
  if (!ac.route && ac.phase === 'taxi') return { unable: `traffic in sight, say again where to taxi` };
  giveWay(sim, ac, other);
  ac.following = other.callsign;
  return { readback: `follow ${words}`, answers: ac.request === 'blocked' };
}

/** Standing at (or cleared onto) a runway holding point: no way to join any more. */
function runwayAhead(ac: Aircraft): boolean {
  return ac.stoppedAt?.kind === 'runway' || !!ac.lineUpCleared;
}

function execContinue(sim: Simulation, ac: Aircraft): ExecResult {
  void sim;
  ac.taxiSlower = false;
  const wasHolding = ac.holdPosition || !!ac.giveWayTo;
  ac.holdPosition = false;
  ac.giveWayTo = undefined;
  if (ac.stoppedAt?.kind === 'holdShort') {
    ac.stoppedAt = undefined;
    return { readback: 'continue taxi', answers: true };
  }
  if (ac.stoppedAt?.kind === 'runway') {
    return { unable: `confirm cleared to cross runway ${sim.airport.runwayNameFor(ac.stoppedAt.target) ?? ''}`.trim() };
  }
  if (!wasHolding) {
    // Remove the next hold-short stop if one is ahead ("continue" cancels a hold short instruction).
    const idx = ac.stops.findIndex((s) => s.kind === 'holdShort');
    if (idx >= 0) {
      ac.stops.splice(idx, 1);
      return { readback: 'continue taxi', answers: true };
    }
    if (!ac.path || ac.stoppedAt?.kind === 'destination') return { unable: 'confirm where to taxi' };
  }
  return { readback: 'continue taxi', answers: ac.request === 'blocked' || ac.request === 'route' };
}

// ====================================================================== handoff

function execHandoff(sim: Simulation, ac: Aircraft, c: Extract<Command, { type: 'handoff' }>): ExecResult {
  const { frequency, mode } = c;
  if (ac.category === 'tow') return { unable: 'negative, we stay on your frequency until the tow is complete' };
  let type = c.station;
  // "When vacated / airborne / ready, ...": what it is about decides the station if none was said.
  const later = c.when && handoffLater(sim, ac, c.when);
  if (c.when && later === 'unable') return { unable: 'say again' };
  if (!type && !frequency && c.when) type = c.when === 'vacated' ? sim.stationFor('ground') : c.when === 'airborne' ? 'APP' : sim.stationFor('tower');
  const tower = sim.stationFor('tower');
  // Radar: a departure to the Center sector (Langen Radar 131.300) - "contact Center" or a Center frequency.
  const centerFreqs = sim.airspace?.centerFrequencies ?? [];
  if (ac.radar && ac.frequency === 'APP' && radarActive(sim) && ((frequency && centerFreqs.includes(frequency)) || type === 'CTR')) return handoffToCenter(sim, ac, frequency);
  // "Contact departure": at airports without a separate departure position that is Approach (Radar).
  if (type === 'DEP' && !sim.airport.station('DEP')) type = 'APP';
  // Radar frequencies of the SIDs (e.g. a sector for the southern departures) belong to Approach too.
  const radarFrequencies = new Set(sim.config.airport.sids.map((s) => s.frequency).filter((f): f is string => !!f));
  if (!type) {
    if (frequency) type = sim.config.airport.stations.find((s) => sim.frequenciesOf(s.type).includes(frequency))?.type ?? (radarFrequencies.has(frequency) ? 'APP' : undefined);
    // From Delivery the next station is Ground, from Ground it is Tower, from Tower Radar (departures) or Ground.
    if (!type && ac.frequency === tower && tower !== sim.stationFor('ground')) type = ac.onGround ? sim.stationFor('ground') : 'APP';
    if (!type && ac.category === 'departure') type = ac.frequency === sim.stationFor('delivery') && ac.frequency !== sim.stationFor('ground') ? sim.stationFor('ground') : tower;
  }
  if (type === 'APP' && ac.onGround && !later) return { unable: 'confirm contact Radar, we are not airborne yet' };
  // Ground (or Delivery) for a crew still in the air (an arrival before touchdown, a flight in the circuit).
  if ((type === 'GND' || type === 'DEL') && type !== tower && !ac.onGround && !later) return { unable: `confirm contact ${STATION_WORD[type]}, we are still airborne` };
  if (!type) return { unable: 'say again frequency' };
  if (sim.userControls(type) && ac.frequency === type) return { unable: 'we are already on your frequency' };
  const station = sim.airport.station(type);
  if (!station) return { unable: 'say again station' };
  const radarFrequency = type === 'APP' && frequency && radarFrequencies.has(frequency);
  if (frequency && !sim.frequenciesOf(type).includes(frequency) && !radarFrequency) return { unable: `confirm frequency ${frequency} for ${STATION_WORD[type]}` };
  // Departures read back the frequency they were given, or (no frequency said) the one of their SID.
  const said = frequency ?? (type === 'APP' && ac.category === 'departure' ? departureFrequency(sim, ac) : undefined) ?? sim.frequencyFor(type, ac);

  const fromDelivery = ac.frequency === sim.stationFor('delivery') && type === sim.stationFor('ground') && type !== ac.frequency;
  if (fromDelivery && !ac.cleared) return { unable: 'negative, we have no clearance yet' };
  if (ac.category === 'departure' && !fromDelivery && type === sim.stationFor('tower') && !['taxi', 'holding'].includes(ac.phase)) {
    return { unable: `confirm contact ${STATION_WORD[type]}, we are not yet taxiing` };
  }
  if (ac.category === 'arrival' && type === sim.stationFor('tower') && ac.onGround) return { unable: 'confirm contact Tower, we have already landed' };

  if (later) {
    // The crew changes by itself when it is time (see changeFrequencyWhen).
    ac.handoffWhen = { when: c.when!, station: type, frequency: said, ...(mode ? { mode } : {}) };
    // An open call for that change ("ready for departure" on Ground) is answered; a landing clearance is still to come.
    const answers = ac.request === 'handoff' || ac.request === 'vacated' || ac.request === 'radar';
    return { readback: `${HANDOFF_WHEN[c.when!]} ${mode === 'monitor' ? 'monitor' : mode === 'standbyFor' ? 'standby for' : 'contact'} ${STATION_WORD[type]} ${said}`, answers };
  }
  // A wrong frequency in the read-back: the crew goes there, unless it is corrected at once.
  const wrong = byController && !mode ? wrongFrequency(sim, ac, type, said) : undefined;
  if (wrong) return { readback: `${STATION_WORD[type]} ${wrong}, goodbye`, answers: true };
  const wasTower = ac.frequency === tower;
  const fromRadar = ac.frequency === 'APP' && radarActive(sim) && !ac.onGround;
  return {
    readback: mode === 'monitor' ? `monitoring ${STATION_WORD[type]} ${said}` : mode === 'standbyFor' ? `standby for ${STATION_WORD[type]} ${said}` : `${STATION_WORD[type]} ${said}, goodbye`,
    answers: true,
    after: () => {
      ac.frequency = type!;
      ac.request = null;
      ac.handoffWhen = undefined;
      ac.triedFrequency = undefined;
      sim.frequency.cancel(ac.callsign);
      // A silent hand-off: the crew listens and waits to be called.
      ac.monitoring = mode ? { since: sim.time } : undefined;
      if (mode && ac.category === 'departure' && type === tower) ac.towerContact = true;
      if (ac.departurePrep) ac.departurePrep.reported = false;
      if (ac.category === 'departure' && type === sim.stationFor('tower')) {
        sim.stats.departuresHandedOff++;
        sim.updateScore();
      }
      // Approach: an arrival handed to Tower on final.
      if (fromRadar && ac.category === 'arrival' && type === tower) {
        checkTransfer(sim, ac);
        sim.stats.arrivalsToTower++;
        sim.updateScore();
      }
      // Tower: departures to Radar once airborne, arrivals to Ground once they have vacated.
      if (sim.userTower && wasTower) {
        if (type === 'APP' && ac.category === 'departure') sim.stats.departuresToRadar++;
        if (type === sim.stationFor('ground') && ac.category === 'arrival') sim.stats.arrivalsToGround++;
        ac.crossingWithTower = undefined;
        sim.updateScore();
        // Combined Tower + Ground: a vacated aircraft without a route calls you on Ground frequency.
        const vacated = ac.onGround && ac.phase === 'taxi' && !ac.route && (ac.category === 'arrival' || ac.rejectedTakeoff);
        if (type === sim.stationFor('ground') && vacated && !mode) sim.tower.callGround(ac);
      }
      if (fromDelivery) {
        // Leaving Delivery with a wrong readback still uncorrected: it stays wrong.
        missReadbackError(sim, ac);
        sim.stats.clearancesDelivered++;
        sim.updateScore();
        // Ground expects the call for pushback (or taxi) now.
        ac.readyAt = Math.min(ac.readyAt, sim.time + 20);
      }
    },
  };
}

/**
 * "When vacated / airborne / ready, contact ...": true if the crew has to wait for it, false if it is so already (then
 * it is an ordinary frequency change), 'unable' if it does not fit the flight.
 */
function handoffLater(sim: Simulation, ac: Aircraft, when: NonNullable<Extract<Command, { type: 'handoff' }>['when']>): boolean | 'unable' {
  if (when === 'vacated') {
    if (ac.category !== 'arrival' && !ac.rejectedTakeoff) return ac.clearedToCross.size > 0 || ac.crossingWithTower ? true : 'unable';
    return ['approach', 'landing', 'vacating'].includes(ac.phase) ? true : ac.onGround ? false : 'unable';
  }
  if (ac.category !== 'departure') return 'unable';
  if (when === 'airborne') return ac.onGround && ['taxi', 'holding', 'lineup', 'takeoff'].includes(ac.phase) ? true : ac.onGround ? 'unable' : ac.phase !== 'climb' || ac.altitudeFt - sim.airport.data.elevationFt < AIRBORNE_CHANGE_FT;
  // when ready (for departure): at the holding point, once the crew is ready.
  return ac.phase === 'holding' ? !readyForDeparture(sim, ac) : ac.phase === 'taxi' ? true : 'unable';
}

/** Height (ft) at which a departure changes the frequency by itself ("when airborne, contact Radar"). */
export const AIRBORNE_CHANGE_FT = 800;

/** The crew changes the frequency by itself: it has vacated, is airborne or ready (see handoffLater). */
export function changeFrequencyWhen(sim: Simulation, ac: Aircraft, when: NonNullable<Aircraft['handoffWhen']>['when']): boolean {
  const h = ac.handoffWhen;
  if (!h || h.when !== when) return false;
  ac.handoffWhen = undefined;
  const wasUserTower = sim.userTower && ac.frequency === sim.stationFor('tower');
  ac.frequency = h.station;
  ac.request = null;
  ac.crossingWithTower = undefined;
  sim.frequency.release(ac.callsign);
  ac.monitoring = h.mode ? { since: sim.time } : undefined;
  if (when === 'ready') {
    sim.stats.departuresHandedOff++;
    if (h.mode) ac.towerContact = true;
    if (ac.departurePrep) ac.departurePrep.reported = false;
  } else if (wasUserTower) {
    if (when === 'airborne') sim.stats.departuresToRadar++;
    else if (ac.category === 'arrival') sim.stats.arrivalsToGround++;
  }
  sim.updateScore();
  return true;
}

/** Approach / Departure: a departure handed to its Center sector. */
function handoffToCenter(sim: Simulation, ac: Aircraft, frequency: string | undefined): ExecResult {
  const r = ac.radar!;
  if (ac.category !== 'departure') return { unable: 'say again, we are inbound' };
  const sector = r.sector ?? sim.airspace!.sectorFor(undefined);
  const said = frequency ?? sector.frequency;
  return {
    readback: `${sector.callsign.replace(/ Radar$/, '')} Radar ${said}, goodbye`,
    answers: true,
    after: () => {
      ac.frequency = 'CTR';
      ac.request = null;
      r.toCenter = true;
      sim.frequency.cancel(ac.callsign);
      checkTransfer(sim, ac);
      sim.stats.departuresToCenter++;
      sim.updateScore();
      if (said !== sector.frequency) sim.system(`${ac.callsign} went to ${said}, but its exit fix belongs to sector ${sector.name} (${sector.frequency}) - Center took it over (landline).`, 'warning', ac.callsign);
    },
  };
}

// ====================================================================== events from movement

export function onStopReached(sim: Simulation, ac: Aircraft, stop: PathStop): void {
  if (ac.phase === 'pushback' && ac.towingIn) {
    const stand = sim.airport.stand(ac.stand ?? '');
    ac.phase = 'parked';
    ac.towingIn = false;
    ac.path = null;
    ac.stops = [];
    ac.stoppedAt = undefined;
    if (stand) {
      ac.pos = stand.pos;
      ac.heading = stand.heading;
    }
    ac.request = null;
    ac.readyAt = sim.time + sim.rng.range(60, 150);
    // Towed back after an engine that would not start: maintenance first.
    onTowedBack(sim, ac);
    return;
  }
  if (ac.phase === 'pushback') {
    const from = ac.stand;
    ac.phase = 'startup';
    ac.reverse = false;
    ac.speed = 0;
    ac.stand = undefined;
    planStartProblem(sim, ac, from);
    // A tow: the tug repositions from pushing to towing; otherwise engine start.
    ac.timerUntil = sim.time + (ac.category === 'tow' ? sim.rng.range(10, 20) : ac.startupApproved ? sim.rng.range(15, 35) : sim.rng.range(40, 80));
    return;
  }
  if (ac.phase === 'landing' || ac.phase === 'vacating') {
    sim.tower.onVacated(ac);
    return;
  }
  if (ac.phase === 'lineup') {
    sim.tower.onLinedUp(ac);
    return;
  }
  if (ac.phase !== 'taxi') return;

  if (stop.kind === 'runway') {
    // Holding short of a runway again: a crossing clearance for it given earlier was used up on the first crossing.
    ac.clearedToCross.delete(stop.target);
    if (sim.isOnMyFrequency(ac)) {
      call(sim, ac, 'crossing', `${sim.tel(ac)}, holding short runway ${runwayEndsText(sim, stop.target)} at ${stop.holdingPoint ?? ''}`.trim());
    }
    return;
  }
  if (stop.kind === 'destination') {
    const dest = ac.routeDestination;
    // Stopped short of a blocked taxiway (special event): the crew asks for a new route.
    if (stop.target === 'blocked' && ac.blockedAhead) {
      onBlockedStop(sim, ac);
      return;
    }
    // Taken a wrong turn: stopped on the wrong taxiway, the crew owns up and asks for instructions.
    if (ac.wrongTurn?.taxiway) {
      const tw = ac.wrongTurn.taxiway;
      ac.wrongTurn = undefined;
      // This call is no request to pass a slot flight: the clean-up of that one must not drop it.
      ac.slotPassAsked = undefined;
      sim.stats.wrongTurns++;
      if (sim.isOnMyFrequency(ac)) call(sim, ac, 'route', `${sim.tel(ac)}, sorry, we turned onto taxiway ${tw} by mistake, holding on ${tw}, request instructions`);
      return;
    }
    if (dest?.kind === 'stand') {
      ac.phase = 'arrived';
      ac.parkedAt = sim.time;
      ac.stand = dest.stand;
      ac.assignedStand = undefined;
      ac.timerUntil = sim.time + sim.rng.range(150, 300);
      if (ac.category === 'arrival') sim.stats.arrivalsParked++;
      if (ac.category === 'tow') {
        // The aircraft stays on the remote stand for a while; the tug leaves.
        sim.stats.towsCompleted++;
        ac.timerUntil = sim.time + sim.rng.range(TOW_PARK_MIN_S, TOW_PARK_MAX_S);
      }
      if (ac.emergency === 'medical') {
        const t = sim.time - (ac.emergencySince ?? sim.time);
        sim.stats.emergenciesHandled++;
        const quick = t <= MEDICAL_BONUS_TIME;
        if (quick) sim.stats.bonus += 15;
        const mmss = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
        sim.system(`${ac.callsign} is on stand ${dest.stand}, the ambulance has taken over the patient (${mmss} after the emergency call${quick ? ', +15 points' : ''}).`, 'system', ac.callsign);
        ac.emergency = undefined;
      }
      sim.updateScore();
      return;
    }
    if (dest?.kind === 'deicing' && dest.pad && ac.deicing === undefined) {
      startDeicing(sim, ac, dest.pad);
      return;
    }
    // At the apron entry it was cleared to (München N3): the crew asks how to go on.
    if (dest?.kind === 'entry') {
      if (sim.isOnMyFrequency(ac)) call(sim, ac, 'route', `${sim.tel(ac)}, holding at ${dest.name}, request further taxi`);
      return;
    }
    if (stop.holdingPoint) {
      ac.phase = 'holding';
      ac.holdingSince = sim.time;
    }
  }
}

function runwayEndsText(sim: Simulation, runway: string): string {
  // Use the designator of the end in use if this runway is in use, else the full name.
  return sim.activeEndOn(runway) ?? runway;
}

// ====================================================================== periodic pilot logic

export function updatePilot(sim: Simulation, ac: Aircraft): void {
  const now = sim.time;
  if (ac.taxiReadbackError) checkTaxiReadback(sim, ac);
  if (updateCrewMistakes(sim, ac)) {
    // Back from a wrong frequency.
    call(sim, ac, 'frequency', `${sim.stationName(ac.frequency)}, ${sim.tel(ac)}, back with you, no contact on ${ac.triedFrequency?.said}, say again the frequency`);
  }
  if (ac.lookout) updateLookout(sim, ac);

  if (ac.phase === 'arrived' && !ac.turnaround && now >= ac.timerUntil) {
    // Shut down, the passengers are off: the aircraft is towed to a remote stand, stays for its next flight
    // (turnaround.ts) or leaves the simulation.
    if (!(ac.category === 'arrival' && maybeStartTow(sim, ac)) && startTurnaround(sim, ac)) return;
    ac.phase = 'gone';
    return;
  }

  // Engines started after pushback (or a start problem instead, see startProblems.ts)
  if (ac.phase === 'startup' && now >= ac.timerUntil && !onStartupDone(sim, ac)) {
    if (ac.pendingTaxi) {
      const c = ac.pendingTaxi;
      ac.pendingTaxi = undefined;
      ac.phase = 'taxi';
      const start = { position: ac.pos, heading: ac.heading };
      // Told to follow traffic: the way that traffic has now, and behind it.
      const leader = sim.find(ac.following);
      const plan = leader && followPlan(sim, ac, toRouteStart(sim, start), routeOptions(sim, ac), leader);
      if (leader && plan) {
        applyRoute(sim, ac, plan.route, plan.dest);
        if (!plan.passed && !plan.inItsWay) giveWay(sim, ac, leader);
        ac.following = leader.callsign;
        return;
      }
      const res = resolveDestination(sim, ac, c.destination, start, c.via, c.holdShort);
      if ('error' in res) {
        call(sim, ac, 'route', `${sim.tel(ac)}, ${ac.category === 'tow' ? 'ready to tow' : 'ready for taxi'}, ${res.error}`);
        ac.stoppedAt = { s: ac.s, kind: 'destination', target: 'none' };
      } else {
        applyRoute(sim, ac, res.route, res.dest, c.holdShort, c.cross);
        takeWrongTurn(sim, ac);
      }
    } else if (ac.request !== 'taxi' && ac.request !== 'route' && sim.isOnMyFrequency(ac)) {
      call(sim, ac, 'taxi', `${sim.tel(ac)}, ${ac.startProblem?.stage === 'fixed' ? 'engines running, ' : ''}ready for taxi${deiceWords(sim, ac)}`);
    }
  }

  // Give way / conditional clearance bookkeeping: wait until the traffic has passed.
  if (ac.giveWayTo) {
    const o = sim.find(ac.giveWayTo);
    const since = now - (ac.giveWaySince ?? now);
    // Landing traffic still in the air is waited for (up to 6 minutes); traffic that left (took off, went around) no more.
    if (!o || (!o.onGround && !(o.phase === 'approach' && since < 360))) {
      ac.giveWayTo = undefined;
      ac.giveWayMinDist = undefined;
    } else if (o.onGround) {
      const d = distance(ac.pos, o.pos);
      ac.giveWayMinDist = Math.min(ac.giveWayMinDist ?? d, d);
      ac.giveWayLastDist = d;
      // Passed (see conditionPassed), or it stopped far away; at most 4 minutes (8 behind a landing aircraft).
      const passed = conditionPassed(sim, ac, o, d);
      const parkedAway = o.speed < 0.2 && d > 300 && since > 20 && o.phase !== 'landing';
      if (passed || parkedAway || since > (o.category === 'arrival' && o.phase === 'landing' ? 480 : 240)) {
        ac.giveWayTo = undefined;
        ac.giveWayMinDist = undefined;
      }
    }
  }

  // "When ready, contact Tower": at the holding point, once it is ready, the crew changes by itself.
  if (ac.handoffWhen?.when === 'ready' && ac.phase === 'holding' && now - (ac.holdingSince ?? now) > 3) {
    prepareForDeparture(sim, ac);
    if (readyForDeparture(sim, ac)) changeFrequencyWhen(sim, ac, 'ready');
  }
  // "Expedite crossing": back to the normal pace once clear of the runway.
  if (ac.expediteCrossing) {
    const inside = ac.onGround && sim.airport.runwayAreaAt(ac.pos) !== undefined;
    if (ac.expediteCrossing === 'cleared' && inside) ac.expediteCrossing = 'crossing';
    else if (ac.expediteCrossing === 'crossing' && !inside) {
      ac.expediteCrossing = undefined;
      ac.expedite = false;
    }
  }
  if (ac.following && ac.phase !== 'taxi' && ac.phase !== 'startup' && ac.phase !== 'pushback') ac.following = undefined;

  // Since when it stands lined up on the runway (for the "lined up, ready for departure" call).
  if (ac.phase === 'lineup' && ac.stoppedAt && ac.speed < 0.1) ac.linedUpAt ??= now;
  else ac.linedUpAt = undefined;
  towerResolveStuck(sim, ac);
  checkStandAhead(sim, ac);
  updateDeicing(sim, ac);
  // The planned medical emergency happens 40 s into the taxi also while the simulator runs Ground: the crew tells
  // Ground, which taxis it back (it used to wait until the crew reached your Tower frequency - deep in the queue to
  // the runway, where there is no way back).
  // It happens once there is a way back that does not run head-on into a queue on a single taxiway (checked every
  // 5 s); at the holding point without one it does not happen at all.
  if (ac.plannedMedical && !sim.isOnMyFrequency(ac) && ac.phase === 'holding' && ac.category === 'departure') ac.plannedMedical = false;
  if (ac.plannedMedical && !sim.isOnMyFrequency(ac) && ac.phase === 'taxi' && ac.category === 'departure' && ac.taxiStartedAt !== undefined && now - ac.taxiStartedAt > 40 && Math.floor(now) % 5 === 0) {
    const back = medicalReturnStand(sim, ac);
    if (!back) return;
    ac.plannedMedical = false;
    ac.emergency = 'medical';
    ac.emergencySince = now;
    ac.returnToStand = true;
    ac.assignedStand = back.stand;
    ac.request = null;
    sim.system(`${sim.stationName(ac.frequency)}: ${ac.callsign} has declared a medical emergency while taxiing and returns to its stand.`, 'warning', ac.callsign);
    // The way back that keeps clear of the traffic (turned around on the spot if the way ahead meets it), else the other.
    if (!aiInstruct(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand: back.stand }, via: [], holdShort: [], cross: [], turnAround: back.turnAround })) {
      aiInstruct(sim, ac, { type: 'taxi', destination: { kind: 'stand', stand: back.stand }, via: [], holdShort: [], cross: [], turnAround: !back.turnAround });
    }
    return;
  }
  if (!sim.isOnMyFrequency(ac)) return;

  // Special event: medical emergency while taxiing out - as above, once there is a way back to a stand without
  // traffic coming the other way, and not at all at the holding point.
  if (ac.plannedMedical && ac.phase === 'holding' && ac.category === 'departure') ac.plannedMedical = false;
  const medicalStand = ac.plannedMedical && ac.phase === 'taxi' && ac.category === 'departure' && ac.taxiStartedAt !== undefined && now - ac.taxiStartedAt > 40 && Math.floor(now) % 5 === 0 ? medicalReturnStand(sim, ac)?.stand : undefined;
  if (medicalStand) {
    ac.plannedMedical = false;
    ac.emergency = 'medical';
    ac.emergencySince = now;
    ac.returnToStand = true;
    ac.assignedStand = medicalStand;
    ac.request = null;
    sim.frequency.cancel(ac.callsign);
    call(sim, ac, 'taxiIn', `${sim.stationName(ac.frequency)}, ${sim.tel(ac)}, PAN PAN, PAN PAN, PAN PAN, medical emergency on board, request immediate return to the stand, ambulance required`);
    return;
  }

  const tel = sim.tel(ac);
  // The station the pilot is calling (with combined positions it may not be the primary one).
  const stationName = sim.stationName(ac.frequency);
  const onDelivery = ac.frequency === sim.stationFor('delivery') && ac.frequency !== sim.stationFor('ground');

  // Spontaneous first calls (not while told to wait: standby / number / expect)
  if (ac.request === null) {
    if (now <= ac.standbyUntil) return;
    // Night curfew missed on the way out: the crew asks to taxi back to the stand.
    if (needsCurfewRoute(ac) && ac.phase !== 'startup') {
      curfewCall(sim, ac);
      return;
    }
    if (onDelivery && ac.category === 'departure' && ac.phase === 'parked') {
      deliveryCall(sim, ac, stationName, tel);
      return;
    }
    // A tug driver asks for the tow (ICAO: REQUEST TOW (company) (type) FROM (location) TO (location)).
    if (ac.phase === 'parked' && ac.category === 'tow' && ac.tow && now >= ac.readyAt) {
      const t = ac.tow;
      call(sim, ac, 'tow', `${stationName}, ${tel}, request tow ${t.operator ? `${t.operator} ` : ''}${ac.type.icao} from stand ${t.from} to stand ${t.to}`);
      return;
    }
    // Ground: the crew calls for pushback when start-up is approved (TSAT with A-CDM) or it is ready.
    const pushDue = ac.startupApproved ? ac.readyAt : startupDue(sim, ac);
    // Lightning alert (thunderstorm overhead): no ground handling, nobody calls for pushback.
    if (ac.phase === 'parked' && ac.category === 'departure' && now >= pushDue && !apronClosed(sim)) {
      const stand = sim.airport.stand(ac.stand ?? '');
      if (ac.vfr) vfrTaxiCall(sim, ac, stationName, tel);
      else if (stand && !stand.pushback) {
        call(sim, ac, 'taxi', `${stationName}, ${tel}, stand ${ac.stand}, information ${sim.atisLetterOf(ac)}, request taxi${deiceWords(sim, ac)}`);
      } else {
        call(sim, ac, 'pushback', `${stationName}, ${tel}, stand ${ac.stand}, information ${sim.atisLetterOf(ac)}, request ${sim.rng.chance(0.2) ? 'push and start' : 'pushback'}${ctotWords(sim, ac)}`);
      }
      return;
    }
    if (ac.frequency === sim.stationFor('tower') && sim.userTower && towerCall(sim, ac, stationName, tel)) return;
    // De-iced on the pad: the crew asks to taxi on to the runway.
    if (ac.deicing === 'done' && ac.routeDestination?.kind === 'deicing' && ac.stoppedAt && ac.phase === 'taxi' && onPad(sim, ac)) {
      call(sim, ac, 'taxi', `${stationName}, ${tel}, de-icing complete on ${ac.routeDestination.pad ?? 'the pad'}, ready for taxi`);
      return;
    }
    // Listening on Ground after "monitor Ground": an arrival that is not called for a while asks for its taxi route.
    if (ac.monitoring && ac.category === 'arrival' && ac.onGround && ac.phase === 'taxi' && !ac.route && ac.frequency === sim.stationFor('ground') && now - ac.monitoring.since > MONITOR_ARRIVAL_S) {
      ac.monitoring = undefined;
      sim.tower.callGround(ac);
      return;
    }
    if (ac.phase === 'holding' && ac.category === 'departure' && now - (ac.holdingSince ?? now) > 8 && ac.frequency !== sim.stationFor('tower') && ac.handoffWhen?.when !== 'ready') {
      prepareForDeparture(sim, ac);
      if (!readyForDeparture(sim, ac)) {
        const prep = ac.departurePrep!;
        if (!prep.reported && prep.reason !== RUNUP_REASON) inform(sim, ac, `${tel}, holding point ${ac.stoppedAt?.holdingPoint ?? ''}, ${prep.reason}, we need ${moreMinutes(sim, ac)}`);
        prep.reported = true;
        return;
      }
      call(sim, ac, 'handoff', `${tel}, holding point ${ac.stoppedAt?.holdingPoint ?? ''}, ready for departure`);
      return;
    }
    if (askToPassSlot(sim, ac, tel)) return;
    if (ac.blockedBy && ac.blockedSince !== undefined && now - ac.blockedSince > 60 && ac.speed < 0.1) {
      const o = sim.find(ac.blockedBy);
      const headOn = o && Math.abs(headingDiff(ac.heading, o.heading)) > 120;
      const mutual = o && o.blockedBy === ac.callsign;
      if (headOn || mutual) {
        call(sim, ac, 'blocked', `${tel}, we have opposite traffic ahead, ${o!.callsign}, request instructions`);
        return;
      }
      if (o && isWaitingBlocker(o)) {
        call(sim, ac, 'blocked', `${tel}, we are blocked by ${sim.tel(o)}, waiting on the taxiway ahead, request instructions`);
        return;
      }
    }
    // Holding short of a runway on the way and not asked yet (the call on stopping can be lost when the crew was still
    // reading back something): it asks for the crossing.
    if (ac.stoppedAt?.kind === 'runway' && ac.phase === 'taxi' && ac.speed < 0.1 && now - ac.lastCallAt > RUNWAY_STOP_CALL_S) {
      call(sim, ac, 'crossing', `${stationName}, ${tel}, holding short runway ${runwayEndsText(sim, ac.stoppedAt.target)} at ${ac.stoppedAt.holdingPoint ?? ''}, request crossing`);
      return;
    }
    if (ac.stoppedAt?.kind === 'holdShort' && ac.phase === 'taxi' && now - ac.lastCallAt > HOLD_SHORT_RECALL_S * sim.reminderFactor && ac.speed === 0) {
      call(sim, ac, 'route', `${tel}, holding short of ${ac.stoppedAt.target}, request to continue`);
      return;
    }
    return;
  }

  // The traffic that blocked us has moved on: nothing to ask any more. (Also when we have since reached the holding
  // point and stopped there: the call for the departure comes next.)
  if (ac.request === 'blocked' && !ac.blockedBy && !ac.oppositeStop && (ac.speed > 0.5 || ac.phase === 'holding')) {
    ac.request = null;
    return;
  }
  // The slot flight has gone (or we were re-routed): no other holding point to ask for any more.
  if (ac.request === 'route' && ac.slotPassAsked && !earlySlotAhead(sim, ac)) {
    ac.request = null;
    return;
  }
  // Crossed (or re-routed) meanwhile: no crossing to ask for any more.
  if (ac.request === 'crossing' && ac.stoppedAt?.kind !== 'runway' && ac.speed > 0.5) {
    ac.request = null;
    return;
  }

  // Landed, or about to: nobody needs the wind any more.
  if (ac.request === 'wind' && (ac.phase !== 'approach' || sim.distanceToThresholdNm(ac) < 1)) {
    ac.request = null;
    return;
  }

  // An arrival that landed without a stand (all were taken) gets one as soon as one is free.
  if (ac.category === 'arrival' && ac.onGround && !ac.assignedStand && (ac.request === 'vacated' || ac.request === 'taxiIn') && now >= (ac.standRetryAt ?? 0)) {
    ac.standRetryAt = now + 20;
    ac.assignedStand = sim.traffic.allocateStand(ac)?.id;
  }

  if (ac.request === 'departure' && askToPassSlot(sim, ac, tel)) return;
  // Reminders when nobody answers - not from a departure that was heard and sees it is in the departure
  // sequence (traffic ahead of it for the runway, or its slot window not open yet): it waits for its turn.
  if (ac.requestAck && ac.request === 'departure' && inDepartureSequence(sim, ac)) return;
  const interval = sim.reminderInterval(ac.callsign);
  if (now > ac.standbyUntil && now - ac.lastCallAt > interval && ac.callCount < 5 && !sim.frequency.hasQueued(ac.callsign)) {
    const reminder: Partial<Record<PilotRequest, string>> = {
      pushback: `${stationName}, ${tel}, stand ${ac.stand ?? ''}, request pushback${ctotWords(sim, ac)}`,
      taxi: `${stationName}, ${tel}, ready for taxi${deiceWords(sim, ac)}`,
      taxiIn: `${stationName}, ${tel}, request taxi to ${ac.vfr ? standPhrase(sim, ac.assignedStand) : 'the stand'}`,
      handoff: `${stationName}, ${tel}, ${hpWords(ac)}, ready for departure${vfrDepartureWords(sim, ac)}${backtrackWords(sim, ac, ac.stoppedAt?.holdingPoint ?? (ac.routeDestination?.kind === 'holdingPoint' ? ac.routeDestination.name : undefined))}`,
      crossing: `${stationName}, ${tel}, holding short runway, request crossing`,
      blocked: `${stationName}, ${tel}, still blocked by traffic, request instructions`,
      route: ac.startProblem?.stage === 'towRequested' ? `${stationName}, ${tel}, request tow back onto stand ${ac.startProblem.stand}` : `${stationName}, ${tel}, request further taxi instructions`,
      clearance: `${stationName}, ${tel}, request clearance to ${destinationName(ac.flightPlan.destination)}`,
      startup: `${stationName}, ${tel}, stand ${ac.stand ?? ''}, ready for start-up`,
      frequency: ac.triedFrequency ? `${stationName}, ${tel}, no contact on ${ac.triedFrequency.said}, say again the frequency` : `${stationName}, ${tel}, request frequency for pushback`,
      tow: `${stationName}, ${tel}, stand ${ac.stand ?? ''}, request tow to stand ${ac.tow?.to ?? ''}`,
      departure: `${stationName}, ${tel}, ${hpWords(ac)}, ready for departure${vfrDepartureWords(sim, ac)}${backtrackWords(sim, ac, ac.stoppedAt?.holdingPoint ?? (ac.routeDestination?.kind === 'holdingPoint' ? ac.routeDestination.name : undefined))}`,
      landing: `${stationName}, ${tel}, ${milesFinal(Math.max(1, Math.round(sim.distanceToThresholdNm(ac))))} runway ${ac.runway ?? sim.runway}`,
      wind: `${tel}, request wind`,
      vacated: `${stationName}, ${tel}, runway vacated, request taxi${ac.vfr ? ` to ${standPhrase(sim, ac.assignedStand)}` : ''}`,
      radar: `${stationName}, ${tel}, request frequency change`,
      checkIn: ac.radar ? checkInText(sim, ac) : `${stationName}, ${tel}`,
      lower: `${stationName}, ${tel}, request descent`,
      vectors: ac.radar?.hold ? `${stationName}, ${tel}, holding over ${ac.radar.hold.fix}, request further instructions` : `${stationName}, ${tel}, request vectors`,
    };
    // Datalink requests (DCL) are not repeated by voice.
    if (ac.request === 'clearance' && ac.dcl && sim.systemOn('dcl')) return;
    const text = (ac.vfr ? vfrReminder(sim, ac) : undefined) ?? reminder[ac.request];
    if (text) call(sim, ac, ac.request, text);
  }
}

/**
 * A slot flight waiting at the holding point this departure taxis to, if it cannot go for a while yet
 * (its window opens more than 2 minutes from now): the departure would queue behind it.
 */
export function earlySlotAhead(sim: Simulation, ac: Aircraft): Aircraft | undefined {
  const dest = ac.routeDestination;
  if (ac.category !== 'departure' || ac.phase !== 'taxi' || dest?.kind !== 'holdingPoint') return undefined;
  const hp = dest.name.toUpperCase();
  return sim.aircraft.find(
    (o) =>
      o !== ac &&
      o.category === 'departure' &&
      o.phase === 'holding' &&
      o.stoppedAt?.holdingPoint?.toUpperCase() === hp &&
      o.ctot !== undefined &&
      sim.time + 120 < o.ctot - CTOT_EARLY_S,
  );
}

/**
 * Another holding point of its runway for a departure stuck behind `other`: one the crew accepts, reached
 * without turning around and without passing through `other`; the shortest route first.
 */
export function passingEntry(sim: Simulation, ac: Aircraft, other: Aircraft): { name: string; runway: string } | undefined {
  const runway = sim.departureRunwayOf(ac);
  const taken = other.stoppedAt?.holdingPoint?.toUpperCase();
  const clear = (ac.type.wingspanM + other.type.wingspanM) / 2 + 10;
  let best: { name: string; runway: string; length: number } | undefined;
  for (const e of sim.airport.runwayOps(runway)?.departureEntries ?? []) {
    if (e.holdingPoint.toUpperCase() === taken || !ableFrom(sim, ac, e.holdingPoint)) continue;
    const route = autoRoute(sim, ac, { kind: 'holdingPoint', name: e.holdingPoint, runway });
    if (!route || route.requiresUTurn || !route.nodes.length) continue;
    const pts = sim.airport.polyline(route.nodes).points;
    if (pts.some((p) => distance(p, other.pos) < clear)) continue;
    if (!best || route.length < best.length) best = { name: e.holdingPoint, runway, length: route.length };
  }
  return best && { name: best.name, runway: best.runway };
}

/** On the way to a holding point where a slot flight waits: the crew asks (once) for another holding point. */
function askToPassSlot(sim: Simulation, ac: Aircraft, tel: string): boolean {
  const slot = earlySlotAhead(sim, ac);
  if (!slot || ac.slotPassAsked === slot.callsign || sim.time - ac.lastCallAt < 20) return false;
  const alt = passingEntry(sim, ac, slot);
  if (!alt) return false;
  ac.slotPassAsked = slot.callsign;
  const hp = slot.stoppedAt?.holdingPoint ?? '';
  call(sim, ac, 'route', `${tel}, ${sim.tel(slot)} is waiting for its slot at holding point ${hp}, request taxi to holding point ${alt.name}`);
  return true;
}

/** ", CTOT 1045" in a pushback request without A-CDM (with A-CDM the TSAT already matches the slot). */
function ctotWords(sim: Simulation, ac: Aircraft): string {
  if (ac.ctot === undefined || (sim.systemOn('acdm') && ac.tsat !== undefined)) return '';
  return `, CTOT ${hhmm(sim, ac.ctot)}`;
}

/**
 * The departure can see that it is in the sequence for its runway: another departure is lined up or taking
 * off, waits at a holding point of the same runway since before it, or stands right in front of it in the
 * queue - or its own slot window (CTOT - 5 min) does not open within the next minute.
 */
export function inDepartureSequence(sim: Simulation, ac: Aircraft): boolean {
  if (ac.category !== 'departure' || !ac.onGround) return false;
  if (ac.ctot !== undefined && sim.time + 60 < ac.ctot - CTOT_EARLY_S) return true;
  if (ac.phase !== 'holding' && ac.phase !== 'taxi') return false;
  const ahead = sim.find(ac.blockedBy);
  if (ahead?.category === 'departure' && ahead.onGround && ['taxi', 'holding', 'lineup'].includes(ahead.phase)) return true;
  const rwy = sim.departureRunwayOf(ac);
  const mySince = ac.phase === 'holding' ? (ac.holdingSince ?? sim.time) : Infinity;
  return sim.aircraft.some(
    (o) =>
      o !== ac &&
      o.category === 'departure' &&
      sim.departureRunwayOf(o) === rwy &&
      (o.phase === 'lineup' || o.phase === 'takeoff' || (o.phase === 'holding' && (o.holdingSince ?? 0) < mySince)),
  );
}

/** ", request de-icing" while the departure still needs it. */
function deiceWords(sim: Simulation, ac: Aircraft): string {
  return needsDeicing(sim, ac) ? ', request de-icing' : '';
}

/** "holding point A" at the holding point, "taxiing to holding point A" on the way there. */
function hpWords(ac: Aircraft): string {
  const at = ac.stoppedAt?.holdingPoint;
  if (at) return `holding point ${at}`;
  const to = ac.routeDestination?.kind === 'holdingPoint' ? ac.routeDestination.name : undefined;
  return to ? `taxiing to holding point ${to}` : 'holding point';
}

/**
 * Calls of a departure on Delivery frequency: clearance request (about 10
 * minutes before off-block, by voice or datalink), start-up request (at the
 * TSAT with A-CDM, otherwise when ready), then the request for the Ground
 * frequency.
 */
function deliveryCall(sim: Simulation, ac: Aircraft, stationName: string, tel: string): void {
  const now = sim.time;
  if (!ac.cleared) {
    if (now < (ac.clearanceAt ?? ac.readyAt - CLEARANCE_LEAD_S)) return;
    if (ac.dcl && sim.systemOn('dcl')) {
      // Datalink request: shows up in the list, no voice transmission.
      ac.request = 'clearance';
      ac.requestSince = now;
      ac.lastCallAt = now;
      ac.callCount = 1;
      return;
    }
    const st = sim.airport.stand(ac.stand ?? '');
    call(sim, ac, 'clearance', `${stationName}, ${tel}, ${ac.type.icao}, stand ${st?.id ?? ''}, information ${sim.atisLetterOf(ac)}, request clearance to ${destinationName(ac.flightPlan.destination)}`);
    return;
  }
  // FAA: no start-up approval - when ready, the crew asks Delivery for the Ground frequency to push back.
  if (sim.faa && !ac.startupApproved) {
    if (now >= startupDue(sim, ac) && now - ac.lastCallAt > 20) call(sim, ac, 'frequency', `${stationName}, ${tel}, stand ${ac.stand ?? ''}, ready to push, request frequency`);
    return;
  }
  if (!ac.startupApproved) {
    if (now < startupDue(sim, ac)) return;
    const tsat = sim.systemOn('acdm') && ac.tsat !== undefined ? `, TSAT ${hhmm(sim, ac.tsat)}` : '';
    call(sim, ac, 'startup', `${stationName}, ${tel}, stand ${ac.stand ?? ''}, ready for start-up${tsat}`);
    return;
  }
  if (now - ac.lastCallAt > 20 && now >= (ac.startupAt ?? 0) - 60) call(sim, ac, 'frequency', `${stationName}, ${tel}, start-up approved, request frequency for pushback`);
}

/**
 * True if the aircraft stands still waiting for an instruction (stopped at a
 * clearance limit, a vacate point or a hold-short) rather than queuing behind
 * other traffic or holding at a runway holding point.
 */
function isWaitingBlocker(o: Aircraft): boolean {
  if (o.speed > 0.1 || o.blockedBy || o.phase === 'holding') return false;
  if (o.stoppedAt?.kind === 'runway' || o.stoppedAt?.holdingPoint) return false;
  return !!o.stoppedAt || o.holdPosition || o.request !== null;
}

/** Seconds a departure may wait on Tower frequency short of the holding point before the AI Tower acts. */
const TOWER_STUCK_TIME = 15;
/** Up to this distance the AI Tower taxis a stranded departure on to the holding point itself. */
const TOWER_TAXI_ON_MAX = 600;

/**
 * The AI Tower does not leave a departure stranded on its frequency short of
 * the holding point (for example after "hold short of taxiway A" instead of
 * "taxi to holding point A", followed by a hand-off): it lets the aircraft
 * continue when the holding point is close, or sends it back to Ground.
 */
function towerResolveStuck(sim: Simulation, ac: Aircraft): void {
  const st = ac.stoppedAt;
  const stuck =
    ac.frequency === sim.stationFor('tower') &&
    !sim.userControls(sim.stationFor('tower')) &&
    ac.category === 'departure' &&
    ac.phase === 'taxi' &&
    !!st &&
    st.kind !== 'runway' &&
    ac.speed < 0.1 &&
    !ac.holdPosition &&
    !ac.giveWayTo &&
    !ac.incident;
  if (!stuck || !st) {
    ac.towerStuckSince = undefined;
    return;
  }
  ac.towerStuckSince ??= sim.time;
  if (sim.time - ac.towerStuckSince < TOWER_STUCK_TIME) return;
  ac.towerStuckSince = undefined;

  if (st.kind === 'holdShort') {
    // An intermediate hold-short on a route that already ends at the holding point.
    ac.stoppedAt = undefined;
    sim.system(`Tower: ${ac.callsign} was holding short of ${st.target}, Tower told it to continue to the holding point.`, 'warning', ac.callsign);
    return;
  }
  const dest: TaxiDestination = { kind: 'runway', runway: sim.departureRunwayOf(ac) };
  const route = autoRoute(sim, ac, dest);
  if (route && !route.requiresUTurn && route.length <= TOWER_TAXI_ON_MAX) {
    applyRoute(sim, ac, route, dest);
    sim.system(`Tower: ${ac.callsign} stopped at ${st.target} short of the holding point, Tower taxied it on to runway ${dest.runway}.`, 'warning', ac.callsign);
    return;
  }
  // Too far from the runway: back to Ground.
  ac.frequency = sim.stationFor('ground');
  ac.request = null;
  sim.stats.departuresHandedOff = Math.max(0, sim.stats.departuresHandedOff - 1);
  call(sim, ac, 'route', `${sim.stationName(sim.stationFor('ground'))}, ${sim.tel(ac)}, Tower sent us back to you, we are short of the holding point, request taxi`);
}

/** Distance before the stand at which the crew can see whether it is free (metres along the route). */
const STAND_SIGHT_M = 150;

/**
 * Taxiing in, the crew sees its stand: if an aircraft stands on it (or too
 * close on a neighbouring stand), it stops and asks for another stand. An
 * aircraft that is just leaving the stand (pushback, start-up) is waited for.
 */
function checkStandAhead(sim: Simulation, ac: Aircraft): void {
  const dest = ac.routeDestination;
  if (ac.phase !== 'taxi' || !ac.path || dest?.kind !== 'stand') return;
  if (ac.path.length - ac.s > STAND_SIGHT_M) return;
  const occ = sim.standOccupant(dest.stand, ac, true);
  const neighbour = occ ? undefined : sim.standNeighbourConflict(dest.stand, ac.type.wingspanM, ac, true);
  // An aircraft that is moving (pushing back from or taxiing onto the stand) is waited for.
  const other = occ ?? neighbour?.aircraft;
  const leaving = !!other && !['parked', 'arrived'].includes(other.phase);
  if (!occ && !neighbour) {
    if (ac.standBlocked) {
      // The stand has become free (the other aircraft left): continue.
      if (!ac.standBlocked.reported) ac.holdPosition = false;
      ac.standBlocked = undefined;
    }
    return;
  }
  if (ac.standBlocked?.stand === dest.stand && ac.holdPosition) return;
  ac.holdPosition = true;
  const reported = !leaving;
  ac.standBlocked = { stand: dest.stand, reported: reported || !!ac.standBlocked?.reported };
  if (!reported || !sim.isOnMyFrequency(ac)) return;
  const why = occ
    ? `stand ${dest.stand} is occupied`
    : `stand ${dest.stand} is blocked, not enough wingtip clearance to the ${neighbour!.aircraft.type.icao} on stand ${neighbour!.stand.id}`;
  call(sim, ac, 'route', `${sim.stationName(ac.frequency)}, ${sim.tel(ac)}, ${why}, request another stand`);
}

/**
 * Computes the route a taxi instruction would produce, without executing it.
 * Used by the UI to preview routes while the controller is typing.
 */
export function previewTaxi(sim: Simulation, ac: Aircraft, c: TaxiCommand): { route: TaxiRoute; dest: TaxiDestination } | { error: string } {
  // "Turn around, taxi ...": the route starts the other way round, as execTaxi plans it.
  const turn = !!c.turnAround && ac.phase === 'taxi';
  const start = turn ? { position: ac.pos, heading: (ac.heading + 180) % 360 } : routeStart(sim, ac);
  const res = resolveDestination(sim, ac, c.destination, toRouteStart(sim, start), c.via, c.holdShort);
  if (turn && !('error' in res)) res.route.requiresUTurn = true;
  return res;
}

/** Where a new route for this aircraft starts (its position and heading, or its stand). */
export function routeStartOf(sim: Simulation, ac: Aircraft): RouteStart {
  return toRouteStart(sim, routeStart(sim, ac));
}

/** Route options for this aircraft (taxi flows, wingspan, whether it may turn around). */
export function routeOptionsOf(sim: Simulation, ac: Aircraft): ReturnType<typeof routeOptions> {
  return routeOptions(sim, ac);
}

/** Builds a taxi route automatically (shortest path) - used by AI traffic and UI suggestions. */
export function autoRoute(sim: Simulation, ac: Aircraft, dest: TaxiDestination): TaxiRoute | undefined {
  const res = resolveDestination(sim, ac, dest, toRouteStart(sim, routeStart(sim, ac)), []);
  return 'error' in res ? undefined : res.route;
}
