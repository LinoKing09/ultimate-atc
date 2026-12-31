import type { Compass, StationType } from '../airport/types';

export type TaxiDestination =
  | { kind: 'holdingPoint'; name: string; runway?: string }
  | { kind: 'runway'; runway: string }
  /** A stand, or a parking area without numbered positions ("GA2", `label` "apron GA2": the simulator picks the position). */
  | { kind: 'stand'; stand: string; label?: string }
  /** De-icing pad ("DP2"); without `pad` the crew takes a free one (AI Ground). */
  | { kind: 'deicing'; pad?: string }
  /** Clearance limit "hold short of taxiway X" without another destination. */
  | { kind: 'holdShort'; name: string }
  /** Apron entry (AirportData.apronEntries, München N3): to its holding position line at the apron boundary. */
  | { kind: 'entry'; name: string };

/** An altitude in feet or a flight level. */
export type Altitude = { feet: number } | { fl: number };

/** When a conditional frequency change takes place: once vacated, once airborne, once ready for departure. */
export type HandoffWhen = 'vacated' | 'airborne' | 'ready';

export type HoldShortTarget = { kind: 'taxiway'; name: string } | { kind: 'runway'; runway: string };

/** A single controller instruction extracted from a transmission. */
export type Command =
  | { type: 'pushback'; facing?: Compass; startup: boolean }
  | { type: 'cancelPushback' }
  | { type: 'stopPushback' }
  /** "Start-up approved" - or for a time: "start-up at 1435". */
  | { type: 'startup'; at?: string }
  /** Taxi instruction; `tow` for a tow ("tow approved via N, W"); `back` for "tow back (onto stand 14) approved" (an engine that will not start). */
  | { type: 'taxi'; destination?: TaxiDestination; via: string[]; holdShort: HoldShortTarget[]; cross: string[]; tow?: boolean; back?: boolean; turnAround?: boolean }
  | { type: 'holdShort'; target: HoldShortTarget }
  | { type: 'cross'; runway: string }
  | { type: 'holdPosition' }
  | { type: 'continue' }
  | { type: 'giveWay'; callsign: string }
  /**
   * "Follow the A320 ahead" (`traffic` / `where` when the controller names the type instead of the callsign). On the
   * ground the crew taxis behind that traffic, along its way; in the circuit it lands behind it.
   */
  | { type: 'follow'; callsign: string; traffic?: string; where?: string }
  /** "Follow the follow-me": a follow-me car leads the aircraft along its route. */
  | { type: 'followMe' }
  /**
   * Vehicles: "proceed [to DCEEO | to stand 14 | to base] [via N, F]" (vehicles get "proceed",
   * aircraft "taxi"). For a tug it means the same as "tow approved".
   */
  | { type: 'proceed'; target?: string; destination?: TaxiDestination; base?: boolean; via: string[] }
  /** Vehicles: "return to base". */
  | { type: 'returnToBase' }
  | { type: 'reportPosition' }
  /**
   * Frequency change. `mode`: "monitor Tower 118.805" (the crew listens and does not call: a silent hand-off) or
   * "standby for Tower 118.805" (the unit will call the crew). `when`: "when vacated, contact Ground 121.905" (an
   * arrival changes once it has vacated), "when airborne, contact Radar 119.205", "when ready, contact Tower 118.805".
   */
  | { type: 'handoff'; station?: StationType; frequency?: string; mode?: 'monitor' | 'standbyFor'; when?: HandoffWhen }
  | { type: 'standby' }
  | { type: 'roger' }
  /** Queue position: "number 2 for pushback". */
  | { type: 'sequence'; number: number; for?: string }
  /** Expected delay: "expect pushback in 5 minutes". */
  /** "Expect pushback in 5 minutes", "expect start-up at 1435", "expect 10 minutes delay due traffic". */
  | { type: 'expect'; what: string; minutes: number; at?: string; reason?: string }
  /** "Expedite taxi", "expedite crossing", "expedite vacating" (`what`; without it whatever the aircraft does). */
  | { type: 'expedite'; what?: 'taxi' | 'crossing' | 'vacating' }
  /** "Taxi slower" (ICAO), `resume`: "resume normal taxi speed". */
  | { type: 'taxiSlower'; resume?: boolean }
  /** "Report (when) ready (for departure)": the crew calls once it is ready. */
  | { type: 'reportReady' }
  /** "Are you ready (for immediate departure)?" */
  | { type: 'askReady'; immediate?: boolean }
  /** "Report vacated" / "report runway vacated" (after landing or crossing). */
  | { type: 'reportVacated' }
  /**
   * Surface wind as said ("wind 250 degrees 12 knots gusting 22"): information with a clearance, or the answer to
   * "wind check".
   */
  | { type: 'wind'; dir?: number; kt?: number; gustKt?: number; calm?: boolean; variable?: boolean }
  | { type: 'sayAgain' }
  /** "Say reason" (for a rejected take-off): the crew tells why it stopped. */
  | { type: 'sayReason' }
  /** "Are you able intersection D?" - ask whether the aircraft can depart from an intersection. */
  | { type: 'askIntersection'; name: string }
  /** IFR (en-route) clearance: "cleared to Frankfurt via ETASA4B departure, climb 5000 feet, squawk 2312". */
  | { type: 'clearance'; destination?: string; sid?: string; runway?: string; climb?: Altitude; squawk?: string; ctot?: string }
  /** Transponder code: "squawk 2312". */
  | { type: 'squawk'; code: string }
  /** "Information K is current[, QNH 1018]": corrects a crew that reported an old ATIS letter. */
  | { type: 'information'; letter: string; qnh?: number; altimeter?: string }
  /** "QNH 1018"; FAA "altimeter 2992" (`altimeter` in hundredths of an inch, `qnh` the hectopascals). */
  | { type: 'qnh'; qnh: number; altimeter?: string }
  /** "Readback correct" after an IFR clearance. */
  | { type: 'readbackCorrect' }
  /** "Read back hold short instructions": the crew left "hold short of runway ..." out of its read-back. */
  | { type: 'readBackHoldShort' }
  /** Calculated take-off time (ATFM slot): "CTOT 1435" / "slot time 1435". */
  | { type: 'ctot'; time: string }
  /**
   * Tower: "line up and wait runway 25" (optionally behind traffic: conditional clearance). `beReady`: "..., be ready
   * for immediate departure".
   */
  | { type: 'lineUp'; runway?: string; backtrack?: boolean; beReady?: boolean }
  /**
   * Tower: "runway 25, cleared for take-off" (`immediate`: "cleared for immediate take-off" / "..., no delay";
   * `otherwise`: "take off immediately or vacate runway" / "... or hold short of runway"; `reportAirborne`: "..., report
   * airborne").
   */
  | { type: 'takeoff'; runway?: string; immediate?: boolean; backtrack?: boolean; otherwise?: 'vacate' | 'holdShort'; reportAirborne?: boolean }
  /**
   * Tower / Approach speed control on final: "maintain 160 knots until 4 miles", "reduce speed to 150 knots",
   * "reduce to final approach speed" (`final`).
   */
  | { type: 'speed'; kt?: number; untilNm?: number; final?: boolean; resume?: boolean }
  /**
   * Tower: "runway 25, cleared to land". `after`: "land after the A320" (United Kingdom: the crew keeps its own
   * separation from the landing aircraft ahead) - the traffic by callsign or type.
   */
  | { type: 'land'; runway?: string; after?: { callsign?: string; type?: string } }
  /** Tower: "continue approach" (`lateLanding`: expect a late landing clearance; `goAround`: prepare for a possible go-around). */
  | { type: 'continueApproach'; lateLanding?: boolean; goAround?: boolean }
  /** Tower: "go around". */
  | { type: 'goAround' }
  /** Tower: "hold position, cancel take-off" / "stop immediately" (rolling). */
  | { type: 'cancelTakeoff' }
  /** Tower: "vacate via E" (the exit to take after landing); without `exit` by side: "take first left", "vacate next right". */
  | { type: 'vacate'; exit: string; backtrack?: boolean; side?: 'left' | 'right'; nth?: number }
  /** Radar: "turn left heading 270", "fly heading 270", "continue present heading" (degrees magnetic). */
  | { type: 'heading'; heading?: number; turn?: 'left' | 'right'; present?: boolean }
  /** Radar: "descend altitude 5000 feet", "climb flight level 140", "maintain 5000 feet". */
  | { type: 'level'; altitude: Altitude; verb: 'climb' | 'descend' | 'maintain' }
  /** Radar: "proceed direct LBU". */
  | { type: 'direct'; fix: string }
  /** Radar: "hold over LBU". */
  | { type: 'holdAt'; fix: string }
  /** Radar: "cleared ILS approach runway 25" (also RNP, localizer). */
  | { type: 'approachClearance'; kind: 'ILS' | 'RNP' | 'LOC'; runway?: string }
  /** Radar: "identified" / "radar contact" (answers the first call). */
  | { type: 'identified' }
  /** Radar: "report established (on the localizer)". */
  | { type: 'reportEstablished' }
  /** Radar: "cleared LBU 25 transition" / "via transition LBU 25" (RNAV transition to final). */
  | { type: 'transition'; name: string }
  /** VFR (Tower): "enter control zone via ECHO[, not above 3000 feet]" (the reporting point, said with the spelling alphabet). */
  /** `via`: the inner point of the route when the controller names it too ("via HOTEL, WHISKEY"). */
  | { type: 'vfrEnter'; point?: string; via?: string; notAboveFt?: number; svfr?: boolean }
  /**
   * VFR zone crossing: "cleared to cross control zone from SIERRA to ECHO, overhead[, not above 3000 feet]"; FAA
   * "transition approved" (`transition`). `svfr`: "special VFR" in the same transmission.
   */
  | { type: 'vfrCross'; from?: string; to?: string; notAboveFt?: number; transition?: boolean; svfr?: boolean }
  /** Special VFR: "special VFR approved", "cleared special VFR", FAA "maintain special VFR conditions". */
  | { type: 'specialVfr' }
  /**
   * VFR: "join left downwind runway 25", "join right base", "make straight-in runway 25" (`final`); FAA "enter left
   * downwind runway 19".
   */
  | { type: 'vfrJoin'; leg: 'downwind' | 'base' | 'final'; side?: 'left' | 'right'; runway?: string }
  /** VFR: "leave control zone via WHISKEY" (FAA: "right turn/departure to the south approved"). */
  /** `via`: the inner point of the route when the controller names it too ("via WHISKEY, HOTEL"). */
  | { type: 'vfrLeave'; point: string; via?: string; svfr?: boolean }
  /** VFR: "report downwind", "report final", "report ECHO" (`point`), "report overhead", FAA "report midfield left downwind". */
  | { type: 'vfrReport'; what: 'downwind' | 'base' | 'final' | 'point' | 'overhead'; point?: string }
  /** VFR: "extend downwind". */
  | { type: 'extendDownwind' }
  /** VFR: "turn base now". */
  | { type: 'turnBase' }
  /** VFR: "make one orbit right" (FAA "make right three sixty"). */
  | { type: 'orbit'; side?: 'left' | 'right' }
  /**
   * VFR: "cleared touch and go runway 25"; FAA also "cleared for the option" (`option`); "cleared stop and go",
   * "cleared low approach" (`mode`).
   */
  | { type: 'touchAndGo'; runway?: string; option?: boolean; mode?: 'stopAndGo' | 'lowApproach' }
  /** VFR: "make right-hand circuits" / FAA "make right traffic", "make left closed traffic". */
  | { type: 'circuit'; side?: 'left' | 'right'; runway?: string }
  /** VFR: "make two more circuits", "make another circuit" (`count` circuits after this one). */
  | { type: 'moreCircuits'; count: number }
  /** VFR: "make full stop", "this will be your last circuit" (`last`). */
  | { type: 'fullStop'; last?: boolean }
  /**
   * Traffic information: "traffic 2 o'clock, 3 miles, opposite direction, A320 on final, 2000 feet" (any part may be
   * missing); `traffic` is the first type word ("a320", "cessna"), `typeText` the type as said ("Airbus A320").
   */
  | { type: 'trafficInfo'; clock?: number; miles?: number; direction?: string; traffic?: string; typeText?: string; where?: string; altitudeFt?: number; reportInSight?: boolean }
  /** "Caution wake turbulence[, departing A330]" (`what` the traffic as said). */
  | { type: 'wakeCaution'; what?: string }
  /** Other information with "caution": "caution jet blast", "caution work in progress on taxiway N". */
  | { type: 'caution'; what: string };

/** Conditional clearance: "behind the A320 passing left to right, ...". */
export interface Condition {
  /** Traffic named by callsign. */
  callsign?: string;
  /** Traffic described by aircraft type (ICAO designator or manufacturer). */
  type?: string;
  /** The condition as it should be read back, e.g. "behind the A320 passing from left to right". */
  text: string;
}

export interface ParsedTransmission {
  /** Callsign as resolved against the traffic list, if any. */
  callsign?: string;
  /** True if the callsign was given explicitly in the text (as opposed to taken from the selection). */
  explicitCallsign: boolean;
  commands: Command[];
  /** Conditional clearance that applies to the movement instructions. */
  condition?: Condition;
  /** Surface wind said together with instructions ("wind 250 degrees 8 knots, runway 25, cleared to land"). */
  wind?: { dir?: number; kt?: number; gustKt?: number; calm?: boolean; variable?: boolean };
  /** Words the parser could not make sense of. */
  unparsed: string[];
}
