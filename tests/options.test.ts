import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { allocateSquawk, execClearance, suggestedSid } from '../src/core/delivery';
import { HEAVY_SHARES, MIXES } from '../src/core/levels';
import { perform, restoreSession, saveSession } from '../src/core/session';
import { Simulation, type SimConfig } from '../src/core/simulation';
import { AIRPORTS } from '../src/data/airports';
import { EDDS } from '../src/data/airports/edds';

function runUntil(sim: Simulation, cond: () => boolean, maxS: number): boolean {
  for (let t = 0; t < maxS && !cond(); t++) sim.tick(1);
  return cond();
}

const sim0 = (over: Partial<SimConfig> = {}): Simulation =>
  new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 11, events: false, generateTraffic: false, ...over });

describe('game options of the settings', () => {
  it('pilot reminders: impatient crews call again after 30-45 s, normal ones after 60-90 s, patient ones after 2-3 minutes', () => {
    for (const [value, lo, hi] of [['impatient', 30, 45], ['normal', 60, 90], ['patient', 120, 180]] as const) {
      const sim = sim0({ pilotReminders: value });
      for (const cs of ['DLH5AB', 'EWG7TK', 'CFG123', 'TUI9MD', 'FOLLOWME1']) {
        expect(sim.reminderInterval(cs)).toBeGreaterThanOrEqual(lo);
        expect(sim.reminderInterval(cs)).toBeLessThan(hi);
      }
      // A crew that asks for pushback and gets no answer calls again after its interval.
      const ac = sim.traffic.spawnDeparture(5, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
      expect(runUntil(sim, () => ac.request === 'pushback', 900)).toBe(true);
      const first = ac.lastCallAt;
      expect(runUntil(sim, () => ac.lastCallAt > first, 400)).toBe(true);
      const gap = ac.lastCallAt - first;
      expect(gap).toBeGreaterThanOrEqual(sim.reminderInterval('DLH5AB'));
      expect(gap).toBeLessThan(sim.reminderInterval('DLH5AB') + 15);
    }
  });

  it('pilot reminders change during a session, and the other waiting times of the crews with them', () => {
    const sim = sim0();
    const normal = sim.reminderInterval('TUG1');
    expect(sim.reminderFactor).toBe(1);
    perform(sim, { k: 'pilotReminders', value: 'impatient' });
    expect(sim.reminderInterval('TUG1')).toBe(normal / 2);
    expect(sim.reminderFactor).toBe(0.5);
    perform(sim, { k: 'pilotReminders', value: 'patient' });
    expect(sim.reminderInterval('TUG1')).toBe(normal * 2);
    expect(sim.reminderFactor).toBe(2);
  });

  it('wrong read-backs can be switched off - the random sequence of the session stays the same', () => {
    const clearances = (wrongReadbacks: boolean) => {
      const sim = new Simulation({ airport: EDDS, position: 'DEL', positions: ['DEL'], runway: '25', density: 'medium', seed: 3, events: false, generateTraffic: false, wrongReadbacks });
      sim.systems.dcl = false;
      const ac = sim.traffic.spawnDeparture(60, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
      const sid = suggestedSid(sim, ac)!;
      const squawk = allocateSquawk(sim);
      let wrong = 0;
      for (let i = 0; i < 300; i++) {
        const r = execClearance(sim, ac, { type: 'clearance', destination: ac.flightPlan.destination, sid, climb: { feet: 5000 }, squawk });
        expect(r.readback).toBeDefined();
        if (ac.readbackError) wrong++;
        ac.readbackError = undefined;
      }
      return { wrong, next: [sim.rng.next(), sim.rng.next()] };
    };
    const on = clearances(true);
    const off = clearances(false);
    // About 4 % of the clearances.
    expect(on.wrong).toBeGreaterThan(3);
    expect(on.wrong).toBeLessThan(30);
    expect(off.wrong).toBe(0);
    expect(off.next).toEqual(on.next);
  });

  it('slot regulations: none, some (12 %) or many (30 %) of the departures get a CTOT - with the same traffic', () => {
    const departures = (slots: 'none' | 'normal' | 'many') => {
      const sim = sim0({ slots });
      let withCtot = 0;
      const callsigns: string[] = [];
      for (let i = 0; i < 400; i++) {
        const ac = sim.traffic.spawnDeparture(3600 + i);
        if (!ac) continue;
        callsigns.push(ac.callsign);
        if (ac.ctot !== undefined) {
          withCtot++;
          // 5-25 minutes after the ready time and the taxi time.
          expect(ac.ctot - ac.readyAt).toBeGreaterThanOrEqual(15 * 60 - 30);
          expect(ac.ctot - ac.readyAt).toBeLessThanOrEqual(35 * 60 + 30);
        }
        // Gone again: its stand is free for the next one.
        ac.phase = 'gone';
        sim.tick(0.2);
      }
      return { share: withCtot / Math.max(1, callsigns.length), callsigns };
    };
    const none = departures('none');
    const normal = departures('normal');
    const many = departures('many');
    expect(normal.callsigns.length).toBeGreaterThan(300);
    expect(none.share).toBe(0);
    expect(normal.share).toBeGreaterThan(0.07);
    expect(normal.share).toBeLessThan(0.18);
    expect(many.share).toBeGreaterThan(0.23);
    expect(many.share).toBeLessThan(0.38);
    expect(none.callsigns).toEqual(normal.callsigns);
    expect(many.callsigns).toEqual(normal.callsigns);
  });

  it('wind changes switched off: the surface wind stays as it is', () => {
    const steady = sim0({ windChanges: false });
    const start = { ...steady.observedWind };
    for (let t = 0; t < 3 * 3600; t++) steady.tick(1);
    expect(steady.observedWind).toEqual(start);
    // The same seed with the wind changes on (default).
    const changing = sim0();
    expect(changing.observedWind).toEqual(start);
    for (let t = 0; t < 3 * 3600; t++) changing.tick(1);
    expect(changing.observedWind).not.toEqual(start);
  });

  it('switched on again, the wind changes from the next weather report on - without a jump', () => {
    const sim = sim0({ windChanges: false });
    for (let t = 0; t < 2500; t++) sim.tick(1);
    const before = { ...sim.observedWind };
    perform(sim, { k: 'windChanges', on: true });
    let prev = { ...sim.observedWind };
    expect(prev).toEqual(before);
    for (let t = 0; t < 3 * 3600; t++) {
      sim.tick(1);
      const w = sim.observedWind;
      expect(Math.abs(((w.direction - prev.direction + 540) % 360) - 180)).toBeLessThanOrEqual(2);
      expect(Math.abs(w.speedKt - prev.speedKt)).toBeLessThanOrEqual(1);
      prev = { ...w };
    }
    expect(sim.observedWind).not.toEqual(before);
  });

  it('traffic mix and wide-bodies change the new traffic during a session', () => {
    const sim = sim0();
    const balanced = sim.traffic.rates;
    perform(sim, { k: 'mix', mix: 'departures' });
    const rush = sim.traffic.rates;
    const f = MIXES.find((m) => m.value === 'departures')!;
    expect(rush.departures).toBeCloseTo(balanced.departures * f.departures);
    expect(rush.arrivals).toBeCloseTo(balanced.arrivals * f.arrivals);
    perform(sim, { k: 'heavyLevel', level: 4 });
    expect(sim.config.scenario).toEqual({ mix: 'departures', heavyLevel: 4 });
    expect(HEAVY_SHARES[4].share).toBe(0.5);
    let heavies = 0;
    for (let i = 0; i < 60; i++) {
      const ac = sim.traffic.spawnDeparture(3600 + i);
      if (!ac) continue;
      if (ac.type.wake === 'H') heavies++;
      ac.phase = 'gone';
      sim.tick(0.2);
    }
    expect(heavies).toBeGreaterThan(10);
    // The start configuration (what a saved session starts from) is not touched.
    expect(sim.startConfig.scenario).toBeUndefined();
  });

  it('a saved session keeps its options and replays their changes', async () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', positions: ['GND'], density: 'medium', seed: 21, slots: 'many', pilotReminders: 'patient' });
    for (let t = 0; t < 600; t++) sim.tick(1);
    perform(sim, { k: 'mix', mix: 'arrivals' });
    perform(sim, { k: 'heavyLevel', level: 3 });
    perform(sim, { k: 'windChanges', on: false });
    for (let t = 0; t < 600; t++) sim.tick(1);
    perform(sim, { k: 'pilotReminders', value: 'impatient' });
    perform(sim, { k: 'wrongReadbacks', on: false });
    perform(sim, { k: 'slots', value: 'none' });
    for (let t = 0; t < 600; t++) sim.tick(1);
    const saved = JSON.parse(JSON.stringify(saveSession(sim, 'options', 60)));
    expect(saved.config).toMatchObject({ slots: 'many', pilotReminders: 'patient' });
    expect(saved.config.scenario).toBeUndefined();
    const { sim: back, matches } = await restoreSession(saved, AIRPORTS);
    expect(matches).toBe(true);
    expect(back.config.scenario).toEqual({ mix: 'arrivals', heavyLevel: 3 });
    expect(back.config).toMatchObject({ pilotReminders: 'impatient', wrongReadbacks: false, slots: 'none', windChanges: false });
    expect(back.met.drift.enabled).toBe(false);
    expect(back.observedWind).toEqual(sim.observedWind);
  });
});
