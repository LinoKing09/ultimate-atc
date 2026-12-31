import type { Aircraft } from './aircraft';
import type { TaxiNode } from './airport/airport';
import { findRoute, isRouteError, type RouteOptions, type RouteStart, type TaxiRoute } from './airport/routing';
import { distance, headingVector, dot, normalize, sub } from './geo';
import type { TaxiDestination } from './phraseology/commands';
import type { Simulation } from './simulation';

/**
 * "Follow the A320 ahead" on the ground (ICAO PANS-ATM 12.3.4.7): the crew taxis behind the named traffic, along the way
 * that traffic takes, to the same place (a holding point, a de-icing pad's queue, a clearance limit). The route joins
 * the leader's way at the point the follower reaches first; where the leader has not passed that point yet, the
 * follower gives way first and then turns in behind it.
 */

export interface FollowPlan {
  route: TaxiRoute;
  dest: TaxiDestination;
  /** The leader is already past the point where the follower joins its way. */
  passed: boolean;
  /** The follower stands on the way the leader still has to go: the traffic is behind it and cannot get past. */
  inItsWay: boolean;
}

/** Nodes the leader passed within this distance (m) still count as its way. */
const BEHIND_LEADER_M = 700;
/** Sharpest turn from the follower's way onto the leader's (degrees). */
const JOIN_MAX_TURN = 110;

export function followPlan(sim: Simulation, ac: Aircraft, start: RouteStart, options: RouteOptions, leader: Aircraft): FollowPlan | undefined {
  const airport = sim.airport;
  const route = leader.route;
  const path = leader.path;
  const dest = leader.routeDestination;
  if (!route || !path || !dest || !leader.onGround || !['taxi', 'holding'].includes(leader.phase)) return undefined;
  if (dest.kind === 'stand') return undefined;
  const nodes = route.nodes;
  const at = nodes.map((n) => path.marker(n.id)?.s);
  let best: { join: TaxiRoute; i: number } | undefined;
  for (let i = 0; i < nodes.length; i++) {
    const s = at[i];
    if (s === undefined || s < leader.s - BEHIND_LEADER_M) continue;
    // Not on a runway: the way is joined on a taxiway.
    if (nodes[i].edges.some((e) => e.kind === 'runway')) continue;
    const join = findRoute(airport, start, nodes[i], [], options);
    if (isRouteError(join) || join.requiresUTurn) continue;
    if (best && join.length >= best.join.length) continue;
    if (i + 1 < nodes.length && !turnsInto(join, start, nodes[i], nodes[i + 1])) continue;
    best = { join, i };
  }
  if (!best) return undefined;
  const { join, i } = best;
  const rest = nodes.slice(i + 1);
  // The follower's own way must not already run along the rest of the leader's way (it would double back).
  if (rest.some((n) => join.nodes.slice(0, -1).includes(n))) return undefined;
  const edges = [...join.edges, ...route.edges.slice(i)];
  const taxiways: string[] = [];
  for (const e of edges) if (e.kind !== 'stand' && e.name && taxiways[taxiways.length - 1] !== e.name) taxiways.push(e.name);
  return {
    route: {
      nodes: [...join.nodes, ...rest],
      edges,
      startPosition: join.startPosition,
      requiresUTurn: false,
      length: join.length + route.edges.slice(i).reduce((a, e) => a + e.length, 0),
      taxiways,
    },
    dest,
    passed: (at[i] ?? 0) < leader.s - leader.type.lengthM / 2,
    inItsWay: standsInWay(ac, leader),
  };
}

function standsInWay(ac: Aircraft, leader: Aircraft): boolean {
  const path = leader.path!;
  const clear = (ac.type.wingspanM + leader.type.wingspanM) * 0.38 + 4;
  for (let s = leader.s + leader.type.lengthM / 2; s <= path.length; s += 8) if (distance(path.pointAt(s), ac.pos) < clear) return true;
  return false;
}

/** The turn from the end of `join` onto the leader's next leg is one an aircraft can make. */
function turnsInto(join: TaxiRoute, start: RouteStart, at: TaxiNode, next: TaxiNode): boolean {
  const before = join.nodes.length > 1 ? join.nodes[join.nodes.length - 2].pos : join.startPosition;
  const out = normalize(sub(next.pos, at.pos));
  let arrive = before && distance(before, at.pos) > 1 ? normalize(sub(at.pos, before)) : undefined;
  if (!arrive && start.heading !== undefined) arrive = headingVector(start.heading);
  if (!arrive) return true;
  return dot(arrive, out) > Math.cos((JOIN_MAX_TURN * Math.PI) / 180);
}

/** Traffic named by its type in "follow the A320 (ahead)": moving or waiting on the ground nearby, the nearest ahead first. */
export function followTraffic(sim: Simulation, ac: Aircraft, matches: (icao: string) => boolean): Aircraft | undefined {
  const dir = headingVector(ac.heading);
  const ahead = (o: Aircraft) => dot(sub(o.pos, ac.pos), dir) > 0;
  return sim.aircraft
    .filter((o) => o !== ac && o.onGround && ['taxi', 'holding', 'startup', 'pushback', 'vacating'].includes(o.phase) && matches(o.type.icao) && distance(o.pos, ac.pos) < 2000)
    .sort((a, b) => Number(ahead(b)) - Number(ahead(a)) || distance(a.pos, ac.pos) - distance(b.pos, ac.pos))[0];
}
