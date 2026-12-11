import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { MAINTENANCE_MIN_S, START_PROBLEM_MAX_S, TOW_BACK_TUG_MAX_S } from '../src/core/startProblems';
import { Simulation } from '../src/core/simulation';
import { EDDS } from '../src/data/airports/edds';

const lastSaid = (sim: Simulation, cs: string) => sim.messages.filter((m) => m.from === cs).at(-1)?.text ?? '';

function runUntil(sim: Simulation, done: () => boolean, maxS: number): boolean {
  for (let t = 0; t < maxS; t++) {
    if (done()) return true;
    sim.tick(1);
  }
  return done();
}

/** A departure on stand 14 that has asked for pushback (Ground at Stuttgart, no other traffic). */
function readyToPush(positions: ('GND' | 'TWR')[] = ['GND']): { sim: Simulation; ac: Aircraft } {
  const sim = new Simulation({ airport: EDDS, position: positions[0], positions, runway: '25', density: 'medium', seed: 5, generateTraffic: false, events: false });
  const ac = sim.traffic.spawnDeparture(5, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
  if (!runUntil(sim, () => ac.request === 'pushback', 900)) throw new Error('no pushback request');
  sim.tick(3);
  return { sim, ac };
}

describe('engine start problems after the pushback', () => {
  it('a delay: the crew reports it, waits on the taxilane and calls ready for taxi once the engine runs', () => {
    const { sim, ac } = readyToPush();
    sim.forceStartProblem = 'delay';
    sim.transmit('DLH5AB push and start approved');
    expect(runUntil(sim, () => /problem with the start of engine number \d, we need about \d minutes/.test(lastSaid(sim, 'DLH5AB')), 400)).toBe(true);
    expect(ac.phase).toBe('startup');
    expect(ac.startProblem?.stage).toBe('waiting');
    expect(ac.request).toBeNull();
    // Told to taxi meanwhile: kept for when the engines are running.
    sim.transmit('DLH5AB taxi to holding point A');
    sim.tick(5);
    const pos = { ...ac.pos };
    sim.tick(5);
    expect(ac.pos).toEqual(pos);
    expect(runUntil(sim, () => ac.phase === 'taxi', START_PROBLEM_MAX_S + 30)).toBe(true);
    expect(ac.routeDestination).toMatchObject({ kind: 'holdingPoint', name: 'A' });
  });

  it('without a taxi instruction it calls "engines running, ready for taxi"', () => {
    const { sim, ac } = readyToPush();
    sim.forceStartProblem = 'delay';
    sim.transmit('DLH5AB push and start approved');
    expect(runUntil(sim, () => ac.startProblem?.stage === 'waiting', 400)).toBe(true);
    expect(runUntil(sim, () => ac.request === 'taxi', START_PROBLEM_MAX_S + 30)).toBe(true);
    expect(lastSaid(sim, 'DLH5AB')).toMatch(/engines running, ready for taxi/);
  });

  it('an engine that will not start: tow back onto the stand, maintenance, a new ready time', () => {
    const { sim, ac } = readyToPush();
    sim.forceStartProblem = 'return';
    sim.transmit('DLH5AB push and start approved');
    expect(runUntil(sim, () => ac.request === 'route', 400)).toBe(true);
    runUntil(sim, () => !sim.frequency.isBusy(sim.time), 30);
    expect(lastSaid(sim, 'DLH5AB')).toMatch(/unable to start engine number \d, we have to return to the stand, request tow back onto stand 14/);
    // The stand is kept for it.
    expect(sim.standOccupant('14', undefined)).toBe(ac);
    // It cannot taxi.
    sim.transmit('DLH5AB taxi to holding point A');
    for (let i = 0; i < 12; i++) sim.tick(1);
    expect(lastSaid(sim, 'DLH5AB')).toMatch(/^Unable, engine number \d will not start/);
    sim.transmit('DLH5AB tow back onto stand 14 approved');
    for (let i = 0; i < 12; i++) sim.tick(1);
    expect(lastSaid(sim, 'DLH5AB')).toBe('Tow back onto stand 14, Lufthansa 5AB');
    expect(ac.request).toBeNull();
    expect(runUntil(sim, () => ac.phase === 'parked', TOW_BACK_TUG_MAX_S + 200)).toBe(true);
    expect(ac.stand).toBe('14');
    expect(ac.startProblem).toBeUndefined();
    expect(ac.readyAt - sim.time).toBeGreaterThan(MAINTENANCE_MIN_S - 10);
    expect(sim.messages.some((m) => /back on stand 14: engine maintenance, new TOBT/.test(m.text))).toBe(true);
  });

  it('the AI Ground tows it back by itself when you do not work Ground', () => {
    const sim = new Simulation({ airport: EDDS, position: 'TWR', runway: '25', density: 'medium', seed: 5, generateTraffic: false, events: false });
    const ac = sim.traffic.spawnDeparture(5, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    sim.forceStartProblem = 'return';
    expect(runUntil(sim, () => ac.startProblem?.stage === 'towing', 1200)).toBe(true);
    expect(runUntil(sim, () => ac.phase === 'parked' && !ac.startProblem, TOW_BACK_TUG_MAX_S + 200)).toBe(true);
    expect(ac.stand).toBe('14');
  });

  it('only with special events; never for the AI in a session without them', { timeout: 30_000 }, () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'heavy', seed: 8, events: false });
    for (let t = 0; t < 3600; t++) {
      sim.tick(1);
      for (const a of sim.aircraft) {
        if (a.request === 'pushback' && sim.time - a.lastCallAt > 3) sim.transmit(`${a.callsign} push and start approved`);
        expect(a.startProblem).toBeUndefined();
      }
    }
  });
});
