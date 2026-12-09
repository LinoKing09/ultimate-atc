import { describe, expect, it } from 'vitest';
import { curfewStart, nightRulesSummary, nightShiftDescription, nightShiftStart } from '../src/core/curfewText';
import { departureAllowed, departuresOpen, landingStatus } from '../src/core/night';
import { parseScenarioCode, scenarioSetup, type Scenario } from '../src/core/scenario';
import { Simulation } from '../src/core/simulation';
import { zonedTime } from '../src/core/time';
import { EDJA } from '../src/data/airports/edja';
import { KJAC } from '../src/data/airports/kjac';
import type { AirportData } from '../src/core/airport/types';

const SUMMER = new Date('2026-07-01T12:00:00Z');

/** A session with the night rules of `code`, without generated traffic. */
function session(airport: AirportData, code: string, position: 'GND' | 'TWR' = 'GND'): Simulation {
  const sc = parseScenarioCode(code) as Scenario;
  return new Simulation({
    airport,
    position,
    density: sc.density,
    seed: sc.seed,
    runway: sc.runway,
    generateTraffic: false,
    startTime: zonedTime(sc.startLocal!, airport.timeZone!, SUMMER),
    scenario: scenarioSetup(sc),
  });
}

/** Seconds from the start until the local clock shows hh:mm (same evening, or after midnight). */
function at(sim: Simulation, hh: number, mm: number): number {
  const now = sim.localMinutes(0);
  return ((((hh * 60 + mm - now) % 1440) + 1440) % 1440) * 60;
}

describe('night rules with delayed departures (Memmingen)', () => {
  const r = EDJA.nightRestrictions!;

  it('has the operating hours of the airport', () => {
    expect(r.departures).toEqual({ from: 22 * 60, until: 6 * 60 });
    expect(curfewStart(r)).toBe(23 * 60);
    expect(nightRulesSummary(r)).toBe('no departures 2200-0600 (delayed flights until 2300), no landings 2300-0600 local (delayed flights until 2330)');
    expect(nightShiftStart(r)).toBe('2115');
    expect(nightShiftDescription(r)).toBe('The evening wave before the curfew: departures must be airborne by 2200 local (delayed ones by 2300), landings end at 2300 (delayed ones until 2330).');
  });

  it('plans no departure after 2200, lets delayed ones go until 2300 and closes at 2300', () => {
    const sim = session(EDJA, 'EDJA-24-MB0-X-T2130.N-4');
    // 21:30: a departure ready now takes off about 21:50 - planned; one ready in 25 minutes would take off after 22:00.
    expect(sim.traffic.spawnDeparture(0, { callsign: 'RYR1AB', type: 'B738' })).toBeDefined();
    expect(sim.traffic.spawnDeparture(25 * 60, { callsign: 'RYR2AB', type: 'B738' })).toBeUndefined();
    // Delayed departures may still take off between 22:00 and 23:00.
    expect(departuresOpen(sim, at(sim, 22, 30))).toBe(true);
    expect(departuresOpen(sim, at(sim, 22, 59))).toBe(true);
    expect(departuresOpen(sim, at(sim, 23, 0))).toBe(false);
    expect(departuresOpen(sim, at(sim, 5, 59))).toBe(false);
    expect(departuresOpen(sim, at(sim, 6, 0))).toBe(true);
    // Landings: scheduled until 23:00, delayed ones until 23:30.
    expect(landingStatus(sim, at(sim, 22, 45))).toBe('open');
    expect(landingStatus(sim, at(sim, 23, 15))).toBe('delayed');
    expect(landingStatus(sim, at(sim, 23, 45))).toBe('closed');
  });

  it('announces the end of the scheduled departures and the curfew; a departure still on its stand at 2300 is postponed', () => {
    const sim = session(EDJA, 'EDJA-24-MB0-X-T2130.N-4');
    // Ready long after the curfew starts: not generated at all.
    expect(sim.traffic.spawnDeparture(2 * 3600, { callsign: 'RYR3AB', type: 'B738' })).toBeUndefined();
    // Ready now (take-off planned before 22:00), but nobody clears it: a delayed flight after 22:00.
    const delayed = sim.traffic.spawnDeparture(0, { callsign: 'RYR4AB', type: 'B738' })!;
    expect(delayed).toBeDefined();
    for (let t = 0; t < at(sim, 23, 1); t++) {
      sim.tick(1);
      if (sim.localMinutes() === 22 * 60 + 30) expect(departureAllowed(sim, delayed)).toBe(true);
    }
    sim.tick(10);
    const texts = sim.messages.map((m) => m.text);
    expect(texts.some((t) => /Scheduled departures end: only delayed flights \(scheduled before 2200 local\) may take off until 2300 local/.test(t))).toBe(true);
    expect(texts.some((t) => /Night curfew: no more departures until 0600 local/.test(t))).toBe(true);
    expect(delayed.missedCurfew).toBe(true);
    expect(departureAllowed(sim, delayed)).toBe(false);
  }, 60000);
});

describe('a voluntary noise curfew (Jackson Hole)', () => {
  const r = KJAC.nightRestrictions!;

  it('applies to every aircraft 2130-0700 local and says it is voluntary', () => {
    expect(r.voluntary).toBe(true);
    expect(r.jetsOnly).toBeUndefined();
    expect(nightRulesSummary(r)).toBe('voluntary curfew: no departures 2130-0700, no landings 2130-0700 local');
    expect(nightShiftStart(r)).toBe('2045');
    expect(nightShiftDescription(r)).toMatch(/^The evening wave before the voluntary noise curfew: departures must be airborne by 2130 local, landings end at 2130\.$/);
  });

  it('plans no departure into it and closes the runway at 2130', () => {
    const sim = session(KJAC, 'KJAC-19-MB0-X-T2120.N-2', 'TWR');
    sim.tick(1);
    expect(sim.messages.some((m) => /^Voluntary noise curfew \(the operators keep to it\): no departures 2130 local/.test(m.text))).toBe(true);
    const ac = sim.traffic.spawnDeparture(0, { callsign: 'SKW5520', type: 'CRJ9' });
    // 21:20 + 20 minutes taxi estimate: after 21:30 - not planned.
    expect(ac).toBeUndefined();
    for (let t = 0; t < at(sim, 21, 31); t++) sim.tick(1);
    expect(sim.messages.some((m) => /Voluntary noise curfew: no more departures until 0700 local/.test(m.text))).toBe(true);
    expect(landingStatus(sim)).toBe('closed');
  }, 30000);
});
