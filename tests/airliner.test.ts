import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { parseTransmission } from '../src/core/phraseology/parser';
import { formatCommand } from '../src/core/phraseology/format';
import { Simulation } from '../src/core/simulation';
import { isAviationNight, isDaylight, sunElevationDeg } from '../src/core/daylight';
import { hhmm, suggestedSid } from '../src/core/delivery';
import { EDDS } from '../src/data/airports/edds';
import { EGKK } from '../src/data/airports/egkk';
import { KSAN } from '../src/data/airports/ksan';

/** Everyday airliner procedures: readiness, silent and conditional hand-offs, "follow", exits, go-arounds, turn-arounds. */

function runUntil(sim: Simulation, cond: () => boolean, max = 900): boolean {
  for (let t = 0; t < max && !cond(); t++) sim.tick(1);
  return cond();
}
function run(sim: Simulation, s: number): void {
  for (let t = 0; t < s; t++) sim.tick(1);
}
function last(sim: Simulation, cs: string): string {
  return sim.messages.filter((m) => m.kind === 'pilot' && m.from === cs).at(-1)?.text ?? '';
}
function said(sim: Simulation, cs: string, re: RegExp): boolean {
  return sim.messages.some((m) => m.kind === 'pilot' && m.from === cs && re.test(m.text));
}
function towerSim(seed = 42) {
  const sim = new Simulation({ airport: EDDS, position: 'TWR', runway: '25', density: 'medium', seed, events: false, generateTraffic: false });
  return sim;
}
/** A departure at the holding point on Tower, ready (or not) as given. */
function atHoldingPoint(sim: Simulation, callsign = 'DLH5AB', prep: Aircraft['departurePrep'] = { until: 0, reason: '' }): Aircraft {
  const ac = sim.traffic.spawnDeparture(0, { stand: '14', callsign, type: 'A320' }) as Aircraft;
  ac.departurePrep = prep;
  expect(runUntil(sim, () => ac.phase === 'holding' && ac.frequency === 'TWR', 1500)).toBe(true);
  return ac;
}
const ctx = (cs: string[]) => ({ callsigns: cs, taxiways: new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'W', 'N', 'S', 'L']) });

describe('everyday phraseology: parser and wording', () => {
  const c = ctx(['DLH5AB', 'EWG7TK']);
  const p = (t: string) => parseTransmission(`DLH5AB ${t}`, c);
  const cases: [string, object[], string?][] = [
    ['monitor tower 118.805', [{ type: 'handoff', station: 'TWR', frequency: '118.805', mode: 'monitor' }]],
    ['standby for tower 118.805', [{ type: 'handoff', station: 'TWR', frequency: '118.805', mode: 'standbyFor' }]],
    ['when vacated contact ground 118.605', [{ type: 'handoff', station: 'GND', frequency: '118.605', when: 'vacated' }]],
    ['when airborne contact radar 119.200', [{ type: 'handoff', station: 'APP', frequency: '119.200', when: 'airborne' }]],
    ['after departure contact radar 119.200', [{ type: 'handoff', station: 'APP', frequency: '119.200', when: 'airborne' }]],
    ['when ready contact tower 118.805', [{ type: 'handoff', station: 'TWR', frequency: '118.805', when: 'ready' }]],
    ['report when ready for departure', [{ type: 'reportReady' }]],
    ['report ready', [{ type: 'reportReady' }]],
    ['are you ready for immediate departure', [{ type: 'askReady', immediate: true }]],
    ['confirm ready for departure', [{ type: 'askReady' }]],
    ['line up and wait runway 25, be ready for immediate departure', [{ type: 'lineUp', runway: '25', beReady: true }]],
    ['take off immediately or vacate runway', [{ type: 'takeoff', immediate: true, otherwise: 'vacate' }]],
    ['take off immediately or hold short of runway', [{ type: 'takeoff', immediate: true, otherwise: 'holdShort' }]],
    ['runway 25 cleared for take-off, report airborne', [{ type: 'takeoff', runway: '25', reportAirborne: true }]],
    ['continue approach, prepare for possible go around', [{ type: 'continueApproach', goAround: true }]],
    ['expedite vacating', [{ type: 'expedite', what: 'vacating' }]],
    ['expedite crossing', [{ type: 'expedite', what: 'crossing' }]],
    ['take first left', [{ type: 'vacate', exit: '', side: 'left', nth: 1 }]],
    // The American forms.
    ['exit next left', [{ type: 'vacate', exit: '', side: 'left', nth: 1 }], 'take first left'],
    ['turn right next taxiway', [{ type: 'vacate', exit: '', side: 'right', nth: 1 }], 'take first right'],
    ['exit runway at E', [{ type: 'vacate', exit: 'E' }], 'vacate via E'],
    ['clear the runway without delay', [{ type: 'expedite', what: 'vacating' }], 'expedite vacating'],
    ['cross runway 25 without delay', [{ type: 'expedite', what: 'crossing' }, { type: 'cross', runway: '25' }], 'expedite crossing, cross runway 25'],
    // A start-up time is not an approval.
    ['start-up at 1435', [{ type: 'startup', at: '1435' }]],
    ['expect start-up at 1435', [{ type: 'expect', what: 'start-up', minutes: 0, at: '1435' }]],
    ['expect engine start at 1435 due weather', [{ type: 'expect', what: 'start-up', minutes: 0, at: '1435', reason: 'weather' }], 'expect start-up at 1435 due weather'],
    ['start-up at own discretion', [{ type: 'startup' }], 'start-up approved'],
    ['expect 10 minutes delay due traffic', [{ type: 'expect', what: 'delay', minutes: 10, reason: 'traffic' }]],
    ['caution jet blast', [{ type: 'caution', what: 'jet blast' }]],
    ['taxi to stand 14 via N, caution work in progress on taxiway N', [{ type: 'taxi', destination: { kind: 'stand', stand: '14' }, via: ['N'], holdShort: [], cross: [] }, { type: 'caution', what: 'work in progress on taxiway N' }]],
    // Corrections of a wrong read-back.
    ['negative, 118.805', [{ type: 'handoff', frequency: '118.805' }], 'contact 118.805'],
    ['negative, climb via SID to altitude 5000 feet', [{ type: 'level', altitude: { feet: 5000 }, verb: 'climb' }], 'climb 5000 feet'],
    ['confirm holding short of runway 25', [{ type: 'readBackHoldShort' }], 'read back hold short instructions'],
    ['take second right', [{ type: 'vacate', exit: '', side: 'right', nth: 2 }]],
    ['taxi slower', [{ type: 'taxiSlower' }]],
    ['slow down', [{ type: 'taxiSlower' }]],
    ['resume normal taxi speed', [{ type: 'taxiSlower', resume: true }]],
    ['report vacated', [{ type: 'reportVacated' }]],
    ['report runway vacated', [{ type: 'reportVacated' }]],
    ['wind 250 degrees 18 knots gusting 28', [{ type: 'wind', dir: 250, kt: 18, gustKt: 28 }]],
    ['wind calm', [{ type: 'wind', calm: true }]],
  ];
  it.each(cases)('%s', (text, commands) => {
    const r = p(text);
    expect(r.unparsed).toEqual([]);
    expect(r.commands).toEqual(commands);
    // What is shown for it is understood the same way again.
    const again = parseTransmission(`DLH5AB ${r.commands.map(formatCommand).join(', ')}`, c);
    expect(again.commands).toEqual(commands);
  });

  it('"heavy" and "super" after the callsign belong to it', () => {
    expect(parseTransmission('DLH5AB heavy, line up and wait runway 25', c)).toMatchObject({ callsign: 'DLH5AB', commands: [{ type: 'lineUp', runway: '25' }], unparsed: [] });
    expect(parseTransmission('Lufthansa 5AB super, runway 25, cleared to land', c)).toMatchObject({ callsign: 'DLH5AB', commands: [{ type: 'land', runway: '25' }], unparsed: [] });
  });
});

describe('start-up times and delays', () => {
  function delivery() {
    const sim = new Simulation({ airport: EDDS, position: 'DEL', positions: ['DEL'], runway: '25', density: 'medium', seed: 42, events: false, generateTraffic: false });
    sim.systems.dcl = false;
    sim.systems.acdm = false;
    sim.readbackErrors = 'off';
    const ac = sim.traffic.spawnDeparture(60, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    ac.ctot = undefined;
    expect(runUntil(sim, () => ac.request === 'clearance', 60)).toBe(true);
    sim.transmit(`DLH5AB cleared to ${ac.flightPlan.destination} via ${suggestedSid(sim, ac)} departure, climb 5000 feet, squawk 2312`);
    expect(runUntil(sim, () => ac.request === 'startup', 1500)).toBe(true);
    return { sim, ac };
  }

  it('"expect start-up at ..." is no approval: the crew waits and calls again at that time', () => {
    const { sim, ac } = delivery();
    const at = sim.time + 600;
    sim.transmit(`DLH5AB expect start-up at ${hhmm(sim, at)}`);
    run(sim, 10);
    expect(last(sim, 'DLH5AB')).toMatch(new RegExp(`^Expect start-up at ${hhmm(sim, at)}\\b`));
    expect(ac.startupApproved).toBeFalsy();
    const calls = () => sim.messages.filter((m) => m.from === 'DLH5AB' && /ready for start-up/.test(m.text)).length;
    const before = calls();
    run(sim, 420);
    expect(calls()).toBe(before);
    expect(runUntil(sim, () => calls() > before, 300)).toBe(true);
  });

  it('"start-up at ..." is an approval for that time: the crew asks for the Ground frequency then', () => {
    const { sim, ac } = delivery();
    const at = sim.time + 600;
    sim.transmit(`DLH5AB start-up at ${hhmm(sim, at)}`);
    run(sim, 10);
    expect(ac.startupApproved).toBe(true);
    run(sim, 400);
    expect(ac.request).not.toBe('frequency');
    expect(runUntil(sim, () => ac.request === 'frequency', 300)).toBe(true);
  });
});

describe('ready for departure', () => {
  it('a crew that is not ready says so, refuses the line-up and calls again when it is ready', () => {
    const sim = towerSim();
    const ac = sim.traffic.spawnDeparture(0, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    // Not before the taxi: on the way out the crew sees that it needs two more minutes at the holding point.
    expect(runUntil(sim, () => ac.phase === 'taxi' && ac.frequency === 'TWR', 1500)).toBe(true);
    ac.departurePrep = { until: sim.time + 240, reason: 'cabin not ready yet' };
    expect(runUntil(sim, () => said(sim, 'DLH5AB', /cabin not ready yet, we need \w+ more minutes?/), 120)).toBe(true);
    expect(ac.request).toBeNull();
    sim.transmit('DLH5AB line up and wait runway 25');
    run(sim, 12);
    expect(last(sim, 'DLH5AB')).toMatch(/^Negative, we are not ready yet, cabin not ready yet, \w+ more minutes?, Lufthansa 5AB$/);
    expect(ac.lineUpCleared).toBeFalsy();
    sim.transmit('DLH5AB report when ready for departure');
    run(sim, 10);
    expect(last(sim, 'DLH5AB')).toBe('Wilco, Lufthansa 5AB');
    expect(runUntil(sim, () => ac.request === 'departure', 400)).toBe(true);
    expect(last(sim, 'DLH5AB')).toMatch(/^Stuttgart Tower, Lufthansa 5AB, holding point \w+, now ready for departure$/);
    sim.transmit('DLH5AB runway 25 cleared for take-off');
    expect(runUntil(sim, () => ac.phase === 'climb', 180)).toBe(true);
  });

  it('answers "are you ready for immediate departure?" and rolls without delay after "be ready"', () => {
    const sim = towerSim();
    const ac = atHoldingPoint(sim);
    sim.transmit('DLH5AB are you ready for immediate departure?');
    run(sim, 10);
    expect(last(sim, 'DLH5AB')).toBe('Affirm, ready for immediate departure, Lufthansa 5AB');
    sim.transmit('DLH5AB line up and wait runway 25, be ready for immediate departure');
    run(sim, 10);
    expect(last(sim, 'DLH5AB')).toBe('Line up and wait runway 25, ready for immediate departure, Lufthansa 5AB');
    expect(runUntil(sim, () => ac.phase === 'lineup' && !!ac.stoppedAt, 180)).toBe(true);
    sim.transmit('DLH5AB runway 25 cleared for take-off, report airborne');
    expect(runUntil(sim, () => ac.phase === 'takeoff', 8)).toBe(true);
    expect(runUntil(sim, () => said(sim, 'DLH5AB', /airborne, passing \d+ feet$/), 90)).toBe(true);
  });

  it('"take off immediately or hold short": holds short with traffic on short final, else rolls', () => {
    const sim = towerSim();
    const ac = atHoldingPoint(sim);
    const arr = sim.traffic.spawnArrival(2.2, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
    sim.transmit('EWG7TK runway 25 cleared to land');
    run(sim, 6);
    sim.transmit('DLH5AB take off immediately or hold short of runway');
    run(sim, 8);
    expect(last(sim, 'DLH5AB')).toMatch(/^Holding short/);
    expect(ac.lineUpCleared).toBeFalsy();
    expect(runUntil(sim, () => arr.phase === 'taxi', 300)).toBe(true);
    sim.transmit('DLH5AB take off immediately or hold short of runway');
    run(sim, 8);
    expect(last(sim, 'DLH5AB')).toBe('Taking off runway 25, Lufthansa 5AB');
    expect(runUntil(sim, () => ac.phase === 'climb', 180)).toBe(true);
  });
});

describe('hand-offs', () => {
  it('monitor: the crew changes without a call and waits; it speaks up after a few minutes', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', positions: ['TWR'], runway: '25', density: 'medium', seed: 5, events: false, generateTraffic: false });
    const ac = sim.traffic.spawnDeparture(0, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    ac.departurePrep = { until: 0, reason: '' };
    ac.ctot = undefined; // (a crew waiting for its slot does not speak up)
    expect(runUntil(sim, () => ac.request === 'pushback' || ac.request === 'startup', 120)).toBe(true);
    sim.transmit('DLH5AB push and start approved');
    expect(runUntil(sim, () => ac.request === 'taxi', 600)).toBe(true);
    sim.transmit('DLH5AB taxi to runway 25');
    expect(runUntil(sim, () => ac.phase === 'holding', 900)).toBe(true);
    sim.transmit('DLH5AB monitor tower 118.805');
    expect(runUntil(sim, () => ac.frequency === 'TWR', 20)).toBe(true);
    expect(last(sim, 'DLH5AB')).toBe('Monitoring Tower 118.805, Lufthansa 5AB');
    const n = sim.messages.filter((m) => m.from === 'DLH5AB').length;
    run(sim, 120);
    expect(sim.messages.filter((m) => m.from === 'DLH5AB').length).toBe(n);
    expect(ac.monitoring).toBeDefined();
    expect(runUntil(sim, () => ac.request === 'departure', 240)).toBe(true);
    expect(sim.stats.departuresHandedOff).toBe(1);
  });

  it('when vacated: the arrival goes to Ground by itself, without a call to Tower', () => {
    const sim = towerSim();
    const ac = sim.traffic.spawnArrival(5, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'landing', 30)).toBe(true);
    sim.transmit('EWG7TK runway 25 cleared to land, when vacated contact ground 118.605');
    run(sim, 14);
    expect(last(sim, 'EWG7TK')).toBe('Cleared to land runway 25, when vacated contact Ground 118.605, Eurowings 7TK');
    expect(ac.frequency).toBe('TWR');
    expect(runUntil(sim, () => ac.frequency === 'GND', 500)).toBe(true);
    expect(ac.phase).toBe('taxi');
    expect(sim.stats.arrivalsToGround).toBe(1);
    expect(said(sim, 'EWG7TK', /runway 25 vacated/)).toBe(false);
    expect(runUntil(sim, () => ac.phase === 'arrived', 900)).toBe(true);
  });

  it('when airborne: the departure calls Radar by itself', () => {
    const sim = towerSim();
    const ac = atHoldingPoint(sim);
    sim.transmit('DLH5AB when airborne contact radar 119.200, runway 25 cleared for take-off');
    expect(runUntil(sim, () => ac.phase === 'climb', 180)).toBe(true);
    expect(runUntil(sim, () => ac.frequency === 'APP', 90)).toBe(true);
    expect(sim.stats.departuresToRadar).toBe(1);
    expect(said(sim, 'DLH5AB', /request frequency change/)).toBe(false);
  });

  it('Ground run by the simulator hands further departures over silently while others wait', () => {
    const sim = towerSim();
    const a = atHoldingPoint(sim, 'DLH5AB');
    const more = ['EWG7TK', 'KLM12A', 'AFR456'].map((cs, i) => {
      const ac = sim.traffic.spawnDeparture(i * 60, { stand: ['16', '18', '11'][i], callsign: cs, type: 'A320' }) as Aircraft;
      ac.departurePrep = { until: 0, reason: '' };
      return ac;
    });
    expect(runUntil(sim, () => more.every((x) => x.frequency === 'TWR'), 1800)).toBe(true);
    expect(a.monitoring).toBeUndefined();
    expect(more.filter((x) => x.monitoring).length).toBeGreaterThanOrEqual(1);
    const silent = more.filter((x) => x.monitoring)[0];
    // Called, it answers like any other.
    expect(runUntil(sim, () => silent.phase === 'holding' || silent.phase === 'taxi', 300)).toBe(true);
    sim.transmit(`${silent.callsign} are you ready for departure?`);
    run(sim, 12);
    expect(last(sim, silent.callsign)).toMatch(/^Affirm, ready/);
    expect(silent.monitoring).toBeUndefined();
  });
});

describe('on the runway', () => {
  it('"take first left / right" and "expedite vacating" change the exit', () => {
    const exitOf = (say?: string) => {
      const sim = towerSim(7);
      const ac = sim.traffic.spawnArrival(4, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
      expect(runUntil(sim, () => ac.request === 'landing', 30)).toBe(true);
      sim.transmit('EWG7TK runway 25 cleared to land');
      run(sim, 12);
      if (say) sim.transmit(`EWG7TK ${say}`);
      expect(runUntil(sim, () => ac.phase === 'landing', 300)).toBe(true);
      const touchdown = sim.time;
      expect(runUntil(sim, () => ac.phase === 'taxi', 200)).toBe(true);
      return { time: sim.time - touchdown, side: sim.airport.runwayCoordinates(sim.airport.runwayEnd('25')!, ac.pos).lateral > 0 ? 'left' : 'right' };
    };
    const normal = exitOf();
    const left = exitOf('take first left');
    const right = exitOf('take first right');
    expect(left.side).toBe('left');
    expect(right.side).toBe('right');
    expect(exitOf('expedite vacating').time).toBeLessThanOrEqual(normal.time);
  });

  it('asks for the wind on final in gusts and is content with the answer', () => {
    let asked = 0;
    for (let seed = 1; seed <= 12 && !asked; seed++) {
      const sim = towerSim(seed);
      const ac = sim.traffic.spawnArrival(5, { callsign: `EWG${seed}TK`, type: 'A320' }) as Aircraft;
      expect(runUntil(sim, () => ac.request === 'landing', 30)).toBe(true);
      sim.transmit(`EWG${seed}TK runway 25 cleared to land`);
      sim.observedWind = { direction: 250, speedKt: 18, gustKt: 32 };
      if (!runUntil(sim, () => ac.request === 'wind', 110)) continue;
      asked++;
      expect(last(sim, ac.callsign)).toMatch(/, wind check$/);
      sim.transmit(`${ac.callsign} wind 250 degrees 18 knots gusting 32`);
      run(sim, 8);
      expect(ac.request).toBeNull();
      expect(last(sim, ac.callsign)).toMatch(/^Roger, thank you, /);
    }
    expect(asked).toBe(1);
  });

  it('United Kingdom: "land after" by day only, no go-around although the runway is still occupied', () => {
    const day = new Date('2026-06-10T11:00:00Z');
    const sim = new Simulation({ airport: EGKK, position: 'TWR', runway: '26L', density: 'light', seed: 3, events: false, generateTraffic: false, startTime: day });
    expect(isDaylight(sim)).toBe(true);
    const a = sim.traffic.spawnArrival(3, { callsign: 'EZY12AB', type: 'A320', runway: '26L' }) as Aircraft;
    const b = sim.traffic.spawnArrival(5.6, { callsign: 'BAW456', type: 'A320', runway: '26L' }) as Aircraft;
    expect(runUntil(sim, () => a.request === 'landing', 30)).toBe(true);
    sim.transmit('EZY12AB runway 26L cleared to land');
    expect(runUntil(sim, () => a.phase === 'landing', 200)).toBe(true);
    sim.transmit('BAW456 runway 26L land after the A320');
    run(sim, 10);
    expect(last(sim, 'BAW456')).toBe('Land after the A320, Speedbird 456');
    expect(b.landingCleared).toBe(true);
    // Not by night.
    const night = new Simulation({ airport: EGKK, position: 'TWR', runway: '26L', density: 'light', seed: 3, events: false, generateTraffic: false, startTime: new Date('2026-06-10T00:30:00Z') });
    expect(isAviationNight(night)).toBe(true);
    const c = night.traffic.spawnArrival(3, { callsign: 'EZY12AB', type: 'A320', runway: '26L' }) as Aircraft;
    const d = night.traffic.spawnArrival(6, { callsign: 'BAW456', type: 'A320', runway: '26L' }) as Aircraft;
    expect(runUntil(night, () => c.request === 'landing' && d.request === 'landing', 60)).toBe(true);
    run(night, 8);
    night.transmit('BAW456 runway 26L land after the A320');
    run(night, 10);
    expect(last(night, 'BAW456')).toMatch(/^Unable, not by night/);
  });
});

describe('follow and taxi speed', () => {
  /** Two departures ready to taxi: DLH5AB on stand 14 (further back on the lane), EWG7TK on stand 18. */
  function twoReady() {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 5, events: false, generateTraffic: false });
    const a = sim.traffic.spawnDeparture(0, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    const b = sim.traffic.spawnDeparture(30, { stand: '18', callsign: 'EWG7TK', type: 'A319' }) as Aircraft;
    for (const ac of [a, b]) {
      expect(runUntil(sim, () => ac.request === 'pushback' || ac.request === 'startup', 300)).toBe(true);
      sim.transmit(`${ac.callsign} push and start approved`);
      run(sim, 12);
    }
    expect(runUntil(sim, () => a.request === 'taxi' && b.request === 'taxi', 900)).toBe(true);
    return { sim, a, b };
  }

  it('"follow the A319": a departure takes the way of the traffic ahead to the runway', () => {
    const { sim, a, b } = twoReady();
    sim.transmit('EWG7TK taxi to runway 25');
    run(sim, 15);
    sim.transmit('DLH5AB follow the A319');
    run(sim, 12);
    expect(last(sim, 'DLH5AB')).toBe('Follow the A319, Lufthansa 5AB');
    expect(a.routeDestination).toEqual(b.routeDestination);
    expect(a.following).toBe('EWG7TK');
    expect(runUntil(sim, () => b.phase === 'holding', 900)).toBe(true);
    // It ends up behind it at the same holding point.
    expect(a.runway).toBe(b.runway);
    expect(runUntil(sim, () => a.phase === 'taxi' && a.speed < 0.2 && a.blockedBy === 'EWG7TK', 600)).toBe(true);
  });

  it('"follow" traffic that is behind and cannot pass: the crew says so', () => {
    const { sim, b } = twoReady();
    sim.transmit('DLH5AB taxi to runway 25');
    run(sim, 12);
    sim.transmit('EWG7TK follow the A320');
    run(sim, 12);
    expect(last(sim, 'EWG7TK')).toBe('Negative, the A320 is behind us and cannot pass, request taxi, Eurowings 7TK');
    expect(b.route).toBeNull();
  });

  it('"taxi slower" and "resume normal taxi speed"', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 5, events: false, generateTraffic: false });
    const a = sim.traffic.spawnDeparture(0, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    expect(runUntil(sim, () => a.request === 'pushback' || a.request === 'startup', 300)).toBe(true);
    sim.transmit('DLH5AB push and start approved');
    expect(runUntil(sim, () => a.request === 'taxi', 900)).toBe(true);
    sim.transmit('DLH5AB taxi to runway 25');
    const top = (s: number) => {
      let v = 0;
      for (let t = 0; t < s; t++) {
        sim.tick(1);
        v = Math.max(v, a.speed);
      }
      return v;
    };
    const normal = top(90);
    sim.transmit('DLH5AB taxi slower');
    run(sim, 20);
    expect(top(30)).toBeLessThan(normal * 0.75);
    expect(last(sim, 'DLH5AB')).toBe('Slowing down, Lufthansa 5AB');
  });
});

describe('go-arounds', () => {
  it('an arrival that went around comes back for another approach', () => {
    const sim = new Simulation({ airport: EDDS, position: 'TWR', runway: '25', density: 'light', seed: 11, events: false, generateTraffic: true, scenario: { mix: 'departures', heavyLevel: 0, events: [] } });
    const ac = sim.traffic.spawnArrival(5, { callsign: 'EWG7TK', type: 'A320', origin: 'EDDH' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'landing', 30)).toBe(true);
    sim.transmit('EWG7TK go around, I say again, go around');
    run(sim, 30);
    sim.transmit('EWG7TK contact radar 119.200');
    expect(sim.traffic.returningCallsigns).toEqual(['EWG7TK']);
    expect(runUntil(sim, () => !sim.find('EWG7TK'), 600)).toBe(true);
    expect(runUntil(sim, () => !!sim.find('EWG7TK'), 900)).toBe(true);
    const again = sim.find('EWG7TK')!;
    expect(again.phase).toBe('approach');
    expect(again.goneAround).toBe(true);
    expect(again.type.icao).toBe('A320');
    expect(again.flightPlan.departure).toBe('EDDH');
    expect(sim.traffic.returningCallsigns).not.toContain('EWG7TK');
  });

  it('a prepared crew ("prepare for possible go-around") counts like an instructed go-around', () => {
    const sim = towerSim();
    const ac = sim.traffic.spawnArrival(4, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'landing', 30)).toBe(true);
    sim.transmit('EWG7TK continue approach, prepare for possible go around');
    run(sim, 10);
    expect(last(sim, 'EWG7TK')).toBe('Continue approach, prepared for go-around, Eurowings 7TK');
    expect(runUntil(sim, () => ac.phase === 'goAround', 400)).toBe(true);
    expect(sim.stats.goArounds).toBe(0);
    expect(sim.stats.goAroundsInstructed).toBe(1);
  });

  it('scenario event: the crew goes around on its own decision, without a penalty', () => {
    const sim = towerSim();
    sim.forceCrewGoAround = true;
    const ac = sim.traffic.spawnArrival(4, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'landing', 30)).toBe(true);
    sim.transmit('EWG7TK runway 25 cleared to land');
    expect(runUntil(sim, () => ac.phase === 'goAround', 400)).toBe(true);
    expect(runUntil(sim, () => said(sim, 'EWG7TK', /^Eurowings 7TK, going around, /), 20)).toBe(true);
    expect(sim.stats).toMatchObject({ crewGoArounds: 1, goArounds: 0, goAroundsInstructed: 0 });
  });
});

describe('turn-arounds', () => {
  it('a parked arrival leaves again on the same stand with its next flight number', () => {
    const sim = new Simulation({ airport: EDDS, position: 'DEL', runway: '25', density: 'light', seed: 22, events: false, generateTraffic: true });
    const ac = sim.traffic.spawnArrival(11, { callsign: 'DLH5AB', type: 'A320', origin: 'EDDF' }) as Aircraft;
    expect(runUntil(sim, () => ac.phase === 'arrived', 1500)).toBe(true);
    const stand = ac.stand;
    const parkedAt = sim.time;
    // Towed away now and then: this one stays.
    ac.turnaround = { parkedAt, readyAt: parkedAt + 40 * 60 };
    const next = () => sim.aircraft.find((a) => a.inbound?.callsign === 'DLH5AB');
    expect(runUntil(sim, () => !!next(), 5400)).toBe(true);
    const dep = next()!;
    expect(sim.find('DLH5AB')).toBeUndefined();
    expect(dep.category).toBe('departure');
    expect(dep.callsign).toMatch(/^DLH\d/);
    expect(dep.type.icao).toBe('A320');
    expect(dep.stand).toBe(stand);
    // Not before its ground time is over.
    expect(dep.readyAt).toBeGreaterThanOrEqual(parkedAt + 40 * 60 - 1);
  });
});

describe('wake turbulence words', () => {
  it('heavy: with the first call to each station; in the United States always', () => {
    const sim = new Simulation({ airport: EDDS, position: 'TWR', runway: '25', density: 'light', seed: 5, events: false, generateTraffic: false });
    const ac = sim.traffic.spawnArrival(6, { callsign: 'THY1734', type: 'A332' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'landing', 30)).toBe(true);
    expect(last(sim, 'THY1734')).toBe('Stuttgart Tower, Turkish 1734 heavy, ILS approach runway 25');
    sim.transmit('THY1734 heavy, runway 25 cleared to land');
    run(sim, 10);
    expect(last(sim, 'THY1734')).toBe('Cleared to land runway 25, Turkish 1734');
    const us = new Simulation({ airport: KSAN, position: 'TWR', runway: '27', density: 'light', seed: 5, events: false, generateTraffic: false });
    const j = us.traffic.spawnArrival(6, { callsign: 'JAL66', type: 'B788' }) as Aircraft;
    expect(runUntil(us, () => j.request === 'landing', 30)).toBe(true);
    us.transmit('JAL66 runway 27 cleared to land');
    run(us, 10);
    expect(last(us, 'JAL66')).toMatch(/Japanair 66 heavy$/);
  });

  it('take-off spacing: 2 minutes behind a heavy, 3 behind a super (a heavy 2), one more from an intersection', () => {
    const sim = towerSim();
    const ac = atHoldingPoint(sim);
    const behind = (wake: 'H' | 'J', type: 'M' | 'H', intersection: boolean) => {
      const real = ac.type;
      ac.type = { ...real, wake: type };
      ac.intersectionDeparture = intersection;
      const s = sim.tower.departureSpacing(ac, { airborneAt: sim.time, wake, fix: 'X' } as never);
      ac.type = real;
      return s;
    };
    expect([behind('H', 'M', false), behind('H', 'M', true), behind('J', 'M', false), behind('J', 'M', true), behind('J', 'H', false), behind('J', 'H', true)]).toEqual([120, 180, 180, 240, 120, 180]);
  });
});

describe('daylight', () => {
  it('sun elevation: noon and midnight at Stuttgart, sunrise and sunset within a few minutes of the almanac', () => {
    const at = (iso: string) => sunElevationDeg(48.69, 9.22, Date.parse(iso));
    // Solar noon on 21 June (about 11:25 UTC): 90 - 48.69 + 23.44.
    expect(at('2026-06-21T11:25:00Z')).toBeCloseTo(64.75, 0);
    // Winter solstice, solar noon: 90 - 48.69 - 23.44.
    expect(at('2026-12-21T11:21:00Z')).toBeCloseTo(17.9, 0);
    // Stuttgart, 21 March 2026: sunrise about 05:24 UTC, sunset about 17:37 UTC.
    expect(at('2026-03-21T05:24:00Z')).toBeCloseTo(-0.8, 0);
    expect(at('2026-03-21T17:37:00Z')).toBeCloseTo(-0.8, 0);
  });
});
