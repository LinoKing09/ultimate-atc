import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { validateAirport } from '../src/core/airport/validate';
import { busiestHour, formatScenarioCode, parseScenarioCode, presetsFor, type Scenario } from '../src/core/scenario';
import { perform } from '../src/core/session';
import { Simulation, type SimConfig } from '../src/core/simulation';
import { zonedTime } from '../src/core/time';
import { AIRLINES } from '../src/data/airlines';
import { AIRPORTS } from '../src/data/airports';
import { EDDP } from '../src/data/airports/eddp';
import { EDDS } from '../src/data/airports/edds';
import { KSAN } from '../src/data/airports/ksan';

const SUMMER = new Date('2026-07-01T10:00:00Z');

/** A Ground session at `airport` starting at local time `hhmm` on a summer day. */
function session(airport: SimConfig['airport'], hhmm: string, extra: Partial<SimConfig> = {}): Simulation {
  return new Simulation({ airport, position: 'GND', density: 'medium', seed: 3, events: false, startTime: zonedTime(hhmm, airport.timeZone ?? 'UTC', SUMMER), ...extra });
}

/** Callsigns of every flight that appears in the next `seconds`. */
function newFlights(sim: Simulation, seconds: number): Aircraft[] {
  const seen = new Map<string, Aircraft>();
  for (const a of sim.aircraft) seen.set(a.callsign, a);
  const out: Aircraft[] = [];
  for (let t = 0; t < seconds; t++) {
    sim.tick(1);
    for (const a of sim.aircraft) {
      if (seen.has(a.callsign)) continue;
      seen.set(a.callsign, a);
      out.push(a);
    }
  }
  return out;
}

describe('traffic by time of day', () => {
  it('every airport has a valid daily profile', () => {
    for (const a of AIRPORTS) {
      expect(a.traffic?.daily, a.icao).toBeDefined();
      expect(validateAirport(a).filter((p) => p.includes('daily')), a.icao).toEqual([]);
    }
  }, 120000);

  it('is off by default: the traffic of a seed does not change', () => {
    const plain = newFlights(session(EDDS, '1000'), 1800).map((a) => a.callsign);
    const off = newFlights(session(EDDS, '1000', { dailyTraffic: false }), 1800).map((a) => a.callsign);
    expect(off).toEqual(plain);
    expect(plain.length).toBeGreaterThan(5);
  });

  it('Stuttgart at night: nothing until the morning wave at 06:00, then the departures come', () => {
    const sim = session(EDDS, '0400', { dailyTraffic: true });
    expect(sim.aircraft.length).toBe(0);
    // 04:00-06:00: no traffic at all.
    expect(newFlights(sim, 2 * 3600)).toEqual([]);
    // 06:00-07:00: the morning wave, mostly departures.
    const wave = newFlights(sim, 3600);
    const departures = wave.filter((a) => a.category === 'departure').length;
    expect(departures).toBeGreaterThan(12);
    expect(departures).toBeGreaterThan(2 * (wave.length - departures));
  });

  it('Leipzig/Halle at 02:00: the DHL outbound wave, almost only freighters', () => {
    const sim = session(EDDP, '0200', { dailyTraffic: true });
    const flights = [...sim.aircraft, ...newFlights(sim, 3600)].filter((a) => a.category !== 'tow');
    expect(flights.length).toBeGreaterThan(15);
    const cargo = new Set(AIRLINES.filter((a) => a.cargo).map((a) => a.icao));
    const freighters = flights.filter((a) => cargo.has(a.callsign.slice(0, 3)));
    expect(freighters.length).toBe(flights.length);
  });

  it('switched off in the session, the traffic comes back at once', () => {
    const sim = session(KSAN, '0300', { dailyTraffic: true });
    expect(newFlights(sim, 600)).toEqual([]);
    perform(sim, { k: 'dailyTraffic', on: false });
    expect(newFlights(sim, 1200).length).toBeGreaterThan(3);
  });

  it('the scenario code keeps the option (D); the Rush hour preset starts at the busiest hour', () => {
    const s: Scenario = { airport: 'EDDP', density: 'medium-heavy', mix: 'balanced', heavyLevel: 0, eventLevel: 0, events: [], startLocal: '0200', dailyTraffic: true, seed: 7 };
    const code = formatScenarioCode(s);
    expect(code).toBe('EDDP-AUTO-4300-X-T0200.D-7');
    expect(parseScenarioCode(code)).toMatchObject({ dailyTraffic: true, startLocal: '0200' });
    expect(busiestHour(EDDP.traffic!.daily!)).toBe('0200');
    expect(busiestHour(EDDS.traffic!.daily!)).toBe('1600');
    expect(busiestHour(KSAN.traffic!.daily!)).toBe('0800');
    const rush = presetsFor(EDDP).find((p) => p.name === 'Rush hour');
    expect(rush?.scenario).toMatchObject({ dailyTraffic: true, startLocal: '0200' });
  });
});
