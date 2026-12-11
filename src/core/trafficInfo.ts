import type { Aircraft } from './aircraft';
import type { AircraftType } from '../data/aircraftTypes';
import { M_PER_NM, distance, headingDiff, headingOf, sub } from './geo';
import type { Command } from './phraseology/commands';
import { isTypeWord } from './phraseology/parser';
import { inform } from './pilot';
import type { Simulation } from './simulation';

/**
 * Traffic information ("traffic 2 o'clock, 3 miles, opposite direction, Airbus A320 on final runway 25, 2000 feet"):
 * the crew looks for the traffic described, reports it in sight or looks out for it - and says "negative contact" if
 * nothing fits the description. See docs/phraseology.md (traffic information) and docs/simulation.md.
 */

type TrafficInfo = Extract<Command, { type: 'trafficInfo' }>;

/** Traffic further away than this is not what the controller means (NM). */
const SEARCH_NM = 10;
/** Traffic information counts for the score when the traffic is this close (NM, ft) - once per pair of aircraft. */
const CREDIT_NM = 5;
const CREDIT_FT = 1500;
/** How far a crew sees an airliner and a light aircraft (NM; less in poor visibility). */
const SIGHT_NM = 4;
const SIGHT_LIGHT_NM = 2.5;
/** A crew looking out for traffic it cannot identify says "negative contact" after this long (s) ... */
const NEGATIVE_CONTACT_S = 30;
/** ... and stops looking for traffic it knows after this long (s). */
const LOOKOUT_MAX_S = 240;

/** The type as said in traffic information: "Airbus A320", "Boeing 737", "Cessna 172" (words the parser reads back). */
export function typePhrase(type: AircraftType): string {
  const words = (type.radioName ?? type.name).replace(/-/g, ' ').split(/\s+/);
  const out: string[] = [];
  for (const w of words) {
    const t = w.toLowerCase();
    // Up to the model: "Boeing 737" (not "-800"), "Airbus A330" (not "-200").
    if (/^\d+$/.test(t) && out.length && out.some((x) => /\d/.test(x))) break;
    if (isTypeWord(t) || (out.length && /^\d+$/.test(t))) out.push(w);
    else break;
  }
  if (out.length) return out.join(' ');
  return isTypeWord(type.icao.toLowerCase()) ? type.icao : 'aircraft';
}

/** Does the type said ("Airbus A320", "Cessna", "heavy", "aircraft") fit this aircraft? */
export function typeFits(type: AircraftType, said: string): boolean {
  const hay = `${type.icao} ${type.name} ${type.radioName ?? ''}`.toLowerCase().replace(/-/g, ' ');
  return said
    .toLowerCase()
    .split(/\s+/)
    .every((w) => {
      if (w === 'aircraft') return true;
      if (w === 'heavy') return type.wake === 'H' || type.wake === 'J';
      if (w === 'jet') return type.silhouette !== 'piston' && type.silhouette !== 'turboprop';
      if (w === 'bizjet') return type.silhouette === 'bizjet';
      return hay.includes(w);
    });
}

/** Clock position of `o` as seen from `ac` (1-12). */
function clockOf(ac: Aircraft, o: Aircraft): number {
  const rel = headingDiff(ac.heading, headingOf(sub(o.pos, ac.pos)));
  const h = Math.round(rel / 30);
  return ((h % 12) + 12) % 12 || 12;
}

/** The phase words of the traffic: "on final runway 25", "on downwind", "departing runway 25", "lined up runway 25". */
function whereOf(o: Aircraft): string | undefined {
  const v = o.vfr;
  if (v && o.phase === 'vfr') {
    if (v.orbit) return 'orbiting';
    if (v.stage === 'circuit') return `on ${v.leg ?? 'downwind'}`;
    if (v.stage === 'inbound' || v.stage === 'joining') return 'inbound';
    if (v.stage === 'outbound') return 'outbound';
  }
  if (o.phase === 'approach') return `on final runway ${o.runway}`;
  if (o.phase === 'takeoff' || o.phase === 'climb') return `departing runway ${o.runway}`;
  if (o.phase === 'lineup') return `lined up runway ${o.runway}`;
  if (o.phase === 'landing') return `landing runway ${o.runway}`;
  return undefined;
}

/** "opposite direction", "crossing left to right" (ICAO) or "southbound" (FAA). */
function directionOf(sim: Simulation, ac: Aircraft, o: Aircraft): string | undefined {
  if (o.onGround) return undefined;
  if (sim.faa) return `${['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(o.heading / 45) % 8]}bound`;
  const d = headingDiff(ac.heading, o.heading);
  if (Math.abs(d) < 45) return 'same direction';
  if (Math.abs(d) > 135) return 'opposite direction';
  const rel = headingDiff(ac.heading, headingOf(sub(o.pos, ac.pos)));
  if (rel < 0 && d > 0) return 'crossing left to right';
  if (rel > 0 && d < 0) return 'crossing right to left';
  return undefined;
}

/** Traffic information about `o` for `ac` (the aircraft menu): clock, distance, direction, type, where, altitude. */
export function trafficInfoAbout(sim: Simulation, ac: Aircraft, o: Aircraft): TrafficInfo {
  const typeText = typePhrase(o.type);
  const nm = distance(ac.pos, o.pos) / M_PER_NM;
  const c: TrafficInfo = { type: 'trafficInfo', traffic: typeText.split(' ')[0].toLowerCase(), typeText };
  if (!ac.onGround) {
    c.clock = clockOf(ac, o);
    c.miles = Math.max(1, Math.round(nm));
  }
  const dir = ac.onGround ? undefined : directionOf(sim, ac, o);
  if (dir) c.direction = dir;
  const where = whereOf(o);
  if (where) c.where = where;
  if (!o.onGround) c.altitudeFt = Math.round(o.altitudeFt / 100) * 100;
  return c;
}

/** Aircraft the traffic information could be about: moving on a runway or in the air, within 10 NM. */
function candidates(sim: Simulation, ac: Aircraft): Aircraft[] {
  return sim.aircraft.filter(
    (o) => o !== ac && o.phase !== 'gone' && (!o.onGround || ['lineup', 'takeoff', 'landing'].includes(o.phase)) && distance(ac.pos, o.pos) < SEARCH_NM * M_PER_NM,
  );
}

/** Traffic close enough to `ac` for a traffic information to count (5 NM, 1500 ft). */
export function nearbyTraffic(sim: Simulation, ac: Aircraft): Aircraft[] {
  return candidates(sim, ac)
    .filter((o) => distance(ac.pos, o.pos) < CREDIT_NM * M_PER_NM && Math.abs(o.altitudeFt - ac.altitudeFt) < CREDIT_FT)
    .sort((a, b) => distance(ac.pos, a.pos) - distance(ac.pos, b.pos));
}

/** The aircraft that fits the description best (type, clock, distance, altitude, phase), if one does. */
export function identifyTraffic(sim: Simulation, ac: Aircraft, c: TrafficInfo): Aircraft | undefined {
  let best: { o: Aircraft; score: number } | undefined;
  for (const o of candidates(sim, ac)) {
    const nm = distance(ac.pos, o.pos) / M_PER_NM;
    let score = nm / SEARCH_NM;
    if (c.typeText ?? c.traffic) {
      if (!typeFits(o.type, c.typeText ?? c.traffic!)) continue;
    }
    if (c.clock !== undefined && !ac.onGround) {
      const diff = Math.abs((((clockOf(ac, o) - c.clock) % 12) + 18) % 12 - 6);
      if (diff > 1.5) continue;
      score += diff / 1.5;
    }
    if (c.miles !== undefined) {
      const err = Math.abs(nm - c.miles);
      if (err > Math.max(1, 0.5 * c.miles)) continue;
      score += err / Math.max(1, 0.5 * c.miles);
    }
    if (c.altitudeFt !== undefined && !o.onGround) {
      const err = Math.abs(o.altitudeFt - c.altitudeFt);
      if (err > 1000) continue;
      score += err / 1000;
    }
    if (c.where && !whereFits(o, c.where)) continue;
    if (!best || score < best.score) best = { o, score };
  }
  return best?.o;
}

/** The phase words of the description fit the traffic ("on final" an aircraft on final ...); unknown words fit anything. */
function whereFits(o: Aircraft, where: string): boolean {
  const w = where.split(' ');
  const leg = o.vfr && o.phase === 'vfr' && o.vfr.stage === 'circuit' ? o.vfr.leg : undefined;
  if (w.includes('final')) return o.phase === 'approach' || o.phase === 'landing' || leg === 'final';
  for (const l of ['downwind', 'base', 'upwind', 'crosswind'] as const) if (w.includes(l)) return leg === l;
  if (w.includes('departing') || w.includes('departed')) return o.phase === 'takeoff' || o.phase === 'climb' || (o.phase === 'vfr' && o.vfr?.stage === 'outbound');
  if (w.includes('landing')) return o.phase === 'approach' || o.phase === 'landing' || leg === 'final' || leg === 'base';
  return true;
}

/** Can the crew of `ac` see `o` (distance, visibility)? */
function inSight(sim: Simulation, ac: Aircraft, o: Aircraft): boolean {
  const visNm = sim.metar.visibilityM / M_PER_NM;
  const range = Math.min(visNm * 0.8, o.type.wake === 'L' ? SIGHT_LIGHT_NM : SIGHT_NM);
  return distance(ac.pos, o.pos) <= range * M_PER_NM;
}

/** The crew's answer to traffic information: "traffic in sight" or "looking out" (FAA "looking"). */
export function execTrafficInfo(sim: Simulation, ac: Aircraft, c: TrafficInfo): { readback: string } {
  const o = identifyTraffic(sim, ac, c);
  if (o && nearbyTraffic(sim, ac).includes(o) && !(ac.trafficInfoAbout ?? []).includes(o.callsign)) {
    (ac.trafficInfoAbout ??= []).push(o.callsign);
    sim.stats.trafficInfos++;
    sim.updateScore();
  }
  if (o && inSight(sim, ac, o)) {
    ac.lookout = undefined;
    return { readback: 'traffic in sight' };
  }
  ac.lookout = { callsign: o?.callsign, since: sim.time };
  return { readback: sim.faa ? 'looking' : 'looking out' };
}

/** A crew looking out for traffic: reports it in sight when it sees it, "negative contact" when nothing fits. */
export function updateLookout(sim: Simulation, ac: Aircraft): void {
  const l = ac.lookout;
  if (!l) return;
  const age = sim.time - l.since;
  const mine = sim.isOnMyFrequency(ac);
  if (!l.callsign) {
    if (age < NEGATIVE_CONTACT_S) return;
    ac.lookout = undefined;
    if (mine) inform(sim, ac, `${sim.tel(ac)}, negative contact`);
    return;
  }
  const o = sim.find(l.callsign);
  if (!o || o.phase === 'gone' || age > LOOKOUT_MAX_S || ac.phase === 'gone') {
    ac.lookout = undefined;
    return;
  }
  if (inSight(sim, ac, o)) {
    ac.lookout = undefined;
    if (mine) inform(sim, ac, `${sim.tel(ac)}, traffic in sight`);
  }
}
