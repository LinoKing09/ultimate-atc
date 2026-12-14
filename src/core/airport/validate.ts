import { AIRCRAFT_TYPES } from '../../data/aircraftTypes';
import { AIRLINES } from '../../data/airlines';
import { DESTINATION_POSITIONS } from '../../data/destinations';
import { sidsForDestination } from '../delivery';
import { Airport, pointRole } from './airport';
import { findRoute, isRouteError } from './routing';
import type { AirportData } from './types';

/**
 * Checks an airport's data for mistakes that would break the simulation or
 * the briefing: dangling references, unreachable stands and holding points,
 * unknown operators or aircraft types. Returns a list of problems (empty if
 * the data is fine). Every airport must pass this (see tests/airports.test.ts).
 */
export function validateAirport(data: AirportData): string[] {
  const problems: string[] = [];
  const add = (msg: string) => problems.push(`${data.icao}: ${msg}`);

  // ---------------------------------------------------------------- basic data
  if (!/^[A-Z]{4}$/.test(data.icao)) add(`invalid ICAO code "${data.icao}"`);
  const ids = new Set<string>();
  for (const n of data.taxiNodes) {
    if (ids.has(n.id)) add(`duplicate taxi node "${n.id}"`);
    ids.add(n.id);
  }
  for (const e of data.taxiEdges) {
    if (!ids.has(e.from) || !ids.has(e.to)) add(`edge ${e.name} references an unknown node (${e.from} - ${e.to})`);
  }
  const standIds = new Set<string>();
  for (const s of data.stands) {
    if (standIds.has(s.id)) add(`duplicate stand "${s.id}"`);
    standIds.add(s.id);
    if (!ids.has(`STAND_${s.id}`)) add(`stand ${s.id} has no node STAND_${s.id}`);
    if (!ids.has(s.laneNode)) add(`stand ${s.id} references unknown lane node ${s.laneNode}`);
    if (!(s.maxWingspanM > 0)) add(`stand ${s.id} has no maximum wingspan`);
  }
  for (const st of data.stations) {
    if (!/^1[1-3]\d\.\d{2,3}$/.test(st.frequency)) add(`station ${st.callsign} has an invalid frequency ${st.frequency}`);
    for (const f of Object.values(st.runwayFrequencies ?? {})) if (!/^1[1-3]\d\.\d{2,3}$/.test(f)) add(`station ${st.callsign} has an invalid frequency ${f}`);
  }
  // CAT II/III holding positions: a plain node on the taxiways behind its holding point (at most 300 m away).
  for (const [name, id] of Object.entries(data.lvpHoldingPoints ?? {}).flatMap(([hpName, ids]) => (Array.isArray(ids) ? ids : [ids]).map((i) => [hpName, i] as const))) {
    const hp = data.taxiNodes.find((n) => n.holdingPoint?.name === name);
    const node = data.taxiNodes.find((n) => n.id === id);
    if (!hp || !node || node.holdingPoint) {
      add(`CAT II/III holding position of ${name}: ${!hp ? 'no such holding point' : `${id} is no plain taxi node`}`);
      continue;
    }
    const pos = new Map(data.taxiNodes.map((n) => [n.id, n.pos]));
    const len = (a: string, b: string) => {
      const p = pos.get(a)!;
      const q = pos.get(b)!;
      return Math.hypot((p.lat - q.lat) * 111320, (p.lon - q.lon) * 111320 * Math.cos((p.lat * Math.PI) / 180));
    };
    const dist = new Map([[hp.id, 0]]);
    const open = [hp.id];
    while (open.length && !dist.has(id)) {
      open.sort((a, b) => dist.get(a)! - dist.get(b)!);
      const cur = open.shift()!;
      for (const e of data.taxiEdges) {
        if (e.kind === 'runway' || e.kind === 'runwayStrip' || e.kind === 'stand' || (e.from !== cur && e.to !== cur)) continue;
        const nb = e.from === cur ? e.to : e.from;
        const d = dist.get(cur)! + len(cur, nb);
        if (d > 300 || d >= (dist.get(nb) ?? Infinity)) continue;
        dist.set(nb, d);
        open.push(nb);
      }
    }
    if (!dist.has(id)) add(`CAT II/III holding position of ${name} (${id}) is not on the taxiways within 300 m of it`);
  }
  for (const l of data.pavement ?? []) {
    if (l.points.length < 2) add(`pavement line ${l.name ?? ''} needs at least two points`.replace('  ', ' '));
    if (l.widthM !== undefined && !(l.widthM > 0)) add(`pavement line ${l.name ?? ''} has an invalid width`.replace('  ', ' '));
  }
  for (const end of data.runways.flatMap((r) => r.ends)) {
    // A runway that is drawn only (no runway operations) may have no instrument approach (e.g. a VFR runway).
    const used = data.runwayOps.some((o) => o.runway === end.name);
    if (used && end.approaches && !end.approaches.length) add(`runway ${end.name} lists no approach (omit approaches for the default ILS)`);
  }
  if (problems.length) return problems; // the rest needs a consistent graph

  let airport: Airport;
  try {
    airport = new Airport(data);
  } catch (err) {
    add(`cannot be built: ${(err as Error).message}`);
    return problems;
  }

  // ---------------------------------------------------------------- runway operations
  for (const ops of data.runwayOps) {
    if (!airport.runwayEnd(ops.runway)) add(`runway operations for unknown runway ${ops.runway}`);
    if (ops.departureEntries.length && !ops.departureEntries.some((e) => e.fullLength)) add(`runway ${ops.runway} has no full-length departure entry`);
    for (const e of ops.departureEntries) {
      if (!airport.holdingPoint(e.holdingPoint)) add(`runway ${ops.runway}: unknown holding point ${e.holdingPoint}`);
    }
    for (const x of ops.exits) {
      for (const id of x.path) if (!airport.nodes.has(id)) add(`runway ${ops.runway} exit ${x.name}: unknown node ${id}`);
    }
    for (const f of ops.flows ?? []) {
      if (!airport.taxiwayNames.has(f.taxiway.toUpperCase())) add(`runway ${ops.runway}: flow on unknown taxiway ${f.taxiway}`);
    }
  }
  for (const pad of airport.deicingPads) {
    if (!(pad.maxWingspanM > 0)) add(`de-icing pad ${pad.name} has no maximum wingspan`);
    const wingspanM = Math.min(pad.maxWingspanM, 65);
    const fromStand = [...airport.stands.values()].some((s) => !isRouteError(findRoute(airport, { node: s.node, heading: s.pushback ? (s.heading + 180) % 360 : s.heading }, pad.node, [], { wingspanM: Math.min(wingspanM, s.maxWingspanM) })));
    if (!fromStand) add(`de-icing pad ${pad.name} cannot be reached from any stand`);
    for (const ops of data.runwayOps.filter((o) => o.departureEntries.length)) {
      const ok = ops.departureEntries.some((e) => {
        const hp = airport.holdingPoint(e.holdingPoint);
        return !!hp && e.fullLength && !isRouteError(findRoute(airport, { node: pad.node }, hp, [], { wingspanM }));
      });
      if (!ok) add(`de-icing pad ${pad.name} cannot reach a full-length entry of runway ${ops.runway}`);
    }
  }
  // Parallel runways: ends with runway operations, on different runways in the same direction; known aprons.
  const aprons = new Set([...airport.stands.values()].map((s) => s.apron));
  for (const p of data.parallelRunways ?? []) {
    const ends = p.ends.map((e) => airport.runwayEnd(e));
    if (p.ends.length < 2) add(`parallel runways ${p.ends.join('+')}: at least two runway ends`);
    for (const [i, e] of ends.entries()) if (!e || !airport.runwayOps(e.name)) add(`parallel runways ${p.ends.join('+')}: no runway operations for ${p.ends[i]}`);
    const runways = ends.filter((e) => !!e).map((e) => e!.runway);
    if (new Set(runways).size !== runways.length) add(`parallel runways ${p.ends.join('+')}: two ends of the same runway`);
    if (!p.crossing && ends.every((e) => !!e) && ends.some((e) => Math.abs(((e!.heading - ends[0]!.heading + 540) % 360) - 180) > 10)) add(`parallel runways ${p.ends.join('+')}: not the same direction`);
    if (p.crossing && ends.every((e) => !!e) && ends.every((e) => Math.abs(((e!.heading - ends[0]!.heading + 540) % 360) - 180) <= 10)) add(`crossing runways ${p.ends.join('+')}: they are parallel`);
    // Every role split takes landings and take-offs somewhere, on runway ends that can take them.
    for (const r of p.roles ?? []) {
      const dep = p.ends.filter((e) => r[e] !== 'arrivals');
      if (!dep.length || !p.ends.some((e) => r[e] !== 'departures')) add(`runways ${p.ends.join('+')}: a role split without landings or take-offs`);
      for (const e of dep) if (!airport.runwayOps(e)?.departureEntries.length) add(`runways ${p.ends.join('+')}: take-offs from ${e}, which has no departure entries`);
    }
    if (!p.roles) for (const e of p.ends) if (!airport.runwayOps(e)?.departureEntries.length) add(`runways ${p.ends.join('+')}: ${e} has no departure entries - give the role splits`);
    for (const [apron, runway] of Object.entries(p.aprons ?? {})) {
      if (!aprons.has(apron)) add(`parallel runways ${p.ends.join('+')}: unknown apron ${apron}`);
      if (!runways.includes(runway)) add(`parallel runways ${p.ends.join('+')}: apron ${apron} on ${runway}, not one of these runways`);
    }
    if (p.largeAircraft && !runways.includes(p.largeAircraft.runway)) add(`parallel runways ${p.ends.join('+')}: large aircraft on ${p.largeAircraft.runway}, not one of these runways`);
  }
  if (!data.stations.some((s) => s.type === 'GND') && !data.stations.some((s) => s.type === 'TWR')) add('has neither a Ground nor a Tower station');
  for (const id of data.runwayCrossings ?? []) {
    const n = airport.nodes.get(id);
    if (!n || !n.edges.some((e) => e.kind === 'runway')) add(`runway crossing ${id} is not a runway node`);
  }
  for (const ops of data.runwayOps) {
    const end = airport.runwayEnd(ops.runway);
    for (const e of ops.departureEntries) {
      if (e.toraM !== undefined && end && !(e.toraM > 0 && e.toraM <= end.length + 50)) add(`runway ${ops.runway}: implausible TORA ${e.toraM} m from ${e.holdingPoint}`);
    }
  }

  // ---------------------------------------------------------------- SIDs
  for (const sid of data.sids) {
    if (!airport.runwayEnd(sid.runway)) add(`SID ${sid.name} for unknown runway ${sid.runway}`);
    if (sid.towards && sid.towards.some((b) => !(b >= 0 && b <= 360))) add(`SID ${sid.name} has an invalid sector`);
    if (sid.frequency && !/^1[1-3]\d\.\d{2,3}$/.test(sid.frequency)) add(`SID ${sid.name} has an invalid frequency ${sid.frequency}`);
  }
  const destinations = new Set((data.traffic?.operators ?? []).flatMap((o) => o.destinations ?? AIRLINES.find((a) => a.icao === o.airline)?.destinations ?? []));
  for (const ops of data.runwayOps) {
    if (!data.sids.some((s) => s.runway === ops.runway)) continue;
    for (const d of destinations) {
      if (data.sids.some((s) => s.towards) && !DESTINATION_POSITIONS[d]) add(`traffic: destination ${d} has no position (data/destinations.ts)`);
      if (!sidsForDestination(data, ops.runway, d).length) add(`no SID of runway ${ops.runway} for destination ${d}`);
    }
  }

  // ---------------------------------------------------------------- reachability
  for (const p of reachabilityProblems(airport)) add(p);

  // ---------------------------------------------------------------- traffic
  for (const o of data.traffic?.operators ?? []) {
    const airline = AIRLINES.find((a) => a.icao === o.airline);
    if (!airline) {
      add(`traffic: unknown operator ${o.airline} (add it to data/airlines.ts)`);
      continue;
    }
    if (!(o.weight > 0)) add(`traffic: operator ${o.airline} has no weight`);
    for (const t of o.types ?? airline.types) if (!AIRCRAFT_TYPES.has(t)) add(`traffic: ${o.airline} uses unknown aircraft type ${t}`);
    for (const d of o.destinations ?? airline.destinations) if (!/^[A-Z]{4}$/.test(d)) add(`traffic: ${o.airline} has an invalid destination ${d}`);
    const largest = Math.max(...[...airport.stands.values()].map((s) => s.maxWingspanM));
    for (const t of o.types ?? airline.types) {
      const span = AIRCRAFT_TYPES.get(t)?.wingspanM ?? 0;
      if (span > largest) add(`traffic: ${o.airline} ${t} does not fit any stand`);
    }
  }

  // Traffic by time of day: 24 hourly factors each, none negative, some traffic in the day.
  const daily = data.traffic?.daily;
  if (daily) {
    for (const [name, list] of [['departures', daily.departures], ['arrivals', daily.arrivals], ['cargo', daily.cargo]] as const) {
      if (!list) continue;
      if (list.length !== 24) add(`traffic: daily ${name} needs 24 hourly values (has ${list.length})`);
      if (list.some((f) => !(f >= 0) || (name === 'cargo' && f > 1))) add(`traffic: daily ${name} has an invalid value`);
    }
    if (!daily.departures.some((f) => f > 0) || !daily.arrivals.some((f) => f > 0)) add('traffic: daily profile without any departures or arrivals');
  }

  // ---------------------------------------------------------------- VFR flights
  const vfr = data.vfr;
  if (vfr) {
    const ends = new Set(data.runways.flatMap((r) => r.ends.map((e) => e.name)));
    const names = new Set<string>();
    for (const p of vfr.points) {
      if (names.has(p.name)) add(`vfr: duplicate reporting point ${p.name}`);
      names.add(p.name);
      if (!/^[A-Z][A-Z0-9]*$/.test(p.name)) add(`vfr: invalid reporting point name "${p.name}"`);
      for (const r of [...(p.runways ?? []), ...Object.keys(p.useByRunway ?? {})]) if (!ends.has(r)) add(`vfr: reporting point ${p.name} names unknown runway ${r}`);
    }
    for (const p of vfr.points) {
      if (!p.via) continue;
      const inner = vfr.points.find((q) => q.name === p.via);
      if (!inner) add(`vfr: reporting point ${p.name} goes via unknown point ${p.via}`);
      else if (inner.use !== 'via') add(`vfr: reporting point ${p.via} (inner point of ${p.name}) must have use 'via'`);
    }
    for (const p of vfr.points) if (p.use === 'via' && !vfr.points.some((q) => q.via === p.name)) add(`vfr: inner point ${p.name} is on no route`);
    // Every runway end in use needs a way in and a way out.
    for (const end of ends) {
      if (!data.runwayOps.some((o) => o.runway === end)) continue;
      const roles = vfr.points.map((p) => pointRole(p, end));
      if (!roles.some((r) => r === 'entry' || r === 'both')) add(`vfr: no entry point for runway ${end}`);
      if (!roles.some((r) => r === 'exit' || r === 'both')) add(`vfr: no exit point for runway ${end}`);
      if (!vfr.circuits[end]?.length) add(`vfr: no traffic circuit for runway ${end}`);
    }
    for (const end of Object.keys(vfr.circuits)) if (!ends.has(end)) add(`vfr: circuit for unknown runway ${end}`);
    for (const [end, nm] of Object.entries(vfr.climbOutNm ?? {})) {
      if (!ends.has(end)) add(`vfr: climb-out for unknown runway ${end}`);
      if (!(nm > 0 && nm < vfr.zoneRadiusNm)) add(`vfr: climb-out of runway ${end} must lie inside the control zone`);
    }
    if (vfr.circuitAltitudeFt <= data.elevationFt + 400 || vfr.circuitAltitudeFt > vfr.maxAltitudeFt) add('vfr: circuit altitude must be above the field and not above the maximum altitude');
    if (!(vfr.zoneRadiusNm > 2)) add('vfr: control zone radius too small');
    if (!vfr.airfields.length) add('vfr: no airfields for the VFR flights');
    for (const icao of vfr.airfields) if (!DESTINATION_POSITIONS[icao]) add(`vfr: airfield ${icao} has no position in destinations.ts`);
    if (!data.stands.some((s) => s.use === 'ga' && s.maxWingspanM >= 11)) add('vfr: no general aviation position for light aircraft');
  }

  // ---------------------------------------------------------------- briefing
  const text = JSON.stringify(data.briefing ?? []);
  for (const m of text.matchAll(/holding point ([A-Z]\d?)\b/g)) {
    if (!airport.holdingPoint(m[1])) add(`briefing mentions unknown holding point ${m[1]}`);
  }
  for (const m of text.matchAll(/stand (\d+[A-Z]?)\b/g)) {
    if (!airport.stand(m[1])) add(`briefing mentions unknown stand ${m[1]}`);
  }
  return problems;
}

/**
 * Network checks: every stand must reach a full-length entry of every runway (with an aircraft
 * of the stand's size), and every exit must lead to at least one stand. With `allStands`, every
 * stand must also be reachable from at least one exit of every runway (used for closed taxiways).
 * Respects `airport.closedTaxiways`.
 */
export function reachabilityProblems(airport: Airport, allStands = false): string[] {
  const problems: string[] = [];
  const data = airport.data;
  for (const s of airport.stands.values()) {
    const wingspanM = Math.min(s.maxWingspanM, 65);
    for (const ops of data.runwayOps.filter((o) => o.departureEntries.length)) {
      const reachable = ops.departureEntries
        .filter((e) => e.fullLength)
        .some((e) => {
          const hp = airport.holdingPoint(e.holdingPoint);
          if (!hp) return false;
          const heading = s.pushback ? (s.heading + 180) % 360 : s.heading;
          return !isRouteError(findRoute(airport, { node: s.node, heading }, hp, [], { wingspanM }));
        });
      if (!reachable) problems.push(`stand ${s.id} cannot reach a full-length entry of runway ${ops.runway} (wingspan ${wingspanM} m)`);
    }
  }
  for (const ops of data.runwayOps) {
    const exits = ops.exits.filter((x) => !airport.closedTaxiways.has(x.name.toUpperCase()));
    if (!exits.length) problems.push(`runway ${ops.runway} has no open exit`);
    const ends = exits.map((x) => airport.nodes.get(x.path[x.path.length - 1])).filter((n) => !!n);
    for (const [i, end] of ends.entries()) {
      const ok = [...airport.stands.values()].some((s) => !isRouteError(findRoute(airport, { node: end }, s.node)));
      if (!ok) problems.push(`exit ${exits[i].name} of runway ${ops.runway} does not lead to any stand`);
    }
    if (!allStands) continue;
    // A runway for smaller aircraft only (e.g. code C) is checked with aircraft of that size.
    const runwayMax = Math.min(...(data.parallelRunways ?? []).map((p) => p.maxWingspanM?.[ops.runway] ?? Infinity));
    for (const s of airport.stands.values()) {
      if (!ends.some((end) => !isRouteError(findRoute(airport, { node: end }, s.node, [], { wingspanM: Math.min(s.maxWingspanM, 65, runwayMax) })))) {
        problems.push(`stand ${s.id} cannot be reached from an exit of runway ${ops.runway}`);
      }
    }
  }
  return problems;
}

/**
 * What breaks when these taxiways are closed (scenario option): stands that can no longer reach
 * a runway or be reached from one, unusable runways. Empty if the closure works.
 */
export function closureProblems(data: AirportData, closed: string[]): string[] {
  const airport = new Airport(data);
  for (const t of closed) {
    if (!airport.taxiwayNames.has(t.toUpperCase())) return [`unknown taxiway ${t}`];
    airport.closedTaxiways.add(t.toUpperCase());
  }
  return reachabilityProblems(airport, true);
}
