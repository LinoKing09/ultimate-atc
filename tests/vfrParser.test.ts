import { describe, expect, it } from 'vitest';
import { parseTransmission, type ParserContext } from '../src/core/phraseology/parser';
import { formatCommand } from '../src/core/phraseology/format';

const ICAO: ParserContext = {
  callsigns: ['DEABC', 'DEXYZ', 'DLH5AB'],
  taxiways: new Set(['A', 'B', 'K', 'L', 'M', 'N']),
  vfrPoints: new Set(['E', 'W', 'S', 'L', 'O']),
  parkingAreas: new Map([['GA2', 'apron GA2']]),
  vfrSquawk: '7000',
};
const FAA: ParserContext = {
  callsigns: ['N353HH', 'N12AB'],
  taxiways: new Set(['A', 'A1', 'A2', 'A3', 'A4']),
  vfrPoints: new Set(['NORTH', 'SOUTH', 'WEST']),
  parkingAreas: new Map([['FBO', 'the FBO']]),
  vfrSquawk: '1200',
};

const cmds = (text: string, ctx = ICAO) => {
  const r = parseTransmission(text, ctx);
  expect(r.unparsed, text).toEqual([]);
  return r.commands;
};

describe('VFR phraseology (ICAO)', () => {
  it('reads the entry clearance with a reporting point and an altitude limit', () => {
    expect(cmds('DEABC, enter control zone via echo, not above 3000 feet')).toEqual([{ type: 'vfrEnter', point: 'E', notAboveFt: 3000 }]);
    expect(cmds('DEABC cleared to enter the control zone via sierra')).toEqual([{ type: 'vfrEnter', point: 'S' }]);
    expect(cmds('DEABC enter control zone, not above altitude two thousand five hundred feet')).toEqual([{ type: 'vfrEnter', notAboveFt: 2500 }]);
  });

  it('reads a route with an inner point (Sylt: HOTEL - WHISKEY, SIERRA 1 - SIERRA 2)', () => {
    const SYLT: ParserContext = { ...ICAO, taxiways: new Set(['A', 'B', 'C', 'D', 'L', 'L3']), vfrPoints: new Set(['N', 'H', 'W', 'L', 'S1', 'S2', 'E']) };
    expect(cmds('DEABC enter control zone via hotel, whiskey, not above 2000 feet', SYLT)).toEqual([{ type: 'vfrEnter', point: 'H', via: 'W', notAboveFt: 2000 }]);
    expect(cmds('DEABC enter control zone via sierra 1 and sierra 2', SYLT)).toEqual([{ type: 'vfrEnter', point: 'S1', via: 'S2' }]);
    // Leaving, the exit point comes last.
    expect(cmds('DEABC leave control zone via whiskey, hotel', SYLT)).toEqual([{ type: 'vfrLeave', point: 'H', via: 'W' }]);
    expect(cmds('DEABC leave control zone via november', SYLT)).toEqual([{ type: 'vfrLeave', point: 'N' }]);
    expect(cmds('DEABC report whiskey', SYLT)).toEqual([{ type: 'vfrReport', what: 'point', point: 'W' }]);
    expect(formatCommand({ type: 'vfrEnter', point: 'H', via: 'W', notAboveFt: 2000 })).toBe('enter control zone via HOTEL, WHISKEY, not above 2000 feet');
    expect(formatCommand({ type: 'vfrLeave', point: 'S1', via: 'S2' })).toBe('leave control zone via SIERRA 2, SIERRA 1');
  });

  it('reads joining the circuit and straight-in', () => {
    expect(cmds('DEABC join left downwind runway 25')).toEqual([{ type: 'vfrJoin', leg: 'downwind', side: 'left', runway: '25' }]);
    expect(cmds('DEABC join right-hand downwind runway 07')).toEqual([{ type: 'vfrJoin', leg: 'downwind', side: 'right', runway: '07' }]);
    expect(cmds('DEABC join base runway 25')).toEqual([{ type: 'vfrJoin', leg: 'base', runway: '25' }]);
    expect(cmds('DEABC make straight-in approach runway 25')).toEqual([{ type: 'vfrJoin', leg: 'final', runway: '25' }]);
  });

  it('reads reports, extend, base, orbits', () => {
    expect(cmds('DEABC report downwind')).toEqual([{ type: 'vfrReport', what: 'downwind' }]);
    expect(cmds('DEABC report final')).toEqual([{ type: 'vfrReport', what: 'final' }]);
    expect(cmds('DEABC report echo')).toEqual([{ type: 'vfrReport', what: 'point', point: 'E' }]);
    expect(cmds('DEABC extend downwind, I will call your base')).toEqual([{ type: 'extendDownwind' }]);
    expect(cmds('DEABC turn base now')).toEqual([{ type: 'turnBase' }]);
    expect(cmds('DEABC make one orbit right')).toEqual([{ type: 'orbit', side: 'right' }]);
    expect(cmds('DEABC make one orbit to the left')).toEqual([{ type: 'orbit', side: 'left' }]);
  });

  it('reads circuits, touch-and-go and the full stop landing', () => {
    expect(cmds('DEABC make right-hand circuits runway 07')).toEqual([{ type: 'circuit', side: 'right', runway: '07' }]);
    expect(cmds('DEABC runway 25 cleared touch and go')).toEqual([{ type: 'touchAndGo', runway: '25' }]);
    expect(cmds('DEABC cleared touch and go runway 25')).toEqual([{ type: 'touchAndGo', runway: '25' }]);
    expect(cmds('DEABC cleared to land runway 25')).toEqual([{ type: 'land', runway: '25' }]);
  });

  it('reads leaving the zone, the frequency change and squawk VFR', () => {
    expect(cmds('DEABC leave control zone via whiskey')).toEqual([{ type: 'vfrLeave', point: 'W' }]);
    expect(cmds('DEABC squawk VFR')).toEqual([{ type: 'squawk', code: '7000' }]);
    expect(cmds('DEABC squawk 7000, frequency change approved')).toEqual([{ type: 'squawk', code: '7000' }, { type: 'handoff' }]);
  });

  it('reads following the traffic ahead', () => {
    expect(cmds('DEABC number 2, follow the Cessna on downwind')).toEqual([{ type: 'sequence', number: 2 }, { type: 'follow', callsign: '', traffic: 'cessna', where: 'on downwind' }]);
    expect(cmds('DEABC number 2 follow DEXYZ')).toEqual([{ type: 'sequence', number: 2 }, { type: 'follow', callsign: 'DEXYZ' }]);
  });

  it('reads taxiing to a parking area', () => {
    expect(cmds('DEABC taxi to apron GA2 via N')).toEqual([{ type: 'taxi', destination: { kind: 'stand', stand: 'GA2', label: 'apron GA2' }, via: ['N'], holdShort: [], cross: [] }]);
    expect(cmds('DEABC taxi to apron golf alpha 2 via N')[0]).toMatchObject({ destination: { kind: 'stand', stand: 'GA2' } });
    expect(cmds('DEABC taxi to stand 104 via N')[0]).toMatchObject({ destination: { kind: 'stand', stand: '104' } });
  });

  it('formats the instructions as they are said', () => {
    const say = (text: string) => cmds(text).map(formatCommand).join(', ');
    expect(say('DEABC enter control zone via echo, not above 3000 feet')).toBe('enter control zone via ECHO, not above 3000 feet');
    expect(say('DEABC join left downwind runway 25')).toBe('join left downwind runway 25');
    expect(say('DEABC leave control zone via whiskey')).toBe('leave control zone via WHISKEY');
  });
});

describe('VFR phraseology (FAA)', () => {
  it('reads pattern entries and closed traffic', () => {
    expect(cmds('N353HH enter left downwind runway 19', FAA)).toEqual([{ type: 'vfrJoin', leg: 'downwind', side: 'left', runway: '19' }]);
    expect(cmds('N353HH make left closed traffic runway 19', FAA)).toEqual([{ type: 'circuit', side: 'left', runway: '19' }]);
    expect(cmds('N353HH make closed traffic', FAA)).toEqual([{ type: 'circuit' }]);
    expect(cmds('N353HH report midfield left downwind', FAA)).toEqual([{ type: 'vfrReport', what: 'downwind' }]);
    expect(cmds('N353HH make a right three sixty', FAA)).toEqual([{ type: 'orbit', side: 'right' }]);
    expect(cmds('N353HH runway 19, cleared for the option', FAA)).toEqual([{ type: 'touchAndGo', runway: '19', option: true }]);
    expect(cmds('N353HH report two mile final', FAA)).toEqual([{ type: 'vfrReport', what: 'final' }]);
  });

  it('reads the departure direction, squawk VFR and the FBO', () => {
    expect(cmds('N353HH left turn southbound approved', FAA)).toEqual([{ type: 'vfrLeave', point: 'SOUTH' }]);
    expect(cmds('N353HH right turn to the west approved', FAA)).toEqual([{ type: 'vfrLeave', point: 'WEST' }]);
    expect(cmds('N353HH squawk VFR', FAA)).toEqual([{ type: 'squawk', code: '1200' }]);
    expect(cmds('N353HH taxi to the FBO via A', FAA)).toEqual([{ type: 'taxi', destination: { kind: 'stand', stand: 'FBO', label: 'the FBO' }, via: ['A'], holdShort: [], cross: [] }]);
  });

  it('keeps the IFR phrases unchanged', () => {
    expect(cmds('N12AB turn left heading 270', FAA)).toEqual([{ type: 'heading', heading: 270, turn: 'left' }]);
    expect(cmds('N12AB runway 19 cleared for takeoff', FAA)).toEqual([{ type: 'takeoff', runway: '19' }]);
    expect(cmds('DLH5AB enter runway 25 and backtrack')).toEqual([{ type: 'lineUp', backtrack: true, runway: '25' }]);
  });
});

describe('VFR examples of the in-app help and the tutorial', () => {
  // The phrases of the help tables (src/ui/dialogs.ts, VFR_REFERENCE / FAA_VFR_REFERENCE) and the tutorial's last step.
  const ICAO_HELP = [
    'enter control zone via sierra, not above 3000 feet, report sierra',
    'join left downwind runway 25, report downwind',
    'join right base runway 25',
    'make straight-in runway 25',
    'report downwind',
    'report base',
    'report final',
    'report echo',
    'cleared touch and go runway 25',
    'cleared for the option',
    'runway 25, cleared to land',
    'extend downwind, I will call your base',
    'turn base now',
    'number 2, follow the Cessna on downwind',
    'number 2, follow DEXYZ',
    'make one orbit right',
    'make right-hand circuits',
    'leave control zone via whiskey',
    'leave control zone via lima',
    'squawk VFR, frequency change approved',
    'contact ground',
    'cleared stop and go runway 25',
    'cleared low approach runway 25',
    'make two more circuits',
    'this will be your last circuit',
    'make full stop',
    "traffic 2 o'clock, 3 miles, Airbus A320 on final runway 25, 2000 feet",
    'caution wake turbulence, departing A330',
    'cleared to cross control zone from sierra to whiskey, overhead, not above 2500 feet, report overhead',
    'enter control zone via sierra, special VFR',
    'special VFR approved, runway 25 cleared for take-off',
  ];
  const FAA_HELP = [
    'enter left downwind runway 19',
    'make straight-in runway 19',
    'enter right base runway 19',
    'report midfield left downwind',
    'report two mile final',
    'make left closed traffic',
    'make a right three sixty',
    'runway 19, cleared for the option',
    'left turn southbound approved',
    'southbound departure approved',
    'frequency change approved',
    'cleared stop and go',
    'cleared low approach',
    'make one more closed traffic',
    'make this a full stop',
    "traffic 10 o'clock, 2 miles, southbound, Boeing 737, 8500",
    'caution wake turbulence',
    'transition approved, at or below 8500',
    'enter left downwind runway 19, maintain special VFR conditions',
    'special VFR approved',
  ];
  it('are all understood', () => {
    for (const p of ICAO_HELP) expect(cmds(`DEABC ${p}`).length, p).toBeGreaterThan(0);
    for (const p of FAA_HELP) expect(cmds(`N353HH ${p}`, FAA).length, p).toBeGreaterThan(0);
  });
});

describe('VFR additions: circuits, stop-and-go, low approach, traffic information, wake turbulence', () => {
  it('reads the number of circuits and the full stop', () => {
    expect(cmds('DEABC make two more circuits')).toEqual([{ type: 'moreCircuits', count: 2 }]);
    expect(cmds('DEABC one more circuit')).toEqual([{ type: 'moreCircuits', count: 1 }]);
    expect(cmds('DEABC make another circuit')).toEqual([{ type: 'moreCircuits', count: 1 }]);
    expect(cmds('N353HH make one more closed traffic', FAA)).toEqual([{ type: 'moreCircuits', count: 1 }]);
    expect(cmds('DEABC make full stop')).toEqual([{ type: 'fullStop' }]);
    expect(cmds('DEABC this will be your last circuit')).toEqual([{ type: 'fullStop', last: true }]);
    expect(cmds('DEABC last circuit, full stop')).toEqual([{ type: 'fullStop', last: true }]);
    expect(cmds('N353HH make this a full stop', FAA)).toEqual([{ type: 'fullStop' }]);
    // The circuit side is still the side.
    expect(cmds('DEABC make right-hand circuits')).toEqual([{ type: 'circuit', side: 'right' }]);
  });

  it('reads stop-and-go and low approach clearances', () => {
    expect(cmds('DEABC cleared stop and go runway 25')).toEqual([{ type: 'touchAndGo', runway: '25', mode: 'stopAndGo' }]);
    expect(cmds('DEABC runway 25 cleared low approach')).toEqual([{ type: 'touchAndGo', runway: '25', mode: 'lowApproach' }]);
    expect(cmds('N353HH runway 19, cleared stop-and-go', FAA)).toEqual([{ type: 'touchAndGo', runway: '19', mode: 'stopAndGo' }]);
    expect(formatCommand({ type: 'touchAndGo', runway: '25', mode: 'lowApproach' })).toBe('cleared low approach runway 25');
  });

  it('reads traffic information in its parts', () => {
    expect(cmds("DEABC traffic 2 o'clock, 3 miles, opposite direction, Airbus A320 on final runway 25, 2000 feet")).toEqual([
      { type: 'trafficInfo', clock: 2, miles: 3, direction: 'opposite direction', traffic: 'airbus', typeText: 'Airbus A320', where: 'on final runway 25', altitudeFt: 2000 },
    ]);
    expect(cmds('DEABC traffic, two o clock, one mile, Cessna 172 on downwind, report traffic in sight')).toEqual([
      { type: 'trafficInfo', clock: 2, miles: 1, traffic: 'cessna', typeText: 'Cessna 172', where: 'on downwind', reportInSight: true },
    ]);
    expect(cmds('DEABC traffic A320 departing runway 25')).toEqual([{ type: 'trafficInfo', traffic: 'a320', typeText: 'A320', where: 'departing runway 25' }]);
    expect(cmds('N353HH traffic 10 oclock 2 miles southbound Boeing 737 two thousand five hundred', FAA)).toEqual([
      { type: 'trafficInfo', clock: 10, miles: 2, direction: 'southbound', traffic: 'boeing', typeText: 'Boeing 737', altitudeFt: 2500 },
    ]);
    expect(cmds("N353HH traffic 10 o'clock, 2 miles, southbound, Boeing 737, 8500", FAA)).toEqual([
      { type: 'trafficInfo', clock: 10, miles: 2, direction: 'southbound', traffic: 'boeing', typeText: 'Boeing 737', altitudeFt: 8500 },
    ]);
    expect(cmds('DEABC traffic Boeing 737 800 on final')).toEqual([{ type: 'trafficInfo', traffic: 'boeing', typeText: 'Boeing 737 800', where: 'on final' }]);
    // ... followed by other instructions.
    expect(cmds('DEABC traffic Cessna on base, number 2, follow the Cessna on base')).toEqual([
      { type: 'trafficInfo', traffic: 'cessna', typeText: 'Cessna', where: 'on base' },
      { type: 'sequence', number: 2 },
      { type: 'follow', callsign: '', traffic: 'cessna', where: 'on base' },
    ]);
    expect(cmds('DEABC traffic Cessna at sierra 2500 feet, extend downwind')).toEqual([{ type: 'trafficInfo', traffic: 'cessna', typeText: 'Cessna', where: 'at S', altitudeFt: 2500 }, { type: 'extendDownwind' }]);
    const info = { type: 'trafficInfo' as const, clock: 11, miles: 2, direction: 'crossing left to right', traffic: 'cessna', typeText: 'Cessna 172', where: 'climbing', altitudeFt: 2500 };
    expect(cmds(`DEABC ${formatCommand(info)}`)).toEqual([info]);
  });

  it('reads the wake turbulence caution', () => {
    expect(cmds('DEABC caution wake turbulence')).toEqual([{ type: 'wakeCaution' }]);
    expect(cmds('DEABC caution wake turbulence, departing A330, runway 25 cleared to land')).toEqual([
      { type: 'wakeCaution', what: 'departing A330' },
      { type: 'land', runway: '25' },
    ]);
    expect(cmds('DEABC caution wake turbulence from the landing Boeing 737')).toEqual([{ type: 'wakeCaution', what: 'landing Boeing 737' }]);
    expect(formatCommand({ type: 'wakeCaution', what: 'departing A330' })).toBe('caution wake turbulence, departing A330');
  });
});

describe('VFR zone crossings and special VFR', () => {
  it('reads the crossing clearance: from - to, a list of points, overhead, the altitude limit', () => {
    expect(cmds('DEABC cleared to cross control zone from sierra to whiskey, overhead, not above 2000 feet')).toEqual([{ type: 'vfrCross', from: 'S', to: 'W', notAboveFt: 2000 }]);
    expect(cmds('DEABC cross control zone via echo and whiskey')).toEqual([{ type: 'vfrCross', from: 'E', to: 'W' }]);
    // Sylt: HOTEL - WHISKEY (the inner point) - LIMA: the first point and the last.
    expect(cmds('DEABC cleared to cross control zone via echo whiskey and lima')).toEqual([{ type: 'vfrCross', from: 'E', to: 'L' }]);
    expect(cmds('DEABC cleared to cross the control zone from sierra via overhead the aerodrome to whiskey, report overhead')).toEqual([
      { type: 'vfrCross', from: 'S', to: 'W' },
      { type: 'vfrReport', what: 'overhead' },
    ]);
    expect(cmds('N353HH transition approved', FAA)).toEqual([{ type: 'vfrCross', transition: true }]);
    expect(cmds('N353HH class delta transition approved', FAA)).toEqual([{ type: 'vfrCross', transition: true }]);
    expect(cmds('N353HH transition approved, at or below 8500', FAA)).toEqual([{ type: 'vfrCross', transition: true, notAboveFt: 8500 }]);
  });

  it('keeps "cross runway" for taxiing aircraft', () => {
    expect(cmds('DEXYZ cross runway 25')).toEqual([{ type: 'cross', runway: '25' }]);
  });

  it('reads special VFR: alone, with an entry, crossing, exit or pattern entry, before a take-off clearance', () => {
    expect(cmds('DEABC special VFR approved')).toEqual([{ type: 'specialVfr' }]);
    expect(cmds('DEABC cleared special VFR')).toEqual([{ type: 'specialVfr' }]);
    expect(cmds('DEABC enter control zone via sierra, special VFR')).toEqual([{ type: 'vfrEnter', point: 'S', svfr: true }]);
    expect(cmds('DEABC cleared to cross control zone from sierra to whiskey, overhead, special VFR')).toEqual([{ type: 'vfrCross', from: 'S', to: 'W', svfr: true }]);
    expect(cmds('DEABC leave control zone via whiskey, special VFR')).toEqual([{ type: 'vfrLeave', point: 'W', svfr: true }]);
    expect(cmds('N353HH class delta transition approved, maintain special VFR conditions', FAA)).toEqual([{ type: 'vfrCross', transition: true, svfr: true }]);
    // The special VFR clearance first: the take-off clearance needs it.
    expect(cmds('DEABC runway 25 cleared for take-off, special VFR')).toEqual([{ type: 'specialVfr' }, { type: 'takeoff', runway: '25' }]);
    expect(cmds('DEABC special VFR approved, runway 25 cleared for take-off')).toEqual([{ type: 'specialVfr' }, { type: 'takeoff', runway: '25' }]);
    expect(cmds('N353HH enter left downwind runway 19, maintain special VFR conditions', FAA)).toEqual([{ type: 'specialVfr' }, { type: 'vfrJoin', leg: 'downwind', side: 'left', runway: '19' }]);
  });

  it('formats the crossing and special VFR as they are said', () => {
    const say = (text: string, ctx = ICAO) => cmds(text, ctx).map(formatCommand).join(', ');
    expect(say('DEABC cleared to cross control zone from sierra to whiskey, overhead, not above 2000 feet')).toBe('cleared to cross control zone from SIERRA to WHISKEY, overhead, not above 2000 feet');
    expect(say('DEABC report overhead')).toBe('report overhead');
    expect(say('DEABC enter control zone via sierra, special VFR')).toBe('enter control zone via SIERRA, special VFR');
    expect(say('DEABC runway 25 cleared for take-off, special VFR')).toBe('special VFR approved, runway 25, cleared for take-off');
    expect(say('N353HH transition approved, maintain special VFR conditions', FAA)).toBe('transition approved, maintain special VFR conditions');
  });
});
