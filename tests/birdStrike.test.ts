import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { INSPECTION_DELAY_S, INSPECTION_MAX_S, RETURN_MAX_S, runwayUnderInspection } from '../src/core/birdStrike';
import { Simulation } from '../src/core/simulation';
import { EDDS } from '../src/data/airports/edds';

const lastSaid = (sim: Simulation, cs: string) => sim.messages.filter((m) => m.from === cs).at(-1)?.text ?? '';
const said = (sim: Simulation, re: RegExp) => sim.messages.some((m) => re.test(m.text));

function runUntil(sim: Simulation, done: () => boolean, maxS: number): boolean {
  for (let t = 0; t < maxS; t++) {
    if (done()) return true;
    sim.tick(1);
  }
  return done();
}

/** You work Tower at Stuttgart (the simulator runs Ground): two departures on your frequency, one waits at holding point A. */
function towerWithDepartures(): { sim: Simulation; first: Aircraft; second: Aircraft } {
  const sim = new Simulation({ airport: EDDS, position: 'TWR', positions: ['TWR'], runway: '25', density: 'medium', seed: 5, generateTraffic: false, events: false });
  const a = sim.traffic.spawnDeparture(5, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
  const b = sim.traffic.spawnDeparture(60, { stand: '12', callsign: 'EWG1AB', type: 'A320' }) as Aircraft;
  const waiting = () => [a, b].find((x) => x.request === 'departure' && x.phase === 'holding');
  if (!runUntil(sim, () => !!waiting() && a.frequency === 'TWR' && b.frequency === 'TWR', 1800)) throw new Error('no departure request');
  const first = waiting()!;
  return { sim, first, second: first === a ? b : a };
}

describe('bird strike (special event)', () => {
  it('a departure reports it and continues; the runway is inspected, nobody lines up meanwhile', () => {
    const { sim, first, second } = towerWithDepartures();
    expect(first.callsign).toBe('EWG1AB');
    sim.forceBirdStrike = 'continue';
    sim.transmit('EWG1AB runway 25 cleared for take-off');
    expect(runUntil(sim, () => /bird strike/.test(lastSaid(sim, 'EWG1AB')), 300)).toBe(true);
    expect(lastSaid(sim, 'EWG1AB')).toBe('Eurowings 1AB, we had a bird strike during the take-off from runway 25, all engines normal, continuing');
    expect(sim.birdStrike?.stage).toBe('requested');
    expect(said(sim, /^Airport operations: bird strike reported by EWG1AB - runway 25 will be inspected/)).toBe(true);
    expect(runUntil(sim, () => runwayUnderInspection(sim, '07/25'), INSPECTION_DELAY_S + 30)).toBe(true);
    expect(said(sim, /^Airport operations: inspection vehicle on runway 25 for about \d minutes/)).toBe(true);
    // The second departure (on its way to the holding point, on your frequency): no line-up with the vehicle on the runway.
    expect(second.frequency).toBe('TWR');
    sim.transmit('DLH5AB line up runway 25');
    expect(runUntil(sim, () => /^Unable, there is a vehicle on the runway/.test(lastSaid(sim, 'DLH5AB')), 20)).toBe(true);
    expect(second.phase).not.toBe('lineup');
    expect(runUntil(sim, () => !sim.birdStrike, INSPECTION_MAX_S + 10)).toBe(true);
    expect(said(sim, /^Airport operations: runway 25 inspection complete, .+, the runway is available again\.$/)).toBe(true);
    expect(first.emergency).toBeUndefined();
  }, 60_000);

  it('a departure with engine vibrations returns with PAN PAN and lands with priority', () => {
    const { sim, first } = towerWithDepartures();
    sim.forceBirdStrike = 'return';
    sim.transmit('EWG1AB runway 25 cleared for take-off');
    expect(runUntil(sim, () => /^PAN PAN, PAN PAN, PAN PAN, Eurowings 1AB, bird strike on departure, engine vibrations, we will return to land/.test(lastSaid(sim, 'EWG1AB')), 300)).toBe(true);
    expect(sim.birdStrikeReturn?.callsign).toBe('EWG1AB');
    expect(runUntil(sim, () => first.request === 'radar', 300)).toBe(true);
    sim.transmit('EWG1AB contact radar');
    // It comes back as an arrival with priority.
    expect(runUntil(sim, () => sim.find('EWG1AB')?.category === 'arrival', RETURN_MAX_S + 120)).toBe(true);
    const back = sim.find('EWG1AB')!;
    expect(back.emergency).toBe('birdStrike');
    expect(back.type.icao).toBe('A320');
    expect(said(sim, /^Approach: EWG1AB returns after its bird strike \(PAN PAN\)/)).toBe(true);
    expect(runUntil(sim, () => back.request === 'landing', 900)).toBe(true);
    expect(lastSaid(sim, 'EWG1AB')).toMatch(/^PAN PAN, PAN PAN, PAN PAN, Stuttgart Tower, Eurowings 1AB, returning after a bird strike/);
    sim.transmit('EWG1AB runway 25 cleared to land');
    const handled = sim.stats.emergenciesHandled;
    expect(runUntil(sim, () => back.phase === 'taxi', 900)).toBe(true);
    expect(back.emergency).toBeUndefined();
    expect(sim.stats.emergenciesHandled).toBe(handled + 1);
  }, 60_000);

  it('an arrival reports one after landing; an arrival on final during the inspection goes around without a penalty', () => {
    const sim = new Simulation({ airport: EDDS, position: 'TWR', positions: ['TWR'], runway: '25', density: 'medium', seed: 5, generateTraffic: false, events: false });
    sim.forceBirdStrike = 'arrival';
    const ac = sim.traffic.spawnArrival(5, { callsign: 'DLH7AB', type: 'A320', medical: false }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'landing', 300)).toBe(true);
    sim.transmit('DLH7AB runway 25 cleared to land');
    expect(runUntil(sim, () => /we had a bird strike on short final runway 25$/.test(lastSaid(sim, 'DLH7AB')), 600)).toBe(true);
    expect(runUntil(sim, () => runwayUnderInspection(sim, '07/25'), INSPECTION_DELAY_S + 120)).toBe(true);
    const next = sim.traffic.spawnArrival(4, { callsign: 'EWG9AB', type: 'A320', medical: false }) as Aircraft;
    expect(runUntil(sim, () => next.request === 'landing', 120)).toBe(true);
    sim.transmit('EWG9AB runway 25 cleared to land');
    const goArounds = sim.stats.goArounds;
    expect(runUntil(sim, () => next.phase === 'goAround', 300)).toBe(true);
    expect(said(sim, /^EWG9AB went around - runway inspection in progress \(no penalty\)\.$/)).toBe(true);
    expect(sim.stats.goArounds).toBe(goArounds);
  }, 60_000);
});
