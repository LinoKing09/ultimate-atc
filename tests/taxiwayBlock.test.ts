import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { formatScenarioCode, parseScenarioCode } from '../src/core/scenario';
import { Simulation } from '../src/core/simulation';
import { TAXIWAY_BLOCK_MAX_S, distanceToBlock, startTaxiwayBlock } from '../src/core/taxiwayBlock';
import { EDDK } from '../src/data/airports/eddk';
import { EDDS } from '../src/data/airports/edds';
import { TNCM } from '../src/data/airports/tncm';

const lastSaid = (sim: Simulation, cs: string) => sim.messages.filter((m) => m.from === cs).at(-1)?.text ?? '';

function runUntil(sim: Simulation, done: () => boolean, maxS: number): boolean {
  for (let t = 0; t < maxS; t++) {
    if (done()) return true;
    sim.tick(1);
  }
  return done();
}

/** A departure from stand 14 taxiing to holding point A (via M, H, N), Ground staffed by you. */
function taxiing(positions: ('GND' | 'TWR')[] = ['GND']): { sim: Simulation; ac: Aircraft } {
  const sim = new Simulation({ airport: EDDS, position: positions[0], positions, runway: '25', density: 'medium', seed: 5, generateTraffic: false, events: false });
  const ac = sim.traffic.spawnDeparture(5, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
  if (positions.includes('GND')) {
    if (!runUntil(sim, () => ac.request === 'pushback', 900)) throw new Error('no pushback request');
    sim.transmit('DLH5AB push and start approved');
    if (!runUntil(sim, () => ac.request === 'taxi', 600)) throw new Error('no taxi request');
    sim.transmit('DLH5AB taxi to holding point A');
  }
  if (!runUntil(sim, () => ac.phase === 'taxi' && !!ac.route && ac.speed > 1, 1200)) throw new Error('not taxiing');
  return { sim, ac };
}

describe('taxiway blocked during the session (special event)', () => {
  it('a crew cleared through the stretch stops short of it and asks for a new route', () => {
    const { sim, ac } = taxiing();
    expect(ac.route!.taxiways).toEqual(['M', 'H', 'N', 'A']);
    expect(startTaxiwayBlock(sim, 'H')).toBe(true);
    expect(sim.messages.at(-1)?.text).toMatch(/^Airport operations: taxiway H closed between N and M \(.+\) for about \d+ minutes\. Crews refuse routes through it\. One aircraft cleared that way will stop short of it/);
    expect(ac.blockedAhead).toEqual({ taxiway: 'H' });
    expect(runUntil(sim, () => ac.request === 'route', 600)).toBe(true);
    expect(lastSaid(sim, 'DLH5AB')).toMatch(/on taxiway H ahead, holding position, request new taxi instructions$/);
    expect(ac.speed).toBe(0);
    expect(distanceToBlock(sim, ac.pos)!).toBeGreaterThan(20);
    // Through it again: refused.
    sim.transmit('DLH5AB taxi to holding point A via H N');
    expect(runUntil(sim, () => /^Unable/.test(lastSaid(sim, 'DLH5AB')), 20)).toBe(true);
    expect(lastSaid(sim, 'DLH5AB')).toMatch(/^Unable, taxiway H closed between N and M, Lufthansa 5AB$/);
    // A route round it.
    sim.transmit('DLH5AB taxi to holding point A');
    expect(runUntil(sim, () => !ac.blockedAhead, 20)).toBe(true);
    expect(ac.route!.edges.some((e) => sim.airport.blockedEdges.has(e))).toBe(false);
    expect(runUntil(sim, () => ac.phase === 'holding', 900)).toBe(true);
  }, 30_000);

  it('with no way round ahead an airliner asks for a tug to turn it', () => {
    const sim = new Simulation({ airport: EDDK, position: 'GND', positions: ['GND'], runway: '31R+24', density: 'medium', seed: 5, generateTraffic: false, events: false });
    const ac = sim.traffic.spawnDeparture(5, { stand: 'D56', callsign: 'RYR10AU', type: 'B38M' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'pushback', 900)).toBe(true);
    sim.transmit('RYR10AU push and start approved');
    expect(runUntil(sim, () => ac.request === 'taxi', 600)).toBe(true);
    sim.transmit('RYR10AU taxi to runway 31R');
    expect(runUntil(sim, () => ac.phase === 'taxi' && !!ac.route && ac.speed > 1, 1200)).toBe(true);
    expect(startTaxiwayBlock(sim, 'A')).toBe(true);
    expect(runUntil(sim, () => ac.request === 'route', 600)).toBe(true);
    expect(lastSaid(sim, 'RYR10AU')).toMatch(/on taxiway A ahead, holding position, no way round ahead, request turn around with a tug and new taxi instructions$/);
    // Forwards it cannot: the tug turns it (a route that needs the turn is accepted, as when stuck).
    sim.transmit('RYR10AU taxi to runway 31R');
    expect(runUntil(sim, () => /we need a tug to turn around/.test(lastSaid(sim, 'RYR10AU')), 20)).toBe(true);
    expect(ac.route!.requiresUTurn).toBe(true);
    expect(ac.route!.edges.some((e) => sim.airport.blockedEdges.has(e))).toBe(false);
    // (On to the runway: the way round crosses runway 24.)
    expect(runUntil(sim, () => ac.request === 'crossing' || ac.phase === 'holding', 1800)).toBe(true);
    if (ac.request === 'crossing') sim.transmit('RYR10AU cross runway 24');
    expect(runUntil(sim, () => ac.phase === 'holding', 1800)).toBe(true);
  }, 30_000);

  it('the router leaves it out until it opens again', () => {
    const { sim } = taxiing();
    expect(startTaxiwayBlock(sim, 'H')).toBe(true);
    const blocked = sim.taxiwayBlock!;
    expect(blocked.edges.every((e) => sim.airport.blockedEdges.has(e))).toBe(true);
    expect(startTaxiwayBlock(sim)).toBe(false); // one at a time
    expect(runUntil(sim, () => !sim.taxiwayBlock, TAXIWAY_BLOCK_MAX_S + 10)).toBe(true);
    expect(sim.airport.blockedEdges.size).toBe(0);
    expect(sim.messages.some((m) => m.text === 'Airport operations: taxiway H between N and M is open again.')).toBe(true);
  }, 30_000);

  it('Ground run by the simulator re-routes its traffic at once', () => {
    const { sim, ac } = taxiing(['TWR']);
    expect(ac.route!.taxiways).toContain('H');
    expect(startTaxiwayBlock(sim, 'H')).toBe(true);
    expect(sim.messages.at(-1)?.text).toMatch(/One aircraft on other frequencies was re-routed\.$/);
    expect(ac.route!.edges.some((e) => sim.airport.blockedEdges.has(e))).toBe(false);
    expect(ac.blockedAhead).toBeUndefined();
  }, 30_000);

  it('only where there is a way round the stretch', () => {
    const sim = new Simulation({ airport: TNCM, position: 'TWR', positions: ['TWR'], density: 'medium', seed: 5, generateTraffic: false, events: false });
    expect(startTaxiwayBlock(sim)).toBe('never');
  });

  it('is a scenario event (T), like the bird strike (B)', () => {
    const code = 'EDDS-25-MB0-T20B45-1';
    const sc = parseScenarioCode(code);
    expect('error' in sc).toBe(false);
    if ('error' in sc) return;
    expect(sc.events).toEqual([
      { kind: 'taxiwayBlocked', atMin: 20 },
      { kind: 'birdStrike', atMin: 45 },
    ]);
    expect(formatScenarioCode(sc)).toBe(code);
  });
});
