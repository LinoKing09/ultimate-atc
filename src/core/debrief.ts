import { curfewStart, curfewSubjects } from './curfewText';
import type { Simulation, Stats } from './simulation';
import { minutesToHhmm } from './time';

/**
 * Points per counted event: the single source of the score (Simulation.updateScore) and of the
 * debriefing after a session. `points` is per event; for `delayPenalty` and `bonus` the stat is
 * already in points.
 */
export const SCORE_TABLE: { key: keyof Stats; label: string; points: number }[] = [
  { key: 'departuresHandedOff', label: 'Departures handed to Tower', points: 10 },
  { key: 'arrivalsParked', label: 'Arrivals parked on their stand', points: 10 },
  { key: 'clearancesDelivered', label: 'IFR clearances delivered', points: 10 },
  { key: 'towsCompleted', label: 'Tows completed', points: 5 },
  { key: 'departuresToRadar', label: 'Departures handed to Radar', points: 10 },
  { key: 'arrivalsToGround', label: 'Arrivals handed to Ground', points: 10 },
  { key: 'arrivalsToTower', label: 'Arrivals handed to Tower on final (Approach)', points: 10 },
  { key: 'departuresToCenter', label: 'Departures handed to Center (Departure)', points: 10 },
  { key: 'readbackErrorsCaught', label: 'Wrong read-backs corrected', points: 5 },
  { key: 'vfrReleased', label: 'VFR flights released at the edge of the control zone', points: 5 },
  { key: 'touchAndGos', label: 'Touch-and-goes, stop-and-goes and low approaches in the circuit', points: 3 },
  { key: 'trafficInfos', label: 'Traffic information about traffic close by', points: 2 },
  { key: 'wakeCautions', label: 'Wake turbulence cautions to light aircraft behind heavier ones', points: 2 },
  { key: 'bonus', label: 'Bonus (emergencies handled quickly)', points: 1 },
  { key: 'handoffsMissed', label: 'Departures (IFR and VFR) that left without a frequency change', points: -5 },
  { key: 'separationLosses', label: 'Take-offs with too little spacing', points: -10 },
  { key: 'radarSeparationLosses', label: 'Losses of radar separation (STCA: 3 NM / 1000 ft)', points: -25 },
  { key: 'radarHandoffsMissed', label: 'Radar hand-offs the crews had to make themselves', points: -5 },
  { key: 'uncoordinatedTransfers', label: 'Crews sent on without a hand-over of the track', points: -2 },
  { key: 'mvaViolations', label: 'Aircraft vectored below the minimum vectoring altitude (MSAW)', points: -15 },
  { key: 'goAroundsInstructed', label: 'Go-arounds you instructed', points: -5 },
  { key: 'svfrConflicts', label: 'Special VFR clearances while another special VFR flight was in the zone', points: -15 },
  { key: 'readbackErrorsMissed', label: 'Wrong read-backs not corrected', points: -10 },
  { key: 'slotsMissed', label: 'Slots (CTOT, EDCT) missed or violated', points: -10 },
  { key: 'curfewMissed', label: 'Departures that missed the night curfew', points: -10 },
  { key: 'atisNotCorrected', label: 'Crews that left with an old ATIS letter', points: -3 },
  { key: 'sayAgains', label: 'Instructions not understood ("say again")', points: -2 },
  { key: 'delayPenalty', label: 'Slow answers (1 point per 15 s beyond 30 s)', points: -1 },
  { key: 'arrivalStopMinutes', label: 'Minutes Approach held all arrivals for you', points: -2 },
  { key: 'departureStopMinutes', label: 'Minutes Ground held all departures for you', points: -2 },
  { key: 'incursions', label: 'Runway incursions', points: -50 },
  { key: 'collisions', label: 'Collisions', points: -100 },
  { key: 'goArounds', label: 'Go-arounds without your instruction', points: -15 },
];

export function scoreOf(stats: Stats): number {
  return SCORE_TABLE.reduce((sum, row) => sum + (stats[row.key] as number) * row.points, 0);
}

export interface DebriefLine {
  label: string;
  count: number;
  points: number;
}

export interface Debrief {
  /** Simulated session time (seconds). */
  durationS: number;
  positions: string[];
  score: number;
  /** What earned points, largest first. */
  good: DebriefLine[];
  /** What cost points, largest loss first. */
  costs: DebriefLine[];
  answered: number;
  /** Average time pilots waited for an answer (seconds). */
  averageWaitS: number;
  /** The longest waits of the session. */
  longestWaits: { callsign: string; seconds: number }[];
  departuresAirborne: number;
  incidents: { time: number; text: string }[];
  /** Warnings from the system (alerts, missed slots, separation...), oldest first, at most 12. */
  warnings: { time: number; text: string }[];
  /** Advice for the next session. */
  tips: string[];
}

/** Summary of a session for the debriefing: what went well, what cost points, and what to work on. */
export function debrief(sim: Simulation): Debrief {
  const s = sim.stats;
  const lines = SCORE_TABLE.map((row) => ({ label: row.label, count: s[row.key] as number, points: (s[row.key] as number) * row.points })).filter((l) => l.count > 0);
  const good = lines.filter((l) => l.points > 0).sort((a, b) => b.points - a.points);
  const costs = lines.filter((l) => l.points < 0).sort((a, b) => a.points - b.points);
  const averageWaitS = s.answeredRequests ? s.totalWaitSeconds / s.answeredRequests : 0;
  const tips: string[] = [];
  if (averageWaitS > 30 || s.delayPenalty >= 10) tips.push('Answer requests sooner. When you are busy, a quick "standby" or a queue number ("number 2 for pushback") stops the clock; Tab selects the pilot who has waited longest.');
  if (s.sayAgains >= 3) tips.push('Several instructions were not understood. Check the command-line preview before you send: green means the pilot will understand it.');
  if (s.collisions > 0) tips.push('Keep aircraft apart at intersections: hold one short ("hold short of taxiway N") or let one follow the other ("give way to ..."), and use Resolve conflict as soon as two aircraft are routed head-on.');
  if (s.incursions > 0) tips.push('Never clear a crossing or a line-up while an aircraft is landing or taking off; wait for the RMCA alert to stay quiet.');
  if (s.separationLosses > 0) tips.push('Wait for the departure spacing shown in the take-off menu: 2 minutes behind a heavy or a departure on the same SID, 1 minute on diverging SIDs.');
  if (s.goArounds > 0) tips.push('Clear arrivals to land in time: without a landing clearance at short final they go around.');
  if (s.handoffsMissed > 0) tips.push('Hand departures to Radar soon after take-off; they leave your frequency at 4000 ft.');
  if (s.radarSeparationLosses > 0) tips.push('Keep 3 NM or 1000 ft between the aircraft on your radar: give one of them a level change early, or turn it away - the STCA alert (red) warns a minute ahead.');
  if (s.radarHandoffsMissed > 0) tips.push('Hand arrivals to Tower by 6 NM final and departures to Center before they leave your airspace (about 30 NM).');
  if (s.mvaViolations > 0) tips.push('Do not descend aircraft under vectors below the minimum vectoring altitude (4000 ft near Stuttgart, FL70 over the Black Forest) - only the approach clearance takes them lower.');
  if (s.slotsMissed > 0) {
    tips.push(
      sim.faa
        ? 'Watch the EDCT column: a departure with an EDCT must be airborne within 5 minutes of it.'
        : 'Watch the CTOT column: a departure with a slot must be airborne between CTOT -5 and +10 minutes.',
    );
  }
  const night = sim.config.scenario?.nightRules ? sim.config.airport.nightRestrictions : undefined;
  if (s.curfewMissed > 0 && night) {
    tips.push(`With night rules, get the ${curfewSubjects(night)} out first in the last half hour before the curfew: one still on the ground at ${minutesToHhmm(curfewStart(night))} local goes back to its stand.`);
  }
  if (s.readbackErrorsMissed > 0) tips.push('Listen to every read-back - squawk and initial climb in a clearance, holding point, hold short and frequency on the ground - and correct a wrong or incomplete one ("negative, squawk 2312", "negative, taxi to holding point B", "read back hold short instructions").');
  if (s.blockedTransmissions >= 2 && s.blockedAnswered < s.blockedTransmissions / 2) tips.push('Two pilots blocked each other now and then and called again on their own: answer a blocked transmission (the squeal) at once with "blocked, say again" - the button in the message window - and they call one after the other.');
  if (s.wakeCautionsMissed > 0) tips.push('A light aircraft landing or taking off less than 2 minutes behind a heavier one gets a wake turbulence caution with its clearance ("caution wake turbulence, departing A320, runway 25, cleared to land") - the menu offers it.');
  if (s.atisNotCorrected > 0) tips.push('When a crew reports an old ATIS letter, tell them the current one ("information K is current, QNH 1018"); after a new ATIS, "all stations, information K is now current" reaches everybody on your frequency.');
  if (!tips.length) tips.push(s.answeredRequests + s.departuresAirborne > 10 ? 'A clean session. Try heavier traffic, a scenario with special events or a combined position next.' : 'Work a longer session to get a meaningful debriefing.');
  const warnings = sim.messages
    .filter((m) => m.kind === 'warning' && m.from === 'SYSTEM')
    .map((m) => ({ time: m.time, text: m.text }))
    .slice(-12);
  return {
    durationS: sim.time - sim.sessionStart,
    positions: sim.loggedInStations.map((t) => sim.airport.station(t)?.callsign ?? t),
    score: s.score,
    good,
    costs,
    answered: s.answeredRequests,
    averageWaitS,
    longestWaits: [...sim.longestWaits],
    departuresAirborne: s.departuresAirborne,
    incidents: sim.incidents.map((i) => ({ time: i.time, text: i.text })),
    warnings,
    tips,
  };
}
