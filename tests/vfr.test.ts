import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { Simulation } from '../src/core/simulation';
import { zonedTime } from '../src/core/time';
import { EDDS } from '../src/data/airports/edds';
import { KJAC } from '../src/data/airports/kjac';

const SUMMER_DAY = new Date('2026-07-01T12:00:00Z');

function runUntil(sim: Simulation, cond: () => boolean, max = 900): boolean {
  for (let t = 0; t < max && !cond(); t++) sim.tick(1);
  return cond();
}
function said(sim: Simulation, cs: string): string[] {
  return sim.messages.filter((m) => m.kind === 'pilot' && m.from === cs).map((m) => m.text);
}
function lastSaid(sim: Simulation, cs: string): string {
  return said(sim, cs).at(-1) ?? '';
}
/** Runs until the crew says something matching `re` (the radio log in the failure message). */
function hears(sim: Simulation, cs: string, re: RegExp, max = 900): void {
  const ok = runUntil(sim, () => re.test(lastSaid(sim, cs)), max);
  if (!ok) throw new Error(`${cs} did not say ${re}:\n${sim.messages.map((m) => `${Math.round(m.time ?? 0)} ${m.from}: ${m.text}`).join('\n')}`);
}
/** Stuttgart with the user as Tower (Ground run by the simulator), runway 25, VFR traffic on, 10:00 local. */
function edds(): Simulation {
  return new Simulation({ airport: EDDS, position: 'TWR', runway: '25', density: 'medium', seed: 11, events: false, generateTraffic: false, vfrTraffic: true, startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });
}

describe('VFR arrival via a reporting point (user Tower, ICAO)', () => {
  it('calls outside the zone, enters via SIERRA, joins downwind, lands and parks on apron GA2', () => {
    const sim = edds();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    expect(ac).toBeDefined();
    expect(runUntil(sim, () => ac.request === 'vfrEntry', 60)).toBe(true);
    expect(lastSaid(sim, 'DEABC')).toMatch(/^Stuttgart Tower, DEABC, Cessna 172, VFR from .+, \d+ minutes? before SIERRA, \d+ feet, information [A-Z], request to enter control zone for landing$/);

    sim.transmit('DEABC enter control zone via sierra, not above 3000 feet, report sierra');
    hears(sim, 'DEABC', /enter control zone via SIERRA, not above 3000 feet/i, 30);
    expect(ac.vfr?.entryCleared).toBe(true);
    // Below the altitude limit from now on.
    hears(sim, 'DEABC', / SIERRA$|, SIERRA$/i, 900);
    expect(ac.altitudeFt).toBeLessThanOrEqual(3050);

    sim.transmit('DEABC join left downwind runway 25, report downwind');
    hears(sim, 'DEABC', /join left downwind runway 25/i, 30);
    hears(sim, 'DEABC', /downwind runway 25, for full stop landing/i, 900);

    sim.transmit('DEABC runway 25 cleared to land');
    expect(runUntil(sim, () => ac.onGround, 600)).toBe(true);
    // Vacated: to Ground (run by the simulator), which taxies it to the GA apron.
    expect(runUntil(sim, () => ac.request === 'vacated', 300)).toBe(true);
    sim.transmit('DEABC contact ground');
    expect(runUntil(sim, () => ac.phase === 'arrived', 900)).toBe(true);
    expect(ac.stand?.startsWith('GA2/')).toBe(true);
    expect(sim.stats.collisions).toBe(0);
    expect(said(sim, 'DEABC').some((t) => /say again|unable/.test(t))).toBe(false);
  });

  it('holds outside the zone while it has no entry clearance', () => {
    const sim = edds();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    runUntil(sim, () => false, 1200);
    expect(ac.vfr?.stage).toBe('inbound');
    expect(ac.vfr?.entryCleared).toBeFalsy();
    // Orbiting near the point (within about 2 NM), not inside the circuit.
    expect(Math.hypot(ac.pos.x, ac.pos.y)).toBeGreaterThan(3 * 1852);
  });
});

describe('VFR circuits (user Tower)', () => {
  it('flies circuits with a touch-and-go and lands full stop on the last one', () => {
    const sim = edds();
    const ac = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'circuits', callsign: 'DEXYZ', type: 'C172' }) as Aircraft;
    ac.vfr!.practice = false;
    ac.vfr!.circuitsLeft = 2;
    // Ground (simulator) taxies it to the runway and hands it over.
    expect(runUntil(sim, () => ac.frequency === sim.stationFor('tower') && ac.request === 'departure', 1800)).toBe(true);
    expect(lastSaid(sim, 'DEXYZ')).toMatch(/ready for departure, for circuits$/);
    sim.transmit('DEXYZ runway 25 cleared for take-off');
    expect(runUntil(sim, () => ac.phase === 'vfr', 300)).toBe(true);
    hears(sim, 'DEXYZ', /downwind runway 25, for touch and go/i, 900);
    sim.transmit('DEXYZ cleared touch and go runway 25');
    expect(runUntil(sim, () => sim.stats.touchAndGos === 1, 600)).toBe(true);
    hears(sim, 'DEXYZ', /downwind runway 25, for full stop landing/i, 900);
    sim.transmit('DEXYZ extend downwind');
    hears(sim, 'DEXYZ', /extend downwind/i, 30);
    sim.transmit('DEXYZ turn base now');
    expect(runUntil(sim, () => ac.vfr?.leg === 'base', 60)).toBe(true);
    sim.transmit('DEXYZ runway 25 cleared to land');
    expect(runUntil(sim, () => ac.request === 'vacated', 600)).toBe(true);
    sim.transmit('DEXYZ contact ground');
    expect(runUntil(sim, () => ac.phase === 'arrived', 900)).toBe(true);
    expect(sim.stats.touchAndGos).toBe(1);
    expect(sim.stats.collisions).toBe(0);
  });

  it('a flight without a landing clearance goes around into the circuit', () => {
    const sim = edds();
    const ac = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'circuits', callsign: 'DEXYZ', type: 'C172' }) as Aircraft;
    ac.vfr!.practice = false;
    expect(runUntil(sim, () => ac.request === 'departure', 1800)).toBe(true);
    sim.transmit('DEXYZ runway 25 cleared for take-off');
    hears(sim, 'DEXYZ', /downwind runway 25/i, 1200);
    // No clearance: on final the crew asks again, then goes around.
    expect(runUntil(sim, () => ac.phase === 'vfr' && ac.vfr?.leg === 'upwind' && ac.altitudeFt > EDDS.elevationFt + 100 && Math.abs(ac.pos.y) < 300, 900)).toBe(true);
    expect(sim.stats.touchAndGos).toBe(0);
    expect(ac.onGround).toBe(false);
  });
});

describe('VFR departure leaving the zone (user Tower)', () => {
  it('asks for the frequency change at the exit point', () => {
    const sim = edds();
    const ac = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'departure', callsign: 'DEFGH', type: 'P28A' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'departure', 1800)).toBe(true);
    expect(lastSaid(sim, 'DEFGH')).toMatch(/ready for departure, via [A-Z]+$/);
    sim.transmit('DEFGH runway 25 cleared for take-off');
    expect(runUntil(sim, () => ac.request === 'vfrLeave', 1500)).toBe(true);
    expect(lastSaid(sim, 'DEFGH')).toMatch(/leaving the control zone, request frequency change$/);
    sim.transmit('DEFGH squawk VFR, frequency change approved');
    hears(sim, 'DEFGH', /squawk 7000, frequency change approved/i, 30);
    expect(sim.stats.vfrReleased).toBe(1);
    expect(runUntil(sim, () => ac.phase === 'gone', 1200)).toBe(true);
    expect(sim.stats.handoffsMissed).toBe(0);
  });
});

describe('VFR at a US airport (FAA phraseology)', () => {
  it('a VFR arrival at Jackson Hole enters the pattern and parks at the FBO', () => {
    const sim = new Simulation({ airport: KJAC, position: 'TWR', runway: '19', density: 'medium', seed: 4, events: false, generateTraffic: false, vfrTraffic: true, startTime: zonedTime('1000', KJAC.timeZone!, SUMMER_DAY) });
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'N123AB', type: 'C172', point: 'SOUTH' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'vfrEntry', 60)).toBe(true);
    expect(lastSaid(sim, 'N123AB')).toMatch(/^Jackson Tower, N123AB, Cessna 172, \d+ miles south, \d+ feet, with information [A-Z], landing$/);
    sim.transmit('N123AB enter left downwind runway 19');
    hears(sim, 'N123AB', /left downwind runway 19/i, 30);
    hears(sim, 'N123AB', /midfield left downwind runway 19/i, 1500);
    sim.transmit('N123AB runway 19 cleared to land');
    expect(runUntil(sim, () => ac.request === 'vacated', 900)).toBe(true);
    sim.transmit('N123AB contact ground');
    expect(runUntil(sim, () => ac.phase === 'arrived', 1800)).toBe(true);
    expect(ac.stand?.startsWith('FBO/')).toBe(true);
    expect(sim.stats.collisions).toBe(0);
  });
});

describe('VFR traffic and determinism', () => {
  it('with the option off the session is the same as at an airport without VFR data', () => {
    const run = (airport: typeof EDDS) => {
      const sim = new Simulation({ airport, position: 'TWR', runway: '25', density: 'medium', seed: 9, events: false, startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });
      sim.runSteps(1800);
      return sim.aircraft.map((a) => `${a.callsign} ${a.phase} ${Math.round(a.pos.x)},${Math.round(a.pos.y)}`).join('|');
    };
    expect(run(EDDS)).toBe(run({ ...EDDS, vfr: undefined }));
  });

  it('the simulator Tower works circuits, arrivals and departures without incidents', { timeout: 60_000 }, () => {
    const sim = new Simulation({ airport: EDDS, position: 'DEL', runway: '25', density: 'medium', seed: 7, vfrTraffic: true, startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });
    const seen = new Set<string>();
    // One hour (five steps a second).
    for (let t = 0; t < 3600; t++) {
      sim.runSteps(5);
      for (const a of sim.aircraft) if (a.vfr) seen.add(`${a.callsign}:${a.vfr.kind}`);
    }
    expect(seen.size).toBeGreaterThanOrEqual(3);
    expect(sim.stats.collisions).toBe(0);
    expect(sim.incidents.filter((i) => /VFR|DE[A-Z]{3}/.test(i.text))).toEqual([]);
  });
});
