import type { NightRestrictions } from './airport/types';
import { minutesToHhmm } from './time';

/** What the departure curfew stops: "jet departures" (turboprops may go) or "departures". */
export function curfewDepartures(r: NightRestrictions): string {
  return r.jetsOnly ? 'jet departures' : 'departures';
}

/** Who must be airborne before the curfew: "jets" or "departures". */
export function curfewSubjects(r: NightRestrictions): string {
  return r.jetsOnly ? 'jets' : 'departures';
}

/** The local minute the departure curfew starts: the end of the delayed departures if they may go later (Memmingen). */
export function curfewStart(r: NightRestrictions): number {
  return r.delayedDeparturesUntil ?? r.departures.from;
}

/** "night curfew", or "voluntary noise curfew" (Jackson Hole). */
export function curfewName(r: NightRestrictions): string {
  return r.voluntary ? 'voluntary noise curfew' : 'night curfew';
}

/** " (delayed flights until 2300)" when delayed departures may go after the scheduled ones end, else "". */
function delayedDepartures(r: NightRestrictions): string {
  return r.delayedDeparturesUntil !== undefined ? ` (delayed flights until ${minutesToHhmm(r.delayedDeparturesUntil)})` : '';
}

/**
 * The night rules in one line: "no jet departures 2300-0600, no landings 2330-0600 local (delayed flights until 2400)"
 * or "no departures 2330-0630 local, landings at any time".
 */
export function nightRulesSummary(r: NightRestrictions): string {
  const voluntary = r.voluntary ? 'voluntary curfew: ' : '';
  const dep = `${voluntary}no ${curfewDepartures(r)} ${minutesToHhmm(r.departures.from)}-${minutesToHhmm(r.departures.until)}${delayedDepartures(r)}`;
  if (!r.landings) return `${dep} local, landings at any time`;
  const delayed = r.delayedLandingsUntil !== undefined ? ` (delayed flights until ${minutesToHhmm(r.delayedLandingsUntil)})` : '';
  return `${dep}, no landings ${minutesToHhmm(r.landings.from)}-${minutesToHhmm(r.landings.until)} local${delayed}`;
}

/** The local start time of the "Night shift" preset: 45 minutes before the departure curfew. */
export function nightShiftStart(r: NightRestrictions): string {
  return minutesToHhmm((r.departures.from - 45 + 1440) % 1440);
}

/** The description of the "Night shift" preset for these rules. */
export function nightShiftDescription(r: NightRestrictions): string {
  const landings = !r.landings
    ? 'arrivals keep landing all night'
    : `landings end at ${minutesToHhmm(r.landings.from)}${r.delayedLandingsUntil !== undefined ? ` (delayed ones until ${minutesToHhmm(r.delayedLandingsUntil)})` : ''}`;
  const delayed = r.delayedDeparturesUntil !== undefined ? ` (delayed ones by ${minutesToHhmm(r.delayedDeparturesUntil)})` : '';
  const curfew = r.voluntary ? 'the voluntary noise curfew' : 'the curfew';
  return `The evening wave before ${curfew}: ${curfewSubjects(r)} must be airborne by ${minutesToHhmm(r.departures.from)} local${delayed}, ${landings}.`;
}
