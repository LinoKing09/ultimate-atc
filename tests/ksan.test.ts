import { describe, expect, it } from 'vitest';
import { Airport } from '../src/core/airport/airport';
import { altimeterOf, formatMetar, qnhFromAltimeter } from '../src/core/met';
import { faaStyle } from '../src/core/phraseology/faa';
import { parseTransmission } from '../src/core/phraseology/parser';
import { KT_TO_MS } from '../src/core/geo';
import { parseScenarioCode, scenarioSetup, type Scenario } from '../src/core/scenario';
import { Simulation } from '../src/core/simulation';
import { zonedTime } from '../src/core/time';
import { KSAN } from '../src/data/airports/ksan';
import { AIRLINES } from '../src/data/airlines';
import { aircraftType } from '../src/data/aircraftTypes';
import { createBot } from './bot';

describe('San Diego (KSAN) after the FAA airport diagram', () => {
  it('has runway 9/27, the taxiways, holding positions and ramps of the diagram', () => {
    const ap = new Airport(KSAN);
    expect(KSAN.runways.map((r) => r.name)).toEqual(['09/27']);
    for (const t of ['A', 'B', 'C', 'D', 'F', 'H', 'J', 'P', 'X', 'A3', 'A4', 'A5', 'A6', 'A7']) expect(ap.taxiwayNames.has(t), t).toBe(true);
    const hps = KSAN.taxiNodes.filter((n) => n.holdingPoint).map((n) => n.holdingPoint!.name).sort();
    expect(hps).toEqual(['B1', 'B10', 'B2', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6']);
    const aprons = new Map<string, number>();
    for (const s of ap.stands.values()) aprons.set(s.apron, (aprons.get(s.apron) ?? 0) + 1);
    expect(Object.fromEntries(aprons)).toEqual({ 'Terminal 1': 10, 'Terminal 2 East': 13, 'Terminal 2 West': 20, 'West remote': 7, 'North apron': 10, 'Air cargo ramp': 5, 'GA ramp': 5 });
  });

  it('understands FAA instructions', () => {
    const ap = new Airport(KSAN);
    const parse = (t: string) => parseTransmission(t, { callsigns: ['SWA123'], taxiways: ap.taxiwayNames, sids: KSAN.sids.map((s) => s.name) });
    expect(parse('SWA123 runway 27, taxi via B').commands).toEqual([{ type: 'taxi', via: ['B'], holdShort: [], cross: [], destination: { kind: 'runway', runway: '27' } }]);
    expect(parse('SWA123 runway 9 at B8, taxi via B').commands[0]).toMatchObject({ destination: { kind: 'holdingPoint', name: 'B8', runway: '09' } });
    expect(parse('SWA123 push back approved, tail east').commands).toEqual([{ type: 'pushback', facing: 'west', startup: false }]);
    const clr = parse('SWA123 cleared to KSFO airport PADRZ2 departure then as filed climb via SID except maintain 5000 expect FL350 10 minutes after departure departure frequency 125.15 squawk 1234');
    expect(clr.unparsed).toEqual([]);
    expect(clr.commands).toEqual([{ type: 'clearance', destination: 'ksfo', sid: 'PADRZ2', climb: { feet: 5000 }, squawk: '1234' }]);
    expect(parse('SWA123 wind 250 at 8, runway 27, cleared for takeoff').commands).toEqual([{ type: 'takeoff', runway: '27' }]);
    expect(parse('SWA123 runway 27 at B1, line up and wait').commands).toEqual([{ type: 'lineUp', runway: '27' }]);
    expect(parse('SWA123 turn left at B5, contact ground point niner').commands).toEqual([{ type: 'vacate', exit: 'B5' }, { type: 'handoff', station: 'GND' }]);
    expect(parse('SWA123 altimeter 29.92').commands).toEqual([{ type: 'qnh', qnh: 1013, altimeter: '2992' }]);
    expect(parse('SWA123 cross runway 27 at C6').commands).toEqual([{ type: 'cross', runway: '27' }]);
    // The slot is an EDCT (expect departure clearance time).
    expect(parse('SWA123 EDCT 1435').commands).toEqual([{ type: 'ctot', time: '1435' }]);
    expect(parse('SWA123 expect departure clearance time 1435').commands).toEqual([{ type: 'ctot', time: '1435' }]);
    expect(parse('SWA123 cleared to KSFO airport PADRZ2 departure then as filed squawk 1234, EDCT 1435').commands[0]).toMatchObject({ type: 'clearance', squawk: '1234', ctot: '1435' });
  });

  it('slots are EDCTs from the Command Center: take-off within 5 minutes of them', () => {
    const sim = new Simulation({ airport: KSAN, position: 'GND', runway: '27', density: 'light', seed: 3, generateTraffic: false, events: false });
    const ac = sim.traffic.spawnDeparture(600, { callsign: 'SWA77', type: 'B738', stand: '22' })!;
    ac.ctot = Math.round((sim.time + 120) / 60) * 60;
    // Still on its stand 6 minutes after its EDCT (a CTOT would still be valid): a new EDCT.
    const end = ac.ctot + 6 * 60 + 10;
    while (sim.time < end) sim.tick(1);
    expect(sim.messages.some((m) => /^SWA77 missed its EDCT \d{4} \(window -5\/\+5 min\)\. New EDCT \d{4} from the Command Center\.$/.test(m.text))).toBe(true);
    expect(sim.stats.slotsMissed).toBe(1);
  });

  it('pilots speak the FAA way', () => {
    expect(faaStyle('Taxi to holding point B9 runway 09, Southwest 1')).toBe('Taxi to runway 9 at B9, Southwest 1');
    expect(faaStyle('Lindbergh Tower, Southwest 1, holding point B1, ready for departure')).toBe('Lindbergh Tower, Southwest 1, holding short at B1, ready');
    expect(faaStyle('Southwest 1, runway 27 vacated via B5')).toBe('Southwest 1, clear of runway 27 at B5');
    expect(faaStyle('Cleared to Denver, ZZOOO4 departure, flight planned route, climb via SID to altitude 5000 feet, squawk 2101')).toBe(
      'Cleared to Denver, ZZOOO4 departure, then as filed, climb via SID except maintain 5000, squawk 2101',
    );
    expect(faaStyle('stand 36, information C, request pushback')).toBe('stand 36, information C, ready to push');
    expect(faaStyle('information K, QNH 1013')).toBe('information K, altimeter 2991');
    expect(faaStyle('Radar 125.150, goodbye')).toBe('Departure 125.150, goodbye');
  });

  it('has a US METAR and ATIS: statute miles, altimeter in inches, runways without a leading zero', () => {
    const sim = new Simulation({ airport: KSAN, position: 'GND', runway: '09', density: 'light', seed: 3, generateTraffic: false, events: false });
    expect(formatMetar(sim, sim.metar)).toMatch(/^METAR KSAN \d{6}Z \d{5}(G\d\d)?KT \d+SM .* A\d{4}$/);
    expect(sim.atisText()).toMatch(/^San Diego International information [A-Z], \d{4} Zulu\. Wind .* altimeter \d{4}\. .*runway 9 in use, departing runway 9.*Advise on initial contact you have information [A-Z]\.$/);
    expect(sim.atisDatis()[0]).toMatch(/^KSAN ATIS INFO [A-Z] \d{4}Z$/);
    expect(sim.pressurePhrase(1013)).toBe('altimeter 2991');
  });

  it('keeps an altimeter set in inches exactly', () => {
    for (let a = 2850; a <= 3100; a++) expect(altimeterOf(qnhFromAltimeter(a / 100))).toBe(String(a));
    const sim = new Simulation({ airport: KSAN, position: 'GND', runway: '27', density: 'light', seed: 3, generateTraffic: false, events: false });
    sim.updateAtis({ qnh: qnhFromAltimeter(Number(altimeterOf(sim.metar.qnh)) / 100) });
    expect(sim.atisDifferences.filter((d) => d.startsWith('altimeter'))).toEqual([]);
  });

  /** The exit an arrival on runway 27 takes (AI Tower, no other traffic), with its touchdown speed. */
  const landing27 = (callsign: string, type: string, stand: string, seed: number) => {
    const sim = new Simulation({ airport: KSAN, position: 'GND', runway: '27', density: 'medium', seed, events: false, generateTraffic: false });
    const ac = sim.traffic.spawnArrival(6, { callsign, type, stand })!;
    let touchdownKt = 0;
    for (let t = 0; t < 1200 && ac.phase !== 'taxi'; t++) {
      sim.tick(1);
      if (ac.phase === 'landing' && !touchdownKt) touchdownKt = ac.speed / KT_TO_MS;
    }
    expect(ac.phase, callsign).toBe('taxi');
    return { exit: ac.exitName, touchdownKt, wind: sim.windComponents('27', sim.observedWind).headwind, gust: (sim.observedWind.gustKt ?? 0) - sim.observedWind.speedKt };
  };

  it('arrivals on runway 27 for Terminal 2 roll on to B10 instead of turning off into B westbound, against the departures', () => {
    // These used to turn off at B7 (the wide-body, braking hard for the first exit leading on to its stand) or B8.
    expect(landing27('JAL378', 'B788', '51', 3).exit).toBe('B10');
    expect(landing27('QXE2001', 'DH8D', '45', 4).exit).toBe('B10');
    expect(landing27('QXE2002', 'DH8D', '33', 5).exit).toBe('B10');
    // B6, B8 and B9 end beside B heading west: an arrival waiting there for Ground blocks B for the departures
    // taxiing east (Terminal 2 East: a nose-to-nose deadlock with a departure from stand 24 at the apron exit).
    const t2 = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => landing27(`TST${seed}`, 'A320', '22', seed).exit);
    expect(t2.filter((x) => x === 'B6' || x === 'B8' || x === 'B9')).toEqual([]);
  });

  it('arrivals touch down below their approach speed (flare, headwind); Terminal 1 arrivals brake for the rapid exit B7', () => {
    // An A320 (approach speed 135 kt): 5 kt less in the flare, less the headwind (plus a gust increment).
    // (Measured in the first second of the roll-out: up to a few knots less.)
    const a320 = landing27('SWA1', 'A320', '5', 1);
    const expected = 135 - 5 - a320.wind + Math.max(0, a320.gust);
    expect(a320.wind).toBeGreaterThan(3);
    expect(a320.touchdownKt).toBeLessThanOrEqual(expected + 0.5);
    expect(a320.touchdownKt).toBeGreaterThan(expected - 3);
    // Terminal 1 (via B7 and A): the crews plan the rapid exit B7 and brake firmly for it (autobrake medium) rather
    // than roll on to B10 and taxi all the way back - most regional jets and A320s make it; none did before.
    const exits = (type: string) => [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => landing27(`TST${seed}`, type, '5', seed).exit);
    expect(exits('E75L').filter((x) => x === 'B7').length).toBeGreaterThanOrEqual(5);
    expect(exits('A320').filter((x) => x === 'B7').length).toBeGreaterThanOrEqual(5);
  });

  it('night rules: no departure at all 2330-0630 local (turboprops too), landings at any time', () => {
    const sc = parseScenarioCode('KSAN-27-MB0-X-T2250.N-3') as Scenario;
    const sim = new Simulation({
      airport: KSAN,
      position: 'GND',
      positions: ['GND', 'TWR'],
      runway: '27',
      density: 'medium',
      seed: sc.seed,
      startTime: zonedTime('2250', KSAN.timeZone!, new Date('2026-07-01T12:00:00Z')),
      scenario: scenarioSetup(sc),
    });
    const bot = createBot(sim);
    const takeoffs: number[] = [];
    const landings: number[] = [];
    const seen = new Set<string>();
    for (let t = 0; t < 100 * 60; t++) {
      sim.tick(1);
      bot();
      for (const ac of sim.aircraft) {
        if (seen.has(`${ac.callsign}:${ac.phase}`)) continue;
        seen.add(`${ac.callsign}:${ac.phase}`);
        if (ac.phase === 'takeoff') takeoffs.push(sim.localMinutes());
        if (ac.phase === 'landing' && ac.category === 'arrival') landings.push(sim.localMinutes());
      }
      // No departure is planned that could not be airborne before the curfew - a turboprop neither.
      if (t === 45 * 60) expect(sim.traffic.spawnDeparture(0, { callsign: 'QXE2400', type: 'DH8D', stand: '45' })).toBeUndefined();
    }
    // 23:30 = 1410; the run ends at 00:30.
    expect(takeoffs.some((m) => m < 1410 && m >= 22 * 60)).toBe(true);
    expect(takeoffs.filter((m) => m >= 1410 || m < 6 * 60 + 30)).toEqual([]);
    expect(landings.filter((m) => m >= 1410 || m < 60).length).toBeGreaterThan(2);
    expect(sim.messages.some((m) => /Night curfew: no more departures until 0630 local/.test(m.text))).toBe(true);
    expect(sim.messages.some((m) => /Landing curfew/.test(m.text))).toBe(false);
  }, 120000);

  it('parks cargo flights on the cargo ramp and business jets on the GA ramp; the north apron takes the overflow', () => {
    const sim = new Simulation({ airport: KSAN, position: 'GND', runway: '27', density: 'light', seed: 1, events: false });
    const traffic = sim.traffic as unknown as { standCandidates(type: ReturnType<typeof aircraftType>, airline: (typeof AIRLINES)[number]): { id: string; apron: string }[] };
    const airline = (icao: string) => AIRLINES.find((a) => a.icao === icao)!;
    const aprons = (type: string, icao: string) => new Set(traffic.standCandidates(aircraftType(type), airline(icao)).map((s) => s.apron));
    expect(aprons('B763', 'FDX')).toEqual(new Set(['Air cargo ramp']));
    expect(aprons('C56X', 'NGA')).toEqual(new Set(['GA ramp']));
    expect(aprons('B738', 'SWA')).not.toContain('GA ramp');
    expect(aprons('B738', 'SWA')).not.toContain('Air cargo ramp');
    // The GA ramp full: the next business jet goes to the north apron, not to a gate or the cargo ramp.
    for (const id of ['J1', 'J2', 'J3', 'J4', 'J5']) expect(sim.traffic.spawnDeparture(600, { stand: id, type: 'C56X' })?.stand).toBe(id);
    expect(aprons('C56X', 'NGA')).toEqual(new Set(['North apron']));
    // The GA positions face J: taxi in and out, no pushback.
    const ap = new Airport(KSAN);
    for (const id of ['J1', 'J2', 'J3', 'J4', 'J5']) expect(ap.stand(id)?.pushback).toBe(false);
  });

  it('runs an hour of traffic on each runway (scripted Ground, AI Tower) without collisions', () => {
    for (const runway of ['27', '09']) {
      const sim = new Simulation({ airport: KSAN, position: 'GND', runway, density: 'medium', seed: 1, events: false });
      const bot = createBot(sim);
      // Every arrival that has landed in the first 50 minutes reaches its stand within the hour.
      const landed = new Map<string, number>();
      const parked = new Set<string>();
      for (let t = 0; t < 3600; t++) {
        sim.tick(1);
        bot();
        for (const ac of sim.aircraft) {
          if (ac.category !== 'arrival' || !ac.onGround) continue;
          if (!landed.has(ac.callsign)) landed.set(ac.callsign, t);
          if (ac.phase === 'arrived' || ac.phase === 'parked') parked.add(ac.callsign);
        }
      }
      expect(sim.stats.collisions, runway).toBe(0);
      expect(sim.stats.departuresAirborne, runway).toBeGreaterThan(8);
      expect(sim.stats.arrivalsParked, runway).toBeGreaterThan(2);
      const early = [...landed].filter(([, t]) => t < 3000).map(([cs]) => cs);
      expect(early.filter((cs) => !parked.has(cs)), runway).toEqual([]);
    }
  }, 120000);
});
