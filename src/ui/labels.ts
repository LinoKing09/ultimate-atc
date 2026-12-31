import type { Aircraft } from '../core/aircraft';

/**
 * Ground states: 'euroscope' uses the EuroScope names (ST-UP, PUSH, TAXI, DEPA), 'phx' those of the DFS
 * PHOENIX tower display as used by VATSIM Germany (SUG start-up given, PBG pushback given, TXG taxi out,
 * TX taxi in, ALU line-up, DEP departed, ONB on blocks).
 */
export type StatusStyle = 'euroscope' | 'phx';

/** PHX names of the EuroScope-style codes (the others are the same in both). */
const PHX_STATES: Record<string, string> = { 'ST-UP': 'SUG', PUSH: 'PBG', 'L/U': 'ALU', DEPA: 'DEP', PARK: 'ONB' };

/** Short status code shown in tags and lists (ground state). `manual`: realistic mode, the state entered by hand. */
export function statusCode(ac: Aircraft, style: StatusStyle = 'euroscope', manual = false): string {
  const code = manual ? ac.strip?.status ?? '' : euroscopeStatus(ac);
  return styledStatus(code, ac, style);
}

/** A EuroScope ground state code in the given style. */
export function styledStatus(code: string, ac: Aircraft, style: StatusStyle): string {
  if (style !== 'phx') return code;
  // Taxi out (departures) and taxi in (arrivals) are separate states in PHX.
  if (code === 'TAXI') return ac.category === 'arrival' ? 'TX' : 'TXG';
  return PHX_STATES[code] ?? code;
}

function euroscopeStatus(ac: Aircraft): string {
  switch (ac.phase) {
    case 'parked':
      if (ac.startupApproved) return 'ST-UP';
      if (ac.request) return 'RQST';
      return ac.cleared ? 'CLRD' : '----';
    case 'pushback':
      return 'PUSH';
    case 'startup':
      // An engine start problem (special event): the crew works on it or waits for the tow back.
      return ac.startProblem && ac.startProblem.stage !== 'fixed' ? 'TECH' : 'ST-UP';
    case 'taxi':
      if (ac.deicing === 'inProgress') return 'DEICE';
      if (ac.stoppedAt?.kind === 'runway') return 'HS-R';
      if (ac.stoppedAt?.kind === 'destination' && ac.category === 'arrival') return 'VACD';
      if (ac.holdPosition || ac.speed < 0.2) return ac.holdPosition ? 'HOLD' : 'TAXI';
      return 'TAXI';
    case 'holding':
      return 'H/P';
    case 'lineup':
      return 'L/U';
    case 'takeoff':
    case 'climb':
      return 'DEPA';
    case 'inbound':
      return 'INB';
    case 'approach':
      return 'APP';
    case 'landing':
      return 'LAND';
    case 'vacating':
      return 'VAC';
    case 'arrived':
      return 'PARK';
    case 'vfr':
      return 'VFR';
    case 'goAround':
      return 'G/A';
    case 'gone':
      return '';
  }
}

/** Short description of where the aircraft is cleared to (`manual`: realistic mode, as entered by hand). */
export function clearedTo(ac: Aircraft, manual = false): string {
  if (manual) return ac.strip?.target ?? '';
  const d = ac.pendingTaxi?.destination ?? ac.routeDestination;
  if (d) {
    if (d.kind === 'holdingPoint') return d.name;
    if (d.kind === 'runway') return `R${d.runway}`;
    if (d.kind === 'holdShort') return `HS ${d.name}`;
    if (d.kind === 'deicing') return d.pad ?? 'DEICE';
    if (d.kind === 'entry') return d.name;
    // A GA position of a parking area (GA2/3) is shown by its area (GA2), as it is said.
    return `S${ac.vfr ? d.stand.replace(/\/\d+$/, '') : d.stand}`;
  }
  return '';
}

export function requestLabel(ac: Aircraft): string {
  switch (ac.request) {
    case 'pushback':
      return 'PUSH';
    case 'taxi':
      return 'TAXI';
    case 'taxiIn':
      return ac.wantsFollowMe ? 'FLWM' : 'TXIN';
    case 'handoff':
    case 'departure':
      return 'RDY';
    case 'landing':
      return 'LDG';
    case 'vacated':
      return 'VACD';
    case 'radar':
      return 'RDR';
    case 'crossing':
      return 'XRWY';
    case 'blocked':
      return 'BLKD';
    case 'route':
      return ac.startProblem?.stage === 'towRequested' ? 'TOW' : 'RTE?';
    case 'clearance':
      return ac.dcl ? 'DCL' : 'CLR';
    case 'startup':
      return 'STUP';
    case 'frequency':
      return 'FREQ';
    case 'tow':
      return 'TOW';
    case 'checkIn':
      return 'C/I';
    case 'vectors':
      return 'HOLD';
    case 'wind':
      return 'WIND';
    case 'lower':
      return 'DES';
    case 'vfrEntry':
      return ac.vfr?.kind === 'transit' ? 'XING' : 'ENTR';
    case 'vfrJoin':
      return 'BASE';
    case 'vfrReport':
      return 'POS';
    case 'vfrLeave':
      return 'LEAV';
    default:
      return '';
  }
}

/**
 * The open request of an aircraft as the lists and tags show it: what the crew asked for (and is not yet
 * acknowledged) with its time, or in realistic mode (`manual`) what the controller noted.
 */
export function shownRequest(ac: Aircraft, manual: boolean): { label: string; since: number; open: boolean } | undefined {
  if (manual) return ac.strip?.request ? { label: ac.strip.request, since: ac.strip.requestAt ?? 0, open: true } : undefined;
  return ac.request ? { label: requestLabel(ac), since: ac.requestSince, open: !ac.requestAck } : undefined;
}

const LEG_CODE: Record<string, string> = { upwind: 'UPW', crosswind: 'XWD', downwind: 'DWN', base: 'BASE', final: 'FIN' };
/** What a circuit ends in, on the tag: touch-and-go, stop-and-go, low approach (nothing for a full stop). */
const INTENTION_CODE: Record<string, string> = { touchAndGo: ' T/G', stopAndGo: ' S/G', lowApproach: ' L/A', fullStop: '' };

/**
 * The last line of an airborne VFR flight's tag (instead of the approach): the reporting point it flies to, the leg
 * of the circuit it joins or flies (`EXT` extended, `T/G` a touch-and-go next, `S/G` a stop-and-go, `L/A` a low approach)
 * or its orbit.
 */
export function vfrTagLine(ac: Aircraft): string {
  const v = ac.vfr!;
  if (ac.phase === 'approach' || ac.phase === 'landing') return `FIN ${v.runway}${INTENTION_CODE[v.intention]}`;
  if (ac.phase === 'goAround') return `G/A ${v.runway}`;
  if (v.orbit) return `ORBIT ${v.stage === 'circuit' ? v.runway : v.point}`;
  switch (v.stage) {
    case 'inbound':
    case 'outbound':
      return `VFR >${v.point}`;
    case 'joining':
      return `>${LEG_CODE[v.join ?? 'downwind']} ${v.runway}`;
    case 'circuit':
      return `${LEG_CODE[v.leg ?? 'downwind']}${v.leg === 'downwind' && v.extend ? ' EXT' : ''} ${v.runway}${INTENTION_CODE[v.intention]}`;
    default:
      return `VFR ${v.runway}`;
  }
}
