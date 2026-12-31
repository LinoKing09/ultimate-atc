import { describe, expect, it } from 'vitest';
import type { Aircraft } from '../src/core/aircraft';
import type { StationType } from '../src/core/airport/types';
import { distance } from '../src/core/geo';
import { defaultRunwayKey, usableAlone } from '../src/core/runways';
import { Simulation } from '../src/core/simulation';
import { zonedTime } from '../src/core/time';
import type { Density, VfrAmount } from '../src/core/levels';
import { AIRPORTS } from '../src/data/airports';
import { createBot } from './bot';
import { createRadarBot } from './radarBot';
import { distanceToBlock } from '../src/core/taxiwayBlock';

/**
 * Soak test (the 2.0 criterion "no dead ends at any airport"): every airport, every runway direction (parallel
 * runways together, as the airport uses them), SOAK_SEEDS seeds (default 3; every third with more heavies) of one
 * hour each, once with Ground staffed (the AI runs Delivery and Tower) and once with every position staffed,
 * answered by the scripted controller of tests/bot.ts. Run with `npm run soak` (SOAK_AIRPORT=EDDK for one airport).
 * It reports collisions, incursions, go-arounds, deadlock calls, aircraft stuck for good and throughput, and fails
 * on a collision or an aircraft stuck for good.
 */
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const RUN = !!env.SOAK || env.npm_lifecycle_event === 'soak';
const SEEDS = Number(env.SOAK_SEEDS ?? 3);
const ONLY = env.SOAK_AIRPORT?.toUpperCase();
/** Only this runway (set), only these positions, seeds from this one on: `SOAK_RUNWAY=31R+24 SOAK_POSITIONS=DEL+GND+TWR SOAK_FIRST_SEED=4`. */
const ONLY_RUNWAY = env.SOAK_RUNWAY;
const ONLY_POSITIONS = env.SOAK_POSITIONS;
const FIRST_SEED = Number(env.SOAK_FIRST_SEED ?? 1);
/** Traffic density (default medium); `SOAK_DENSITY=heavy` is the 2.0 test of the large airports. */
const DENSITY = (env.SOAK_DENSITY ?? 'medium') as Density;
/** Also Tower alone (the AI runs Ground): `SOAK_AI_GROUND=1`. */
const AI_GROUND = !!env.SOAK_AI_GROUND;
/** How many VFR flights (few, normal, many; default normal): `SOAK_VFR=many`. */
const VFR_AMOUNT = (env.SOAK_VFR ?? 'normal') as VfrAmount;
/** Session length (s), default one hour. */
const LENGTH_S = Number(env.SOAK_HOURS ?? 1) * 3600;
/** Low cloud and mist for every session (scenario option "L": VFR flights only with special VFR): `SOAK_LOW_CLOUD=1`. */
const LOW_CLOUD = !!env.SOAK_LOW_CLOUD;
/** Special events, step 0-4 of EVENT_LEVELS (default: rare); `SOAK_EVENT_LEVEL=4` for many of them. */
const EVENT_LEVEL = env.SOAK_EVENT_LEVEL !== undefined ? Number(env.SOAK_EVENT_LEVEL) : undefined;

/**
 * Local start time of a session (HHMM): fixed, so a failure can be run again - by seed 08:00, 13:00, 18:00, 11:00 on
 * a summer day (a session otherwise starts at the real time of day, which changes the traffic, the night rules and the
 * slots). `SOAK_START=2215` starts every session then.
 */
const START_TIMES = ['0800', '1300', '1800', '1100'];
const SOAK_DAY = new Date('2026-07-01T12:00:00Z');
function startTime(timeZone: string | undefined, seed: number): Date {
  const hhmm = env.SOAK_START ?? START_TIMES[(seed - 1) % START_TIMES.length];
  return timeZone ? zonedTime(hhmm, timeZone, SOAK_DAY) : new Date(`2026-07-01T${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}:00Z`);
}

/** An aircraft on the ground that has not moved for this long (s), and is not parked or waiting at a holding point, is stuck. */
export const STUCK_S = 1200;
/** An arrival under the radar still without an approach clearance this long after it appeared (s) is stuck in the air. */
const AIRBORNE_STUCK_S = 2700;

/** Why an aircraft does not move: for the report. */
function whyStuck(ac: Aircraft, since: number): string {
  const why = [
    ac.request && `request ${ac.request}`,
    ac.blockedBy && `behind ${ac.blockedBy}`,
    ac.giveWayTo && `giving way to ${ac.giveWayTo}`,
    ac.oppositeStop && `opposite ${ac.oppositeStop.other} at ${ac.oppositeStop.junction}${ac.oppositeStop.narrow ? ' (narrow)' : ''}`,
    ac.holdPosition && 'hold position',
    ac.stoppedAt && `stopped at ${ac.stoppedAt.kind} ${ac.stoppedAt.target ?? ''}`,
    ac.route && `route ${ac.route.edges.map((e) => e.name).filter((n, i, a) => n && n !== a[i - 1]).join(' ')} to ${ac.route.nodes.at(-1)?.id}`,
  ].filter(Boolean);
  return `${ac.callsign} (${ac.category}, ${ac.phase}, ${ac.frequency}) since ${Math.round(since)} s at ${Math.round(ac.pos.x)},${Math.round(ac.pos.y)}: ${why.join(', ')}`;
}

describe.skipIf(!RUN)('soak', () => {
  for (const airport of AIRPORTS.filter((a) => !ONLY || a.icao === ONLY)) {
    it(`${airport.icao}: every runway direction without collisions or aircraft stuck for good`, { timeout: 1_800_000 }, () => {
      const rows: string[] = [];
      const fails: string[] = [];
      const sum = { dep: 0, arr: 0, coll: 0, inc: 0, ga: 0, deadlock: 0, ms: 0, n: 0 };
      const roles = airport.stations.map((s) => s.type).filter((r): r is StationType => r === 'DEL' || r === 'GND' || r === 'TWR');
      // Every direction of operation, and the optional runway combinations (Köln/Bonn 31R + 24, 31R + 31L).
      const runways = [
        ...new Set([
          ...airport.runwayOps.filter((o) => usableAlone(airport, o.runway)).map((o) => defaultRunwayKey(airport, o.runway)),
          ...(airport.parallelRunways ?? []).filter((p) => p.optional).map((p) => p.ends.join('+')),
        ]),
      ];
      // Ground alone (the AI runs the rest) where the airport has Ground, and all positions together.
      const setups: StationType[][] = [...(roles.includes('GND') ? [['GND' as StationType]] : []), ...(AI_GROUND && roles.includes('TWR') && roles.includes('GND') ? [['TWR' as StationType]] : []), roles];
      // Airports with a terminal airspace: Approach alone, and every position from Delivery to Approach (top-down).
      if (airport.airspace && airport.stations.some((st) => st.type === 'APP')) setups.push(['APP'], [...roles, 'APP']);
      for (const runway of runways.filter((r) => !ONLY_RUNWAY || r === ONLY_RUNWAY)) {
        for (const positions of setups.filter((p) => !ONLY_POSITIONS || p.join('+') === ONLY_POSITIONS)) {
          for (let seed = FIRST_SEED; seed < FIRST_SEED + SEEDS; seed++) {
            const sim = new Simulation({ airport, position: positions[0], positions, runway, density: DENSITY, seed, events: true, eventLevel: EVENT_LEVEL, scenario: { heavyLevel: seed % 3 === 0 ? 3 : 0, ...(LOW_CLOUD ? { lowCloud: true } : {}) }, crewMistakes: true, radioMishaps: true, vfrTraffic: true, vfrAmount: VFR_AMOUNT, startTime: startTime(airport.timeZone, seed) });
            const groundBot = createBot(sim);
            const radarBot = positions.includes('APP') ? createRadarBot(sim) : undefined;
            const bot = () => {
              groundBot();
              radarBot?.();
            };
            let deadlockCalls = 0;
            let blocks = 0;
            let birdStrikes = 0;
            sim.on('message', (m) => {
              if (/opposite traffic|blocked by/.test(m.text)) deadlockCalls++;
              if (/^Airport operations: taxiway \S+ closed/.test(m.text)) blocks++;
              if (/^Airport operations: bird strike reported/.test(m.text)) birdStrikes++;
            });
            // Zone crossings seen, and those that made it overhead (on their way out).
            const transits = new Set<string>();
            const transitsOverhead = new Set<string>();
            const intoBlock = new Set<string>();
            const moved = new Map<string, { x: number; y: number; t: number }>();
            const stuck = new Map<string, string>();
            const t0 = performance.now();
            for (let t = 0; t < LENGTH_S; t++) {
              sim.tick(1);
              bot();
              for (const ac of sim.aircraft) {
                if (ac.vfr?.kind === 'transit') {
                  transits.add(ac.callsign);
                  if (ac.vfr.overhead) transitsOverhead.add(ac.callsign);
                }
                // In the air under the radar: an arrival still without an approach clearance after 45 minutes is stuck too
                // (in a hold for good). One cleared for the approach is on its way (also after a go-around and a transition).
                if (!ac.onGround && ac.radar && !ac.radar.approach && !ac.radar.missedApproach && ac.phase === 'inbound' && ac.category === 'arrival' && sim.time - ac.spawnedAt > AIRBORNE_STUCK_S && !stuck.has(ac.callsign)) {
                  stuck.set(ac.callsign, `${ac.callsign} (arrival, ${ac.phase}, ${ac.frequency}) airborne for ${Math.round((sim.time - ac.spawnedAt) / 60)} min`);
                }
                // A VFR arrival still outside the control zone after 45 minutes (orbiting before its point for good).
                if (!ac.onGround && ac.vfr && ac.phase === 'vfr' && ac.vfr.stage === 'inbound' && sim.time - ac.spawnedAt > AIRBORNE_STUCK_S && !stuck.has(ac.callsign)) {
                  stuck.set(ac.callsign, `${ac.callsign} (VFR ${ac.vfr.kind}, ${ac.frequency}) outside the zone for ${Math.round((sim.time - ac.spawnedAt) / 60)} min`);
                }
                if (!ac.onGround || ac.phase === 'arrived' || ac.phase === 'gone') continue;
                // A taxiway blocked for a while (special event): nobody taxis into the stretch (its ends are junctions).
                const b = sim.taxiwayBlock;
                if (b && (distanceToBlock(sim, ac.pos) ?? Infinity) < 3 && b.edges.every((e) => distance(e.from.pos, ac.pos) > 40 && distance(e.to.pos, ac.pos) > 40) && !intoBlock.has(ac.callsign)) {
                  intoBlock.add(ac.callsign);
                  fails.push(`${airport.icao} ${runway} ${positions.join('+')} seed ${seed}: ${ac.callsign} taxied into the blocked stretch of ${b.taxiway} at ${Math.round(sim.time)} s`);
                }
                const m = moved.get(ac.callsign);
                if (!m || distance(m, ac.pos) > 3 || ac.phase === 'parked' || ac.phase === 'holding') moved.set(ac.callsign, { x: ac.pos.x, y: ac.pos.y, t: sim.time });
                else if (sim.time - m.t > STUCK_S && !stuck.has(ac.callsign)) stuck.set(ac.callsign, whyStuck(ac, m.t));
              }
            }
            const ms = performance.now() - t0;
            const s = sim.stats;
            const label = `${airport.icao} ${runway.padEnd(7)} ${positions.join('+').padEnd(11)} seed ${seed}`;
            rows.push(`${label}: airborne ${String(s.departuresAirborne).padStart(2)}, parked ${String(s.arrivalsParked).padStart(2)}, collisions ${s.collisions}, incursions ${s.incursions}, go-arounds ${s.goArounds}, deadlock calls ${deadlockCalls}${transits.size ? `, zone crossings ${transitsOverhead.size}/${transits.size}` : ''}${s.svfrConflicts ? `, special VFR conflicts ${s.svfrConflicts}` : ''}${blocks || birdStrikes ? `, taxiway blocks ${blocks}, bird strikes ${birdStrikes}` : ''}${positions.includes('APP') ? `, to Tower ${s.arrivalsToTower}, to Center ${s.departuresToCenter}, separation losses ${s.radarSeparationLosses}` : ''}, stuck ${stuck.size}, ${(ms / 1000).toFixed(1)} s`);
            Object.assign(sum, { dep: sum.dep + s.departuresAirborne, arr: sum.arr + s.arrivalsParked, coll: sum.coll + s.collisions, inc: sum.inc + s.incursions, ga: sum.ga + s.goArounds, deadlock: sum.deadlock + deadlockCalls, ms: sum.ms + ms, n: sum.n + 1 });
            if (s.collisions) fails.push(`${label}: ${s.collisions} collision(s)`);
            // The bot clears one special VFR flight at a time (the AI Tower too).
            if (s.svfrConflicts) fails.push(`${label}: ${s.svfrConflicts} special VFR clearance(s) while another special VFR flight was in the zone`);
            for (const st of stuck.values()) fails.push(`${label}: stuck ${st}`);
          }
        }
      }
      const n = sum.n;
      const hours = n * (LENGTH_S / 3600);
      rows.push(
        `${airport.icao} SUMMARY (${n} sessions of ${LENGTH_S / 3600} h): departures airborne ${(sum.dep / hours).toFixed(1)}/h, arrivals parked ${(sum.arr / hours).toFixed(1)}/h, collisions ${sum.coll}, ` +
          `incursions ${sum.inc}, go-arounds ${sum.ga}, deadlock calls ${(sum.deadlock / hours).toFixed(1)}/h, stuck ${fails.length}, ${(sum.ms / hours / 1000).toFixed(1)} s computing time per simulated hour`,
      );
      console.log(rows.join('\n'));
      expect(fails).toEqual([]);
    });
  }
});
