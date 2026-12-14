import type { StationType } from '../airport/types';
import { destinationName, resolveDestination } from '../../data/destinations';
import type { Altitude, Command, HoldShortTarget, TaxiDestination } from './commands';
import { pointWord, telephonyCallsign } from './speech';

/** Word used for a station type in phraseology ("contact Tower"). */
export const STATION_WORD: Record<StationType, string> = {
  DEL: 'Delivery',
  GND: 'Ground',
  TWR: 'Tower',
  APP: 'Radar',
  DEP: 'Departure',
  CTR: 'Radar',
  ATIS: 'Information',
};

export function formatDestination(d: TaxiDestination): string {
  switch (d.kind) {
    case 'holdingPoint':
      return `holding point ${d.name}${d.runway ? ` runway ${d.runway}` : ''}`;
    case 'runway':
      return `runway ${d.runway}`;
    case 'stand':
      return d.label ?? `stand ${d.stand}`;
    case 'deicing':
      return d.pad ? `de-icing pad ${d.pad}` : 'de-icing';
    case 'holdShort':
      return `holding short of taxiway ${d.name}`;
    case 'entry':
      return d.name;
  }
}

export function formatHoldShort(t: HoldShortTarget): string {
  return t.kind === 'runway' ? `hold short of runway ${t.runway}` : `hold short of taxiway ${t.name}`;
}

/** Canonical controller phraseology for a command (without callsign). */
export function formatCommand(c: Command): string {
  switch (c.type) {
    case 'pushback':
      return `${c.startup ? 'push and start approved' : 'pushback approved'}${c.facing ? `, facing ${c.facing}` : ''}`;
    case 'startup':
      return 'start-up approved';
    case 'cancelPushback':
      return 'cancel pushback';
    case 'stopPushback':
      return 'stop pushback';
    case 'sequence':
      return `number ${c.number}${c.for ? ` for ${c.for}` : ''}`;
    case 'expect':
      return `expect ${c.what} in ${c.minutes} minute${c.minutes === 1 ? '' : 's'}`;
    case 'taxi': {
      if (c.back) return `tow back${c.destination?.kind === 'stand' ? ` onto ${formatDestination(c.destination)}` : ''} approved`;
      const verb = c.tow ? 'tow approved' : 'taxi';
      let s = c.destination && c.destination.kind !== 'holdShort' ? `${verb} to ${formatDestination(c.destination)}` : verb;
      if (c.turnAround) s = `turn around, ${s}`;
      if (c.via.length) s += ` via ${c.via.join(', ')}`;
      for (const h of c.holdShort) s += `, ${formatHoldShort(h)}`;
      for (const r of c.cross) s += `, cross runway ${r}`;
      return s;
    }
    case 'holdShort':
      return formatHoldShort(c.target);
    case 'cross':
      return `cross runway ${c.runway}`;
    case 'holdPosition':
      return 'hold position';
    case 'continue':
      return 'continue taxi';
    case 'giveWay':
      return `give way to ${telephonyCallsign(c.callsign)}`;
    case 'follow':
      // VFR: the traffic by type ("follow the Cessna on final").
      if (!c.callsign) return `follow the ${c.traffic ? (/\d/.test(c.traffic) ? c.traffic.toUpperCase() : c.traffic[0].toUpperCase() + c.traffic.slice(1)) : 'traffic'}${c.where ? ` ${c.where}` : ''}`;
      return `follow ${telephonyCallsign(c.callsign)}`;
    case 'followMe':
      return 'follow the follow-me';
    case 'proceed': {
      let s = 'proceed';
      if (c.base) s += ' to base';
      else if (c.target) s += ` to ${telephonyCallsign(c.target)}`;
      else if (c.destination) s += ` to ${formatDestination(c.destination)}`;
      if (c.via.length) s += ` via ${c.via.join(', ')}`;
      return s;
    }
    case 'returnToBase':
      return 'return to base';
    case 'reportPosition':
      return 'report position';
    case 'handoff':
      if (!c.station && !c.frequency) return 'frequency change approved';
      return ['contact', c.station ? STATION_WORD[c.station] : '', c.frequency ?? ''].filter(Boolean).join(' ');
    case 'standby':
      return 'standby';
    case 'roger':
      return 'roger';
    case 'expedite':
      return 'expedite taxi';
    case 'sayAgain':
      return 'say again';
    case 'sayReason':
      return 'say reason';
    case 'askIntersection':
      return `advise able for departure from intersection ${c.name}`;
    case 'clearance':
      return formatClearance(c);
    case 'squawk':
      return `squawk ${c.code}`;
    case 'information':
      return `information ${c.letter.toUpperCase()}${c.altimeter ? `, altimeter ${c.altimeter}` : c.qnh ? `, QNH ${c.qnh}` : ''}`;
    case 'qnh':
      return c.altimeter ? `altimeter ${c.altimeter}` : `QNH ${c.qnh}`;
    case 'readbackCorrect':
      return 'readback correct';
    case 'ctot':
      return `CTOT ${c.time}`;
    case 'lineUp':
      if (c.backtrack) return `backtrack${c.runway ? ` runway ${c.runway}` : ''}, line up and wait`;
      return `line up and wait${c.runway ? ` runway ${c.runway}` : ''}`;
    case 'takeoff':
      return `${c.backtrack ? 'backtrack, ' : ''}${c.runway ? `runway ${c.runway}, ` : ''}cleared for ${c.immediate ? 'immediate ' : ''}take-off`;
    case 'speed':
      if (c.final) return 'reduce to final approach speed';
      if (c.resume) return 'resume normal speed';
      return `maintain ${c.kt} knots${c.untilNm ? ` until ${c.untilNm} miles` : ''}`;
    case 'land':
      return `${c.runway ? `runway ${c.runway}, ` : ''}cleared to land`;
    case 'continueApproach':
      return c.lateLanding ? 'continue approach, expect late landing clearance' : 'continue approach';
    case 'goAround':
      return 'go around';
    case 'cancelTakeoff':
      return 'hold position, cancel take-off';
    case 'vacate':
      return `${c.backtrack ? 'backtrack, ' : ''}vacate via ${c.exit}`;
    case 'heading':
      if (c.present) return 'continue present heading';
      return `${c.turn ? `turn ${c.turn}` : 'fly'} heading ${formatHeading(c.heading ?? 0)}`;
    case 'level':
      return `${c.verb} ${'fl' in c.altitude ? '' : 'altitude '}${formatAltitude(c.altitude)}`;
    case 'direct':
      return `proceed direct ${c.fix}`;
    case 'holdAt':
      return `hold over ${c.fix}`;
    case 'approachClearance':
      return `cleared ${approachWord(c.kind)} approach${c.runway ? ` runway ${c.runway}` : ''}`;
    case 'identified':
      return 'identified';
    case 'reportEstablished':
      return 'report established';
    case 'transition':
      return `via ${c.name} transition`;
    case 'vfrEnter':
      return `enter control zone${c.point ? ` via ${pointWord(c.point)}${c.via ? `, ${pointWord(c.via)}` : ''}` : ''}${c.svfr ? ', special VFR' : ''}${c.notAboveFt ? `, not above ${c.notAboveFt} feet` : ''}`;
    case 'vfrCross':
      if (c.transition) return `transition approved${c.notAboveFt ? `, at or below ${c.notAboveFt} feet` : ''}${c.svfr ? ', maintain special VFR conditions' : ''}`;
      return `cleared to cross control zone${c.from ? ` from ${pointWord(c.from)}` : ''}${c.to ? ` to ${pointWord(c.to)}` : ''}, overhead${c.svfr ? ', special VFR' : ''}${c.notAboveFt ? `, not above ${c.notAboveFt} feet` : ''}`;
    case 'specialVfr':
      return 'special VFR approved';
    case 'vfrJoin':
      if (c.leg === 'final') return `make straight-in${c.runway ? ` runway ${c.runway}` : ''}`;
      return `join ${c.side ? `${c.side} ` : ''}${c.leg}${c.runway ? ` runway ${c.runway}` : ''}`;
    case 'vfrLeave':
      return `leave control zone via ${c.via ? `${pointWord(c.via)}, ` : ''}${pointWord(c.point)}${c.svfr ? ', special VFR' : ''}`;
    case 'vfrReport':
      return `report ${c.what === 'point' ? pointWord(c.point ?? '') : c.what}`;
    case 'extendDownwind':
      return 'extend downwind';
    case 'turnBase':
      return 'turn base now';
    case 'orbit':
      return `make one orbit ${c.side ?? 'right'}`;
    case 'touchAndGo':
      if (c.option) return `${c.runway ? `runway ${c.runway}, ` : ''}cleared for the option`;
      return `cleared ${c.mode === 'stopAndGo' ? 'stop and go' : c.mode === 'lowApproach' ? 'low approach' : 'touch and go'}${c.runway ? ` runway ${c.runway}` : ''}`;
    case 'circuit':
      return `make ${c.side ? `${c.side}-hand ` : ''}circuits${c.runway ? ` runway ${c.runway}` : ''}`;
    case 'moreCircuits':
      return `make ${countWord(c.count)} more circuit${c.count === 1 ? '' : 's'}`;
    case 'fullStop':
      return c.last ? 'this will be your last circuit' : 'make full stop';
    case 'trafficInfo':
      return formatTrafficInfo(c);
    case 'wakeCaution':
      return `caution wake turbulence${c.what ? `, ${c.what}` : ''}`;
  }
}

/** "one", "two" ... for small counts ("make two more circuits"), digits beyond nine. */
export function countWord(n: number): string {
  return ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] ?? String(n);
}

/** "traffic 2 o'clock, 3 miles, opposite direction, Airbus A320 on final, 2000 feet". */
export function formatTrafficInfo(c: Extract<Command, { type: 'trafficInfo' }>): string {
  const parts = ['traffic'];
  if (c.clock) parts.push(`${c.clock} o'clock`);
  if (c.miles !== undefined) parts.push(`${c.miles} mile${c.miles === 1 ? '' : 's'}`);
  if (c.direction) parts.push(c.direction);
  // ICAO order: ... type, level, climbing / descending.
  const vertical = c.where === 'climbing' || c.where === 'descending' ? c.where : undefined;
  const what = [c.typeText ?? c.traffic, vertical ? undefined : c.where].filter(Boolean).join(' ');
  if (what) parts.push(what);
  if (c.altitudeFt !== undefined) parts.push(`${c.altitudeFt} feet`);
  if (vertical) parts.push(vertical);
  let s = parts.length > 1 ? `${parts[0]} ${parts.slice(1).join(', ')}` : 'traffic';
  if (c.reportInSight) s += ', report traffic in sight';
  return s;
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A heading as said on the radio: three digits ("090", "360"). */
export function formatHeading(h: number): string {
  const r = Math.round(((h % 360) + 360) % 360) || 360;
  return String(r).padStart(3, '0');
}

/** "ILS", "RNP", "localizer". */
export function approachWord(kind: 'ILS' | 'RNP' | 'LOC'): string {
  return kind === 'LOC' ? 'localizer' : kind;
}

/** "5000 feet" / "flight level 70". */
export function formatAltitude(a: Altitude): string {
  return 'fl' in a ? `flight level ${a.fl}` : `${a.feet} feet`;
}

/** The departure route "SID" of a radar vectors departure (no SID published for the runway; Quito 18). */
export const VECTORS = 'RV';

/** "ETASA4B departure, flight planned route", or "radar vectors, flight planned route" for a radar vectors departure. */
export function formatDepartureRoute(sid: string): string {
  return `${sid === VECTORS ? 'radar vectors' : `${sid} departure`}, flight planned route`;
}

/** The initial climb of a clearance: "climb via SID to altitude 5000 feet", or "climb 17000 feet" with radar vectors. */
export function formatClearanceClimb(sid: string | undefined, a: { feet: number } | { fl: number }): string {
  return sid && sid !== VECTORS ? formatSidClimb(a) : `climb ${formatAltitude(a)}`;
}

/** "climb via SID to altitude 5000 feet" (German practice for the initial climb of a SID). */
export function formatSidClimb(a: { feet: number } | { fl: number }): string {
  return `climb via SID to ${'fl' in a ? '' : 'altitude '}${formatAltitude(a)}`;
}

/**
 * An IFR clearance in standard order (as given in Germany): limit, SID, "flight planned route",
 * runway, climb via SID, squawk, slot.
 */
export function formatClearance(c: Extract<Command, { type: 'clearance' }>): string {
  const dest = c.destination ? (resolveDestination(c.destination) ? destinationName(resolveDestination(c.destination)!) : c.destination) : '';
  const parts = [`cleared to ${dest || '...'}`];
  if (c.sid) parts.push(formatDepartureRoute(c.sid));
  if (c.runway) parts.push(`runway ${c.runway}`);
  if (c.climb) parts.push(formatClearanceClimb(c.sid, c.climb));
  if (c.squawk) parts.push(`squawk ${c.squawk}`);
  if (c.ctot) parts.push(`CTOT ${c.ctot}`);
  return parts.join(', ');
}
