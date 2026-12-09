import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { headOnPartner, resolveOptions } from '../src/core/conflicts';
import { Simulation } from '../src/core/simulation';
import { EDDS } from '../src/data/airports/edds';

function makeSim(runway = '25') {
  return new Simulation({ airport: EDDS, position: 'GND', runway, density: 'medium', seed: 42, generateTraffic: false });
}

/** Runs the simulation until `cond` is true or `maxSeconds` elapse. */
function runUntil(sim: Simulation, cond: () => boolean, maxSeconds = 900): boolean {
  for (let t = 0; t < maxSeconds; t += 1) {
    if (cond()) return true;
    sim.tick(1);
  }
  return cond();
}

function lastPilotMessage(sim: Simulation, callsign: string): string {
  const msgs = sim.messages.filter((m) => m.kind === 'pilot' && m.from === callsign);
  return msgs[msgs.length - 1]?.text ?? '';
}

describe('departure flow', () => {
  it('push, taxi, handoff and take-off', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    expect(ac).toBeDefined();

    expect(runUntil(sim, () => ac.request === 'pushback')).toBe(true);
    expect(lastPilotMessage(sim, 'DLH5AB')).toMatch(/Stuttgart Ground, Lufthansa 5AB, stand 14, information [A-Z], request (pushback|push and start)/);

    sim.transmit('DLH5AB pushback approved facing east');
    expect(runUntil(sim, () => lastPilotMessage(sim, 'DLH5AB').startsWith('Pushback approved'), 10)).toBe(true);
    expect(runUntil(sim, () => ac.phase === 'startup')).toBe(true);
    // nose roughly east after pushback (runway heading ~074)
    expect(Math.abs(((ac.heading - 74 + 540) % 360) - 180)).toBeLessThan(15);

    expect(runUntil(sim, () => ac.request === 'taxi')).toBe(true);
    sim.transmit('DLH5AB taxi to holding point A via M H N');
    expect(runUntil(sim, () => /Taxi to holding point A via M, H, N, Lufthansa 5AB/.test(lastPilotMessage(sim, 'DLH5AB')), 10)).toBe(true);
    expect(runUntil(sim, () => ac.phase === 'holding', 900)).toBe(true);

    expect(runUntil(sim, () => ac.request === 'handoff', 60)).toBe(true);
    sim.transmit('DLH5AB contact tower 118.805');
    expect(runUntil(sim, () => ac.frequency === 'TWR', 15)).toBe(true);
    expect(sim.stats.departuresHandedOff).toBe(1);

    expect(runUntil(sim, () => !sim.aircraft.includes(ac), 600)).toBe(true);
    expect(sim.stats.departuresAirborne).toBe(1);
    expect(sim.incidents).toEqual([]);
  });

  it('pilot rejects a route that does not exist', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB push and start approved');
    runUntil(sim, () => ac.request === 'taxi');
    // K is at the far end of the airport: no connection a crew would fill in on its own.
    sim.transmit('DLH5AB taxi to holding point A via K');
    runUntil(sim, () => lastPilotMessage(sim, 'DLH5AB').includes('unable'), 10);
    expect(lastPilotMessage(sim, 'DLH5AB')).toMatch(/unable to follow route via K/i);
  });

  it('pilot fills in a connecting taxiway the instruction leaves out and reads back the whole route', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB push and start approved facing east');
    runUntil(sim, () => ac.request === 'taxi', 400);
    sim.transmit('DLH5AB taxi to holding point A via S');
    expect(runUntil(sim, () => /Taxi to holding point A via (M, )?L2, S,/i.test(lastPilotMessage(sim, 'DLH5AB')), 10)).toBe(true);
  });

  it('pilot says again on gibberish', () => {
    const sim = makeSim();
    sim.traffic.spawnDeparture(200, { stand: '14', callsign: 'DLH5AB', type: 'A320' });
    sim.transmit('DLH5AB banana split');
    runUntil(sim, () => lastPilotMessage(sim, 'DLH5AB') !== '', 10);
    expect(lastPilotMessage(sim, 'DLH5AB')).toBe('Say again, Lufthansa 5AB?');
  });
});

describe('arrival flow', () => {
  it('lands, vacates, calls ground and parks', () => {
    const sim = makeSim();
    // The normal flow: no crew mistakes (a wrong turn on the way in would stop it short of the stand).
    sim.readbackErrors = 'off';
    const ac = sim.traffic.spawnArrival(4, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
    expect(ac.phase).toBe('approach');
    expect(runUntil(sim, () => ac.request === 'taxiIn', 400)).toBe(true);
    // (Runway 25 with 13 kt tailwind in this session: the roll-out is longer, up to H.)
    expect(lastPilotMessage(sim, 'EWG7TK')).toMatch(/vacated runway 25 via [A-H]/);
    const stand = ac.assignedStand!;
    expect(stand).toBeDefined();
    sim.transmit(`EWG7TK taxi to stand ${stand}`);
    expect(runUntil(sim, () => ac.phase === 'arrived', 900)).toBe(true);
    expect(sim.stats.arrivalsParked).toBe(1);
  });

  it('only finds out on arrival that the stand is occupied', () => {
    const sim = makeSim();
    sim.traffic.spawnDeparture(3600, { stand: '14', callsign: 'DLH5AB', type: 'A320' });
    const ac = sim.traffic.spawnArrival(4, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'taxiIn', 400)).toBe(true);
    sim.transmit('EWG7TK taxi to stand 14');
    runUntil(sim, () => lastPilotMessage(sim, 'EWG7TK').startsWith('Taxi to stand 14'), 20);
    // The crew can't know that the stand is taken: it reads back ...
    expect(lastPilotMessage(sim, 'EWG7TK')).toMatch(/^Taxi to stand 14/);
    // ... and only reports it when it sees the stand.
    expect(runUntil(sim, () => /stand 14 is occupied, request another stand/.test(lastPilotMessage(sim, 'EWG7TK')), 900)).toBe(true);
    expect(ac.request).toBe('route');
    runUntil(sim, () => ac.speed === 0, 30);
    const stand = sim.airport.stand('14')!;
    expect(Math.hypot(ac.pos.x - stand.pos.x, ac.pos.y - stand.pos.y)).toBeGreaterThan(40);
    const other = sim.freeStands(ac.type.wingspanM)[0].id;
    sim.transmit(`EWG7TK taxi to stand ${other}`);
    expect(runUntil(sim, () => ac.phase === 'arrived', 900)).toBe(true);
    expect(ac.stand).toBe(other);
  });
});

describe('runway crossing', () => {
  it('stops at the runway holding point until cleared to cross', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '102', callsign: 'THY1734', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('THY1734 push and start approved facing east');
    runUntil(sim, () => ac.request === 'taxi');
    sim.transmit('THY1734 taxi to holding point H via V W');
    expect(runUntil(sim, () => ac.request === 'crossing', 600)).toBe(true);
    expect(ac.stoppedAt?.holdingPoint).toBe('W');
    expect(lastPilotMessage(sim, 'THY1734')).toMatch(/holding short runway 25 at W/);
    sim.tick(30);
    expect(ac.speed).toBe(0);
    sim.transmit('THY1734 cross runway 25');
    expect(runUntil(sim, () => ac.phase === 'holding', 300)).toBe(true);
    expect(sim.incidents).toEqual([]);
  });
});

describe('separation', () => {
  it('a taxiing aircraft stops behind another one', () => {
    const sim = makeSim();
    const a = sim.traffic.spawnDeparture(2, { stand: '12', callsign: 'DLH1AA', type: 'A320' }) as Aircraft;
    const b = sim.traffic.spawnDeparture(2, { stand: '15', callsign: 'DLH2BB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => a.request === 'pushback' && b.request === 'pushback');
    sim.transmit('DLH1AA push and start approved facing east');
    sim.transmit('DLH2BB push and start approved facing east');
    runUntil(sim, () => a.request === 'taxi' && b.request === 'taxi', 400);
    sim.transmit('DLH2BB taxi to holding point A via M H N');
    sim.tick(5);
    sim.transmit('DLH1AA taxi to holding point A via M H N');
    runUntil(sim, () => a.phase === 'holding' || b.phase === 'holding', 900);
    runUntil(sim, () => false, 120);
    expect(sim.incidents.filter((i) => i.type === 'collision')).toEqual([]);
    expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y)).toBeGreaterThan(35);
  });
});

describe('full traffic smoke test', () => {
  it('runs an hour of unattended traffic without throwing', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '07', density: 'heavy', seed: 7 });
    for (let t = 0; t < 3600; t++) sim.tick(1);
    expect(sim.aircraft.length).toBeGreaterThan(0);
    // unattended pilots keep calling
    expect(sim.messages.filter((m) => m.kind === 'pilot').length).toBeGreaterThan(10);
  });
});

describe('routing realism (feedback round 1)', () => {
  it('arrivals never turn back towards the runway when taxi starts', () => {
    for (const rwy of ['25', '07']) {
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const sim = new Simulation({ airport: EDDS, position: 'GND', runway: rwy, density: 'medium', seed, generateTraffic: false, events: false });
        const ac = sim.traffic.spawnArrival(4, { callsign: 'EWG7TK', type: 'A320' }) as Aircraft;
        runUntil(sim, () => ac.request === 'taxiIn', 400);
        sim.transmit(`EWG7TK taxi to stand ${ac.assignedStand}`);
        let last = ac.heading;
        for (let i = 0; i < 150; i++) {
          sim.tick(0.2);
          const d = Math.abs(((ac.heading - last + 540) % 360) - 180);
          expect(d, `${rwy}/${seed} heading jump`).toBeLessThan(60);
          last = ac.heading;
        }
      }
    }
  });

  it('after pushing facing west the aircraft taxis west and never plans a U-turn', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB push and start approved facing west');
    runUntil(sim, () => ac.request === 'taxi', 400);
    sim.transmit('DLH5AB taxi to holding point K via L3, O');
    sim.tick(5);
    expect(ac.route?.taxiways).toEqual(['M', 'L3', 'O', 'K']);
    expect(ac.route?.requiresUTurn).toBe(false);
    sim.transmit('DLH5AB taxi to runway 25');
    sim.tick(5);
    expect(ac.route?.requiresUTurn).toBe(false);
    expect(ac.route?.taxiways.slice(0, 2)).toEqual(['M', 'L3']);
    expect(ac.route?.taxiways).not.toContain('L2');
  });
});

describe('extended phraseology', () => {
  it('cancels a pushback before the tug moves', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB pushback approved');
    sim.tick(2);
    sim.transmit('DLH5AB cancel pushback');
    runUntil(sim, () => lastPilotMessage(sim, 'DLH5AB').startsWith('Pushback cancelled'), 10);
    expect(ac.phase).toBe('parked');
  });

  it('stops and continues a pushback', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB pushback approved');
    runUntil(sim, () => ac.speed > 1, 60);
    sim.transmit('DLH5AB stop pushback');
    sim.tick(8);
    expect(ac.speed).toBe(0);
    sim.transmit('DLH5AB continue pushback');
    runUntil(sim, () => ac.phase === 'startup', 200);
    expect(ac.phase).toBe('startup');
  });

  it('assigns queue numbers and suppresses reminders', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'CFG11', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('CFG11 number 2 for pushback');
    runUntil(sim, () => lastPilotMessage(sim, 'CFG11').startsWith('Number 2 for pushback'), 10);
    const calls = sim.messages.filter((m) => m.from === 'CFG11').length;
    sim.tick(140);
    expect(sim.messages.filter((m) => m.from === 'CFG11').length).toBe(calls);
    expect(ac.sequence?.number).toBe(2);
  });

  it('accepts an incomplete taxi instruction with a clearance limit', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB push and start approved facing east');
    runUntil(sim, () => ac.request === 'taxi', 400);
    sim.transmit('DLH5AB taxi via M, L2, N, hold short of H');
    runUntil(sim, () => /Taxi via M, L2, N, hold short of taxiway H/.test(lastPilotMessage(sim, 'DLH5AB')), 10);
    runUntil(sim, () => ac.stoppedAt?.kind === 'destination', 400);
    const nH = sim.airport.node('N_H').pos;
    const d = Math.hypot(ac.pos.x - nH.x, ac.pos.y - nH.y);
    // The nose 40 m from the centre line of H.
    expect(d).toBeGreaterThan(55);
    expect(d).toBeLessThan(75);
    sim.transmit('DLH5AB taxi to holding point A via N');
    runUntil(sim, () => ac.phase === 'holding', 600);
    expect(ac.stoppedAt?.holdingPoint).toBe('A');
  });

  it('refuses a route that needs an airliner to turn around', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB push and start approved facing west');
    runUntil(sim, () => ac.request === 'taxi', 400);
    sim.transmit('DLH5AB taxi via M, L2, N, hold short of H');
    expect(runUntil(sim, () => /cannot turn around/.test(lastPilotMessage(sim, 'DLH5AB')), 30)).toBe(true);
    expect(ac.phase).not.toBe('taxi');
  });

  it('answers whether it is able for an intersection departure', () => {
    const sim = makeSim();
    const jet = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DCMGB', type: 'C56X' }) as Aircraft;
    const heavy = sim.traffic.spawnDeparture(2, { stand: '12', callsign: 'THY1734', type: 'A332' }) as Aircraft;
    void jet;
    void heavy;
    sim.transmit('DCMGB advise able for departure from intersection D');
    expect(runUntil(sim, () => /^Affirm, able intersection D/.test(lastPilotMessage(sim, 'DCMGB')), 20)).toBe(true);
    sim.transmit('THY1734 are you able intersection D');
    expect(runUntil(sim, () => /^Negative, we require full length/.test(lastPilotMessage(sim, 'THY1734')), 20)).toBe(true);
  });

  it('refuses taxi to an intersection that is too short', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'THY1734', type: 'A332' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('THY1734 push and start approved facing east');
    runUntil(sim, () => ac.request === 'taxi', 400);
    sim.transmit('THY1734 taxi to holding point D via M, H, N');
    expect(runUntil(sim, () => /Unable intersection D, we require full length/.test(lastPilotMessage(sim, 'THY1734')), 20)).toBe(true);
  });

  it('lets the AI Tower move on a departure stranded short of the holding point', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB push and start approved facing east');
    runUntil(sim, () => ac.request === 'taxi', 400);
    sim.transmit('DLH5AB taxi via M, H, N, hold short of A');
    runUntil(sim, () => ac.stoppedAt?.kind === 'destination', 900);
    sim.transmit('DLH5AB contact tower');
    runUntil(sim, () => ac.frequency === 'TWR', 20);
    // Tower either taxis it on to the holding point or sends it back to Ground - it never stays stuck.
    expect(runUntil(sim, () => ac.phase === 'holding' || ac.frequency === 'GND' || !sim.aircraft.includes(ac), 400)).toBe(true);
  });

  it('tows the aircraft back onto the stand when a moving pushback is cancelled', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB pushback approved facing east');
    runUntil(sim, () => ac.phase === 'pushback' && ac.speed > 0.5, 200);
    sim.transmit('DLH5AB cancel pushback');
    expect(runUntil(sim, () => ac.phase === 'parked', 300)).toBe(true);
    expect(ac.stand).toBe('14');
  });

  it('executes conditional clearances behind traffic described by type', () => {
    const sim = makeSim();
    const a = sim.traffic.spawnDeparture(2, { stand: '12', callsign: 'DLH1AA', type: 'A321' }) as Aircraft;
    const b = sim.traffic.spawnDeparture(2, { stand: '10', callsign: 'EWG2BB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => a.request === 'pushback' && b.request === 'pushback');
    sim.transmit('EWG2BB push and start approved facing east');
    runUntil(sim, () => b.request === 'taxi', 400);
    sim.transmit('EWG2BB taxi to holding point A via M, H, N');
    runUntil(sim, () => b.speed > 3, 60);
    sim.transmit('DLH1AA behind the A320 passing from left to right, push and start approved facing east');
    runUntil(sim, () => /^Behind the A320 passing from left to right, push and start approved, facing east/.test(lastPilotMessage(sim, 'DLH1AA')), 10);
    expect(a.giveWayTo).toBe('EWG2BB');
    runUntil(sim, () => a.phase === 'startup', 400);
    expect(sim.incidents).toEqual([]);
  });
});

describe('ATIS and runway change', () => {
  it('chooses the runway from the wind and changes it via the ATIS', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', density: 'light', seed: 5, generateTraffic: false });
    expect(['25', '07']).toContain(sim.runway);
    const dep = sim.traffic.spawnDeparture(600, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    const before = sim.atis.letter;
    const other = sim.runway === '25' ? '07' : '25';
    sim.updateAtis({ runway: other, wind: { direction: other === '25' ? 250 : 70, speedKt: 10 } });
    expect(sim.runway).toBe(other);
    expect(sim.atis.letter).not.toBe(before);
    expect(dep.flightPlan.runway).toBe(other);
    expect(dep.flightPlan.sid?.endsWith(other === '25' ? 'B' : 'H')).toBe(true);
  });
});

describe('special events', () => {
  it('medical arrival: parked quickly earns a bonus', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnArrival(4, { callsign: 'EWG7TK', type: 'A320', medical: true }) as Aircraft;
    runUntil(sim, () => ac.request === 'taxiIn', 400);
    expect(lastPilotMessage(sim, 'EWG7TK')).toMatch(/PAN PAN, medical emergency/);
    sim.transmit(`EWG7TK taxi to stand ${ac.assignedStand}`);
    runUntil(sim, () => ac.phase === 'arrived', 600);
    expect(sim.stats.emergenciesHandled).toBe(1);
    expect(sim.stats.bonus).toBe(15);
  });

  it('rejected take-off: aircraft vacates and calls Ground', () => {
    const sim = makeSim();
    const ac = sim.traffic.spawnDeparture(2, { stand: '14', callsign: 'DLH5AB', type: 'A320' }) as Aircraft;
    runUntil(sim, () => ac.request === 'pushback');
    sim.transmit('DLH5AB push and start approved facing east');
    runUntil(sim, () => ac.request === 'taxi', 400);
    sim.transmit('DLH5AB taxi to holding point A via M, H, N');
    runUntil(sim, () => ac.request === 'handoff', 900);
    sim.transmit('DLH5AB contact tower');
    runUntil(sim, () => ac.phase === 'takeoff', 400);
    ac.rejectAtSpeed = 40; // force the event
    runUntil(sim, () => ac.request !== null && ac.frequency === 'GND', 400);
    expect(ac.rejectedTakeoff).toBe(true);
    expect(sim.stats.rejectedTakeoffs).toBe(1);
    expect(lastPilotMessage(sim, 'DLH5AB')).toMatch(/rejected take-off/);
  });
});

describe('tower flow', () => {
  it('keeps departures moving with arrivals mixed in (no go-arounds with sensible Ground work)', () => {
    // Several sessions: a single seed can run into an unlucky series of head-on conflicts.
    let departures = 0;
    const waits: number[] = [];
    for (const seed of [3, 4, 6]) {
      const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed, events: false });
      const reached = new Map<string, number>();
      const resolved = new Map<string, number>();
      runSession(sim, reached, resolved, waits);
      departures += sim.stats.departuresAirborne;
      expect(sim.stats.goArounds).toBeLessThanOrEqual(1);
    }
    const avg = waits.reduce((a, b) => a + b, 0) / Math.max(1, waits.length);
    expect(departures / 3).toBeGreaterThan(9);
    // Mean wait at the holding point (Tower queue). With the one-way flows (N eastbound) departures reach A
    // in tighter bunches, so the queue is a bit longer (about 160 s here) for the same throughput.
    expect(avg).toBeLessThan(180);
  }, 90000);
});

/** One hour with a simple scripted Ground controller (approves, taxis on the standard routes, resolves head-ons). */
function runSession(sim: Simulation, reached: Map<string, number>, resolved: Map<string, number>, waits: number[]): void {
  for (let t = 0; t < 3600; t++) {
    sim.tick(1);
    for (const ac of sim.aircraft) {
      if (ac.phase === 'holding' && !reached.has(ac.callsign)) reached.set(ac.callsign, sim.time);
      if (ac.phase === 'lineup' && (reached.get(ac.callsign) ?? -1) > 0) {
        waits.push(sim.time - reached.get(ac.callsign)!);
        reached.set(ac.callsign, -1);
      }
      if (!ac.request || sim.time - ac.lastCallAt < 3 || sim.time - ac.lastCallAt > 4) continue;
      if (ac.request === 'pushback' && !sim.aircraft.some((o) => o !== ac && o.phase === 'taxi' && Math.hypot(o.pos.x - ac.pos.x, o.pos.y - ac.pos.y) < 250)) {
        sim.transmit(`${ac.callsign} push and start approved`);
      }
      if (ac.request === 'taxi') sim.transmit(`${ac.callsign} taxi to runway 25`);
      if (ac.request === 'taxiIn') sim.transmit(`${ac.callsign} taxi to stand ${ac.assignedStand ?? sim.freeStands(ac.type.wingspanM)[0]?.id}`);
      if (ac.request === 'handoff') sim.transmit(`${ac.callsign} contact tower`);
      // Tows (slow, 8 kt) only into a gap: nothing taxiing or pushing on the apron nearby.
      if (ac.request === 'tow' && !sim.aircraft.some((o) => o !== ac && ['taxi', 'pushback'].includes(o.phase) && Math.hypot(o.pos.x - ac.pos.x, o.pos.y - ac.pos.y) < 700)) sim.transmit(`${ac.callsign} tow approved`);
      // Head-on: resolve it like a Ground controller (one aircraft turns off via another taxiway).
      if (ac.request === 'blocked') {
        // Resolve each conflict once (not again while a tug is coming).
        const other = headOnPartner(sim, ac);
        const busy = (a: Aircraft) => (a.tugUntil ?? 0) > sim.time || sim.time - (resolved.get(a.callsign) ?? -Infinity) < 120;
        const opt = other && !busy(ac) && !busy(other) && resolveOptions(sim, ac, other)[0];
        if (opt) {
          sim.transmit(`${opt.aircraft.callsign} ${opt.instruction}`);
          resolved.set(ac.callsign, sim.time).set(other.callsign, sim.time);
        }
      }
    }
  }
}

describe('stand allocation', () => {
  it('keeps wide-bodies off code C taxilanes and stands', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 42, generateTraffic: false });
    // Taxilane M east of H is code C: no wide-body on 30-36 / 60-65; the wide-body positions on Apron North and South.
    const wide = sim.freeStands(60.3).map((s) => s.id).sort();
    expect(wide).toEqual(['206', '207', '24A', '26A', '28A', '71A', '74A', '9', '9A']);
  });

  it('keeps the stand next to a wide-body free (wingtip clearance)', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 42, generateTraffic: false });
    sim.traffic.spawnDeparture(600, { stand: '71A', callsign: 'THY635', type: 'A332' });
    const free = sim.freeStands(35.8).map((s) => s.id);
    expect(free).not.toContain('71');
    expect(free).not.toContain('72');
    expect(free).toContain('73');
    expect(sim.standNeighbourConflict('72', 35.8)?.stand.id).toBe('71A');
    // ... and a narrow-body on 74 blocks the wide-body position 74A
    sim.traffic.spawnDeparture(600, { stand: '74', callsign: 'DLH5AB', type: 'A320' });
    expect(sim.freeStands(60.3).map((s) => s.id)).not.toContain('74A');
  });

  it('never parks aircraft with overlapping wings', () => {
    for (const seed of [1, 2, 3, 4]) {
      const sim = new Simulation({ airport: EDDS, position: 'GND', density: 'heavy', seed, scenario: { heavyLevel: 3 } });
      for (let t = 0; t < 900; t++) {
        sim.tick(1);
        const parked = sim.aircraft.filter((a) => (a.phase === 'parked' || a.phase === 'arrived') && a.stand);
        for (const a of parked) {
          expect(a.type.wingspanM).toBeLessThanOrEqual(sim.airport.stand(a.stand!)!.maxWingspanM);
          for (const b of parked) {
            if (a !== b) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y)).toBeGreaterThan((a.type.wingspanM + b.type.wingspanM) / 2 + 4);
          }
        }
      }
    }
  }, 60000);
});

describe('ATIS', () => {
  it('transition level follows the QNH (transition altitude 5000 ft)', () => {
    const sim = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'light', seed: 1, generateTraffic: false });
    expect(sim.transitionLevel(1013)).toBe(60);
    expect(sim.transitionLevel(1028)).toBe(60);
    expect(sim.transitionLevel(1012)).toBe(70);
    expect(sim.transitionLevel(980)).toBe(70);
    expect(sim.transitionLevel(975)).toBe(80);
    expect(sim.atisText()).toMatch(/Transition level (60|70)\./);
  });
});

describe('traffic density', () => {
  it('heavy starts busy: more departures on the stands, ready sooner, and three arrivals already on final', () => {
    const medium = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'medium', seed: 5, events: false });
    const heavy = new Simulation({ airport: EDDS, position: 'GND', runway: '25', density: 'heavy', seed: 5, events: false });
    const deps = (s: Simulation) => s.aircraft.filter((a) => a.category === 'departure');
    const arrs = (s: Simulation) => s.aircraft.filter((a) => a.category === 'arrival');
    expect(deps(heavy).length).toBeGreaterThanOrEqual(Math.round(26 * 0.7) - 2);
    expect(deps(heavy).length).toBeGreaterThan(deps(medium).length);
    // Ready within the first 15 minutes (the first calls 45 s apart can push the last ones a little later).
    expect(Math.max(...deps(heavy).map((a) => a.readyAt))).toBeLessThan(20 * 60);
    expect(arrs(medium).length).toBe(1);
    const d = arrs(heavy).map((a) => heavy.distanceToThresholdNm(a)).sort((x, y) => x - y);
    expect(d.length).toBe(3);
    expect(d[1] - d[0]).toBeCloseTo(7, 0);
    expect(d[2] - d[1]).toBeCloseTo(7, 0);
  });
});
