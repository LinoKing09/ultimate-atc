import type { LatLon } from '../geo';
import type { ApproachType, SystemId } from '../systems';

/**
 * Serializable airport description. Everything a position (Delivery, Ground,
 * Tower, ...) needs to know about an airport lives in one `AirportData`
 * object. See docs/airport-data.md for a field-by-field description.
 */
export interface AirportData {
  icao: string;
  name: string;
  city: string;
  country: string;
  /**
   * ICAO code of the flight information region (US: the ARTCC), e.g. "EDGG" (Langen FIR). Places the airport
   * in the airport menu of the Connect dialog (continents, countries and FIRs in `data/regions.ts`).
   */
  fir?: string;
  /** Airport reference point; also the origin of the local metric frame. */
  arp: LatLon;
  elevationFt: number;
  /** Magnetic variation in degrees, east positive. */
  magneticVariation: number;
  transitionAltitudeFt: number;
  /** Initial climb of the SIDs (feet), used in IFR clearances. */
  initialClimbFt?: number;
  /** Short note shown in the UI about where the data comes from and how accurate it is. */
  dataNotice: string;

  runways: RunwayData[];
  taxiNodes: TaxiNodeData[];
  taxiEdges: TaxiEdgeData[];
  stands: StandData[];
  /** Filled areas drawn below the taxiway network (aprons, grass is the background). */
  areas: AreaData[];
  /** Buildings, drawn on top of aprons. */
  buildings: AreaData[];
  /**
   * Paved lines outside the taxi graph, drawn like taxiways but never used by routes: links inside a
   * runway strip that would bypass the holding points, or permanently closed taxiways (`closed`) that
   * lead nowhere in the simulator.
   */
  pavement?: PavementLineData[];

  /** ATC stations available at this airport. */
  stations: StationData[];
  /** Per runway end: where departures may enter, where arrivals may vacate. */
  runwayOps: RunwayOpsData[];
  /** Sample standard instrument departures by runway end, used for flight plans. */
  sids: SidData[];
  /**
   * Airport briefing shown in the help window: local procedures and what the
   * controller should know. Facts that are already in the data (frequencies,
   * runways, entries, exits) are added automatically and need not be repeated.
   */
  briefing?: BriefingSection[];
  /** Traffic mix of this airport. Without it, the global operator list in `data/airlines.ts` is used. */
  traffic?: AirportTraffic;
  /** ATC and airport systems available at this airport (see core/systems.ts). Omitted = all. */
  systems?: SystemId[];
  /**
   * De-icing pads (winter operations): an aircraft taxis onto the pad node and is de-iced there. The
   * lead-in and lead-out lines are edges of kind 'stand' named like the pad, so automatic routes never
   * use a pad as a short cut.
   */
  deicingPads?: DeicingPadData[];
  /**
   * Wind at session start: with chance `primaryShare` from the `primary` direction range (degrees,
   * from-to), otherwise from `secondary`. Default: Stuttgart (60 % 220-290°, else 040-110°).
   */
  wind?: { primaryShare: number; primary: [number, number]; secondary: [number, number] };
  /** IANA time zone of the airport (local time for airport rules), e.g. "Europe/Berlin". Default: UTC. */
  timeZone?: string;
  /**
   * Runway nodes where automatic routes (pilots without a `via` list, AI Ground, menu suggestions) cross a
   * runway, e.g. only between two designated holding points; elsewhere only if there is no other way (a
   * closed taxiway). Omitted = anywhere. Your own `via` lists are not restricted.
   */
  runwayCrossings?: string[];
  /**
   * Taxiways automatic routes use only if there is no other way, e.g. one reserved for military aircraft.
   * Your own `via` lists may use them.
   */
  avoidTaxiways?: string[];
  /**
   * Centre lines with guide lines for smaller aircraft alongside (Cologne/Bonn M and N): automatic routes of aircraft
   * below `minWingspanM` use them only for short links (their cost counts several times).
   */
  largeAircraftTaxiways?: { taxiways: string[]; minWingspanM: number };
  /** Phraseology of the region: 'icao' (default, Europe) or 'faa' (United States: "runway 27, taxi via B", altimeter in inches). */
  phraseology?: 'icao' | 'faa';
  /** Night flying restrictions (applied in scenarios with night rules, see core/night.ts). */
  nightRestrictions?: NightRestrictions;
  /**
   * Parallel runways used at the same time, one entry per direction of operation (e.g. 26R and 26L). When the
   * runway in use belongs to one, all its ends are in use by default; the ATIS can also select a single one.
   */
  parallelRunways?: ParallelRunwayData[];
  /**
   * CAT II/III holding positions (AIP; drawn holding position lines, `holdLine`): runway holding point name -> taxi
   * node, or several nodes where taxiways from more than one side join behind the holding point (each with its own
   * line). During low visibility procedures departures (and runway crossings) stop there instead of at the CAT I
   * holding point. A holding point not listed is both (the usual case at smaller airports).
   */
  lvpHoldingPoints?: Record<string, string | string[]>;
  /**
   * Apron entries of the aerodrome chart (München N1-N4, S1-S8): the links between the taxiways and the aprons with
   * a holding position line at the apron boundary. "taxi to N3" takes an aircraft to that line (a clearance limit).
   */
  apronEntries?: string[];
  /** Climate for the METAR (default: Central Europe). */
  climate?: { /** Mean temperature of each month (degrees C), January first. */ monthlyMeanC: number[] };
  /**
   * Terminal airspace for the Approach / Departure (radar) position: navaids and fixes, where the arrivals enter,
   * the holdings and the Center sectors the departures go to. Without it the airport has no radar position.
   */
  airspace?: AirspaceData;
  /** VFR traffic of the control zone: reporting points, traffic circuits, altitudes (see core/vfr.ts). Without it: no VFR flights. */
  vfr?: VfrData;
}

/**
 * VFR flights at a controlled aerodrome: the reporting points through which they enter and leave the control zone
 * (Class D surface area), the traffic circuit of each runway end and the altitudes. See core/vfr.ts.
 */
export interface VfrData {
  /** Where the data comes from and what is estimated (shown in the airport documentation). */
  source: string;
  /**
   * Reporting points. Germany: the compulsory reporting points of the control zone, designated with a letter and said
   * with the spelling alphabet ("E" is "ECHO"). FAA airports have none: the points there are the directions VFR
   * flights come from and leave to ("NORTH" - "10 miles north"), at about the distance of their first call.
   */
  points: VfrPointData[];
  /** Traffic circuit per runway end: the standard side first, another side the controller may give second. */
  circuits: Record<string, ('left' | 'right')[]>;
  /** Circuit (traffic pattern) altitude, ft AMSL. */
  circuitAltitudeFt: number;
  /** VFR flights in the control zone stay at or below this altitude (ft AMSL): "not above 3000 feet". */
  maxAltitudeFt: number;
  /** Radius of the control zone around the aerodrome reference point (NM): VFR flights leave the scope beyond it. */
  zoneRadiusNm: number;
  /**
   * Departures from these runway ends keep the runway heading until this far from the aerodrome reference point (NM)
   * before they turn towards their route (Sylt 32: until the west coast is crossed). Default: they turn at 500 ft.
   */
  climbOutNm?: Record<string, number>;
  /** Airfields the VFR flights come from and go to (ICAO codes with a position in data/destinations.ts). */
  airfields: string[];
  /** VFR flights per hour at the density "medium" (scaled with the density like the IFR traffic). Default 4. */
  ratePerHour?: number;
  /**
   * Shares of the kinds of VFR flight. Default: 3 departures, 3 arrivals, 2 circuit training flights, 2 local flights,
   * 1 zone crossing (transit).
   */
  mix?: { departures: number; arrivals: number; circuits: number; local: number; transits?: number };
}

/** A VFR reporting point (or, at FAA airports, a direction). */
export interface VfrPointData {
  /** Designator: a letter (and digit) said with the spelling alphabet ("E", "S1"), or a direction ("NORTH"). */
  name: string;
  pos: LatLon;
  /** What is there (landmark), for the airport documentation. */
  landmark?: string;
  /**
   * VFR flights enter the control zone here, leave it here, or both (default). `via`: an inner point of a route that
   * starts at another point (see `via` below) - never an entry or exit point of its own.
   */
  use?: 'entry' | 'exit' | 'both' | 'via';
  /** Used only while one of these runway ends is in use (Stuttgart: LIMA with runway 25); default always. */
  runways?: string[];
  /**
   * The use per runway end in use, where it changes with the runway (Sylt: NOVEMBER is the way in with runway 14 and
   * the way out with runway 32). A runway end not listed: the point is not used. Replaces `use` and `runways`.
   */
  useByRunway?: Record<string, 'entry' | 'exit' | 'both'>;
  /**
   * The route goes on through this inner point (`use: 'via'`) between this point and the circuit (Sylt: HOTEL -
   * WHISKEY): arrivals fly from this point to the inner one before they join, departures fly over the inner one to
   * this point.
   */
  via?: string;
  /** The position is approximate (no exact published coordinates). */
  approximate?: boolean;
}

/** A navaid or fix shown on the radar scope and usable in "proceed direct". */
export interface FixData {
  /** Designator as published, e.g. "LBU", "TEKSI". */
  name: string;
  pos: LatLon;
  /** `rnav`: a terminal waypoint of a SID, STAR or transition (DS531): drawn only on a route that uses it. */
  kind: 'vor' | 'dme' | 'ndb' | 'fix' | 'rnav';
}

/** An RNAV transition to final (overlay to the radar vector pattern), e.g. "LBU 25": from its first fix to the FAF. */
export interface TransitionData {
  /** As said on the radio: start fix and runway ("LBU 25"). */
  name: string;
  runway: string;
  /** Fixes in order, the first is where it starts, the last the final approach fix. */
  route: string[];
}

/** Where arrivals enter the terminal airspace from Center, and where their STAR ends. */
export interface ArrivalEntryData {
  /** Entry fix (the start of the STAR). */
  fix: string;
  /** Initial approach fix the STAR leads to (the arrival holds there without further clearance). */
  iaf: string;
  /** Fixes of the STAR between the entry fix and the IAF (TEKSI: BABEG). */
  via?: string[];
  /** Level Center has cleared the arrival to at the hand-over (feet; 10000 = FL100). */
  levelFt: number;
  /** Bearings (degrees true, clockwise from the first to the second) of the origins that use this entry. */
  from: [number, number];
}

/** A holding over a fix (racetrack: one-minute legs). */
export interface HoldingData {
  fix: string;
  /** Inbound course to the fix (degrees magnetic). */
  inboundCourse: number;
  turn: 'left' | 'right';
  /** Minimum holding altitude (feet). */
  minAltFt: number;
}

/** A Center sector departures are handed to. */
export interface CenterSectorData {
  /** Sector designator, e.g. "BAD". */
  name: string;
  /** Radio name, e.g. "Langen Radar". */
  callsign: string;
  frequency: string;
  /** SID exit fixes whose departures go to this sector. */
  fixes: string[];
  /** Level the departures are released to (feet; 14000 = FL140). */
  releaseFt: number;
}

export interface AirspaceData {
  /** Where the facts come from (shown in the airport documentation). */
  source: string;
  fixes: FixData[];
  entries: ArrivalEntryData[];
  holdings: HoldingData[];
  /** Center sectors for departures (the first one takes every exit fix not listed elsewhere). */
  centerSectors: CenterSectorData[];
  /** Lowest altitude to vector to (feet), and areas where it is higher (bearing range and distance from the ARP). */
  mvaFt: number;
  mvaAreas?: { from: [number, number]; beyondNm: number; altFt: number }[];
  /** Missed approach: climb straight ahead to this altitude (feet), then the crew calls Radar. */
  missedApproachFt: number;
  /** Radius of the terminal airspace around the ARP (NM): departures are handed to Center by then. */
  radiusNm: number;
  /** RNAV transitions to final by runway (flown after an approach clearance without vectors, or when cleared for one). */
  transitions?: TransitionData[];
  /** Spacing on final the arrivals need at touchdown (NM, LVP the larger value). */
  finalSpacingNm: number;
  /** Hand-off to Tower at the latest at this distance from the threshold (NM). */
  towerHandoffNm: number;
}

/** Separation between arrivals on adjacent final approaches to parallel runways. */
export type ParallelApproachMode = 'independent' | 'dependent' | 'staggered';

/**
 * Runways used together in one direction of operation: parallel runways (each for take-offs and landings unless
 * the ATIS says otherwise), or crossing runways (`crossing`, e.g. Köln/Bonn 31R for take-offs and 24 for landings).
 */
export interface ParallelRunwayData {
  /** Runway ends used together, e.g. ['26R', '26L']; the first is named first by the ATIS. */
  ends: string[];
  /**
   * Crossing runways: the ends are not parallel. Take-offs and landings depend on each other at the intersection
   * (one aircraft has passed it before the next one on the other runway reaches it - an arrival is 1 NM out).
   */
  crossing?: boolean;
  /** Only offered in the ATIS editor (and the scenario builder), not used by default for this direction. */
  optional?: boolean;
  /** The only ways the runways may share the traffic (each a role per runway end, ends not listed mixed). Default: any. */
  roles?: Record<string, 'mixed' | 'arrivals' | 'departures'>[];
  /** The approach modes allowed (e.g. no independent approaches, AIP); default: those the runway spacing allows. */
  approachModes?: ParallelApproachMode[];
  /** Largest wingspan (m) per runway end, e.g. a short runway for code C only; larger aircraft use the others. */
  maxWingspanM?: Record<string, number>;
  /**
   * Arrivals on adjacent finals: 'independent' (no separation between the finals), 'dependent' (1.5 NM
   * diagonal radar separation) or 'staggered' (3 NM, the radar minimum).
   */
  approaches: ParallelApproachMode;
  /** Physical runway (e.g. "08L/26R") used by the aircraft of an apron; other aprons use the nearest runway. */
  aprons?: Record<string, string>;
  /** Aircraft from this wingspan (m) use this physical runway, e.g. the B747-8 on the wider one. */
  largeAircraft?: { runway: string; minWingspanM: number };
  /**
   * Runway by direction (München: departures to the north and north-east from the northern runway, to the south
   * from the southern one): per runway end, the bearings of the destinations (departures) or of the origins
   * (arrivals) it takes, as sectors clockwise from the first to the second value. Comes before the aprons.
   */
  departureSectors?: Record<string, [number, number][]>;
  arrivalSectors?: Record<string, [number, number][]>;
}

/** A de-icing pad. */
export interface DeicingPadData {
  /** Designator, e.g. "DP1". */
  name: string;
  /** Taxi node of the de-icing position. */
  node: string;
  /** Largest wingspan the pad takes (m). */
  maxWingspanM: number;
}

/**
 * Night flying restrictions of an airport, in local time as minutes after midnight
 * (23:00 = 1380, 24:00 = 1440, 06:00 = 360).
 */
export interface NightRestrictions {
  /**
   * No departures from ... until ... (local). With `delayedDeparturesUntil`, `from` is the end of the scheduled
   * departures (Memmingen: 22:00) and delayed ones may still take off until then.
   */
  departures: { from: number; until: number };
  /** Delayed departures (scheduled before `departures.from`) may take off until this time (local); the curfew starts then. */
  delayedDeparturesUntil?: number;
  /** Only jets are subject to the departure curfew (turboprops may still take off); without it every aircraft is. */
  jetsOnly?: boolean;
  /** No landings from ... until ... (local); without it landings are allowed at any time (San Diego). */
  landings?: { from: number; until: number };
  /** Delayed landings (scheduled before `landings.from`) are allowed until this time (local). */
  delayedLandingsUntil?: number;
  /** A voluntary curfew the operators keep to (Jackson Hole): the simulator applies it all the same, the wording says so. */
  voluntary?: boolean;
  /** Where the rules come from. */
  source: string;
}

/** Who flies to and from an airport, and how often. */
export interface AirportTraffic {
  /** Where the figures come from (shown in the airport documentation). */
  source?: string;
  /** Traffic level relative to the density steps (1 = the Stuttgart figures in levels.ts; a smaller airport less). */
  rateFactor?: number;
  /**
   * Small airports: new departures are not placed on the last this many free stands, and Approach
   * releases an arrival only when a stand is free for it. Default 0.
   */
  standReserve?: number;
  operators: TrafficOperator[];
  /** How the traffic follows the time of day (the option *Traffic by time of day*, see traffic.ts); none = all day the same. */
  daily?: DailyTraffic;
}

/**
 * The traffic of an airport by local hour: factors on the departure and arrival rates of the density (1 = the density
 * chosen - the busy hours of the day; more in a wave, less in quiet hours, 0 at night with a curfew). Estimated from
 * the timetables, not a real schedule.
 */
export interface DailyTraffic {
  /** What the profile is based on (shown in the documentation). */
  source: string;
  /** Departures: 24 factors, for the local hours 0-23. */
  departures: number[];
  /** Arrivals: 24 factors. */
  arrivals: number[];
  /** Share of cargo flights in each local hour (24 values; a night cargo hub); none = by the operators' weights. */
  cargo?: number[];
}

/**
 * An operator at this airport. `weight` is its relative share of the
 * movements; `types` and `destinations` override the operator's global
 * defaults. Repeating an entry makes it more frequent.
 */
export interface TrafficOperator {
  /** ICAO airline code from `data/airlines.ts`. */
  airline: string;
  weight: number;
  types?: string[];
  destinations?: string[];
}

/** One section of an airport briefing. Text may mark instructions with `backticks`. */
export interface BriefingSection {
  title: string;
  /** Positions this section is relevant for; omitted = all positions. */
  positions?: StationType[];
  /** Paragraphs or bullet points. */
  items?: string[];
  /** Optional two-column table, e.g. [from, instruction]. */
  table?: { head?: [string, string]; rows: [string, string][] };
}

export interface RunwayEndData {
  /** Designator, e.g. "25" or "07L". */
  name: string;
  /** Threshold position (landing threshold, displaced if applicable). */
  threshold: LatLon;
  /** Physical runway end (start of take-off run). Equals `threshold` if not displaced. */
  end: LatLon;
  elevationFt: number;
  /**
   * Published instrument approaches to this runway end that airliners may fly. Without 'ILS' arrivals fly
   * the RNP (or localizer) approach whatever the ILS switches say; with the glide path off they fly the
   * localizer approach only if 'LOC' is listed. Omitted = ILS, LOC and RNP.
   */
  approaches?: ApproachType[];
  /**
   * Published take-off run available from the runway end (metres), when it is shorter than the runway:
   * the last part of the runway (in the take-off direction) does not count for take-offs in this direction.
   */
  toraM?: number;
}

export interface RunwayData {
  /** e.g. "07/25" */
  name: string;
  widthM: number;
  /** Published runway length (metres), for display. The geometry may differ slightly. */
  lengthM?: number;
  ends: [RunwayEndData, RunwayEndData];
}

export interface TaxiNodeData {
  id: string;
  pos: LatLon;
  /**
   * Present if this node is a runway-holding position. Aircraft that taxi
   * through this node towards the runway need a clearance (line-up,
   * crossing, ...) from the controller.
   */
  holdingPoint?: {
    /** Published name, e.g. "A1". */
    name: string;
    /** Runway it protects, e.g. "07/25". */
    runway: string;
  };
  /**
   * Intermediate holding position (charts: a dashed yellow line before a junction). "Hold short of
   * taxiway X" stops here when it is the last one before X.
   */
  intermediateHold?: boolean;
  /**
   * Another holding position line of the chart that the simulation does not use as a runway holding point (CAT
   * II/III holding points, those of a runway that is not used, intermediate holding positions): drawn only, with
   * its designator ('' none).
   */
  holdLine?: string;
}

export type TaxiEdgeKind =
  /** Regular taxiway. */
  | 'taxiway'
  /** Apron taxilane. */
  | 'taxilane'
  /** Lead-in line between a taxilane and a stand. */
  | 'stand'
  /** Part of a connector between the runway holding position and the runway centreline. */
  | 'runwayStrip'
  /** Runway centreline (used by the runway logic, never for taxi routing). */
  | 'runway';

export interface TaxiEdgeData {
  from: string;
  to: string;
  /** Taxiway designator ("N", "D"), runway name for runway edges, stand id for stand edges. */
  name: string;
  kind: TaxiEdgeKind;
  /** Optional one-way restriction: only `from` -> `to` is allowed. */
  oneWay?: boolean;
  /** Width in metres (drawing only). */
  widthM?: number;
  /** Largest wingspan allowed on this edge (e.g. 36 for a code C taxilane). */
  maxWingspanM?: number;
  /**
   * Permanently closed (marked with crosses on the aerodrome chart, e.g. disused parts of a former
   * military airfield): drawn with crosses, never used by routes. Closed edges need no holding point
   * and must not touch runway nodes.
   */
  closed?: boolean;
  /**
   * Shape points between `from` and `to` (in that order) for a curved edge, e.g. a runway strip that
   * turns towards the runway behind its holding point. Aircraft follow them; routing and the runway
   * logic still treat the edge as one connection.
   */
  shape?: LatLon[];
}

export interface StandData {
  id: string;
  apron: string;
  pos: LatLon;
  /** Heading (true) of a parked aircraft's nose. */
  heading: number;
  /** Node on the taxilane where the stand's lead-in line starts. */
  laneNode: string;
  /** Largest wingspan the stand can take, in metres. */
  maxWingspanM: number;
  /** Stands with `pushback: false` are taxi-out positions. */
  pushback: boolean;
  /** Preferred facing after pushback if the controller does not specify one. */
  defaultPushFacing?: Compass;
  /**
   * Who parks here first: 'airline' (default), 'ga' (business jets prefer these), 'cargo' (cargo airlines; others
   * only when no other stand is free) or 'remote' (overflow positions: for every flight whose own kind of stand is
   * full - before the cargo stands).
   */
  use?: 'airline' | 'ga' | 'cargo' | 'remote';
  /**
   * A parking position of an area without numbered positions on the chart (a general aviation apron, an FBO ramp):
   * the area's name (lists, tags). On the radio the area is named (`phrase`) and the simulator picks the position;
   * the ids of its positions ("GA2/1") are internal. Used by the VFR flights (core/vfr.ts).
   */
  area?: string;
  /** How the controller and the pilots name the position or its area ("apron GA2", "the FBO"); default "stand <id>". */
  phrase?: string;
}

export type Compass = 'north' | 'east' | 'south' | 'west';

export interface AreaData {
  /** Shown on the scope for buildings (empty: no label). */
  name: string;
  polygon: LatLon[];
}

/** A paved line drawn on the scope only (see AirportData.pavement). */
export interface PavementLineData {
  /** Taxiway designator (labelled when closed and not part of the taxi graph); omitted = unnamed. */
  name?: string;
  points: LatLon[];
  /** Pavement width in metres (default 15). */
  widthM?: number;
  /** Permanently closed: drawn with crosses; crews refuse instructions via it. */
  closed?: boolean;
}

export type StationType = 'DEL' | 'GND' | 'TWR' | 'APP' | 'DEP' | 'CTR' | 'ATIS';

export interface StationData {
  callsign: string;
  type: StationType;
  /** Radio telephony name, e.g. "Stuttgart Ground". */
  name: string;
  frequency: string;
  /**
   * The same position on other frequencies, by physical runway (München Tower South 120.505 for 08R/26L): the
   * aircraft of that runway are sent to and read back this one; either frequency reaches the position.
   */
  runwayFrequencies?: Record<string, string>;
}

export interface RunwayOpsData {
  /** Runway end designator this applies to, e.g. "25". */
  runway: string;
  /**
   * Holding points usable for departures, most preferred (usually full length) first. Empty: the runway end is
   * used for landings only (in a combination of runways, never alone).
   */
  departureEntries: {
    holdingPoint: string;
    intersection: string;
    fullLength: boolean;
    /** Published take-off run available from this entry (metres); default: measured on the runway geometry. */
    toraM?: number;
    /**
     * The entry is used with a backtrack: the departure enters the runway, taxis on it to the runway
     * end, turns around there and departs from the full length (airports without a taxiway to the end).
     */
    backtrack?: boolean;
  }[];
  /** Exits arrivals may use, ordered by distance from the threshold. */
  exits: ExitData[];
  /**
   * Standard taxi flows while this runway is in use: the preferred direction
   * of travel on a taxiway ('east' / 'west' are along the runway axis, towards
   * the higher / lower runway coordinate). Automatic routes avoid taxiing
   * against these directions.
   */
  flows?: { taxiway: string; direction: 'east' | 'west' | 'north' | 'south' }[];
  /**
   * Minimum spacing Approach provides between arrivals on this runway in NM (e.g. when arrivals can
   * only vacate at the far end and occupy the runway for long).
   */
  arrivalSpacingNm?: number;
}

export interface ExitData {
  /** Taxiway name of the exit as used in phraseology ("vacated via E"). */
  name: string;
  /** Node ids from the runway centreline node to the point where the aircraft stops after vacating. */
  path: string[];
  /** Rapid exit taxiways can be taken at higher speed. */
  rapid: boolean;
  /**
   * Arrivals that cannot vacate ahead of them (no exit left, or none they may use) turn around on the
   * runway and backtrack to this exit.
   */
  backtrack?: boolean;
}

export interface SidData {
  name: string;
  runway: string;
  /** First fix / exit point, used in the flight plan route. */
  fix: string;
  /**
   * Destinations this SID is filed for, as a range of initial great-circle bearings from the airport to
   * the destination (degrees true, clockwise from the first to the second value, e.g. [190, 255] for the
   * south-west). The traffic generator plans each flight via the SID towards its destination.
   */
  towards?: [number, number];
  /**
   * The SID is filed only for these destinations (ICAO codes), e.g. a fix that serves one nearby airport.
   * Takes precedence over `towards`; an empty list means it is never planned automatically.
   */
  destinations?: string[];
  /**
   * Filed only by jets or only by propeller aircraft (Wellington: the jet SIDs ATVEV / UPLUD, the turboprop
   * SIDs to other fixes). Omitted: any aircraft.
   */
  aircraft?: 'jet' | 'prop';
  /**
   * Not a SID: departures from this runway get "radar vectors" (named "RV", at most one per airport; Quito 18,
   * where the AIP allows vectors and no SID is available to the simulator). `fix` is empty.
   */
  vectors?: boolean;
  /**
   * The waypoints of the SID after take-off up to the exit fix (included), flown by the departures when you work
   * Approach / Departure. Omitted: direct to the exit fix.
   */
  route?: string[];
  /** Radar frequency departures on this SID contact after take-off (default: the APP station's frequency). */
  frequency?: string;
}
