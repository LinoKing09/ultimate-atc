import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import { Simulation } from '../src/core/simulation';
import { zonedTime } from '../src/core/time';
import { EDDS } from '../src/data/airports/edds';
import { KJAC } from '../src/data/airports/kjac';
import { EDXW } from '../src/data/airports/edxw';
import { circuitAltitude, pointPos, svfrInZone, usablePoints, vfrPoint, vfrWeather } from '../src/core/vfr';
import { ceilingOf } from '../src/core/met';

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

describe('VFR at Sylt: routes with an inner point and points that change with the runway', () => {
  const sylt = (runway: string) => new Simulation({ airport: EDXW, position: 'TWR', runway, density: 'medium', seed: 11, events: false, generateTraffic: false, vfrTraffic: true, startTime: zonedTime('1000', EDXW.timeZone!, SUMMER_DAY) });
  /** Answers the taxi, crossing and vacated calls (Sylt Tower works the ground too). */
  const ground = (sim: Simulation, ac: Aircraft) => {
    if (!ac.request || sim.time - ac.lastCallAt < 3 || Math.round(sim.time) % 5 !== 0) return;
    if (ac.request === 'vacated' || ac.request === 'taxiIn') sim.transmit(`${ac.callsign} taxi to apron 4`);
    if (ac.request === 'crossing' && ac.stoppedAt?.kind === 'runway') sim.transmit(`${ac.callsign} cross runway ${sim.activeEndOn(ac.stoppedAt.target) ?? ac.stoppedAt.target.split('/')[1]}`);
  };
  const nmTo = (sim: Simulation, ac: Aircraft, point: string) => Math.hypot(ac.pos.x - pointPos(sim, vfrPoint(sim, point)!).x, ac.pos.y - pointPos(sim, vfrPoint(sim, point)!).y) / 1852;

  it('uses the ways in and out of the runway in use', () => {
    const names = (sim: Simulation, use: 'entry' | 'exit') => usablePoints(sim, use).map((p) => p.name).sort();
    expect(names(sylt('14'), 'entry')).toEqual(['H', 'N']);
    expect(names(sylt('14'), 'exit')).toEqual(['L', 'S1']);
    expect(names(sylt('32'), 'entry')).toEqual(['E', 'L', 'S1']);
    expect(names(sylt('32'), 'exit')).toEqual(['H', 'N']);
  });

  it('an arrival (runway 14) enters via HOTEL, WHISKEY, reports WHISKEY, flies straight in and parks on apron 4', () => {
    const sim = sylt('14');
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'H' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'vfrEntry', 60)).toBe(true);
    expect(lastSaid(sim, 'DEABC')).toMatch(/before HOTEL, 1500 feet, information [A-Z], request to enter control zone for landing$/);
    sim.transmit('DEABC enter control zone via hotel, whiskey, not above 2000 feet, report whiskey');
    hears(sim, 'DEABC', /enter control zone via HOTEL, WHISKEY, not above 2000 feet, report WHISKEY/i, 30);
    let nearHotel = 99;
    expect(runUntil(sim, () => {
      nearHotel = Math.min(nearHotel, nmTo(sim, ac, 'H'));
      return /, WHISKEY$/.test(lastSaid(sim, 'DEABC'));
    }, 900)).toBe(true);
    // Over HOTEL first (no report there), then the report at WHISKEY.
    expect(nearHotel).toBeLessThan(0.5);
    expect(said(sim, 'DEABC').some((t) => /, HOTEL$/.test(t))).toBe(false);
    expect(nmTo(sim, ac, 'W')).toBeLessThan(1);
    sim.transmit('DEABC make straight-in runway 14');
    hears(sim, 'DEABC', /make straight-in runway 14/i, 30);
    expect(runUntil(sim, () => ac.request === 'landing' || ac.phase === 'approach', 900)).toBe(true);
    sim.transmit('DEABC runway 14 cleared to land');
    expect(runUntil(sim, () => ac.onGround, 600)).toBe(true);
    expect(runUntil(sim, () => {
      ground(sim, ac);
      return ac.phase === 'arrived';
    }, 2400)).toBe(true);
    expect(ac.stand?.startsWith('A4/')).toBe(true);
    expect(sim.stats.collisions).toBe(0);
    expect(sim.stats.incursions).toBe(0);
    expect(said(sim, 'DEABC').some((t) => /say again|unable/.test(t))).toBe(false);
  });

  it('a departure (runway 32) keeps the runway heading to the coast, then leaves via WHISKEY, HOTEL', () => {
    const sim = sylt('32');
    const ac = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'departure', callsign: 'DEFGH', type: 'P28A', point: 'H' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'taxi', 300)).toBe(true);
    expect(lastSaid(sim, 'DEFGH')).toMatch(/^Sylt Tower, DEFGH, Piper Archer, apron 4, information [A-Z], VFR to .+ via WHISKEY, HOTEL, request taxi$/);
    sim.transmit('DEFGH taxi to holding point A');
    expect(runUntil(sim, () => {
      ground(sim, ac);
      return ac.request === 'departure';
    }, 1800)).toBe(true);
    expect(lastSaid(sim, 'DEFGH')).toMatch(/ready for departure, via WHISKEY, HOTEL$/);
    sim.transmit('DEFGH runway 32 cleared for take-off');
    let headingAtOneHalf: number | undefined;
    let nearWhiskey = 99;
    expect(runUntil(sim, () => {
      if (!ac.onGround && headingAtOneHalf === undefined && Math.hypot(ac.pos.x, ac.pos.y) > 1.5 * 1852) headingAtOneHalf = ac.heading;
      if (!ac.onGround) nearWhiskey = Math.min(nearWhiskey, nmTo(sim, ac, 'W'));
      return ac.request === 'vfrLeave';
    }, 1500)).toBe(true);
    // Runway heading (325) beyond 1.5 NM, over WHISKEY, then the call at HOTEL.
    expect(Math.abs((headingAtOneHalf ?? 0) - 325)).toBeLessThan(5);
    expect(nearWhiskey).toBeLessThan(0.5);
    expect(lastSaid(sim, 'DEFGH')).toMatch(/HOTEL, leaving the control zone, request frequency change$/);
    sim.transmit('DEFGH leave control zone via whiskey, hotel');
    hears(sim, 'DEFGH', /leave control zone via WHISKEY, HOTEL/i, 30);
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
    // (Seed 3: CAVOK - seed 7 has a low overcast, special VFR only.)
    const sim = new Simulation({ airport: EDDS, position: 'DEL', runway: '25', density: 'medium', seed: 3, vfrTraffic: true, startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });
    expect(vfrWeather(sim)).toBe('vmc');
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

describe('VFR zone crossings', () => {
  const distNm = (ac: Aircraft) => Math.hypot(ac.pos.x, ac.pos.y) / 1852;

  it('Stuttgart: crosses from SIERRA to WHISKEY overhead the aerodrome above the circuit, then leaves', () => {
    const sim = edds();
    const ac = sim.vfr!.spawnTransit({ at: sim.time, kind: 'transit', callsign: 'DEABC', type: 'C172', point: 'S', exit: 'W' }) as Aircraft;
    expect(ac).toBeDefined();
    expect(runUntil(sim, () => ac.request === 'vfrEntry', 60)).toBe(true);
    expect(lastSaid(sim, 'DEABC')).toMatch(/^Stuttgart Tower, DEABC, Cessna 172, VFR from .+ to .+, \d+ minutes? before SIERRA, \d+ feet, information [A-Z], request to cross control zone from SIERRA to WHISKEY$/);
    // A crossing does not join the circuit.
    sim.transmit('DEABC join left downwind runway 25');
    hears(sim, 'DEABC', /negative, we are crossing the control zone/i, 30);
    sim.transmit('DEABC cleared to cross control zone from sierra to whiskey, overhead, report overhead');
    hears(sim, 'DEABC', /cleared to cross control zone from SIERRA to WHISKEY, overhead, report overhead/i, 30);
    let closest = 99;
    let lowest = Infinity;
    expect(runUntil(sim, () => {
      if (distNm(ac) < 2) lowest = Math.min(lowest, ac.altitudeFt);
      closest = Math.min(closest, distNm(ac));
      return /, overhead$/.test(lastSaid(sim, 'DEABC'));
    }, 1500)).toBe(true);
    expect(closest).toBeLessThan(0.6);
    // Above the circuit over the aerodrome.
    expect(lowest).toBeGreaterThanOrEqual(circuitAltitude(sim) + 400);
    expect(ac.vfr?.stage).toBe('outbound');
    expect(runUntil(sim, () => ac.request === 'vfrLeave', 1500)).toBe(true);
    expect(lastSaid(sim, 'DEABC')).toMatch(/WHISKEY, leaving the control zone, request frequency change$/);
    sim.transmit('DEABC squawk VFR, frequency change approved');
    expect(runUntil(sim, () => ac.phase === 'gone', 1200)).toBe(true);
    expect(sim.stats.collisions).toBe(0);
    expect(said(sim, 'DEABC').filter((t) => /say again|unable/.test(t))).toEqual([]);
  });

  it('Sylt: a list of points (HOTEL, WHISKEY, LIMA) is the way in and the way out', () => {
    const sim = new Simulation({ airport: EDXW, position: 'TWR', runway: '14', density: 'medium', seed: 11, events: false, generateTraffic: false, vfrTraffic: true, startTime: zonedTime('1000', EDXW.timeZone!, SUMMER_DAY) });
    const ac = sim.vfr!.spawnTransit({ at: sim.time, kind: 'transit', callsign: 'DEABC', type: 'C172', point: 'H', exit: 'L' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'vfrEntry', 60)).toBe(true);
    sim.transmit('DEABC cleared to cross control zone via hotel whiskey and lima, not above 2000 feet');
    hears(sim, 'DEABC', /cleared to cross control zone from HOTEL to LIMA, overhead, not above 2000 feet/i, 30);
    expect(runUntil(sim, () => ac.request === 'vfrLeave', 2400)).toBe(true);
    expect(lastSaid(sim, 'DEABC')).toMatch(/LIMA, leaving the control zone/);
    expect(ac.altitudeFt).toBeLessThanOrEqual(2050);
  });

  it('Jackson Hole (FAA): asks for the Class D transition and flies it', () => {
    const sim = new Simulation({ airport: KJAC, position: 'TWR', runway: '19', density: 'medium', seed: 4, events: false, generateTraffic: false, vfrTraffic: true, startTime: zonedTime('1000', KJAC.timeZone!, SUMMER_DAY) });
    const ac = sim.vfr!.spawnTransit({ at: sim.time, kind: 'transit', callsign: 'N123AB', type: 'C172', point: 'SOUTH', exit: 'NORTH' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'vfrEntry', 60)).toBe(true);
    expect(lastSaid(sim, 'N123AB')).toMatch(/^Jackson Tower, N123AB, Cessna 172, \d+ miles south, \d+ feet, with information [A-Z], request transition to the north$/);
    sim.transmit('N123AB transition approved');
    hears(sim, 'N123AB', /transition approved/i, 30);
    expect(runUntil(sim, () => ac.request === 'vfrLeave', 2400)).toBe(true);
    sim.transmit('N123AB frequency change approved');
    expect(runUntil(sim, () => ac.phase === 'gone', 1200)).toBe(true);
  });

  it('the simulator Tower clears crossings; they spawn only with two points far enough apart', { timeout: 60_000 }, () => {
    const sim = new Simulation({ airport: EDDS, position: 'DEL', runway: '25', density: 'medium', seed: 5, vfrTraffic: true, vfrAmount: 'many', startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });
    expect(vfrWeather(sim)).toBe('vmc');
    const transits = new Map<string, Aircraft>();
    for (let t = 0; t < 2 * 3600; t++) {
      sim.runSteps(5);
      for (const a of sim.aircraft) {
        if (a.vfr?.kind !== 'transit' || transits.has(a.callsign)) continue;
        transits.set(a.callsign, a);
        // In via one point, out via another at least 90 degrees round the zone.
        const p = pointPos(sim, vfrPoint(sim, a.vfr.point)!);
        const q = pointPos(sim, vfrPoint(sim, a.vfr.exit)!);
        const turn = Math.abs(((Math.atan2(p.x, p.y) - Math.atan2(q.x, q.y)) * 180) / Math.PI);
        expect(Math.min(turn, 360 - turn)).toBeGreaterThanOrEqual(90);
      }
    }
    expect(transits.size).toBeGreaterThanOrEqual(1);
    expect([...transits.values()].some((a) => a.vfr!.overhead)).toBe(true);
    expect(sim.stats.collisions).toBe(0);
  });
});

describe('Special VFR', () => {
  const lowCloud = (position: 'TWR' | 'DEL' = 'TWR', seed = 11) =>
    new Simulation({ airport: EDDS, position, runway: '25', density: 'medium', seed, events: false, generateTraffic: false, vfrTraffic: true, scenario: { lowCloud: true }, startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });

  it('the low cloud scenario brings mist and a low ceiling: below the VFR minima, above the special VFR minima', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const sim = lowCloud('TWR', seed);
      for (let n = 0; n < 6; n++) {
        const m = sim.met.metar;
        expect(m.weather).toContain('BR');
        expect(m.visibilityM).toBeGreaterThanOrEqual(2000);
        expect(m.visibilityM).toBeLessThan(5000);
        expect(ceilingOf(m)).toBeGreaterThanOrEqual(700);
        expect(ceilingOf(m)).toBeLessThanOrEqual(1300);
        expect(vfrWeather(sim)).toBe('svfr');
        sim.runSteps(30 * 60 * 5);
      }
    }
    // Fog: below the special VFR minima too.
    const fog = new Simulation({ airport: EDDS, position: 'TWR', runway: '25', density: 'medium', seed: 1, events: false, generateTraffic: false, scenario: { lowVisibility: true } });
    expect(vfrWeather(fog)).toBe('imc');
    expect(vfrWeather(edds())).toBe('vmc');
  });

  it('an arrival asks for special VFR, needs it to enter, flies below the clouds; a second one cleared meanwhile costs points', () => {
    const sim = lowCloud();
    const ac = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEABC', type: 'C172', point: 'S' }) as Aircraft;
    expect(ac.altitudeFt).toBeLessThanOrEqual(EDDS.elevationFt + ceilingOf(sim.met.metar)! - 200 + 1);
    expect(runUntil(sim, () => ac.request === 'vfrEntry', 60)).toBe(true);
    expect(lastSaid(sim, 'DEABC')).toMatch(/request special VFR to enter control zone for landing$/);
    sim.transmit('DEABC enter control zone via sierra');
    hears(sim, 'DEABC', /unable, the weather is below VFR minima, request special VFR/i, 30);
    expect(ac.vfr?.entryCleared).toBeFalsy();
    sim.transmit('DEABC enter control zone via sierra, special VFR');
    hears(sim, 'DEABC', /enter control zone via SIERRA, special VFR/i, 30);
    expect(ac.vfr?.svfrCleared).toBe(true);
    expect(svfrInZone(sim)).toBe(ac);
    expect(sim.stats.svfrConflicts).toBe(0);
    // The circuit below the clouds.
    expect(circuitAltitude(sim)).toBeLessThanOrEqual(EDDS.elevationFt + ceilingOf(sim.met.metar)! - 200);

    const second = sim.vfr!.spawnArrival({ at: sim.time, kind: 'arrival', callsign: 'DEXYZ', type: 'C172', point: 'E' }) as Aircraft;
    expect(runUntil(sim, () => second.request === 'vfrEntry', 60)).toBe(true);
    sim.transmit('DEXYZ enter control zone via echo, special VFR');
    hears(sim, 'DEXYZ', /enter control zone via ECHO, special VFR/i, 30);
    expect(sim.stats.svfrConflicts).toBe(1);
    expect(sim.messages.some((m) => /^Special VFR: DEXYZ cleared while DEABC is in the control zone/.test(m.text))).toBe(true);
  });

  it('a departure takes off only with the special VFR clearance', () => {
    const sim = lowCloud();
    const ac = sim.vfr!.spawnDeparture({ at: sim.time, kind: 'departure', callsign: 'DEFGH', type: 'P28A' }) as Aircraft;
    expect(runUntil(sim, () => ac.request === 'departure', 1800)).toBe(true);
    expect(said(sim, 'DEFGH').some((t) => /special VFR/.test(t))).toBe(true);
    sim.transmit('DEFGH runway 25 cleared for take-off');
    hears(sim, 'DEFGH', /unable, the weather is below VFR minima, request special VFR/i, 30);
    expect(ac.takeoffCleared).toBeFalsy();
    sim.transmit('DEFGH special VFR approved, runway 25 cleared for take-off');
    hears(sim, 'DEFGH', /special VFR approved, cleared for take-off runway 25/i, 30);
    expect(runUntil(sim, () => !ac.onGround, 300)).toBe(true);
    expect(svfrInZone(sim)).toBe(ac);
    expect(sim.stats.svfrConflicts).toBe(0);
  });

  it('the simulator Tower lets one special VFR flight at a time into the zone; no crossings, circuits or local flights', { timeout: 60_000 }, () => {
    const sim = new Simulation({ airport: EDDS, position: 'DEL', runway: '25', density: 'medium', seed: 7, vfrTraffic: true, vfrAmount: 'many', scenario: { lowCloud: true }, startTime: zonedTime('1000', EDDS.timeZone!, SUMMER_DAY) });
    const kinds = new Set<string>();
    let cleared = 0;
    for (let t = 0; t < 2 * 3600; t++) {
      sim.runSteps(5);
      for (const a of sim.aircraft) if (a.vfr) kinds.add(a.vfr.kind);
      // Never two at once.
      const first = svfrInZone(sim);
      if (first) cleared++;
      expect(first && svfrInZone(sim, first)?.callsign).toBeFalsy();
    }
    expect(cleared).toBeGreaterThan(0);
    expect(kinds.size).toBeGreaterThanOrEqual(1);
    expect([...kinds].every((k) => k === 'arrival' || k === 'departure')).toBe(true);
    expect(sim.stats.svfrConflicts).toBe(0);
    expect(sim.stats.collisions).toBe(0);
  });
});
