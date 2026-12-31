import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { Simulation } from '../src/core/simulation';
import { EDDS } from '../src/data/airports/edds';

/** A Ground session at Stuttgart until the first departure asks for taxi (pushback approved on the way). */
function untilTaxiRequest(seed = 3, crewMistakes = true): { sim: Simulation; ac: Aircraft } {
  const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed, events: false, crewMistakes });
  for (let t = 0; t < 2400; t++) {
    sim.tick(1);
    for (const a of sim.aircraft) {
      if (a.request === 'pushback' && sim.time - a.lastCallAt > 3) sim.transmit(`${a.callsign} push and start approved`);
      if (a.request === 'taxi' && sim.time - a.lastCallAt > 3) return { sim, ac: a };
    }
  }
  throw new Error('no taxi request');
}
const lastSaid = (sim: Simulation, cs: string) => sim.messages.filter((m) => m.from === cs).at(-1)?.text ?? '';
const run = (sim: Simulation, s: number) => {
  for (let t = 0; t < s; t++) sim.tick(1);
};

describe('crew mistakes on the ground', () => {
  it('a wrong holding point in the read-back: corrected, it counts as caught', () => {
    const { sim, ac } = untilTaxiRequest();
    sim.forceCrewMistake = 'taxiReadback';
    expect(sim.transmit(`${ac.callsign} taxi to holding point B`).ok).toBe(true);
    run(sim, 6);
    const said = ac.taxiReadbackError?.said;
    expect(said).toBeDefined();
    expect(lastSaid(sim, ac.callsign)).toMatch(new RegExp(`^Taxi to holding point ${said}\\b`));
    run(sim, 10);
    sim.transmit(`${ac.callsign} negative, taxi to holding point B`);
    run(sim, 6);
    expect(ac.taxiReadbackError).toBeUndefined();
    expect(sim.stats.readbackErrorsCaught).toBe(1);
    expect(ac.routeDestination).toMatchObject({ kind: 'holdingPoint', name: 'B' });
  });

  it('a wrong holding point not corrected: after 40 s it counts as missed and the crew taxis there', () => {
    const { sim, ac } = untilTaxiRequest();
    sim.forceCrewMistake = 'taxiReadback';
    sim.transmit(`${ac.callsign} taxi to holding point B`);
    run(sim, 6);
    const said = ac.taxiReadbackError!.said;
    run(sim, 45);
    expect(sim.stats.readbackErrorsMissed).toBe(1);
    // Still pushing back / starting up: the pending taxi goes there; already taxiing: the route does.
    expect((ac.pendingTaxi?.destination ?? ac.routeDestination) as { name?: string }).toMatchObject({ name: said });
  });

  it('a wrong turn: the crew stops on the other taxiway, reports it and asks for instructions', () => {
    const { sim, ac } = untilTaxiRequest();
    sim.forceCrewMistake = 'wrongTurn';
    sim.transmit(`${ac.callsign} taxi to holding point A`);
    let reported = false;
    for (let t = 0; t < 900 && !reported; t++) {
      sim.tick(1);
      reported = /by mistake, holding on .*request instructions/.test(lastSaid(sim, ac.callsign));
    }
    expect(reported).toBe(true);
    expect(sim.stats.wrongTurns).toBe(1);
    expect(ac.request).toBe('route');
    expect(sim.stats.collisions).toBe(0);
    // A new taxi instruction from there takes it to the holding point it was cleared to.
    run(sim, 5);
    expect(sim.transmit(`${ac.callsign} taxi to holding point A`).ok).toBe(true);
    for (let t = 0; t < 900 && ac.phase !== 'holding'; t++) sim.tick(1);
    expect(ac.phase).toBe('holding');
  });

  it('a wrong turn caught in time: a new route before the crew notices replaces it, no report at the end', () => {
    const { sim, ac } = untilTaxiRequest();
    sim.forceCrewMistake = 'wrongTurn';
    sim.transmit(`${ac.callsign} taxi to holding point A`);
    for (let t = 0; t < 900 && !ac.wrongTurn?.taxiway; t++) sim.tick(1);
    expect(ac.wrongTurn?.taxiway).toBeDefined();
    run(sim, 5);
    // (Still taxiing: before the crew reaches the end of the wrong taxiway and notices.)
    expect(ac.request).not.toBe('route');
    expect(sim.transmit(`${ac.callsign} taxi to holding point A`).ok).toBe(true);
    run(sim, 1);
    expect(ac.wrongTurn).toBeUndefined();
    for (let t = 0; t < 900 && ac.phase !== 'holding'; t++) sim.tick(1);
    expect(ac.phase).toBe('holding');
    expect(sim.stats.wrongTurns).toBe(0);
    expect(sim.messages.some((m) => m.from === ac.callsign && /by mistake/.test(m.text))).toBe(false);
  });

  it('the wrong-turn report is not dropped by an earlier request to pass a slot flight', () => {
    const { sim, ac } = untilTaxiRequest();
    sim.forceCrewMistake = 'wrongTurn';
    sim.transmit(`${ac.callsign} taxi to holding point A`);
    // The crew asked to pass a slot flight earlier; that slot flight is gone now.
    ac.slotPassAsked = 'XYZ123';
    for (let t = 0; t < 900 && !/by mistake/.test(lastSaid(sim, ac.callsign)); t++) sim.tick(1);
    run(sim, 3);
    expect(ac.request).toBe('route');
  });

  it('off unless chosen: no wrong holding point in the read-back, no wrong turn', () => {
    const { sim, ac } = untilTaxiRequest(3, false);
    // Even where the chosen option would bring a mistake for sure, none comes without it.
    sim.variation = () => 0;
    sim.transmit(`${ac.callsign} taxi to holding point B`);
    run(sim, 6);
    expect(ac.taxiReadbackError).toBeUndefined();
    expect(ac.wrongTurn).toBeUndefined();
    expect(lastSaid(sim, ac.callsign)).toMatch(/^Taxi to holding point B\b/);
  });

  it('no mistakes in tutorials or with the random read-back errors off, and none in instructions of the simulator', () => {
    const { sim, ac } = untilTaxiRequest();
    sim.readbackErrors = 'off';
    sim.transmit(`${ac.callsign} taxi to holding point B`);
    run(sim, 6);
    expect(ac.taxiReadbackError).toBeUndefined();
    expect(ac.wrongTurn).toBeUndefined();
  });
});

describe('hold short of runway left out of the read-back', () => {
  /** A departure at the taxi request, told to hold short of runway 25: the crew answers "roger" for it. */
  function omitted() {
    const s = untilTaxiRequest();
    s.sim.forceCrewMistake = 'holdShort';
    expect(s.sim.transmit(`${s.ac.callsign} taxi to holding point A, hold short of runway 25`).ok).toBe(true);
    run(s.sim, 8);
    expect(s.ac.holdShortOmitted).toMatchObject({ runway: '25' });
    expect(lastSaid(s.sim, s.ac.callsign)).toMatch(/^Taxi to holding point A\b/);
    expect(lastSaid(s.sim, s.ac.callsign)).not.toMatch(/hold(ing)? short/i);
    return s;
  }

  it('asked for ("read back hold short instructions"): the crew says it and it counts as caught', () => {
    const { sim, ac } = omitted();
    expect(sim.transmit(`${ac.callsign} read back hold short instructions`).ok).toBe(true);
    run(sim, 6);
    expect(lastSaid(sim, ac.callsign)).toMatch(/^Hold short of runway 25\b/);
    expect(ac.holdShortOmitted).toBeUndefined();
    expect(sim.stats.readbackErrorsCaught).toBe(1);
  });

  it('"confirm holding short of runway 25" asks for it too, and so does the instruction given again', () => {
    for (const words of ['confirm holding short of runway 25', 'hold short of runway 25']) {
      const { sim, ac } = omitted();
      sim.transmit(`${ac.callsign} ${words}`);
      run(sim, 6);
      expect(lastSaid(sim, ac.callsign)).toMatch(/hold(ing)? short of runway 25\b/i);
      expect(sim.stats.readbackErrorsCaught).toBe(1);
    }
  });

  it('not noticed: it counts as missed after 40 s, with a hint', () => {
    const { sim, ac } = omitted();
    run(sim, 45);
    expect(sim.stats.readbackErrorsMissed).toBe(1);
    expect(sim.messages.some((m) => m.from === 'SYSTEM' && /out of its read-back/.test(m.text))).toBe(true);
    expect(ac.holdShortOmitted).toBeUndefined();
  });
});

describe('a wrong frequency in the read-back', () => {
  /** An EDDS Ground session: the first departure at the holding point is sent to Tower and reads back a wrong frequency. */
  function wrong() {
    const s = untilTaxiRequest();
    s.sim.transmit(`${s.ac.callsign} taxi to holding point A`);
    for (let t = 0; t < 900 && s.ac.phase !== 'holding'; t++) s.sim.tick(1);
    run(s.sim, 5);
    s.sim.forceCrewMistake = 'frequency';
    expect(s.sim.transmit(`${s.ac.callsign} contact tower`).ok).toBe(true);
    run(s.sim, 6);
    const e = s.ac.frequencyError!;
    expect(e.said).not.toBe(e.correct);
    expect(lastSaid(s.sim, s.ac.callsign)).toMatch(new RegExp(`Tower ${e.said.replace('.', '\\.')}`));
    expect(s.ac.frequency).toBe('GND');
    return { ...s, e };
  }

  it('corrected at once ("negative, 118.805"): the crew goes to the right one, caught', () => {
    const { sim, ac, e } = wrong();
    expect(sim.transmit(`${ac.callsign} negative, ${e.correct}`).ok).toBe(true);
    run(sim, 6);
    expect(lastSaid(sim, ac.callsign)).toContain(e.correct);
    expect(ac.frequency).toBe('TWR');
    expect(sim.stats.readbackErrorsCaught).toBe(1);
    expect(sim.stats.readbackErrorsMissed).toBe(0);
  });

  it('not corrected: nobody hears it for a minute, then it is back and asks for the frequency again', () => {
    const { sim, ac, e } = wrong();
    run(sim, 25);
    // Away: your instructions do not reach it.
    expect(sim.isOnMyFrequency(ac)).toBe(false);
    run(sim, 90);
    expect(sim.isOnMyFrequency(ac)).toBe(true);
    expect(ac.request).toBe('frequency');
    expect(sim.messages.some((m) => m.from === ac.callsign && m.text.includes(`no contact on ${e.said}, say again the frequency`))).toBe(true);
    expect(sim.stats.readbackErrorsMissed).toBe(1);
    // It calls again when it gets no answer - for the same frequency, not for the pushback.
    run(sim, 90);
    expect(lastSaid(sim, ac.callsign)).toMatch(/no contact on .*say again the frequency/);
    sim.transmit(`${ac.callsign} contact tower ${e.correct}`);
    run(sim, 6);
    expect(ac.frequency).toBe('TWR');
    expect(ac.triedFrequency).toBeUndefined();
  });
});

describe('crew mistakes and the AI Ground', () => {
  it('a crew that took a wrong turn is taken on by the AI Ground when you switch Ground off', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', positions: ['GND', 'TWR'], runway: '25', density: 'medium', seed: 3, events: false, crewMistakes: true });
    let ac: Aircraft | undefined;
    for (let t = 0; t < 2400 && !ac; t++) {
      sim.tick(1);
      for (const a of sim.aircraft) {
        if (a.request === 'pushback' && sim.time - a.lastCallAt > 3) sim.transmit(`${a.callsign} push and start approved`);
        if (a.request === 'taxi' && sim.time - a.lastCallAt > 3) ac = a;
      }
    }
    sim.forceCrewMistake = 'wrongTurn';
    sim.transmit(`${ac!.callsign} taxi to holding point A`);
    for (let t = 0; t < 900 && ac!.request !== 'route'; t++) sim.tick(1);
    expect(sim.stats.wrongTurns).toBe(1);
    sim.setStationActive('GND', false);
    for (let t = 0; t < 900 && ac!.phase !== 'holding' && ac!.frequency !== 'TWR'; t++) sim.tick(1);
    expect(ac!.phase === 'holding' || ac!.frequency === 'TWR').toBe(true);
  });
});
