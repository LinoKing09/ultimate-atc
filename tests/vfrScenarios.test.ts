import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { Simulation } from '../src/core/simulation';
import { zonedTime } from '../src/core/time';
import { EDDS } from '../src/data/airports/edds';
import { KJAC } from '../src/data/airports/kjac';
import { circuitPosition, pointPos, vfrPoint } from '../src/core/vfr';

// Every VFR instruction of the phraseology table, flown: what the crew reads back and what it then does.

const SUMMER_DAY = new Date('2026-07-01T12:00:00Z');

function runUntil(sim: Simulation, cond: () => boolean, max = 900): boolean {
  for (let t = 0; t < max && !cond(); t++) sim.tick(1);
  return cond();
}
function log(sim: Simulation): string {
  return sim.messages.map((m) => `${Math.round(m.time ?? 0)} ${m.from}: ${m.text}`).join('\n');
}
function lastSaid(sim: Simulation, cs: string): string {
  return sim.messages.filter((m) => m.kind === 'pilot' && m.from === cs).at(-1)?.text ?? '';
}
/** Runs until the crew says something matching `re` (the radio log in the failure message). */
function hears(sim: Simulation, cs: string, re: RegExp, max = 900): void {
  const ok = runUntil(sim, () => re.test(lastSaid(sim, cs)), max);
  if (!ok) throw new Error(`${cs} did not say ${re}:\n${log(sim)}`);
}
function must(sim: Simulation, cond: () => boolean, max: number, what: string): void {
  if (!runUntil(sim, cond, max)) throw new Error(`${what}:\n${log(sim)}`);
}
function stuttgart(runway = '25', position: 'TWR' | 'GND' = 'TWR', positions?: ('GND' | 'TWR')[]): Simulation {
  return new Simulation({ airport: EDDS, position, positions, runway, density: 'medium', seed: 11, events: false, generateTraffic: false, vfrTraffic: true, startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });
}
function jackson(position: 'TWR' | 'GND' = 'TWR'): Simulation {
  return new Simulation({ airport: KJAC, position, runway: '19', density: 'medium', seed: 4, events: false, generateTraffic: false, vfrTraffic: true, startTime: zonedTime('1000', KJAC.timeZone!, SUMMER_DAY) });
}
/** The legs a flight flies, in order (each once per change). */
function legs(sim: Simulation, ac: Aircraft, until: () => boolean, max: number): string[] {
  const out: string[] = [];
  for (let t = 0; t < max && !until(); t++) {
    sim.tick(1);
    const leg = ac.phase === 'vfr' ? `${ac.vfr?.stage}/${ac.vfr?.leg ?? '-'}` : ac.phase;
    if (out.at(-1) !== leg) out.push(leg);
  }
  return out;
}
/** A circuit flight from apron GA2, airborne on its upwind (user Tower). */
function circuitFlight(sim: Simulation, cs: string, circuits = 2): Aircraft {
  const ac = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'circuits', callsign: cs, type: 'C172' }) as Aircraft;
  ac.vfr!.circuitsLeft = circuits;
  ac.vfr!.intention = circuits > 1 ? 'touchAndGo' : 'fullStop';
  must(sim, () => ac.request === 'departure', 1800, `${cs} never ready for departure`);
  sim.transmit(`${cs} runway ${ac.vfr!.runway} cleared for take-off`);
  must(sim, () => ac.phase === 'vfr', 600, `${cs} did not get airborne`);
  return ac;
}

describe('VFR arrivals: the ways into the circuit (Stuttgart, ICAO)', () => {
  it('join base: from the point straight to the base leg, then lands', () => {
    const sim = stuttgart();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    must(sim, () => ac.request === 'vfrEntry', 60, 'no initial call');
    sim.transmit('DEABC enter control zone via sierra, report sierra');
    hears(sim, 'DEABC', /^DEABC, SIERRA$/, 900);
    sim.transmit('DEABC join base runway 25');
    hears(sim, 'DEABC', /join left base runway 25/i, 30);
    const flown = legs(sim, ac, () => ac.phase === 'approach', 900);
    expect(flown).toContain('circuit/base');
    expect(flown).not.toContain('circuit/downwind');
    sim.transmit('DEABC runway 25 cleared to land');
    must(sim, () => ac.request === 'vacated', 600, 'did not land and vacate');
    expect(sim.stats.goArounds).toBe(0);
  });

  it('holding outside the zone: cleared in late, it leaves the orbit for the point', () => {
    const sim = stuttgart();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    must(sim, () => !!ac.vfr?.orbit?.hold, 900, 'never held outside the zone');
    sim.transmit('DEABC enter control zone via sierra');
    hears(sim, 'DEABC', /enter control zone via SIERRA/i, 30);
    must(sim, () => ac.vfr?.stage === 'joining', 300, 'still orbiting after the entry clearance');
    expect(ac.vfr?.orbit).toBeUndefined();
  });

  it('a point abeam, closer than the turn diameter: the crew flies on and turns back to it (no circling round it)', () => {
    const sim = stuttgart();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    must(sim, () => ac.request === 'vfrEntry', 60, 'no initial call');
    sim.transmit('DEABC enter control zone via sierra');
    hears(sim, 'DEABC', /enter control zone via SIERRA/i, 30);
    // 1100 m east of the point, heading north: the point lies abeam, inside the turn circle (about 1 km radius).
    const p = pointPos(sim, vfrPoint(sim, 'S')!);
    ac.pos = { x: p.x + 1100, y: p.y };
    ac.heading = 0;
    ac.vfr!.orbit = undefined;
    must(sim, () => ac.vfr?.stage === 'joining', 300, 'circled round SIERRA');
  });

  it('straight-in: from ECHO onto the final without a circuit', () => {
    const sim = stuttgart();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'E' }) as Aircraft;
    must(sim, () => ac.request === 'vfrEntry', 60, 'no initial call');
    sim.transmit('DEABC enter control zone via echo, not above 3000 feet');
    hears(sim, 'DEABC', /enter control zone via ECHO, not above 3000 feet/i, 30);
    sim.transmit('DEABC make straight-in runway 25');
    hears(sim, 'DEABC', /make straight-in runway 25/i, 30);
    const flown = legs(sim, ac, () => ac.phase === 'approach', 1200);
    expect(flown).not.toContain('circuit/downwind');
    expect(flown).not.toContain('circuit/base');
    hears(sim, 'DEABC', /final runway 25/i, 600);
    sim.transmit('DEABC runway 25 cleared to land');
    must(sim, () => ac.request === 'vacated', 600, 'did not land and vacate');
  });

  it('runway 07: a right-hand downwind (the standard side, south of the runway)', () => {
    const sim = stuttgart('07');
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    must(sim, () => ac.request === 'vfrEntry', 60, 'no initial call');
    sim.transmit('DEABC enter control zone via sierra');
    sim.transmit('DEABC join right-hand downwind runway 07');
    hears(sim, 'DEABC', /join right downwind runway 07/i, 60);
    must(sim, () => ac.vfr?.leg === 'downwind' && ac.vfr.stage === 'circuit', 1200, 'never on the downwind');
    // South of the runway (the runway lies about along y = 0.29 x).
    expect(ac.pos.y).toBeLessThan(ac.pos.x * 0.29 - 800);
    hears(sim, 'DEABC', /downwind runway 07, for full stop landing/i, 600);
    sim.transmit('DEABC runway 07 cleared to land');
    must(sim, () => ac.request === 'vacated', 900, 'did not land and vacate');
  });
});

describe('VFR in the circuit (Stuttgart, ICAO)', () => {
  it('orbit: a 360-degree turn on the downwind, then on with the circuit', () => {
    const sim = stuttgart();
    const ac = circuitFlight(sim, 'DEXYZ', 1);
    must(sim, () => ac.vfr?.leg === 'downwind', 600, 'never on the downwind');
    sim.transmit('DEXYZ make one orbit right');
    hears(sim, 'DEXYZ', /orbit right/i, 30);
    expect(ac.vfr?.orbit).toBeDefined();
    const start = { ...ac.pos };
    let turned = 0;
    let last = ac.heading;
    for (let t = 0; t < 200 && ac.vfr?.orbit; t++) {
      sim.tick(1);
      turned += ((ac.heading - last + 540) % 360) - 180;
      last = ac.heading;
    }
    expect(ac.vfr?.orbit).toBeUndefined();
    expect(turned).toBeGreaterThan(340);
    // Back about where it started, still on the downwind.
    expect(Math.hypot(ac.pos.x - start.x, ac.pos.y - start.y)).toBeLessThan(800);
    expect(ac.vfr?.leg).toBe('downwind');
    hears(sim, 'DEXYZ', /downwind runway 25, for full stop landing/i, 600);
    sim.transmit('DEXYZ runway 25 cleared to land');
    must(sim, () => ac.request === 'vacated', 600, 'did not land and vacate');
  });

  it('report base / report final: the crew reports there', () => {
    const sim = stuttgart();
    const ac = circuitFlight(sim, 'DEXYZ', 1);
    sim.transmit('DEXYZ report base');
    hears(sim, 'DEXYZ', /report base/i, 30);
    hears(sim, 'DEXYZ', /^DEXYZ, base runway 25/i, 900);
    expect(ac.vfr?.leg).toBe('base');
    sim.transmit('DEXYZ report final');
    hears(sim, 'DEXYZ', /report final/i, 30);
    hears(sim, 'DEXYZ', /^DEXYZ, final runway 25/i, 300);
    sim.transmit('DEXYZ runway 25 cleared to land');
    must(sim, () => ac.request === 'vacated', 600, 'did not land and vacate');
  });

  it('extend downwind on base: "unable, we are already on base"', () => {
    const sim = stuttgart();
    const ac = circuitFlight(sim, 'DEXYZ', 1);
    must(sim, () => ac.vfr?.leg === 'base', 900, 'never on base');
    sim.transmit('DEXYZ extend downwind');
    hears(sim, 'DEXYZ', /unable, we are already on base/i, 30);
  });

  it('cleared for the option: a touch-and-go', () => {
    const sim = stuttgart();
    const ac = circuitFlight(sim, 'DEXYZ', 2);
    hears(sim, 'DEXYZ', /downwind runway 25, for touch and go/i, 900);
    sim.transmit('DEXYZ runway 25, cleared for the option');
    hears(sim, 'DEXYZ', /cleared for the option runway 25/i, 30);
    must(sim, () => sim.stats.touchAndGos === 1, 600, 'no touch-and-go');
    // Off the runway again (take-off roll first) and back into the circuit.
    must(sim, () => ac.phase === 'vfr', 120, 'not airborne after the touch-and-go');
    expect(ac.vfr?.leg).toBe('upwind');
  });

  it('a full stop on a circuit flight with circuits left: "..., full stop"', () => {
    const sim = stuttgart();
    const ac = circuitFlight(sim, 'DEXYZ', 3);
    hears(sim, 'DEXYZ', /downwind runway 25, for touch and go/i, 900);
    sim.transmit('DEXYZ runway 25 cleared to land');
    hears(sim, 'DEXYZ', /cleared to land runway 25, full stop/i, 30);
    must(sim, () => ac.request === 'vacated', 600, 'did not land and vacate');
    expect(sim.stats.touchAndGos).toBe(0);
  });

  it('go around: the crew climbs into the circuit and comes round again', () => {
    const sim = stuttgart();
    const ac = circuitFlight(sim, 'DEXYZ', 1);
    hears(sim, 'DEXYZ', /downwind runway 25/i, 900);
    sim.transmit('DEXYZ runway 25 cleared to land');
    must(sim, () => ac.phase === 'approach', 600, 'never on final');
    sim.transmit('DEXYZ go around');
    hears(sim, 'DEXYZ', /going around/i, 30);
    must(sim, () => ac.phase === 'vfr' && ac.vfr?.leg === 'downwind', 600, 'not back on the downwind');
    hears(sim, 'DEXYZ', /downwind runway 25/i, 600);
    sim.transmit('DEXYZ runway 25 cleared to land');
    must(sim, () => ac.request === 'vacated', 600, 'did not land after the go-around');
  });

  it('number 2, follow: the second flight turns base behind the first and lands after it', () => {
    const sim = stuttgart();
    // Both from apron GA2 at once: they taxi out one behind the other.
    const a = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'circuits', callsign: 'DEAAA', type: 'C172' }) as Aircraft;
    const b = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'circuits', callsign: 'DEBBB', type: 'C172' }) as Aircraft;
    for (const ac of [a, b]) {
      ac.vfr!.circuitsLeft = 1;
      ac.vfr!.intention = 'fullStop';
    }
    must(sim, () => a.request === 'departure', 1800, 'DEAAA never ready for departure');
    sim.transmit('DEAAA runway 25 cleared for take-off');
    must(sim, () => a.phase === 'vfr' && b.request === 'departure', 900, 'DEBBB never ready for departure');
    sim.transmit('DEBBB runway 25 cleared for take-off');
    // Answer DEAAA's downwind call while DEBBB is still climbing out.
    let aCleared = false;
    must(
      sim,
      () => {
        if (!aCleared && /downwind runway 25/i.test(lastSaid(sim, 'DEAAA'))) {
          sim.transmit('DEAAA runway 25 cleared to land');
          aCleared = true;
        }
        return aCleared && /downwind runway 25/i.test(lastSaid(sim, 'DEBBB'));
      },
      1200,
      'both never on the downwind',
    );
    sim.transmit('DEBBB number 2, follow the Cessna on final');
    hears(sim, 'DEBBB', /traffic in sight/i, 30);
    expect(b.vfr?.follow).toBe('DEAAA');
    // DEBBB turns base only once DEAAA is closer to the threshold.
    must(sim, () => b.vfr?.leg === 'base', 900, 'DEBBB never turned base');
    const pa = circuitPosition(sim, a);
    // (along runs towards the runway: DEAAA, on final or over the runway, is ahead of DEBBB on base)
    expect(a.onGround || (pa !== undefined && pa.a > (circuitPosition(sim, b)?.a ?? 0))).toBe(true);
    sim.transmit('DEBBB runway 25 cleared to land');
    must(sim, () => b.request === 'vacated', 900, 'DEBBB did not land');
    expect(sim.stats.goArounds).toBe(0);
    expect(sim.stats.collisions).toBe(0);
  });

  it('a circuit flight told to leave the zone: "negative, we stay in the circuit"', () => {
    const sim = stuttgart();
    circuitFlight(sim, 'DEXYZ', 1);
    sim.transmit('DEXYZ leave control zone via whiskey');
    hears(sim, 'DEXYZ', /negative, we stay in the circuit/i, 30);
  });
});

describe('VFR departures and local flights (Stuttgart, ICAO)', () => {
  it('leave control zone via another point: it flies out there, and a local flight comes back later', () => {
    const sim = stuttgart();
    const ac = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'local', callsign: 'DELOC', type: 'P28A', point: 'W' }) as Aircraft;
    must(sim, () => ac.request === 'departure', 1800, 'never ready');
    expect(lastSaid(sim, 'DELOC')).toMatch(/ready for departure, via WHISKEY$/);
    sim.transmit('DELOC runway 25 cleared for take-off');
    must(sim, () => ac.phase === 'vfr', 300, 'not airborne');
    sim.transmit('DELOC leave control zone via echo');
    hears(sim, 'DELOC', /leave control zone via ECHO/i, 30);
    must(sim, () => ac.request === 'vfrLeave', 1500, 'no request at the exit point');
    expect(lastSaid(sim, 'DELOC')).toMatch(/^DELOC, ECHO, leaving the control zone, request frequency change$/);
    sim.transmit('DELOC squawk VFR, frequency change approved');
    must(sim, () => ac.phase === 'gone', 1200, 'never left');
    // 20-45 minutes later the same aircraft calls again, returning.
    must(sim, () => sim.aircraft.some((o) => o.callsign === 'DELOC' && o.phase !== 'gone' && o.request === 'vfrEntry'), 3000, 'the local flight did not come back');
    expect(lastSaid(sim, 'DELOC')).toMatch(/returning from local flight/i);
  });
});

describe('VFR with you as Ground (Stuttgart)', () => {
  it('a circuit flight asks for taxi from apron GA2, an arrival is taxied there', () => {
    const sim = stuttgart('25', 'GND');
    const dep = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'circuits', callsign: 'DEXYZ', type: 'C172' }) as Aircraft;
    must(sim, () => dep.request === 'taxi', 300, 'no taxi request');
    expect(lastSaid(sim, 'DEXYZ')).toMatch(/^Stuttgart Ground, DEXYZ, Cessna 172, apron GA2, information [A-Z], request taxi for circuits$/);
    sim.transmit('DEXYZ taxi to holding point A runway 25 via N');
    hears(sim, 'DEXYZ', /taxi to holding point A runway 25/i, 30);
    must(sim, () => dep.phase === 'holding' || dep.request === 'handoff' || dep.frequency === sim.stationFor('tower'), 1200, 'never at the holding point');

    const arr = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    must(sim, () => arr.request === 'taxiIn' && sim.isOnMyFrequency(arr), 2400, 'the arrival never called Ground');
    expect(lastSaid(sim, 'DEABC')).toMatch(/request taxi to apron GA2/i);
    sim.transmit('DEABC taxi to apron GA2');
    hears(sim, 'DEABC', /taxi to apron GA2/i, 30);
    must(sim, () => arr.phase === 'arrived', 1200, 'did not park');
    expect(arr.stand?.startsWith('GA2/')).toBe(true);
    expect(sim.stats.collisions).toBe(0);
  });
});

describe('VFR at Jackson Hole (FAA)', () => {
  it('enter right base, then "make a right three sixty" and the option', () => {
    const sim = jackson();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'N123AB', type: 'C172', point: 'SOUTH' }) as Aircraft;
    must(sim, () => ac.request === 'vfrEntry', 60, 'no initial call');
    sim.transmit('N123AB enter right base runway 19');
    // (The transcript shows the FAA form too.)
    expect(sim.messages.filter((m) => m.kind === 'atc').at(-1)?.text).toBe('N123AB, enter right base runway 19');
    hears(sim, 'N123AB', /enter right base runway 19/i, 30);
    must(sim, () => ac.vfr?.stage === 'circuit' && ac.vfr.leg === 'base', 1500, 'never on the base');
    sim.transmit('N123AB runway 19 cleared to land');
    must(sim, () => ac.request === 'vacated', 900, 'did not land');
    // For the FBO (south) it rolls on to A1, from which it taxis north on A with the flow - not off at A3 and back
    // south against the departures.
    expect(ac.exitName).toBe('A1');
    expect(lastSaid(sim, 'N123AB')).toMatch(/clear of runway 19 at A1/);
  });

  it('closed traffic: a 360 on the downwind, the option, and a departure direction', () => {
    const sim = jackson();
    const ac = circuitFlight(sim, 'N55CT', 2);
    must(sim, () => ac.vfr?.leg === 'downwind', 900, 'never on the downwind');
    sim.transmit('N55CT make a right three sixty');
    hears(sim, 'N55CT', /right three sixty/i, 30);
    must(sim, () => !ac.vfr?.orbit, 200, 'the 360 never ended');
    hears(sim, 'N55CT', /midfield left downwind runway 19|downwind runway 19/i, 900);
    sim.transmit('N55CT runway 19, cleared for the option');
    must(sim, () => sim.stats.touchAndGos === 1, 900, 'no touch-and-go');

    const dep = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'departure', callsign: 'N77DP', type: 'P28A' }) as Aircraft;
    must(sim, () => dep.request === 'departure', 1800, 'departure never ready');
    sim.transmit('N77DP runway 19, cleared for takeoff, left turn southbound approved');
    must(sim, () => dep.request === 'vfrLeave', 1500, 'no request at the edge of the Class D');
    expect(lastSaid(sim, 'N77DP')).toMatch(/leaving the Class Delta to the south, request frequency change$/);
    sim.transmit('N77DP frequency change approved');
    must(sim, () => dep.phase === 'gone', 1200, 'never left');
    expect(sim.stats.collisions).toBe(0);
  });

  it('report two mile final', () => {
    const sim = jackson();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'N123AB', type: 'C172', point: 'NORTH' }) as Aircraft;
    must(sim, () => ac.request === 'vfrEntry', 60, 'no initial call');
    sim.transmit('N123AB make straight-in runway 19, report two mile final');
    hears(sim, 'N123AB', /straight-in runway 19/i, 30);
    hears(sim, 'N123AB', /final runway 19/i, 1500);
    sim.transmit('N123AB runway 19 cleared to land');
    must(sim, () => ac.request === 'vacated', 900, 'did not land');
  });
});
