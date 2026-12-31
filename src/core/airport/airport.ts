import {
  LocalProjection,
  distance,
  headingOf,
  normalize,
  projectOnSegment,
  sub,
  type Vec2,
} from '../geo';
import type {
  AirportData,
  ExitData,
  RunwayOpsData,
  StandData,
  StationData,
  StationType,
  TaxiEdgeKind,
  VfrPointData,
} from './types';

export interface TaxiNode {
  id: string;
  pos: Vec2;
  holdingPoint?: { name: string; runway: string };
  /** Intermediate holding position (see TaxiNodeData). */
  intermediateHold?: boolean;
  /** Holding position line drawn only (see TaxiNodeData). */
  holdLine?: string;
  edges: TaxiEdge[];
}

export interface TaxiEdge {
  /** Index into `Airport.edges`. */
  index: number;
  from: TaxiNode;
  to: TaxiNode;
  name: string;
  kind: TaxiEdgeKind;
  oneWay: boolean;
  length: number;
  widthM: number;
  /** Largest wingspan allowed (Infinity = no restriction). */
  maxWingspanM: number;
  /** Permanently closed (chart crosses): never routed. */
  closed: boolean;
  /** Shape points between `from` and `to` (empty for a straight edge). */
  shape: Vec2[];
}

/** A paved line drawn on the scope only (AirportData.pavement), in local metres. */
export interface PavementLine {
  name: string;
  points: Vec2[];
  widthM: number;
  closed: boolean;
}

export interface RunwayEnd {
  name: string;
  /** Name of the physical runway, e.g. "07/25". */
  runway: string;
  threshold: Vec2;
  /** Start of the take-off run. */
  start: Vec2;
  /** Far end of the runway (start of the opposite end). */
  farEnd: Vec2;
  /** True heading when using this runway end. */
  heading: number;
  /** Length from `start` to `farEnd`. */
  length: number;
  /** Take-off run available from `start` (metres): `length`, or less where the airport data publishes a shorter TORA. */
  tora: number;
  elevationFt: number;
  widthM: number;
}

export interface Stand extends Omit<StandData, 'pos'> {
  pos: Vec2;
  node: TaxiNode;
  lane: TaxiNode;
}

export interface DeicingPad {
  name: string;
  node: TaxiNode;
  maxWingspanM: number;
}

/** Default width of a pavement line (m). */
const PAVEMENT_LINE_WIDTH = 15;

/** Stands whose centres are closer than this (m) share their space: the larger one is an alternative position. */
const ALTERNATIVE_STAND_M = 25;

const DEFAULT_WIDTH: Record<TaxiEdgeKind, number> = {
  taxiway: 23,
  taxilane: 20,
  stand: 4,
  runwayStrip: 23,
  runway: 45,
};

/**
 * Runtime representation of an airport: local metric coordinates, a
 * navigable taxi graph and convenience lookups. Built once from `AirportData`.
 */
export class Airport {
  readonly proj: LocalProjection;
  readonly nodes = new Map<string, TaxiNode>();
  readonly edges: TaxiEdge[] = [];
  readonly stands = new Map<string, Stand>();
  readonly holdingPoints = new Map<string, TaxiNode>();
  /** CAT II/III holding positions of a holding point (upper-case name), where the airport data gives them. */
  readonly lvpHoldingPoints = new Map<string, TaxiNode[]>();
  readonly runwayEnds = new Map<string, RunwayEnd>();
  readonly areas: { name: string; polygon: Vec2[] }[];
  readonly buildings: { name: string; polygon: Vec2[] }[];
  /** Paved lines outside the taxi graph (drawing only). */
  readonly pavementLines: PavementLine[];
  /** All taxiway designators known at this airport (upper case). */
  readonly taxiwayNames = new Set<string>();
  /**
   * Taxiways closed for this session (upper case, e.g. construction works). The router never
   * uses them (also not their runway entries / exits), see routing.ts.
   */
  readonly closedTaxiways = new Set<string>();
  /**
   * Edges blocked for a while during the session (a special event: a stretch of one taxiway between two junctions,
   * see taxiwayBlock.ts). The router never uses them.
   */
  readonly blockedEdges = new Set<TaxiEdge>();
  /** Taxiways whose every edge is permanently closed in the airport data (upper case). */
  readonly outOfServiceTaxiways = new Set<string>();
  /** De-icing pads (empty if the airport has none). */
  readonly deicingPads: DeicingPad[];
  /**
   * Alternative positions: stands that overlap a smaller stand (e.g. the wide-body position 71A over 71
   * and 72, or 40D over 40), used for aircraft that need them.
   */
  readonly alternativeStands = new Set<string>();

  constructor(readonly data: AirportData) {
    this.proj = new LocalProjection(data.arp);

    for (const n of data.taxiNodes) {
      const node: TaxiNode = { id: n.id, pos: this.proj.toLocal(n.pos), edges: [] };
      if (n.intermediateHold) node.intermediateHold = true;
      if (n.holdLine !== undefined) node.holdLine = n.holdLine;
      if (n.holdingPoint) {
        node.holdingPoint = { ...n.holdingPoint };
        this.holdingPoints.set(n.holdingPoint.name.toUpperCase(), node);
      }
      this.nodes.set(n.id, node);
    }

    for (const [name, ids] of Object.entries(data.lvpHoldingPoints ?? {})) {
      const list = (Array.isArray(ids) ? ids : [ids]).map((id) => this.nodes.get(id)).filter((n): n is TaxiNode => !!n);
      if (list.length) this.lvpHoldingPoints.set(name.toUpperCase(), list);
    }

    for (const e of data.taxiEdges) {
      const from = this.node(e.from);
      const to = this.node(e.to);
      const shape = (e.shape ?? []).map((p) => this.proj.toLocal(p));
      const edge: TaxiEdge = {
        index: this.edges.length,
        from,
        to,
        name: e.name,
        kind: e.kind,
        oneWay: e.oneWay ?? false,
        length: polylineLength([from.pos, ...shape, to.pos]),
        widthM: e.widthM ?? DEFAULT_WIDTH[e.kind],
        maxWingspanM: e.maxWingspanM ?? Infinity,
        closed: e.closed ?? false,
        shape,
      };
      this.edges.push(edge);
      from.edges.push(edge);
      to.edges.push(edge);
      if (e.kind === 'taxiway' || e.kind === 'taxilane' || e.kind === 'runwayStrip') {
        this.taxiwayNames.add(e.name.toUpperCase());
      }
    }

    for (const name of this.taxiwayNames) {
      const own = this.edges.filter((e) => e.kind !== 'stand' && e.kind !== 'runway' && e.name.toUpperCase() === name);
      if (own.length && own.every((e) => e.closed)) this.outOfServiceTaxiways.add(name);
    }

    this.pavementLines = (data.pavement ?? []).map((l) => ({
      name: l.name ?? '',
      points: l.points.map((p) => this.proj.toLocal(p)),
      widthM: l.widthM ?? PAVEMENT_LINE_WIDTH,
      closed: l.closed ?? false,
    }));
    // A closed taxiway that exists only as pavement is known by name (crews answer "taxiway G closed").
    for (const l of this.pavementLines) {
      const name = l.name.toUpperCase();
      if (!l.closed || !name || this.taxiwayNames.has(name)) continue;
      this.taxiwayNames.add(name);
      this.outOfServiceTaxiways.add(name);
    }

    for (const s of data.stands) {
      const node = this.node(`STAND_${s.id}`);
      this.stands.set(s.id.toUpperCase(), {
        ...s,
        pos: this.proj.toLocal(s.pos),
        node,
        lane: this.node(s.laneNode),
      });
    }

    for (const rwy of data.runways) {
      const [a, b] = rwy.ends;
      const aStart = this.proj.toLocal(a.end);
      const bStart = this.proj.toLocal(b.end);
      for (const [end, start, far] of [
        [a, aStart, bStart],
        [b, bStart, aStart],
      ] as const) {
        this.runwayEnds.set(end.name, {
          name: end.name,
          runway: rwy.name,
          threshold: this.proj.toLocal(end.threshold),
          start,
          farEnd: far,
          heading: headingOf(sub(far, start)),
          length: distance(start, far),
          tora: Math.min(distance(start, far), end.toraM ?? Infinity),
          elevationFt: end.elevationFt,
          widthM: rwy.widthM,
        });
      }
    }

    const stands = [...this.stands.values()];
    for (const a of stands) {
      if (stands.some((b) => b !== a && b.maxWingspanM < a.maxWingspanM && distance(a.pos, b.pos) < ALTERNATIVE_STAND_M)) this.alternativeStands.add(a.id.toUpperCase());
    }

    this.deicingPads = (data.deicingPads ?? []).map((p) => ({ ...p, node: this.node(p.node) }));
    this.areas = data.areas.map((a) => ({ name: a.name, polygon: a.polygon.map((p) => this.proj.toLocal(p)) }));
    this.buildings = data.buildings.map((a) => ({ name: a.name, polygon: a.polygon.map((p) => this.proj.toLocal(p)) }));
  }

  node(id: string): TaxiNode {
    const n = this.nodes.get(id);
    if (!n) throw new Error(`Unknown taxi node ${id} at ${this.data.icao}`);
    return n;
  }

  stand(id: string): Stand | undefined {
    return this.stands.get(id.toUpperCase());
  }

  /** The edge is a lead line of a de-icing pad. */
  isDeicingLead(e: TaxiEdge): boolean {
    return e.kind === 'stand' && this.deicingPads.some((p) => p.name === e.name);
  }

  /** De-icing pad by designator ("DP2") or number ("2"). */
  deicingPad(name: string): DeicingPad | undefined {
    const key = name.toUpperCase();
    return this.deicingPads.find((p) => p.name.toUpperCase() === key || p.name.toUpperCase() === `DP${key}`);
  }

  holdingPoint(name: string): TaxiNode | undefined {
    return this.holdingPoints.get(name.toUpperCase());
  }

  runwayEnd(name: string): RunwayEnd | undefined {
    return this.runwayEnds.get(name.toUpperCase());
  }

  /** The opposite end of a runway, e.g. "07" for "25". */
  oppositeEnd(name: string): RunwayEnd | undefined {
    const end = this.runwayEnd(name);
    if (!end) return undefined;
    for (const e of this.runwayEnds.values()) if (e.runway === end.runway && e.name !== end.name) return e;
    return undefined;
  }

  /** Physical runway names ("07/25") a runway end designator or full name refers to. */
  runwayNameFor(designator: string): string | undefined {
    const d = designator.toUpperCase();
    for (const e of this.runwayEnds.values()) if (e.name === d || e.runway === d) return e.runway;
    return undefined;
  }

  runwayOps(endName: string): RunwayOpsData | undefined {
    return this.data.runwayOps.find((o) => o.runway === endName);
  }

  /** Standard taxi flows for a runway end as unit vectors per taxiway. */
  flowVectors(endName: string): Map<string, Vec2> {
    const out = new Map<string, Vec2>();
    const end = this.runwayEnd(endName);
    const ops = this.runwayOps(endName);
    if (!end || !ops?.flows) return out;
    // "east" = towards the higher runway coordinate of the reference (lower-numbered) runway end.
    const ref = [...this.runwayEnds.values()].filter((e) => e.runway === end.runway).sort((a, b) => a.name.localeCompare(b.name))[0];
    const east = normalize(sub(ref.farEnd, ref.start));
    const north = { x: -east.y, y: east.x };
    const dirs = { east, west: { x: -east.x, y: -east.y }, north, south: { x: -north.x, y: -north.y } };
    for (const f of ops.flows) out.set(f.taxiway.toUpperCase(), dirs[f.direction]);
    return out;
  }

  exits(endName: string): ExitData[] {
    return this.runwayOps(endName)?.exits ?? [];
  }

  station(type: StationType): StationData | undefined {
    return this.data.stations.find((s) => s.type === type);
  }

  /** Lateral distance of `p` from the runway centreline and its position along the runway (0 = start). */
  runwayCoordinates(end: RunwayEnd, p: Vec2): { along: number; lateral: number } {
    const u = normalize(sub(end.farEnd, end.start));
    const d = sub(p, end.start);
    return { along: d.x * u.x + d.y * u.y, lateral: -d.x * u.y + d.y * u.x };
  }

  /** True if `p` lies on the runway pavement (with a small margin). */
  isOnRunway(runway: string, p: Vec2, margin = 10): boolean {
    for (const end of this.runwayEnds.values()) {
      if (end.runway !== runway) continue;
      const c = this.runwayCoordinates(end, p);
      return c.along >= -margin && c.along <= end.length + margin && Math.abs(c.lateral) <= end.widthM / 2 + margin;
    }
    return false;
  }

  /** The runway ("07/25") between whose holding positions `p` lies (runway and protected strip), if any. */
  runwayAreaAt(p: Vec2): string | undefined {
    for (const end of this.runwayEnds.values()) {
      const c = this.runwayCoordinates(end, p);
      if (c.along > -60 && c.along < end.length + 60 && Math.abs(c.lateral) < 70) return end.runway;
    }
    return undefined;
  }

  /** Finds the nearest routable edge to a point. */
  nearestEdge(p: Vec2, filter: (e: TaxiEdge) => boolean = (e) => e.kind !== 'runway' && !e.closed): {
    edge: TaxiEdge;
    t: number;
    point: Vec2;
    dist: number;
  } | null {
    let best: { edge: TaxiEdge; t: number; point: Vec2; dist: number } | null = null;
    for (const e of this.edges) {
      if (!filter(e)) continue;
      const pr = projectOnEdge(p, e);
      if (!best || pr.dist < best.dist) best = { edge: e, ...pr };
    }
    return best;
  }

  /**
   * Polyline through the nodes of a route or exit path, with the shape points of the edges between
   * them, and the node id of every vertex (null for shape points).
   */
  polyline(nodes: TaxiNode[]): { points: Vec2[]; ids: (string | null)[] } {
    const points: Vec2[] = [];
    const ids: (string | null)[] = [];
    nodes.forEach((n, i) => {
      if (i > 0) {
        const prev = nodes[i - 1];
        const e = prev.edges.find((x) => otherEnd(x, prev) === n && x.shape.length);
        if (e) for (const p of e.from === prev ? e.shape : [...e.shape].reverse()) (points.push(p), ids.push(null));
      }
      points.push(n.pos);
      ids.push(n.id);
    });
    return { points, ids };
  }

  /** Taxiway names of all edges touching a node. */
  namesAt(node: TaxiNode): string[] {
    return [...new Set(node.edges.map((e) => e.name))];
  }

  /** Bounding box of the airport's geometry in local coordinates. */
  bounds(): { minX: number; minY: number; maxX: number; maxY: number } {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const visit = (p: Vec2) => {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    };
    this.nodes.forEach((n) => visit(n.pos));
    this.buildings.forEach((b) => b.polygon.forEach(visit));
    return { minX, minY, maxX, maxY };
  }
}

/** All vertices of an edge from `from` to `to`, including its shape points. */
export function edgeVertices(e: TaxiEdge): Vec2[] {
  return [e.from.pos, ...e.shape, e.to.pos];
}

/** Closest point of an edge (with its shape points) to `p`; `t` is the fraction of the edge length. */
export function projectOnEdge(p: Vec2, e: TaxiEdge): { t: number; point: Vec2; dist: number } {
  if (!e.shape.length) return projectOnSegment(p, e.from.pos, e.to.pos);
  const v = edgeVertices(e);
  let best = { t: 0, point: v[0], dist: Infinity };
  let done = 0;
  for (let i = 1; i < v.length; i++) {
    const len = distance(v[i - 1], v[i]);
    const pr = projectOnSegment(p, v[i - 1], v[i]);
    if (pr.dist < best.dist) best = { t: (done + pr.t * len) / (e.length || 1), point: pr.point, dist: pr.dist };
    done += len;
  }
  return best;
}

function polylineLength(pts: Vec2[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += distance(pts[i - 1], pts[i]);
  return len;
}

export function otherEnd(edge: TaxiEdge, node: TaxiNode): TaxiNode {
  return edge.from === node ? edge.to : edge.from;
}

/**
 * True if the edge is permanently closed (airport data), belongs to a taxiway closed for this
 * session (stand lead-in lines never count as closed) or is blocked for a while (taxiwayBlock.ts).
 */
export function isClosedEdge(airport: Airport, e: TaxiEdge): boolean {
  if (e.closed) return true;
  if (airport.blockedEdges.size > 0 && airport.blockedEdges.has(e)) return true;
  return e.kind !== 'stand' && airport.closedTaxiways.size > 0 && airport.closedTaxiways.has(e.name.toUpperCase());
}

/**
 * What a VFR reporting point is with a runway end in use: a way in (`entry`), a way out (`exit`), both, or nothing (an
 * inner point of a route, or a point of another runway). Used by core/vfr.ts and the data validation.
 */
export function pointRole(p: VfrPointData, runway: string): 'entry' | 'exit' | 'both' | undefined {
  if (p.useByRunway) return p.useByRunway[runway];
  if (p.use === 'via' || (p.runways && !p.runways.includes(runway))) return undefined;
  return p.use ?? 'both';
}
