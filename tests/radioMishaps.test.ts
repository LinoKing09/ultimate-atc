import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { call } from '../src/core/pilot';
import { CALL_GAP_AFTER_ATC_S, Frequency, type RadioMessage } from '../src/core/radio';
import { BLOCK_CHANCE_MAX, contention } from '../src/core/radioMishaps';
import { Simulation } from '../src/core/simulation';
import { EDDS } from '../src/data/airports/edds';

function run(f: Frequency, from: number, to: number): void {
  for (let t = from; t <= to; t = Math.round((t + 0.1) * 10) / 10) f.update(t);
}

const PUSH_A = 'Stuttgart Ground, Lufthansa 5AB, stand 14, request pushback';
const PUSH_B = 'Stuttgart Ground, Eurowings 7TK, stand 20, request pushback';

describe('blocked transmissions (radio model)', () => {
  it('the two stations of a blocked transmission keep their place in the queue (no new queuing behind later calls)', () => {
    const heard: RadioMessage[] = [];
    const f = new Frequency('121.900', (m) => heard.push(m));
    let once = true;
    f.contention = () => {
      if (!once) return undefined;
      once = false;
      return [6, 9];
    };
    f.pilotTransmit(0, 'DLH5AB', PUSH_A);
    f.pilotTransmit(0, 'EWG7TK', PUSH_B);
    // Six more stations call later: before the fix the two blocked ones queued again behind all of them.
    for (let i = 1; i <= 6; i++) f.pilotTransmit(1, `CFG${i}`, `Stuttgart Ground, Condor ${i}, request taxi`);
    run(f, 0, 300);
    const order = heard.filter((m) => !m.blocked).map((m) => m.from);
    expect(order).toHaveLength(8);
    // At most one other station takes the gap after the squeal; then the two blocked calls come.
    expect(order.indexOf('DLH5AB')).toBeLessThan(3);
    expect(order.indexOf('EWG7TK')).toBeLessThan(3);
  });

  it('two calls that start together block each other: nobody understands either, both call again a few seconds later', () => {
    const heard: RadioMessage[] = [];
    const f = new Frequency('121.900', (m) => heard.push(m));
    f.contention = () => [6, 9];
    const made: string[] = [];
    f.pilotTransmit(0, 'DLH5AB', PUSH_A, { onTransmit: () => made.push('DLH5AB') });
    f.pilotTransmit(0, 'EWG7TK', PUSH_B, { onTransmit: () => made.push('EWG7TK') });
    f.update(0);
    expect(heard).toHaveLength(1);
    const blocked = heard[0];
    expect(blocked.blocked?.callsigns).toEqual(['DLH5AB', 'EWG7TK']);
    // The frequency does not tell who it was.
    expect(blocked.from).toBe('');
    expect(blocked.callsign).toBeUndefined();
    expect(made).toEqual([]);
    expect(f.isBusy(blocked.blocked!.seconds)).toBe(true);
    run(f, 0.1, 60);
    // Nobody answered: each called again on its own (not a second block within the cooldown), one after the other.
    const calls = heard.filter((m) => !m.blocked);
    expect(calls.map((m) => m.from)).toEqual(['DLH5AB', 'EWG7TK']);
    const end = blocked.blocked!.seconds + 0.6;
    expect(calls[0].time).toBeGreaterThanOrEqual(end + 6 - 0.05);
    expect(calls[0].time).toBeLessThan(end + 6 + 0.5);
    expect(made).toEqual(['DLH5AB', 'EWG7TK']);
  });

  it('"blocked, say again": the two stations call again right after it, the second after the first has been answered', () => {
    const heard: RadioMessage[] = [];
    const f = new Frequency('121.900', (m) => heard.push(m));
    f.contention = () => [10, 12];
    f.pilotTransmit(0, 'DLH5AB', PUSH_A);
    f.pilotTransmit(0, 'EWG7TK', PUSH_B);
    f.update(0);
    const end = heard[0].blocked!.seconds + 0.6;
    run(f, 0.1, end);
    expect(f.hasBlockedWaiting(end)).toBe(true);
    const atc = f.controllerTransmit(end + 0.5, 'Blocked, say again');
    expect(f.repeatBlocked(end + 0.5)).toEqual(['DLH5AB', 'EWG7TK']);
    expect(f.hasBlockedWaiting(end + 0.5)).toBe(false);
    run(f, end + 0.5, end + 60);
    const calls = heard.filter((m) => m.kind === 'pilot' && !m.blocked);
    expect(calls.map((m) => m.from)).toEqual(['DLH5AB', 'EWG7TK']);
    const atcEnd = end + 0.5 + Frequency.duration(atc.spoken);
    expect(calls[0].time).toBeLessThan(atcEnd + CALL_GAP_AFTER_ATC_S + 0.5);
    expect(calls[1].time).toBeGreaterThan(calls[0].time + Frequency.duration(calls[0].spoken));
    // Nothing left to repeat.
    expect(f.repeatBlocked(end + 61)).toEqual([]);
  });

  it('read-backs and urgent reports are never blocked', () => {
    const heard: RadioMessage[] = [];
    const f = new Frequency('121.900', (m) => heard.push(m));
    f.contention = () => [6, 9];
    f.pilotTransmit(0, 'DLH5AB', 'Pushback approved, Lufthansa 5AB', { priority: 10 });
    f.pilotTransmit(0, 'EWG7TK', 'Eurowings 7TK, stopping', { priority: 5 });
    run(f, 0, 20);
    expect(heard.some((m) => m.blocked)).toBe(false);
    expect(heard.map((m) => m.from)).toEqual(['DLH5AB', 'EWG7TK']);
  });
});

/** Stuttgart Ground without traffic of its own, two departures parked. */
function twoDepartures(radioMishaps = true): { sim: Simulation; a: Aircraft; b: Aircraft } {
  const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 5, generateTraffic: false, events: false, radioMishaps });
  const a = sim.traffic.spawnDeparture(900, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
  const b = sim.traffic.spawnDeparture(900, { stand: '16', callsign: 'EWG12A', type: 'A320' }) as Aircraft;
  return { sim, a, b };
}

/** Both call while the frequency is busy: they start together once it is free. */
function callTogether(sim: Simulation, a: Aircraft, b: Aircraft): void {
  sim.frequency.controllerTransmit(sim.time, 'All stations, Stuttgart Ground, expect delays for pushback of about ten minutes');
  call(sim, a, 'pushback', `Stuttgart Ground, ${sim.tel(a)}, stand 14, request pushback`);
  call(sim, b, 'pushback', `Stuttgart Ground, ${sim.tel(b)}, stand 16, request pushback`);
}

function runUntil(sim: Simulation, done: () => boolean, maxS: number): boolean {
  for (let t = 0; t < maxS * 5; t++) {
    if (done()) return true;
    sim.tick(0.2);
  }
  return done();
}

describe('radio mishaps in a session', () => {
  it('a blocked transmission: no request is shown, "blocked, say again" brings both calls', () => {
    const { sim, a, b } = twoDepartures();
    sim.forceRadioMishap = 'block';
    callTogether(sim, a, b);
    expect(runUntil(sim, () => sim.stats.blockedTransmissions === 1, 20)).toBe(true);
    expect(sim.messages.at(-1)?.blocked?.callsigns.sort()).toEqual(['DLH5AB', 'EWG12A']);
    expect(a.request).toBeNull();
    expect(b.request).toBeNull();
    sim.tick(6);
    // Answered with an aircraft selected: still meant for the two stations.
    const res = sim.transmit('blocked, say again', 'DLH5AB');
    expect(res.ok).toBe(true);
    expect(sim.stats.blockedAnswered).toBe(1);
    expect(runUntil(sim, () => a.request === 'pushback' && b.request === 'pushback', 30)).toBe(true);
    expect(sim.stats.blockedTransmissions).toBe(1);
  });

  it('without an answer both call again on their own; "say again" without a callsign also reaches them', () => {
    const { sim, a, b } = twoDepartures();
    sim.forceRadioMishap = 'block';
    callTogether(sim, a, b);
    expect(runUntil(sim, () => sim.stats.blockedTransmissions === 1, 20)).toBe(true);
    expect(runUntil(sim, () => a.request === 'pushback' && b.request === 'pushback', 40)).toBe(true);

    const s2 = twoDepartures();
    s2.sim.forceRadioMishap = 'block';
    callTogether(s2.sim, s2.a, s2.b);
    expect(runUntil(s2.sim, () => s2.sim.stats.blockedTransmissions === 1, 20)).toBe(true);
    expect(s2.sim.transmit('say again').ok).toBe(true);
    expect(s2.sim.stats.blockedAnswered).toBe(1);
    // With a callsign it is the usual "say again" to that pilot.
    expect(s2.sim.transmit('DLH5AB say again').ok).toBe(true);
    expect(s2.sim.stats.blockedAnswered).toBe(1);
  });

  it('"station calling, say again" with nothing blocked is a hint, not an instruction', () => {
    const { sim } = twoDepartures();
    const res = sim.transmit('station calling Stuttgart Ground, say again');
    expect(res.ok).toBe(false);
    expect(res.hint).toMatch(/No blocked transmission/);
  });

  it('only with the option, never in a tutorial; at most BLOCK_CHANCE_MAX per start', () => {
    const off = twoDepartures(false).sim;
    const on = twoDepartures(true).sim;
    let blocks = 0;
    for (let i = 0; i < 2000; i++) {
      expect(contention(off, 'DLH5AB', 'EWG12A', 6, i)).toBeUndefined();
      if (contention(on, 'DLH5AB', 'EWG12A', 6, i)) blocks++;
    }
    expect(blocks).toBeGreaterThan(2000 * BLOCK_CHANCE_MAX * 0.6);
    expect(blocks).toBeLessThan(2000 * BLOCK_CHANCE_MAX * 1.4);
    on.readbackErrors = 'off';
    for (let i = 0; i < 500; i++) expect(contention(on, 'DLH5AB', 'EWG12A', 6, i)).toBeUndefined();
  });

  it('a crew asks for a long instruction again; nothing is executed until it is repeated', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 5, generateTraffic: false, events: false, radioMishaps: true });
    const a = sim.traffic.spawnDeparture(5, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    expect(runUntil(sim, () => a.request === 'pushback', 900)).toBe(true);
    sim.tick(3);
    sim.transmit('DLH5AB push and start approved');
    expect(runUntil(sim, () => a.request === 'taxi', 300)).toBe(true);
    sim.tick(4);
    // A short or urgent instruction is not asked for again, even when forced.
    sim.forceRadioMishap = 'repeat';
    sim.transmit('DLH5AB hold position');
    for (let i = 0; i < 6; i++) sim.tick(1);
    expect(sim.forceRadioMishap).toBe('repeat');
    sim.transmit('DLH5AB taxi to holding point A');
    for (let i = 0; i < 10; i++) sim.tick(1);
    expect(sim.messages.filter((m) => m.from === 'DLH5AB').at(-1)?.text).toBe('Say again the taxi instructions, Lufthansa 5AB');
    expect(a.route).toBeNull();
    expect(a.request).toBe('taxi');
    expect(sim.stats.repeatRequests).toBe(1);
    sim.transmit('DLH5AB taxi to holding point A');
    for (let i = 0; i < 10; i++) sim.tick(1);
    expect(sim.messages.filter((m) => m.from === 'DLH5AB').at(-1)?.text).toMatch(/^Taxi to holding point A/);
    expect(a.routeDestination).toMatchObject({ kind: 'holdingPoint', name: 'A' });
  });
});
