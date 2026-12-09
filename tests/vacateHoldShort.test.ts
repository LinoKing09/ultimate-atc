import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { Airport, edgeVertices } from '../src/core/airport/airport';
import { HOLD_SHORT_CLEAR_M, exitHoldShortCheck } from '../src/core/holdShort';
import { faaStyle } from '../src/core/phraseology/faa';
import { parseTransmission } from '../src/core/phraseology/parser';
import { headingVector, projectOnSegment } from '../src/core/geo';
import { Simulation } from '../src/core/simulation';
import { EDDS } from '../src/data/airports/edds';
import { KSAN } from '../src/data/airports/ksan';

function runUntil(sim: Simulation, cond: () => boolean, max = 900): boolean {
  for (let t = 0; t < max && !cond(); t++) sim.tick(1);
  return cond();
}
const last = (sim: Simulation, cs: string) => sim.messages.filter((m) => m.kind === 'pilot' && m.from === cs).at(-1)?.text ?? '';

/** An arrival on final with Tower (you), cleared to land. */
function cleared(airport: typeof EDDS, runway: string, callsign: string, type: string): { sim: Simulation; ac: Aircraft } {
  const sim = new Simulation({ airport, position: 'TWR', runway, density: 'medium', seed: 42, events: false, generateTraffic: false });
  const ac = sim.traffic.spawnArrival(6, { callsign, type }) as Aircraft;
  expect(runUntil(sim, () => ac.request === 'landing', 60)).toBe(true);
  sim.transmit(`${callsign} runway ${runway}, cleared to land`);
  expect(runUntil(sim, () => /cleared to land/i.test(last(sim, callsign)), 20)).toBe(true);
  return { sim, ac };
}

describe('Tower: "hold short of B" to a landing aircraft', () => {
  it('parses the exit with the hold short, and "remain this frequency"', () => {
    const ctx = { callsigns: ['SWA1'], taxiways: new Airport(KSAN).taxiwayNames };
    const p = parseTransmission('SWA1 turn left at B7, hold short of B, remain this frequency', ctx);
    expect(p.commands).toEqual([
      { type: 'vacate', exit: 'B7' },
      { type: 'holdShort', target: { kind: 'taxiway', name: 'B' } },
    ]);
    expect(p.unparsed).toEqual([]);
    expect(parseTransmission('SWA1 stay with me', ctx).unparsed).toEqual([]);
    expect(faaStyle('runway 27 vacated via B5, holding short of A')).toBe('clear of runway 27 at B5, holding short of A');
  });

  it('the crew stops clear of the taxiway and reports it (Stuttgart 25: S lies 50 m behind the exits)', () => {
    const { sim, ac } = cleared(EDDS, '25', 'EWG7TK', 'A320');
    sim.transmit('EWG7TK vacate via F, hold short of S');
    expect(runUntil(sim, () => /hold short of taxiway S/.test(last(sim, 'EWG7TK')), 20)).toBe(true);
    expect(ac.vacateHoldShort).toBe('S');
    expect(runUntil(sim, () => ac.request === 'vacated', 900)).toBe(true);
    expect(last(sim, 'EWG7TK')).toMatch(/runway 25 vacated via F, holding short of S/);
    // The nose keeps its distance from the centre line of S.
    const nose = { x: ac.pos.x + headingVector(ac.heading).x * (ac.type.lengthM / 2), y: ac.pos.y + headingVector(ac.heading).y * (ac.type.lengthM / 2) };
    const s = sim.airport.edges.filter((e) => e.name === 'S');
    const d = Math.min(...s.flatMap((e) => edgeVertices(e).slice(1).map((p, i) => projectOnSegment(nose, edgeVertices(e)[i], p).dist)));
    expect(d).toBeGreaterThan(HOLD_SHORT_CLEAR_M - 3);
    expect(sim.stats.incursions).toBe(0);
  });

  it('the crew says unable where the taxiway is too close behind the runway (San Diego: B behind B7)', () => {
    const ap = new Airport(KSAN);
    // B lies 46-59 m behind the holding points of B5-B9: not even a business jet stops clear of it there.
    for (const ex of ap.exits('27').filter((x) => /^B[5-9]$/.test(x.name))) expect(exitHoldShortCheck(ap, ex.path, 'B', 16), ex.name).toBe('noRoom');
    const { sim, ac } = cleared(KSAN, '27', 'SWA1', 'B738');
    sim.transmit('SWA1 turn left at B7, hold short of B');
    expect(runUntil(sim, () => /B7/.test(last(sim, 'SWA1')), 20)).toBe(true);
    expect(last(sim, 'SWA1')).toMatch(/unable to hold short of B at B7, we would not be clear of the runway/i);
    expect(ac.vacateHoldShort).toBeUndefined();
    // A taxiway the exit does not lead to.
    sim.transmit('SWA1 hold short of C');
    expect(runUntil(sim, () => /short of C/.test(last(sim, 'SWA1')), 20)).toBe(true);
    expect(last(sim, 'SWA1')).toMatch(/confirm hold short of C, B7 does not lead to it/i);
  });
});
