import type { Compass, StationType } from '../airport/types';
import { AIRLINES, VEHICLE_TELEPHONY } from '../../data/airlines';
import type { Altitude, Command, HandoffWhen, HoldShortTarget, ParsedTransmission, TaxiDestination } from './commands';
import { VECTORS } from './format';

/**
 * Parser for controller transmissions written (or dictated) in ICAO
 * phraseology. See docs/phraseology.md for the supported grammar.
 *
 * The parser is deliberately forgiving: it scans for known keywords and
 * ignores filler words ("please", "roger", "good day"), accepts both typed
 * designators ("G1", "25") and spoken forms ("golf one", "two five"), and
 * lets the callsign appear at the start or at the end.
 */

export interface ParserContext {
  /** Callsigns of all aircraft currently in the simulation (upper case). */
  callsigns: string[];
  /** Taxiway designators known at the airport (upper case). */
  taxiways: Set<string>;
  /** Callsign of the currently selected aircraft, used when none is spoken. */
  selected?: string;
  /** SID designators of the airport (upper case), for IFR clearances. */
  sids?: string[];
  /** Navaids and fixes of the terminal airspace (upper case), for "proceed direct" and holdings (radar). */
  fixes?: string[];
  /** Runway holding point names of the airport (upper case): "taxi to A6" is short for "taxi to holding point A6". */
  holdingPoints?: Set<string>;
  /** Apron entries of the airport (upper case, München N1-N4 / S1-S8): "taxi to N3". */
  apronEntries?: Set<string>;
  /** VFR reporting points of the airport (upper case: "E", "W", FAA "SOUTH"). */
  vfrPoints?: Set<string>;
  /** Parking areas without numbered positions (upper case) and how they are said ("GA2" -> "apron GA2"). */
  parkingAreas?: Map<string, string>;
  /** The VFR transponder code ("squawk VFR"): 7000, in the USA 1200. */
  vfrSquawk?: string;
}

const NUMBER_WORDS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', tree: '3', four: '4', five: '5', fife: '5',
  six: '6', seven: '7', eight: '8', nine: '9', niner: '9',
};

const TENS_WORDS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};

/**
 * Words speech recognition commonly produces instead of the intended
 * aviation word. Multi-word keys are matched before single words.
 */
const VOICE_FIXES: [string, string][] = [
  // Heard words that are radio words, but not in this order.
  ['take of', 'take off'],
  ['clear for take off', 'cleared for take off'],
  ['clear for takeoff', 'cleared for takeoff'],
  ['clear to land', 'cleared to land'],
  ['clear to cross', 'cleared to cross'],
  ['line up and weight', 'line up and wait'],
  ['line up in wait', 'line up and wait'],
  // "Line up" spoken quickly is heard as "land" - there is no "land and wait" in the phraseology.
  ['land up and wait', 'line up and wait'],
  ['landed and wait', 'line up and wait'],
  ['land and wait', 'line up and wait'],
  ['land in wait', 'line up and wait'],
  ['lined up and wait', 'line up and wait'],
  ['line and wait', 'line up and wait'],
  ['lineup and wait', 'line up and wait'],
  ['line up wait', 'line up and wait'],
  ['hold short off', 'hold short of'],
  ['push back', 'pushback'],
  ['pushed back', 'pushback'],
  ['push bag', 'pushback'],
  ['start up', 'startup'],
  ['read back', 'readback'],
  ['red back', 'readback'],
  ['sea tot', 'ctot'],
  ['c tot', 'ctot'],
  ['see tot', 'ctot'],
  // US: the expect departure clearance time (EDCT) is the slot.
  ['expect departure clearance time', 'ctot'],
  ['e d c t', 'ctot'],
  ['edct', 'ctot'],
  ['stand by', 'standby'],
  ['fox trot', 'foxtrot'],
  ['x ray', 'xray'],
  ['hold in point', 'holding point'],
  ['holding points', 'holding point'],
  ['holding position', 'holding point'],
  ['run way', 'runway'],
  ['run ways', 'runway'],
  ['euro wings', 'eurowings'],
  ['speed bird', 'speedbird'],
  ['sun express', 'sunexpress'],
  ['sun turk', 'sunturk'],
  ['hansa line', 'hansaline'],
  ['luft hansa', 'lufthansa'],
  ['air france', 'airfrans'],
  ['air frans', 'airfrans'],
  ['tui jet', 'tuijet'],
  ['ryan air', 'ryanair'],
  ['wiz air', 'wizz air'],
  ['whiz air', 'wizz air'],
  ['it arrow', 'itarrow'],
  ['frequency changed approved', 'frequency change approved'],
  // Radar phrases as the recognisers hear them.
  ['i l s', 'ils'],
  ['eye l s', 'ils'],
  ['i l as', 'ils'],
  ['r n p', 'rnp'],
  ['our n p', 'rnp'],
  ['q n h', 'qnh'],
  ['clear ils', 'cleared ils'],
  ['clear for the ils', 'cleared ils'],
  ['cleared for ils', 'cleared ils'],
  ['clear rnp', 'cleared rnp'],
  ['turn write', 'turn right'],
  ['turn rite', 'turn right'],
  ['turn lift', 'turn left'],
  ['turn laughed', 'turn left'],
  ['the send', 'descend'],
  ['de send', 'descend'],
  ['this end', 'descend'],
  ['flight level one hundred', 'flight level 100'],
  ['flight level two hundred', 'flight level 200'],
  ['fly hitting', 'fly heading'],
  ['present hitting', 'present heading'],
  ['radar contacts', 'radar contact'],
  ['proceed directs', 'proceed direct'],
  ['proceed the wrecked', 'proceed direct'],
  ['hold over the', 'hold over'],
  ['report establish', 'report established'],
  ['no speed restriction', 'no speed restrictions'],
  ['monitor to our', 'monitor tower'],
  ['go around possible', 'possible go around'],
  ['wind shear', 'windshear'],
  ['when check', 'wind check'],
];

const VOICE_WORD_FIXES: Record<string, string> = {
  gulf: 'golf', eco: 'echo', charley: 'charlie', mic: 'mike', mik: 'mike', juliette: 'juliett', kilos: 'kilo',
  victa: 'victor', sierr: 'sierra', siera: 'sierra', romio: 'romeo', alfa: 'alpha', bravos: 'bravo',
  decent: 'descend', descent: 'descend', decend: 'descend', descending: 'descend', descended: 'descend', heding: 'heading', hitting: 'heading', headings: 'heading',
  identify: 'identified', identifies: 'identified', climbed: 'climb', climbing: 'climb', nots: 'knots', notes: 'knots', nods: 'knots', altitudes: 'altitude',
  levels: 'level', directs: 'direct', transitions: 'transition', establish: 'established', localiser: 'localizer',
  taxis: 'taxi', texi: 'taxi', approve: 'approved', improved: 'approved', proved: 'approved',
  phasing: 'facing', pacing: 'facing', tails: 'tail', canceled: 'cancelled',
  pushbacks: 'pushback', clearer: 'clear', won: 'one', ate: 'eight',
  whole: 'hold', holed: 'hold', told: 'hold', paint: 'point', pint: 'point', taxy: 'taxi',
  lufthanza: 'lufthansa', lufthansas: 'lufthansa', eurowing: 'eurowings', condo: 'condor', condors: 'condor',
  turkis: 'turkish', vueling: 'vueling', veuling: 'vueling', airfrance: 'airfrans', speedbirds: 'speedbird',
};

const PHONETIC_WORDS: Record<string, string> = {
  alpha: 'a', alfa: 'a', bravo: 'b', charlie: 'c', delta: 'd', echo: 'e', foxtrot: 'f', golf: 'g',
  hotel: 'h', india: 'i', juliett: 'j', juliet: 'j', kilo: 'k', lima: 'l', mike: 'm', november: 'n',
  oscar: 'o', papa: 'p', quebec: 'q', romeo: 'r', sierra: 's', tango: 't', uniform: 'u', victor: 'v',
  whiskey: 'w', whisky: 'w', xray: 'x', 'x-ray': 'x', yankee: 'y', zulu: 'z',
};

/** Words between "able" and the intersection name ("able for an intersection departure from D"). */
const ABLE_FILLER = new Set(['for', 'to', 'an', 'a', 'the', 'depart', 'departure', 'from', 'intersection', 'holding', 'point', 'take', 'off', 'takeoff', 'at', 'taxiway']);

const STATION_WORDS: Record<string, StationType> = {
  tower: 'TWR', ground: 'GND', delivery: 'DEL', clearance: 'DEL', approach: 'APP', radar: 'APP',
  departure: 'DEP', director: 'APP', center: 'CTR', centre: 'CTR', apron: 'GND',
};

const COMPASS: Record<string, Compass> = { north: 'north', east: 'east', south: 'south', west: 'west' };
const OPPOSITE: Record<Compass, Compass> = { north: 'south', south: 'north', east: 'west', west: 'east' };

/** Words that terminate a list of taxiways or begin a new instruction. */
const KEYWORDS = new Set([
  'to', 'via', 'hold', 'holding', 'short', 'cross', 'runway', 'stand', 'gate', 'parking', 'position',
  'contact', 'monitor', 'give', 'continue', 'push', 'pushback', 'start', 'startup', 'expedite',
  'standby', 'taxi', 'follow', 'behind', 'line', 'cleared', 'then', 'and', 'frequency', 'say',
  'along', 'cancel', 'number', 'expect', 'when', 'after', 'stop', 'able', 'advise', 'climb', 'squawk',
  'readback', 'ctot', 'slot', 'tow', 'proceed', 'return', 'wind', 'go', 'vacate', 'abort', 'reduce', 'increase', 'maintain', 'resume', 'speed', 'no',
  'backtrack', 'enter', 'information', 'qnh', 'altimeter', 'descend', 'heading', 'turn', 'fly', 'direct', 'identified', 'transition',
  'report', 'once', 'prepare', 'land', 'take', 'takeoff', 'are',
]);

/** Words of a number of exits: "first", "next", "second". */
const NTH: Record<string, number> = { next: 1, first: 1, second: 2, third: 3 };

/** Aircraft type words usable in conditional clearances ("behind the A320"). */
const TYPE_WORD = /^(a\d{3}|a\d{2}n|b\d{3}|b\d{2}m|7\d7|e\d{3}|crj\d*|dh8d|q400|at\d\d|atr|airbus|boeing|embraer|bombardier|dash|citation|challenger|bizjet|jet|heavy|cessna|piper|diamond|cirrus|c172|p28a|da40|sr22)$/;

/** Type words of traffic information besides the aircraft types ("traffic, a helicopter ..."). */
const EXTRA_TYPE_WORDS = new Set(['helicopter', 'glider', 'microlight', 'ultralight', 'balloon', 'paraglider', 'aircraft']);

/** A word that names an aircraft type in traffic information and conditions ("a320", "cessna", "boeing", "helicopter"). */
export function isTypeWord(word: string): boolean {
  return TYPE_WORD.test(word) || EXTRA_TYPE_WORDS.has(word);
}

/** Directions of flight in traffic information. */
const TRAFFIC_DIRECTIONS: string[][] = [
  ['opposite', 'direction'],
  ['same', 'direction'],
  ['crossing', 'left', 'to', 'right'],
  ['crossing', 'right', 'to', 'left'],
  ['crossing', 'from', 'left', 'to', 'right'],
  ['crossing', 'from', 'right', 'to', 'left'],
  ['converging'],
  ['overtaking'],
  ['northbound'],
  ['southbound'],
  ['eastbound'],
  ['westbound'],
  ['northeastbound'],
  ['northwestbound'],
  ['southeastbound'],
  ['southwestbound'],
];

/** Words that describe where the traffic is in traffic information ("on final", "in the circuit", "departing"). */
const TRAFFIC_WHERE = new Set([
  'on', 'in', 'the', 'a', 'at', 'over', 'overhead', 'abeam', 'approaching', 'passing', 'from', 'to',
  'final', 'short', 'long', 'downwind', 'base', 'upwind', 'crosswind', 'circuit', 'pattern', 'left', 'right', 'hand',
  'departing', 'departed', 'landing', 'landed', 'arriving', 'climb', 'descend', 'level',
  'orbiting', 'holding', 'field', 'airfield', 'inbound', 'outbound', 'leaving', 'entering', 'joining',
  'vfr', 'ifr', 'slow', 'fast', 'moving', 'closing', 'unknown', 'type', 'just', 'lifted', 'off', 'rolling', 'lined', 'up',
  'straight', 'extended', 'centreline', 'centerline', 'zone', 'control',
]);

/** What a sequence number / expected delay refers to. */
const SEQUENCE_FOR: Record<string, string> = {
  push: 'pushback', pushback: 'pushback', start: 'start-up', startup: 'start-up', taxi: 'taxi',
  departure: 'departure', takeoff: 'departure', take: 'departure', crossing: 'crossing', tow: 'tow',
};

/** Multi-word and single-word telephony designators -> ICAO prefix. */
const TELEPHONY_WORDS: { words: string[]; icao: string }[] = [...AIRLINES.filter((a) => a.telephony), ...VEHICLE_TELEPHONY]
  .map((a) => ({ words: a.telephony.toLowerCase().replace(/-/g, ' ').split(/\s+/), icao: a.icao }))
  .sort((a, b) => b.words.length - a.words.length);

/** Lower-cases, strips punctuation and converts spoken numbers/letters to characters. */
export function tokenize(input: string): string[] {
  let cleaned = input
    .toLowerCase()
    .replace(/(\d)\s*(decimal|point)\s*(\d)/g, '$1.$3')
    .replace(/[,;:!?()]/g, ' ')
    .replace(/\.(?!\d)/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\bx ray\b/g, 'xray');
  for (const [from, to] of VOICE_FIXES) cleaned = cleaned.replace(new RegExp(`\\b${from}\\b`, 'g'), to);
  const raw = cleaned
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => VOICE_WORD_FIXES[w] ?? w);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let t = raw[i];
    const nextRaw = raw[i + 1] ?? '';
    if ((t === 'decimal' || (t === 'point' && raw[i - 1] !== 'holding')) && out.length && /^\d+$/.test(out[out.length - 1]) && (/^\d/.test(nextRaw) || NUMBER_WORDS[nextRaw])) {
      out[out.length - 1] += '.';
      continue;
    }
    const prevTok = out[out.length - 1];
    // "heading to seven zero", "flight level for zero": a number is expected, "to" / "for" are 2 / 4 - but only when
    // digits follow ("descend to altitude ..." keeps its "to").
    const digitNext = /^\d+$/.test(nextRaw) || !!NUMBER_WORDS[nextRaw] || TENS_WORDS[nextRaw] !== undefined;
    const numberContext = prevTok !== undefined && (['runway', 'stand', 'number', 'gate', 'in'].includes(prevTok) || (['heading', 'level', 'squawk', 'speed'].includes(prevTok) && digitNext));
    if (TENS_WORDS[t] !== undefined) {
      // "twenty five" -> 25, "twenty" -> 20
      const unit = NUMBER_WORDS[raw[i + 1] ?? ''];
      const tens = TENS_WORDS[t];
      if (tens >= 20 && unit && unit !== '0') {
        out.push(String(tens + Number(unit)));
        i++;
      } else out.push(String(tens));
      continue;
    }
    if (numberContext && (t === 'to' || t === 'too')) t = '2';
    else if (numberContext && t === 'for') t = '4';
    else if (NUMBER_WORDS[t]) t = NUMBER_WORDS[t];
    else if (PHONETIC_WORDS[t]) t = PHONETIC_WORDS[t];
    // join "118." + "805"
    if (out.length && /^\d+\.\d{0,2}$/.test(out[out.length - 1]) && /^\d+$/.test(t)) {
      out[out.length - 1] += t;
      continue;
    }
    out.push(t);
  }
  // Merge spoken frequency digits: "1 1 8.805" -> "118.805"
  for (let i = 0; i < out.length; i++) {
    if (!/^\d+\.\d*$/.test(out[i])) continue;
    while (i > 0 && /^\d$/.test(out[i - 1]) && out[i].indexOf('.') < 3) {
      out[i] = out[i - 1] + out[i];
      out.splice(i - 1, 1);
      i--;
    }
  }
  return out;
}

const isSingle = (t: string | undefined) => !!t && /^[a-z0-9]$/.test(t);
const isDigit = (t: string | undefined) => !!t && /^\d$/.test(t);

class Cursor {
  i = 0;
  constructor(readonly t: string[]) {}
  peek(o = 0): string | undefined {
    return this.t[this.i + o];
  }
  next(): string | undefined {
    return this.t[this.i++];
  }
  done(): boolean {
    return this.i >= this.t.length;
  }
  accept(...words: string[]): boolean {
    if (this.peek() !== undefined && words.includes(this.peek()!)) {
      this.i++;
      return true;
    }
    return false;
  }
  /** Accepts a sequence of words exactly. */
  acceptSeq(...words: string[]): boolean {
    for (let k = 0; k < words.length; k++) if (this.peek(k) !== words[k]) return false;
    this.i += words.length;
    return true;
  }
}

/** Reads a runway designator: "25", "2 5", "07l", "0 7 left". */
function readRunway(c: Cursor): string | undefined {
  let s = '';
  const first = c.peek();
  if (first && /^\d{1,2}[lrc]?$/.test(first)) {
    s = c.next()!;
    if (s.length === 1 && isDigit(c.peek())) s += c.next();
  } else {
    return undefined;
  }
  if (!/[lrc]$/.test(s)) {
    const side = c.peek();
    if (side === 'left' || side === 'l') { c.next(); s += 'l'; }
    else if (side === 'right' || side === 'r') { c.next(); s += 'r'; }
    else if (side === 'center' || side === 'centre' || side === 'c') {
      // "c" right after a runway number is ambiguous with taxiway C; accept only the full words.
      if (side !== 'c') { c.next(); s += 'c'; }
    }
  }
  if (s.length === 1) s = '0' + s;
  return s.toUpperCase();
}

/** Words that end the destination of an IFR clearance ("cleared to Frankfurt via ..."). */
const CLEARANCE_STOP = new Set(['via', 'climb', 'maintain', 'squawk', 'runway', 'departure', 'then', 'and', 'ctot', 'slot', 'initially', 'initial', 'flight', 'expect', 'contact', 'sid', 'radar']);

/**
 * Matches a SID designator at the cursor: typed ("krh4b") or spelled
 * ("k r h 4 b", from "kilo romeo hotel four bravo"). Consumes it if `consume`.
 */
function matchSid(c: Cursor, sids: string[] | undefined, consume: boolean): string | undefined {
  if (!sids?.length) return undefined;
  for (let n = Math.min(7, c.t.length - c.i); n >= 1; n--) {
    const cand = c.t.slice(c.i, c.i + n).join('').toUpperCase();
    const sid = sids.find((s) => s === cand);
    if (sid) {
      if (consume) c.i += n;
      return sid;
    }
  }
  return undefined;
}

/**
 * Matches a fix of the terminal airspace at the cursor: typed ("lbu", "teksi") or spelled ("l b u" from "lima bravo
 * uniform"). Consumes it if `consume`.
 */
function matchFix(c: Cursor, fixes: string[] | undefined, consume: boolean): string | undefined {
  if (!fixes?.length) return undefined;
  for (let n = Math.min(5, c.t.length - c.i); n >= 1; n--) {
    const cand = c.t.slice(c.i, c.i + n).join('').toUpperCase();
    const fix = fixes.find((f) => f === cand);
    if (fix) {
      if (consume) c.i += n;
      return fix;
    }
  }
  return undefined;
}

/** Reads an altitude: "5000 feet", "five thousand feet", "flight level 70", "altitude 5000". */
function readAltitude(c: Cursor): Altitude | undefined {
  c.accept('initially', 'to', 'altitude', 'via');
  c.accept('to', 'altitude');
  const fl = /^fl(\d{2,3})$/.exec(c.peek() ?? '');
  if (fl) {
    c.next();
    return { fl: Number(fl[1]) };
  }
  if (c.accept('flight', 'fl')) {
    c.accept('level');
    const fl = readNumber(c);
    return fl !== undefined ? { fl } : undefined;
  }
  const n = readNumber(c);
  if (n === undefined) return undefined;
  let feet = n;
  if (c.accept('thousand')) {
    feet = n * 1000;
    const rest = readNumber(c);
    if (rest !== undefined && c.accept('hundred')) feet += rest * 100;
  } else if (c.accept('hundred')) feet = n * 100;
  c.accept('feet', 'ft', 'foot');
  return { feet };
}

/** Reads a number written as one token ("5000") or as single digits ("5 0 0 0"). */
function readNumber(c: Cursor): number | undefined {
  const t = c.peek();
  if (!t || !/^\d+$/.test(t)) return undefined;
  let s = c.next()!;
  while (s.length < 5 && isDigit(c.peek()) && c.peek(1) !== 'thousand' && c.peek(1) !== 'hundred') s += c.next();
  return Number(s);
}

/** Reads a QNH: "1018", "1 0 1 8" or "998" (hectopascal). */
function readQnh(c: Cursor): number | undefined {
  const t = c.peek();
  if (!t || !/^\d+$/.test(t)) return undefined;
  let s = c.next()!;
  while (s.length < 4 && isDigit(c.peek())) s += c.next();
  c.accept('hectopascal', 'hectopascals', 'hpa');
  const q = Number(s);
  return s && q >= 900 && q <= 1100 ? q : undefined;
}

/** An altimeter setting in hundredths of an inch: "2992", "29 92", "2 9 9 2" or "29.92" (28.00-31.00). */
function readAltimeter(c: Cursor): string | undefined {
  let s = c.next()!.replace('.', '');
  while (s.length < 4 && /^\d{1,2}$/.test(c.peek() ?? '')) s += c.next();
  return /^\d{4}$/.test(s) && Number(s) >= 2800 && Number(s) <= 3100 ? s : undefined;
}

/** Reads a four-digit code (squawk, time): "2312" or "2 3 1 2". */
function readCode(c: Cursor): string | undefined {
  const t = c.peek();
  if (!t || !/^\d+$/.test(t)) return undefined;
  let s = c.next()!;
  while (s.length < 4 && isDigit(c.peek())) s += c.next();
  return /^\d{4}$/.test(s) ? s : undefined;
}

/**
 * Reads a stand number such as "12", "1 2", "50a", "24an", or a lettered stand such as "g1" / "golf 1" / "r2s"
 * (Wellington R2S, 24AN).
 */
function readStand(c: Cursor): string | undefined {
  let s = '';
  const first = c.peek();
  if (first && (/^[a-z]\d+[a-z]?$/.test(first) || (/^[a-z]$/.test(first) && isDigit(c.peek(1))))) {
    s = c.next()!;
    if (/[a-z]$/.test(s.slice(1))) return s.toUpperCase();
    while (isDigit(c.peek()) && s.length < 4) s += c.next();
  } else {
    while (isDigit(c.peek()) || (s === '' && c.peek() && /^\d+[a-z]{0,2}$/.test(c.peek()!))) {
      s += c.next();
      if (/[a-z]$/.test(s)) break;
    }
  }
  // Trailing stand suffix letters, e.g. "stand 1 2 alpha" -> 12A, "romeo 2 sierra" -> R2S, "24 alpha november" ->
  // 24AN. Only if followed by nothing taxiway-like.
  for (let n = 0; s && !/[a-z]{2}$/.test(s) && n < 2; n++) {
    if (!isSingle(c.peek()) || !/[a-z]/.test(c.peek()!) || KEYWORDS.has(c.peek()!)) break;
    const nxt = c.peek(1);
    if (nxt === undefined || KEYWORDS.has(nxt)) s += c.next();
    else if (n === 0 && /^\d/.test(s) && isSingle(nxt) && /[a-z]/.test(nxt) && !KEYWORDS.has(nxt) && (c.peek(2) === undefined || KEYWORDS.has(c.peek(2)!))) s += c.next();
    else break;
  }
  return s ? s.toUpperCase() : undefined;
}

/** Reads a holding point / taxiway designator: "g1", "g 1", "n", "a12". */
function readDesignator(c: Cursor, known?: Set<string>): string | undefined {
  const t = c.peek();
  if (!t) return undefined;
  // Two-letter taxiways the airport has (London Gatwick AN, NA, QA, BR, ...): typed "na", spoken "november alpha".
  if (known && /^[a-z]{2}\d{0,2}$/.test(t) && known.has(t.toUpperCase())) {
    c.next();
    return t.toUpperCase();
  }
  if (known && /^[a-z]$/.test(t) && /^[a-z]\d{0,2}$/.test(c.peek(1) ?? '') && known.has(`${t}${c.peek(1)}`.toUpperCase())) {
    return `${c.next()}${c.next()}`.toUpperCase();
  }
  // Apron taxilanes with a sub-number: "z4.1", "zulu 4 point 1" (Leipzig Z4.1).
  if (/^[a-z]\d{1,2}\.\d$/.test(t)) {
    c.next();
    return t.toUpperCase();
  }
  if (/^[a-z]$/.test(t) && /^\d{1,2}\.\d$/.test(c.peek(1) ?? '')) {
    c.next();
    return `${t}${c.next()}`.toUpperCase();
  }
  // A designator with a word the airport has (München B12WEST): typed "b12west", spoken "bravo 12 west".
  if (known && /^[a-z]\d{1,2}[a-z]{3,}$/.test(t) && known.has(t.toUpperCase())) {
    c.next();
    return t.toUpperCase();
  }
  if (/^[a-z]\d{0,2}$/.test(t)) {
    c.next();
    let s = t;
    while (isDigit(c.peek()) && s.length < 4) s += c.next();
    const word = c.peek();
    if (known && word && /^[a-z]{3,}$/.test(word) && known.has(`${s}${word}`.toUpperCase())) s += c.next();
    return s.toUpperCase();
  }
  return undefined;
}

/** De-icing pad designator: "dp2", "dp 2", "d p 2" (delta papa two) or just "2". */
function readDeicingPad(c: Cursor): string | undefined {
  const t = c.peek();
  if (!t) return undefined;
  let m = /^dp(\d)$/.exec(t);
  if (m) {
    c.next();
    return `DP${m[1]}`;
  }
  if ((t === 'dp' || (t === 'd' && c.peek(1) === 'p')) && isDigit(c.peek(t === 'dp' ? 1 : 2))) {
    c.i += t === 'dp' ? 1 : 2;
    return `DP${c.next()}`;
  }
  m = /^(\d)$/.exec(t);
  if (m) {
    c.next();
    return `DP${m[1]}`;
  }
  return undefined;
}

function readFrequency(c: Cursor): string | undefined {
  const t = c.peek();
  if (t && /^1\d\d\.\d{1,3}$/.test(t)) {
    c.next();
    return t;
  }
  // spoken digits: 1 1 8 . 8 0 5 have already been joined if "decimal" was used; else collect 6 digits
  if (isDigit(t)) {
    let digits = '';
    const save = c.i;
    while (isDigit(c.peek()) && digits.length < 6) digits += c.next();
    if (digits.length >= 5 && digits.startsWith('1')) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    c.i = save;
  }
  return undefined;
}

function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Telephony word match that tolerates small recognition errors ("lufthanza"). */
function telephonyWordMatches(token: string | undefined, word: string): boolean {
  if (!token) return false;
  if (token === word) return true;
  return word.length >= 5 && token.length >= 4 && levenshtein(token, word) <= (word.length >= 8 ? 2 : 1);
}

interface CallsignMatch {
  callsign: string;
  consumed: number;
}

/** Tries to read a callsign at token position `i`, with the "heavy" or "super" that may follow it. */
function matchCallsign(tokens: string[], i: number, callsigns: string[]): CallsignMatch | undefined {
  const m = matchCallsignWords(tokens, i, callsigns);
  const wake = m && tokens[i + m.consumed];
  return m && (wake === 'heavy' || wake === 'super') ? { ...m, consumed: m.consumed + 1 } : m;
}

function matchCallsignWords(tokens: string[], i: number, callsigns: string[]): CallsignMatch | undefined {
  const t = tokens[i];
  if (!t) return undefined;
  const upper = callsigns.map((c) => c.toUpperCase());

  // 1. Literal callsign "dlh5ab"
  const direct = upper.find((c) => c === t.toUpperCase());
  if (direct) return { callsign: direct, consumed: 1 };

  // 2. Telephony + suffix ("lufthansa 5 a b", "wizz air 1 2 3")
  for (const tel of TELEPHONY_WORDS) {
    if (tel.words.every((w, k) => telephonyWordMatches(tokens[i + k], w))) {
      let j = i + tel.words.length;
      let suffix = '';
      while (j < tokens.length && /^[a-z0-9]+$/.test(tokens[j]) && !KEYWORDS.has(tokens[j]) && suffix.length < 7) {
        const cand = (suffix + tokens[j]).toUpperCase();
        // stop if adding the token no longer matches any callsign prefix
        if (!upper.some((c) => c.startsWith(tel.icao + cand))) {
          // ...unless it is a plausible flight-number fragment (recognition errors are fixed below)
          if (!/^[a-z0-9]{1,3}$/.test(tokens[j]) || FILLER.has(tokens[j]) || suffix.length >= 4) break;
        }
        suffix += tokens[j];
        j++;
      }
      const cs = (tel.icao + suffix).toUpperCase();
      if (upper.includes(cs)) return { callsign: cs, consumed: j - i };
      // Fuzzy: closest callsign of this operator (one character off), or the only one.
      const same = upper.filter((c) => c.startsWith(tel.icao));
      const scored = same.map((c) => ({ c, d: levenshtein(c.slice(3), suffix.toUpperCase()) })).sort((a, b) => a.d - b.d);
      if (scored.length && (scored[0].d <= 1 || (scored.length === 1 && scored[0].d <= 2) || (scored.length === 1 && !suffix))) {
        if (scored.length === 1 || scored[1].d > scored[0].d) return { callsign: scored[0].c, consumed: j - i };
      }
      return { callsign: cs, consumed: j - i }; // unknown aircraft, reported by the caller
    }
  }

  // 3. Spelled registration or flight number suffix ("5 a b", "5ab", "d c m g b")
  let j = i;
  let acc = '';
  let best: CallsignMatch | undefined;
  while (j < tokens.length && /^[a-z0-9]+$/.test(tokens[j]) && acc.length < 7) {
    if (KEYWORDS.has(tokens[j]) && acc.length > 0) break;
    acc += tokens[j];
    j++;
    const A = acc.toUpperCase();
    const exact = upper.filter((c) => c === A);
    if (exact.length === 1) best = { callsign: exact[0], consumed: j - i };
    const bySuffix = upper.filter((c) => c.length > A.length && c.endsWith(A) && /^[A-Z]{3}$/.test(c.slice(0, c.length - A.length)));
    if (bySuffix.length === 1 && /\d/.test(A)) best = { callsign: bySuffix[0], consumed: j - i };
  }
  return best;
}

/**
 * "disregard" (ICAO: consider that transmission as not sent): what was said before it is cancelled, the transmission
 * goes on with what follows ("..., disregard, DLH5AB hold position"). `rest` is empty when nothing follows.
 */
export function afterDisregard(text: string): { disregarded: boolean; rest: string } {
  const re = /\bdisregard\b[\s,.;:!?]*/gi;
  let end = -1;
  for (let m = re.exec(text); m; m = re.exec(text)) end = m.index + m[0].length;
  return end < 0 ? { disregarded: false, rest: text } : { disregarded: true, rest: text.slice(end).trim() };
}

/** "break break" in front of a transmission: the controller cuts in (it overrides the wait for a read-back). */
export const BREAK_BREAK = /^\s*break[\s,]+break\b[\s,]*/i;

export function parseTransmission(input: string, ctx: ParserContext): ParsedTransmission {
  const tokens = tokenize(input.replace(BREAK_BREAK, ''));
  const result: ParsedTransmission = { explicitCallsign: false, commands: [], unparsed: [] };

  // ---- callsign at the beginning or at the end
  let start = 0;
  let end = tokens.length;
  const head = matchCallsign(tokens, 0, ctx.callsigns);
  if (head) {
    result.callsign = head.callsign;
    result.explicitCallsign = true;
    start = head.consumed;
  } else {
    for (let k = Math.max(0, tokens.length - 6); k < tokens.length; k++) {
      const tail = matchCallsign(tokens, k, ctx.callsigns);
      if (tail && k + tail.consumed === tokens.length && ctx.callsigns.includes(tail.callsign)) {
        result.callsign = tail.callsign;
        result.explicitCallsign = true;
        end = k;
        break;
      }
    }
  }
  if (!result.callsign && ctx.selected) result.callsign = ctx.selected;

  const body = tokens.slice(start, end);
  // "turn around, taxi to stand 208": the taxi starts with a turn on the spot (a tug for an airliner).
  const turnAt = body.findIndex((t, i) => t === 'turn' && body[i + 1] === 'around');
  if (turnAt >= 0) body.splice(turnAt, 2);
  const c = new Cursor(body);
  let taxi: Extract<Command, { type: 'taxi' }> | undefined;
  const pendingHoldShort: HoldShortTarget[] = [];
  const pendingCross: string[] = [];

  /** "due (to) traffic", "due flow control": the reason, up to the next instruction. */
  const readReason = (): string | undefined => {
    if (!c.accept('due', 'because')) return undefined;
    c.accept('to', 'of');
    const words: string[] = [];
    while (!c.done() && !KEYWORDS.has(c.peek()!)) words.push(c.next()!);
    return words.join(' ') || undefined;
  };
  /** "vacate", "clear the runway (25)" with "without delay", "immediately" right after it. */
  const hasUrgency = (): boolean => {
    let k = 1;
    while (['the', 'of', 'runway'].includes(c.peek(k) ?? '') || /^\d{1,2}$/.test(c.peek(k) ?? '')) k++;
    return ['immediately', 'expeditiously'].includes(c.peek(k) ?? '') || (c.peek(k) === 'without' && c.peek(k + 1) === 'delay');
  };
  const readFacing = (): Compass | undefined => {
    // looks ahead a few tokens for "facing east" / "face west" / "tail north"
    for (let k = 0; k < 7; k++) {
      const w = c.peek(k);
      if (w === 'facing' || w === 'face' || w === 'nose') {
        const d = COMPASS[c.peek(k + 1) ?? ''];
        if (d) {
          c.t.splice(c.i + k, 2);
          return d;
        }
      }
      if (w === 'tail') {
        const d = COMPASS[c.peek(k + 1) ?? ''];
        if (d) {
          c.t.splice(c.i + k, 2);
          return OPPOSITE[d];
        }
      }
    }
    return undefined;
  };

  const readHoldShortTarget = (): HoldShortTarget | undefined => {
    c.accept('of');
    if (c.accept('runway')) {
      const r = readRunway(c);
      return r ? { kind: 'runway', runway: r } : undefined;
    }
    c.accept('taxiway');
    const d = readDesignator(c, ctx.taxiways);
    return d ? { kind: 'taxiway', name: readGuideLine(d) } : undefined;
  };

  /** Coloured guide lines for parallel taxiing are taxiways of their own: "via mike blue" is M BLUE. */
  const readGuideLine = (d: string): string => {
    const colour = c.peek();
    if ((colour === 'blue' || colour === 'orange') && ctx.taxiways.has(`${d} ${colour.toUpperCase()}`)) {
      c.next();
      return `${d} ${colour.toUpperCase()}`;
    }
    return d;
  };

  const readVia = (into: string[]) => {
    while (!c.done()) {
      if (c.accept('and') || c.accept('then')) {
        // "via N and D" - allow, but "and" may also start a new clause; check what follows
        const p = c.peek();
        if (!p || !/^[a-z]{1,2}\d{0,2}$/.test(p) || !ctx.taxiways.has(p.toUpperCase())) {
          c.i--;
          break;
        }
      }
      c.accept('taxiway');
      const p = c.peek();
      if (!p || KEYWORDS.has(p)) break;
      const save = c.i;
      const d = readDesignator(c, ctx.taxiways);
      if (!d) break;
      if (!ctx.taxiways.has(d) && /\d/.test(d) && ctx.taxiways.has(d[0])) {
        // "n 2" misread as N2 at an airport without N2 - keep the letter only
        c.i = save + 1;
        into.push(d[0]);
        continue;
      }
      into.push(readGuideLine(d));
    }
  };

  /** A parking area of the airport ("apron GA2", "golf alpha 2", "the FBO"): the simulator picks the position. */
  const readParkingArea = (): TaxiDestination | undefined => {
    if (!ctx.parkingAreas?.size) return undefined;
    let best: { n: number; area: string; label: string } | undefined;
    for (const [area, label] of ctx.parkingAreas) {
      const id = area.toLowerCase();
      const spelled = id.match(/[a-z]|\d+/g) ?? [];
      const said = tokenize(label);
      const candidates = [said, said[0] === 'the' ? said.slice(1) : said, [id], spelled, ['apron', id], ['apron', ...spelled], [...spelled, 'apron'], [id, 'apron']];
      for (const cand of candidates) {
        if (!cand.length || !cand.every((t, k) => c.peek(k) === t)) continue;
        // "golf 1" is a stand G1, not the start of an area GA... - the whole spelling must match.
        if (!best || cand.length > best.n) best = { n: cand.length, area, label };
      }
    }
    if (!best) return undefined;
    // A numbered position of the area after it is a stand: "apron GA2 position 1" -> GA2/1 is not said that way.
    c.i += best.n;
    return { kind: 'stand', stand: best.area, label: best.label };
  };

  /** A VFR reporting point: "echo", "e", "whiskey", FAA "south", "southbound". */
  const readPoint = (): string | undefined => {
    const pts = ctx.vfrPoints;
    if (!pts?.size) return undefined;
    const a = c.peek() ?? '';
    const b = c.peek(1) ?? '';
    if (/^[a-z]$/.test(a) && /^\d$/.test(b) && pts.has(`${a}${b}`.toUpperCase())) {
      c.i += 2;
      return `${a}${b}`.toUpperCase();
    }
    if (pts.has(a.toUpperCase())) {
      c.next();
      return a.toUpperCase();
    }
    const bound = /^(north|south|east|west)bound$/.exec(a);
    if (bound && pts.has(bound[1].toUpperCase())) {
      c.next();
      return bound[1].toUpperCase();
    }
    return undefined;
  };
  /** The second point of a route ("via HOTEL and WHISKEY"), if one follows. */
  const readSecondPoint = (): string | undefined => {
    const save = c.i;
    c.accept('and', 'then');
    const point = readPoint();
    if (!point) c.i = save;
    return point;
  };
  /** "left", "right", "left hand" (from "left-hand"). */
  const readSide = (): 'left' | 'right' | undefined => {
    const side = c.accept('left') ? 'left' : c.accept('right') ? 'right' : undefined;
    if (side) c.accept('hand');
    return side;
  };
  /** The circuit words of "enter control zone", "leave the control zone". */
  const ZONE_WORDS = ['the', 'control', 'zone', 'ctr', 'controlled', 'airspace', 'class', 'delta', 'd', 'charlie', 'surface', 'area'];
  const LEGS = ['downwind', 'base', 'final'] as const;
  const readLeg = (): 'downwind' | 'base' | 'final' | undefined => {
    const w = c.peek() as (typeof LEGS)[number];
    if (!LEGS.includes(w)) return undefined;
    c.next();
    c.accept('leg');
    return w;
  };
  const readOptRunway = (): string | undefined => {
    const save = c.i;
    c.accept('for', 'to');
    if (c.accept('runway')) {
      const r = readRunway(c);
      if (r) return r;
    }
    c.i = save;
    return undefined;
  };

  /** An aircraft type as said: "A320", "Airbus A320", "Boeing 737 800", "Cessna 172", "helicopter" (tokens, lower case). */
  const readTypeWords = (): string[] | undefined => {
    const first = c.peek() ?? '';
    if (!TYPE_WORD.test(first) && !EXTRA_TYPE_WORDS.has(first)) return undefined;
    const out = [c.next()!];
    // "A3 20" / "7 37" split by recognition.
    if (/^[a-z]\d$/.test(out[0]) && /^\d+$/.test(c.peek() ?? '')) out[0] += c.next();
    // (A model number has at most three digits: "737 800", "172"; "2500" after the type is the altitude.)
    while (c.peek() && (TYPE_WORD.test(c.peek()!) || (/^\d{1,3}$/.test(c.peek()!) && !['o\'clock', 'oclock', 'o', 'clock', 'mile', 'miles', 'nm', 'feet', 'ft', 'thousand', 'hundred'].includes(c.peek(1) ?? '')))) out.push(c.next()!);
    return out;
  };
  /** A type as written in the read-back: "Airbus A320", "Boeing 737 800". */
  const typeText = (words: string[]): string => words.map((t) => (/\d/.test(t) ? t.toUpperCase() : t.charAt(0).toUpperCase() + t.slice(1))).join(' ');

  /**
   * Traffic information: "traffic 2 o'clock, 3 miles, opposite direction, Airbus A320 on final runway 25, 2000 feet[,
   * report traffic in sight]". The parts come in any order; the first word that fits none ends it.
   */
  const readTrafficInfo = (): boolean => {
    const save = c.i;
    c.next();
    c.accept('information');
    c.accept('is');
    const cmd: Extract<Command, { type: 'trafficInfo' }> = { type: 'trafficInfo' };
    const where: string[] = [];
    let parts = 0;
    for (;;) {
      const t = c.peek();
      if (t === undefined) break;
      const t1 = c.peek(1);
      // "2 o'clock", "2 oclock", "2 o clock"
      if (/^\d{1,2}$/.test(t) && (t1 === "o'clock" || t1 === 'oclock' || t1 === 'clock' || (t1 === 'o' && c.peek(2) === 'clock'))) {
        const n = Number(t);
        c.i += t1 === 'o' ? 3 : 2;
        if (n >= 1 && n <= 12) cmd.clock = n;
        parts++;
        continue;
      }
      // "3 miles", "1.5 miles", "4 nm"
      if (/^\d+(\.\d+)?$/.test(t) && ['mile', 'miles', 'nm', 'nautical'].includes(t1 ?? '')) {
        cmd.miles = Number(t);
        c.i += 2;
        c.accept('miles');
        parts++;
        continue;
      }
      const dir = TRAFFIC_DIRECTIONS.find((d) => d.every((x, k) => c.peek(k) === x));
      if (dir) {
        c.i += dir.length;
        cmd.direction = dir.filter((x) => x !== 'from').join(' ');
        parts++;
        continue;
      }
      if (!cmd.traffic) {
        const words = readTypeWords();
        if (words) {
          cmd.traffic = words[0];
          cmd.typeText = typeText(words);
          parts++;
          continue;
        }
      }
      // "2000 feet", "altitude 2000", "two thousand five hundred"
      if (cmd.altitudeFt === undefined && (t === 'altitude' || (/^\d+$/.test(t) && ['feet', 'ft', 'thousand', 'hundred'].includes(t1 ?? '')))) {
        const alt = readAltitude(c);
        if (alt && 'feet' in alt) {
          cmd.altitudeFt = alt.feet;
          parts++;
          continue;
        }
        c.i = save;
        return false;
      }
      // A bare altitude ("Boeing 737, 8500"): hundreds of feet, from 500 on.
      if (cmd.altitudeFt === undefined && /^\d{3,5}$/.test(t) && Number(t) >= 500 && Number(t) % 100 === 0) {
        cmd.altitudeFt = Number(c.next());
        parts++;
        continue;
      }
      // "report (the) traffic in sight", "report in sight"
      if (t === 'report' && (c.acceptSeq('report', 'traffic', 'in', 'sight') || c.acceptSeq('report', 'the', 'traffic', 'in', 'sight') || c.acceptSeq('report', 'in', 'sight') || c.acceptSeq('report', 'when', 'in', 'sight'))) {
        cmd.reportInSight = true;
        continue;
      }
      // "on final runway 25", "at SIERRA", "in the circuit", "departing", "climbing" (not "climb altitude 3000").
      if (t === 'runway' && /^\d/.test(t1 ?? '')) {
        c.next();
        const r = readRunway(c);
        where.push(`runway ${r ?? ''}`.trim());
        continue;
      }
      if ((t === 'climb' || t === 'descend') && (/^\d/.test(t1 ?? '') || ['to', 'altitude', 'flight', 'via', 'fl'].includes(t1 ?? ''))) break;
      if (TRAFFIC_WHERE.has(t)) {
        where.push(c.next()!);
        continue;
      }
      if (['at', 'over', 'overhead', 'abeam', 'approaching', 'passing'].includes(where[where.length - 1] ?? '')) {
        const point = readPoint();
        if (point) {
          where.push(point);
          continue;
        }
      }
      break;
    }
    // Trailing filler words ("on the") do not describe anything.
    while (where.length && ['on', 'the', 'a', 'at', 'in', 'from', 'to', 'over'].includes(where[where.length - 1])) {
      where.pop();
      c.i--;
    }
    if (where.length) {
      cmd.where = where.map((x) => (x === 'climb' ? 'climbing' : x === 'descend' ? 'descending' : x)).join(' ');
      parts++;
    }
    if (!parts) {
      c.i = save;
      return false;
    }
    result.commands.push(cmd);
    return true;
  };

  /** "caution wake turbulence[, departing A330]", "caution wake turbulence from the landing Boeing 737". */
  const readWakeCaution = (): boolean => {
    if (!c.acceptSeq('caution', 'wake')) return false;
    c.accept('turbulence', 'turbulent');
    const what: string[] = [];
    c.accept('from', 'behind');
    c.accept('the', 'a', 'an');
    if (['departing', 'arriving', 'landing', 'preceding', 'heavy'].includes(c.peek() ?? '')) what.push(c.next()!);
    const words = readTypeWords();
    if (words) what.push(typeText(words));
    if (words && ['departing', 'landing', 'arriving'].includes(c.peek() ?? '')) what.push(c.next()!);
    result.commands.push({ type: 'wakeCaution', ...(what.length ? { what: what.join(' ') } : {}) });
    return true;
  };

  /**
   * VFR instructions (Tower): entering and leaving the control zone via reporting points, joining the circuit, circuits,
   * orbits, touch-and-go. Returns true if one was read.
   */
  const readVfr = (w: string): boolean => {
    const save = c.i;
    if (w === 'traffic' && readTrafficInfo()) return true;
    if (w === 'caution' && readWakeCaution()) return true;
    // "make two more circuits", "make another circuit", "one more circuit"; FAA "make one more closed traffic".
    {
      let k = w === 'make' ? 1 : 0;
      let count: number | undefined;
      if (c.peek(k) === 'another') {
        count = 1;
        k++;
      } else if (/^\d$/.test(c.peek(k) ?? '') && c.peek(k + 1) === 'more') {
        count = Number(c.peek(k));
        k += 2;
      }
      if (count !== undefined && c.peek(k) === 'closed') k++;
      if (count !== undefined && count > 0 && ['circuit', 'circuits', 'traffic', 'pattern', 'patterns'].includes(c.peek(k) ?? '')) {
        c.i += k + 1;
        c.accept('pattern');
        result.commands.push({ type: 'moreCircuits', count });
        return true;
      }
    }
    // "make full stop (landing)", "full stop", "make this a full stop"; "this will be your last circuit", "last circuit".
    {
      const last = [['this', 'will', 'be', 'your', 'last'], ['this', 'is', 'your', 'last'], ['make', 'this', 'your', 'last'], ['last']].find((s) => s.every((x, k) => c.peek(k) === x));
      if (last && ['circuit', 'pattern', 'traffic'].includes(c.peek(last.length) ?? '')) {
        c.i += last.length + 1;
        c.accept('pattern');
        c.acceptSeq('full', 'stop');
        c.accept('landing');
        result.commands.push({ type: 'fullStop', last: true });
        return true;
      }
      const full = [['make', 'full', 'stop'], ['make', 'this', 'a', 'full', 'stop'], ['make', 'this', 'full', 'stop'], ['full', 'stop']].find((s) => s.every((x, k) => c.peek(k) === x));
      if (full) {
        c.i += full.length;
        c.accept('landing');
        result.commands.push({ type: 'fullStop' });
        return true;
      }
    }
    // Zone crossing: "cleared to cross (the) control zone from SIERRA to ECHO, overhead", "cross control zone via
    // SIERRA, ECHO" (not "cross runway 25": the zone words must follow).
    if (w === 'cross' || (w === 'cleared' && c.peek(1) === 'to' && c.peek(2) === 'cross')) {
      c.i += w === 'cross' ? 1 : 3;
      let zone = false;
      while (ZONE_WORDS.includes(c.peek() ?? '')) if (c.next() !== 'the') zone = true;
      if (!zone) {
        c.i = save;
        return false;
      }
      // "(via) overhead (the aerodrome)" anywhere in the route.
      const overhead = () => {
        const k = c.i;
        c.accept('via');
        if (c.accept('overhead')) {
          c.accept('the');
          c.accept('aerodrome', 'airport', 'airfield', 'field');
        } else c.i = k;
      };
      c.accept('from', 'via');
      // The points in order: the first is the entry, the last the exit ("from HOTEL via WHISKEY, overhead, to LIMA" -
      // the inner points of the routes may be named in between).
      const points: string[] = [];
      for (;;) {
        const k = c.i;
        if (points.length) c.accept('to', 'and', 'then', 'via');
        const point = readPoint();
        if (!point) {
          c.i = k;
          break;
        }
        points.push(point);
        overhead();
      }
      const from = points[0];
      const to = points.length > 1 ? points[points.length - 1] : undefined;
      result.commands.push({ type: 'vfrCross', ...(from ? { from } : {}), ...(to ? { to } : {}) });
      return true;
    }
    // FAA: "transition approved", "class delta transition approved".
    if ((w === 'transition' && c.peek(1) === 'approved') || (w === 'class' && (c.peek(1) === 'delta' || c.peek(1) === 'd') && c.peek(2) === 'transition' && c.peek(3) === 'approved')) {
      c.i += w === 'class' ? 4 : 2;
      result.commands.push({ type: 'vfrCross', transition: true });
      return true;
    }
    // Special VFR: "special VFR (clearance) approved", "cleared special VFR", FAA "maintain special VFR conditions";
    // with an entry, crossing or exit in the same transmission it is part of that clearance (see the end of the parse).
    if ((w === 'special' || ((w === 'cleared' || w === 'maintain') && c.peek(1) === 'special')) && c.peek(w === 'special' ? 1 : 2) === 'vfr') {
      c.i += w === 'special' ? 2 : 3;
      c.accept('conditions');
      c.accept('clearance');
      c.accept('approved', 'granted');
      result.commands.push({ type: 'specialVfr' });
      return true;
    }
    // "enter control zone via ECHO", "cleared to enter the control zone via ECHO"; FAA "enter left downwind runway 19".
    if (w === 'enter' || (w === 'cleared' && c.peek(1) === 'to' && c.peek(2) === 'enter')) {
      c.i += w === 'enter' ? 1 : 3;
      if (c.peek() !== 'runway' && c.peek() !== 'and') {
        const side = readSide();
        const leg = readLeg();
        if (leg) {
          const runway = readOptRunway();
          result.commands.push({ type: 'vfrJoin', leg, ...(side ? { side } : {}), ...(runway ? { runway } : {}) });
          return true;
        }
        if (!side) {
          let zone = false;
          while (ZONE_WORDS.includes(c.peek() ?? '')) zone = c.next() !== undefined;
          c.accept('via', 'at', 'over');
          const point = readPoint();
          // A route with an inner point: "via HOTEL, WHISKEY" (core/vfr.ts sorts out which one is which).
          const via = point ? readSecondPoint() : undefined;
          if (zone || point) {
            result.commands.push({ type: 'vfrEnter', ...(point ? { point } : {}), ...(via ? { via } : {}) });
            return true;
          }
        }
      }
      c.i = save;
      return false;
    }
    // "not above 3000 feet" (after the entry clearance), "not above altitude 2500 feet"; FAA (after a transition)
    // "at or below 8500".
    const atOrBelow = w === 'at' && c.peek(1) === 'or' && c.peek(2) === 'below';
    if ((w === 'not' && c.peek(1) === 'above') || atOrBelow) {
      const save = c.i;
      c.i += atOrBelow ? 3 : 2;
      const alt = readAltitude(c);
      const enter = [...result.commands].reverse().find((x) => x.type === 'vfrEnter' || x.type === 'vfrCross');
      if (alt && 'feet' in alt && (enter?.type === 'vfrEnter' || enter?.type === 'vfrCross')) enter.notAboveFt = alt.feet;
      else if (atOrBelow) {
        c.i = save;
        return false;
      } else result.unparsed.push('not above');
      return true;
    }
    // "join left downwind runway 25", "join the circuit", "join right base".
    if (w === 'join') {
      c.next();
      c.accept('the');
      const side = readSide();
      let leg = readLeg();
      if (!leg && (c.accept('circuit', 'pattern', 'traffic') || c.acceptSeq('traffic', 'pattern'))) leg = 'downwind';
      if (!leg) {
        c.i = save;
        return false;
      }
      const runway = readOptRunway();
      result.commands.push({ type: 'vfrJoin', leg, ...(side ? { side } : {}), ...(runway ? { runway } : {}) });
      return true;
    }
    // "make straight-in (approach) runway 25", "straight in runway 25".
    if ((w === 'straight' && c.peek(1) === 'in') || (w === 'make' && (c.peek(1) === 'straight' || (c.peek(1) === 'a' && c.peek(2) === 'straight')))) {
      while (['make', 'a', 'straight', 'in', 'approach'].includes(c.peek() ?? '')) c.next();
      const runway = readOptRunway();
      result.commands.push({ type: 'vfrJoin', leg: 'final', ...(runway ? { runway } : {}) });
      return true;
    }
    // "make (one) orbit right", "make a right three sixty", "orbit left", "make left-hand circuits", FAA "make right
    // (closed) traffic".
    if (w === 'make' || w === 'orbit' || ((w === '1' || w === 'one') && c.peek(1) === 'orbit')) {
      c.next();
      c.accept('a', 'an', 'one', '1');
      let side = readSide();
      const orbit = c.accept('orbit', 'orbits') || (c.peek() === '3' && c.peek(1) === '60' && (c.i += 2) > 0) || c.accept('360');
      if (orbit || w === 'orbit' || w === '1' || w === 'one') {
        if (!orbit && w !== 'orbit') c.accept('orbit');
        c.accept('to');
        c.accept('the');
        side ??= readSide();
        result.commands.push({ type: 'orbit', ...(side ? { side } : {}) });
        return true;
      }
      c.accept('closed');
      if (c.accept('circuit', 'circuits', 'traffic', 'pattern')) {
        c.accept('pattern');
        const runway = readOptRunway();
        result.commands.push({ type: 'circuit', ...(side ? { side } : {}), ...(runway ? { runway } : {}) });
        return true;
      }
      c.i = save;
      return false;
    }
    // "leave control zone via WHISKEY", "leave the control zone via WHISKEY", "leave via WHISKEY", a route with an inner
    // point "leave control zone via WHISKEY, HOTEL" (the exit point last).
    if (w === 'leave') {
      c.next();
      while (ZONE_WORDS.includes(c.peek() ?? '')) c.next();
      c.accept('via', 'at', 'over');
      const first = readPoint();
      const second = first ? readSecondPoint() : undefined;
      const point = second ?? first;
      if (point) {
        result.commands.push({ type: 'vfrLeave', point, ...(second ? { via: first } : {}) });
        c.accept('approved');
        return true;
      }
      c.i = save;
      return false;
    }
    // FAA: "left turn southbound approved", "right turn to the south approved", "departure to the south approved",
    // "southbound departure approved".
    if (((w === 'left' || w === 'right') && c.peek(1) === 'turn') || (w === 'departure' && c.peek(1) === 'to') || /bound$/.test(w)) {
      if (w !== 'departure' && !/bound$/.test(w)) c.i += 2;
      else if (w === 'departure') c.next();
      c.accept('to');
      c.accept('the');
      const point = readPoint();
      if (point) {
        c.accept('departure');
        c.accept('approved');
        result.commands.push({ type: 'vfrLeave', point });
        return true;
      }
      c.i = save;
      return false;
    }
    // "report downwind", "report left base", "report final", "report ECHO", FAA "report midfield left downwind",
    // "report two mile final".
    if (w === 'report') {
      c.next();
      c.accept('entering', 'joining', 'turning', 'on');
      c.accept('midfield');
      readSide();
      if (/^\d+$/.test(c.peek() ?? '') && ['mile', 'miles'].includes(c.peek(1) ?? '')) c.i += 2;
      const leg = readLeg();
      if (leg) {
        readOptRunway();
        result.commands.push({ type: 'vfrReport', what: leg });
        return true;
      }
      const over = c.peek() === 'overhead';
      c.accept('overhead', 'over', 'at', 'passing', 'reaching');
      const point = readPoint();
      if (point) {
        result.commands.push({ type: 'vfrReport', what: 'point', point });
        return true;
      }
      // "report overhead (the aerodrome)" (a zone crossing).
      if (over) {
        c.accept('the');
        c.accept('aerodrome', 'airport', 'airfield', 'field');
        result.commands.push({ type: 'vfrReport', what: 'overhead' });
        return true;
      }
      c.i = save;
      return false;
    }
    // "extend downwind (I will call your base)".
    if (w === 'extend') {
      c.next();
      c.accept('your', 'the');
      c.accept('downwind', 'upwind');
      c.accept('leg');
      for (const tail of [['i', 'will', 'call', 'your', 'base'], ["i'll", 'call', 'your', 'base'], ['will', 'call', 'your', 'base'], ['i', 'call', 'your', 'base'], ['expect', 'base', 'call']]) if (c.acceptSeq(...tail)) break;
      result.commands.push({ type: 'extendDownwind' });
      return true;
    }
    // "turn base (now)", "turn left base".
    if (w === 'turn' && (c.peek(1) === 'base' || (['left', 'right'].includes(c.peek(1) ?? '') && c.peek(2) === 'base'))) {
      c.i += c.peek(1) === 'base' ? 2 : 3;
      c.accept('leg');
      c.accept('now');
      result.commands.push({ type: 'turnBase' });
      return true;
    }
    // "cleared touch and go (runway 25)", "cleared for touch and go", FAA "cleared for the option".
    if (w === 'cleared' || w === 'touch') {
      if (w === 'cleared') {
        c.next();
        c.accept('for');
        c.accept('a', 'the');
      }
      const option = c.accept('option');
      const mode = !option && w === 'cleared' ? (c.acceptSeq('stop', 'and', 'go') ? 'stopAndGo' : c.acceptSeq('low', 'approach') ? 'lowApproach' : undefined) : undefined;
      if (option || mode || c.acceptSeq('touch', 'and', 'go')) {
        let runway = pendingRunway;
        if (c.accept('runway')) runway = readRunway(c) ?? runway;
        c.accept('approved');
        result.commands.push({ type: 'touchAndGo', ...(runway ? { runway } : {}), ...(option ? { option } : {}), ...(mode ? { mode } : {}) });
        return true;
      }
      c.i = save;
      return false;
    }
    return false;
  };

  const readTaxiDestination = (): TaxiDestination | undefined => {
    if (c.accept('holding') || c.acceptSeq('hold', 'point')) {
      c.accept('point', 'position');
      const name = readDesignator(c, ctx.taxiways);
      if (!name) return undefined;
      let runway: string | undefined;
      if (c.peek() === 'runway') {
        c.next();
        runway = readRunway(c);
      }
      return { kind: 'holdingPoint', name, runway };
    }
    if (c.accept('runway')) {
      const r = readRunway(c);
      if (!r) return undefined;
      // "runway 25 at G1" / "runway 25 intersection F"
      if (c.accept('at', 'intersection', 'via')) {
        const save = c.i;
        const hp = readDesignator(c, ctx.taxiways);
        if (hp && /\d/.test(hp)) return { kind: 'holdingPoint', name: hp, runway: r };
        c.i = save;
        if (c.t[c.i - 1] === 'via') c.i--;
      }
      return { kind: 'runway', runway: r };
    }
    // "de-icing [pad|position|area] [DP]2", "deicing pad delta papa 2"
    if (c.peek() === 'deicing' || (c.peek() === 'de' && c.peek(1) === 'icing')) {
      c.i += c.peek() === 'de' ? 2 : 1;
      c.accept('pad', 'position', 'area', 'bay');
      return { kind: 'deicing', pad: readDeicingPad(c) };
    }
    const area = readParkingArea();
    if (area) return area;
    if (c.accept('stand', 'gate', 'parking', 'position', 'apron')) {
      c.accept('position');
      const s = readStand(c);
      return s ? { kind: 'stand', stand: s } : undefined;
    }
    // An apron entry ("taxi to N3"), or the runway entry alone: "taxi to A6", "taxi to entry A6",
    // "taxi to intersection B10 runway 26L".
    if (ctx.holdingPoints?.size || ctx.apronEntries?.size) {
      const save = c.i;
      c.accept('entry', 'intersection');
      const holdingPoints = ctx.holdingPoints ?? new Set<string>();
      const name = readDesignator(c, new Set([...ctx.taxiways, ...holdingPoints]));
      if (name && ctx.apronEntries?.has(name)) return { kind: 'entry', name };
      if (name && holdingPoints.has(name)) {
        let runway: string | undefined;
        if (c.peek() === 'runway') {
          c.next();
          runway = readRunway(c);
        }
        return { kind: 'holdingPoint', name, runway };
      }
      c.i = save;
    }
    return undefined;
  };

  /**
   * Conditional clearance at the start of an instruction:
   * "behind DLH5AB", "behind the A320 passing from left to right",
   * "when clear of the Boeing", "after the A321 has passed".
   */
  const readCondition = (): void => {
    const w = c.peek();
    const isWhenClear = w === 'when' && c.peek(1) === 'clear';
    if (w !== 'behind' && w !== 'after' && !isWhenClear) return;
    const startIdx = c.i;
    c.i += isWhenClear ? 2 : 1;
    c.accept('of');
    c.accept('the');
    // "behind (the) landing ...": kept in the condition text (the crew looks for landing traffic then).
    const qualifier = ['landing', 'departing', 'arriving'].includes(c.peek() ?? '') ? c.next()! : undefined;
    let callsign: string | undefined;
    let type: string | undefined;
    const m = matchCallsign(c.t, c.i, ctx.callsigns);
    if (m && ctx.callsigns.includes(m.callsign)) {
      callsign = m.callsign;
      c.i += m.consumed;
    } else if (c.peek() && TYPE_WORD.test(c.peek()!)) {
      const word = c.next()!;
      type = /\d/.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1);
      // "A3 20" / "7 37" split by recognition
      if (/^\d+$/.test(c.peek() ?? '') && type.length < 4) type += c.next();
    } else {
      c.i = startIdx;
      return;
    }
    // Descriptive words up to the instruction: "passing from left to right", "has passed", "on N".
    const descr: string[] = [];
    while (!c.done() && !['push', 'pushback', 'taxi', 'start', 'startup', 'cross', 'continue', 'line', 'hold', 'contact'].includes(c.peek()!)) {
      descr.push(c.next()!);
    }
    const words = c.t.slice(startIdx, startIdx + (c.i - startIdx - descr.length));
    const lead = words[0] === 'when' ? 'when clear of' : words[0];
    const subject = `${callsign ? '' : 'the '}${qualifier ? `${qualifier} ` : ''}${callsign ?? type}`;
    const tail = descr.filter((d) => !['and', 'then'].includes(d)).join(' ');
    result.condition = { callsign, type, text: `${lead} ${subject}${tail ? ` ${tail}` : ''}` };
  };

  readCondition();
  /** "runway 25" in front of a take-off / landing clearance: "runway 25, cleared to land". */
  let pendingRunway: string | undefined;
  /** FAA "runway 27 at B1, ...": the intersection of the runway in front of the instruction. */
  let pendingEntry: string | undefined;
  /** "backtrack runway 24" / "enter runway 24 and backtrack": applies to the line-up / take-off / vacate of the transmission. */
  let backtrack = false;
  /** "when vacated, ..." in front of a frequency change. */
  let pendingWhen: HandoffWhen | undefined;
  /** Surface wind said in the transmission. */
  let wind: ParsedTransmission['wind'];

  /** "250 degrees 8 knots (gusting 18)", FAA "250 at 8", "calm", "variable 3 knots" (after the word "wind"). */
  const readWind = (): NonNullable<ParsedTransmission['wind']> => {
    const out: NonNullable<ParsedTransmission['wind']> = {};
    c.accept('is');
    if (c.accept('calm')) return { calm: true };
    if (c.accept('variable')) {
      out.variable = true;
      c.accept('at');
      out.kt = readNumber(c);
    } else {
      // Typed "250 degrees" or spoken digit by digit ("2 5 0"): a direction has three digits.
      let d = '';
      while (/^\d+$/.test(c.peek() ?? '') && d.length < 3) d += c.next();
      if (d) out.dir = Number(d);
      c.accept('degrees', 'degree');
      c.accept('at');
      out.kt = readNumber(c);
    }
    c.accept('knots', 'knot');
    if (c.accept('gusting', 'gusts', 'gust', 'maximum')) {
      c.accept('to', 'up');
      out.gustKt = readNumber(c);
      c.accept('knots', 'knot');
    }
    // (Anything else of the wind: "variable between 220 and 280 degrees", "maximum 18 minimum 4".)
    while (!c.done() && (/^\d+$/.test(c.peek()!) || ['degrees', 'degree', 'knots', 'knot', 'variable', 'between', 'maximum', 'minimum'].includes(c.peek()!) || (c.peek() === 'and' && /^\d+$/.test(c.peek(1) ?? '')))) c.next();
    for (const k of ['dir', 'kt', 'gustKt'] as const) if (out[k] === undefined) delete out[k];
    return out;
  };

  /** Skips the airline in front of an aircraft type ("follow the Lufthansa Airbus", "follow the company 737"). */
  const skipOperator = (): boolean => {
    for (let k = 1; k <= 3; k++) {
      if (TYPE_WORD.test(c.peek(k) ?? '')) {
        c.i += k;
        return true;
      }
      if (KEYWORDS.has(c.peek(k) ?? 'to')) return false;
    }
    return false;
  };

  while (!c.done()) {
    const w = c.peek()!;

    // ---------- VFR (Tower)
    if (readVfr(w)) continue;

    // ---------- Radar (Approach / Departure)
    // "turn left heading 270", "turn right heading 090", "fly heading 270", "heading 270", "continue present heading".
    if ((w === 'turn' && ['left', 'right'].includes(c.peek(1) ?? '') && (c.peek(2) === 'heading' || /^\d+$/.test(c.peek(2) ?? ''))) || ((w === 'fly' || w === 'heading') && (c.peek(w === 'fly' ? 1 : 0) === 'heading'))) {
      const turn = w === 'turn' ? (c.peek(1) as 'left' | 'right') : undefined;
      c.i += w === 'turn' ? 2 : w === 'fly' ? 1 : 0;
      c.accept('heading');
      const h = readNumber(c);
      c.accept('degrees', 'degree');
      if (h !== undefined && h >= 1 && h <= 360) result.commands.push({ type: 'heading', heading: h, ...(turn ? { turn } : {}) });
      else result.unparsed.push('heading');
      continue;
    }
    if ((w === 'continue' || w === 'maintain' || w === 'fly') && c.peek(1) === 'present' && c.peek(2) === 'heading') {
      c.i += 3;
      result.commands.push({ type: 'heading', present: true });
      continue;
    }
    // "descend (to) altitude 5000 feet", "climb (to) flight level 140", "descend and maintain 4000 feet",
    // "maintain 5000 feet" / "maintain flight level 80" (not "maintain 160 knots").
    const maintainLevel = w === 'maintain' && (['flight', 'fl', 'altitude'].includes(c.peek(1) ?? '') || /^fl\d{2,3}$/.test(c.peek(1) ?? '') || (/^\d+$/.test(c.peek(1) ?? '') && ['feet', 'ft', 'thousand', 'hundred'].includes(c.peek(2) ?? '')));
    if (w === 'descend' || (w === 'climb' && c.peek(1) !== 'via') || maintainLevel) {
      const save = c.i;
      c.next();
      c.acceptSeq('and', 'maintain');
      const altitude = readAltitude(c);
      if (altitude) {
        result.commands.push({ type: 'level', altitude, verb: w === 'maintain' ? 'maintain' : (w as 'climb' | 'descend') });
        continue;
      }
      c.i = save;
    }
    // "proceed direct LBU", "direct (to) TEKSI", "fly direct STG".
    if ((w === 'proceed' || w === 'fly') && c.peek(1) === 'direct') c.next();
    if (c.peek() === 'direct') {
      const save = c.i;
      c.next();
      c.accept('to');
      const fix = matchFix(c, ctx.fixes, true);
      if (fix) {
        result.commands.push({ type: 'direct', fix });
        continue;
      }
      c.i = save;
      if (c.t[c.i - 1] === 'proceed' || c.t[c.i - 1] === 'fly') c.i--;
    }
    // "hold over LBU", "hold at LBU (as published)".
    if (w === 'hold' && ['over', 'at'].includes(c.peek(1) ?? '')) {
      const save = c.i;
      c.i += 2;
      const fix = matchFix(c, ctx.fixes, true);
      if (fix) {
        if (c.peek() === 'as' && c.peek(1) === 'published') c.i += 2;
        result.commands.push({ type: 'holdAt', fix });
        continue;
      }
      c.i = save;
    }
    // RNAV transition: "cleared LBU 25 transition", "via TEKSI 25 transition", "proceed via transition LBU 25".
    {
      const save = c.i;
      while (['cleared', 'via', 'proceed', 'the'].includes(c.peek() ?? '')) c.next();
      let name: string | undefined;
      if (c.accept('transition')) {
        const fix = matchFix(c, ctx.fixes, true);
        const rwy = fix ? readRunway(c) : undefined;
        if (fix && rwy) name = `${fix} ${rwy}`;
      } else {
        const fix = matchFix(c, ctx.fixes, true);
        const rwy = fix ? readRunway(c) : undefined;
        if (fix && rwy && c.accept('transition')) name = `${fix} ${rwy}`;
      }
      if (name) {
        result.commands.push({ type: 'transition', name });
        continue;
      }
      c.i = save;
    }
    // "cleared ILS approach runway 25", "cleared ILS 25", "cleared for the RNP approach runway 07", "cleared localizer
    // approach runway 25".
    const appAt = w === 'cleared' ? (c.peek(1) === 'for' ? (c.peek(2) === 'the' ? 3 : 2) : 1) : -1;
    const appWord = appAt > 0 ? c.peek(appAt) : undefined;
    if (appWord && ['ils', 'rnp', 'rnav', 'gnss', 'localizer', 'loc'].includes(appWord)) {
      c.i += appAt + 1;
      c.accept('z', 'y');
      c.accept('approach');
      let runway = pendingRunway;
      c.accept('runway');
      runway = readRunway(c) ?? runway;
      const kind = appWord === 'ils' ? 'ILS' : appWord === 'localizer' || appWord === 'loc' ? 'LOC' : 'RNP';
      result.commands.push({ type: 'approachClearance', kind, ...(runway ? { runway } : {}) });
      continue;
    }
    if (w === 'identified' || (w === 'radar' && c.peek(1) === 'contact')) {
      c.i += w === 'radar' ? 2 : 1;
      result.commands.push({ type: 'identified' });
      continue;
    }
    if (w === 'report' && c.peek(1) === 'established') {
      c.i += 2;
      while (!c.done() && ['on', 'the', 'localizer', 'loc', 'ils', 'final', 'approach', 'course', 'runway'].includes(c.peek()!)) {
        if (c.next() === 'runway') readRunway(c);
      }
      result.commands.push({ type: 'reportEstablished' });
      continue;
    }
    // "no (ATC) speed restriction(s)": the crew flies its own speeds again.
    if (w === 'no' && (c.peek(1) === 'speed' || (c.peek(1) === 'atc' && c.peek(2) === 'speed'))) {
      c.i += c.peek(1) === 'atc' ? 3 : 2;
      c.accept('restrictions', 'restriction', 'limitations', 'limit');
      result.commands.push({ type: 'speed', resume: true });
      continue;
    }

    // ---------- Tower
    // Wind information in a clearance ("wind 250 degrees 8 knots") is information only.
    // On its own it is the answer to "wind check", or simply the current wind ("DLH5AB, wind 250 degrees 12 knots").
    if (w === 'wind' || (w === 'surface' && c.peek(1) === 'wind')) {
      c.i += w === 'surface' ? 2 : 1;
      wind = readWind();
      continue;
    }
    // "land after the A320" (United Kingdom): the crew keeps its own separation from the landing aircraft ahead.
    if (w === 'land' && c.peek(1) === 'after') {
      const save = c.i;
      c.i += 2;
      c.accept('the');
      c.accept('landing', 'arriving', 'preceding');
      const m = matchCallsign(c.t, c.i, ctx.callsigns);
      const land: Extract<Command, { type: 'land' }> = { type: 'land', runway: pendingRunway, after: {} };
      if (m && ctx.callsigns.includes(m.callsign)) {
        c.i += m.consumed;
        land.after = { callsign: m.callsign };
      } else {
        const words = readTypeWords();
        if (words) land.after = { type: typeText(words) };
        else if (!c.accept('traffic', 'aircraft')) {
          c.i = save + 1;
          result.unparsed.push('land after');
          continue;
        }
      }
      c.accept('ahead');
      if (c.accept('runway')) land.runway = readRunway(c) ?? land.runway;
      result.commands.push(land);
      continue;
    }
    // "runway 25, line up and wait", FAA "runway 27 at B1, line up and wait", "runway 27, taxi via B".
    if (w === 'runway') {
      const save = c.i;
      c.next();
      const r = readRunway(c);
      let at: string | undefined;
      if (r && c.peek() === 'at' && ctx.taxiways.has((c.peek(1) ?? '').toUpperCase())) {
        at = c.peek(1)!.toUpperCase();
        c.i += 2;
      }
      if (r && (['cleared', 'line', 'taxi', 'take', 'takeoff'].includes(c.peek() ?? '') || (c.peek() === 'land' && c.peek(1) === 'after'))) {
        pendingRunway = r;
        pendingEntry = at;
        continue;
      }
      c.i = save;
    }
    if (w === 'line' && c.peek(1) === 'up') {
      c.i += 2;
      c.accept('and');
      c.accept('wait');
      c.accept('behind');
      let runway = pendingRunway;
      if (c.accept('runway')) runway = readRunway(c) ?? runway;
      c.accept('and');
      c.accept('wait');
      c.accept('behind');
      result.commands.push({ type: 'lineUp', runway });
      continue;
    }
    // "..., be ready for immediate departure" (after a line-up clearance).
    if (w === 'be' && (c.peek(1) === 'ready' || (c.peek(1) === 'prepared' && c.peek(2) === 'for' && ['immediate', 'departure'].includes(c.peek(3) ?? '')))) {
      c.i += 2;
      c.accept('for');
      c.accept('an');
      c.accept('immediate');
      if (!c.accept('departure', 'takeoff') && c.peek() === 'take') c.i += 2;
      const lu = [...result.commands].reverse().find((x) => x.type === 'lineUp');
      if (lu && lu.type === 'lineUp') lu.beReady = true;
      else result.commands.push({ type: 'askReady', immediate: true });
      continue;
    }
    // "are you ready (for immediate departure)?", "confirm ready for departure", "ready for immediate departure?"
    if ((w === 'are' && c.peek(1) === 'you' && c.peek(2) === 'ready') || (w === 'confirm' && c.peek(1) === 'ready') || (w === 'ready' && (c.peek(1) === 'for' || c.peek(1) === undefined))) {
      c.i += w === 'are' ? 3 : w === 'confirm' ? 2 : 1;
      c.accept('for');
      c.accept('an');
      const immediate = c.accept('immediate');
      if (!c.accept('departure', 'takeoff') && c.peek() === 'take') c.i += 2;
      result.commands.push({ type: 'askReady', ...(immediate ? { immediate: true } : {}) });
      continue;
    }
    // "report (when) ready (for departure)", "advise when ready", "call me when ready".
    if (['report', 'advise', 'call'].includes(w) && [1, 2, 3, 4].some((k) => c.peek(k) === 'ready' && c.t.slice(c.i + 1, c.i + k).every((x) => ['when', 'you', 'are', 'me', 'fully'].includes(x)))) {
      while (c.next() !== 'ready');
      c.accept('for');
      c.accept('departure', 'takeoff');
      result.commands.push({ type: 'reportReady' });
      continue;
    }
    // "report airborne" (with a take-off clearance).
    if (w === 'report' && c.peek(1) === 'airborne') {
      c.i += 2;
      const t = [...result.commands].reverse().find((x) => x.type === 'takeoff');
      if (t && t.type === 'takeoff') t.reportAirborne = true;
      else result.unparsed.push('report airborne');
      continue;
    }
    // "report (runway) vacated", "report clear of the runway".
    if (w === 'report' && (['vacated', 'vacating', 'clear'].includes(c.peek(1) ?? '') || (c.peek(1) === 'runway' && [2, 3, 4].some((k) => c.peek(k) === 'vacated')) || (c.peek(1) === 'when' && ['vacated', 'clear'].includes(c.peek(2) ?? '')))) {
      c.next();
      while (!c.done() && ['when', 'vacated', 'vacating', 'clear', 'of', 'the', 'runway'].includes(c.peek()!)) if (c.next() === 'runway') readRunway(c);
      result.commands.push({ type: 'reportVacated' });
      continue;
    }
    // "take off immediately or vacate runway", "take off immediately or hold short of runway 25".
    if ((w === 'takeoff' || (w === 'take' && c.peek(1) === 'off')) && c.peek(w === 'takeoff' ? 1 : 2) === 'immediately') {
      c.i += w === 'takeoff' ? 2 : 3;
      const t: Extract<Command, { type: 'takeoff' }> = { type: 'takeoff', runway: pendingRunway, immediate: true };
      if (c.accept('or')) {
        if (c.accept('vacate')) t.otherwise = 'vacate';
        else if (c.acceptSeq('hold', 'short')) {
          t.otherwise = 'holdShort';
          c.accept('of');
        }
        c.accept('the');
        if (c.accept('runway')) t.runway = readRunway(c) ?? t.runway;
      }
      result.commands.push(t);
      continue;
    }
    if (w === 'cleared' && c.peek(1) === 'to' && c.peek(2) === 'land') {
      c.i += 3;
      let runway = pendingRunway;
      if (c.accept('runway')) runway = readRunway(c) ?? runway;
      result.commands.push({ type: 'land', runway });
      continue;
    }
    if (w === 'continue' && c.peek(1) === 'approach') {
      c.i += 2;
      result.commands.push({ type: 'continueApproach' });
      continue;
    }
    // "(..., ) prepare for (a) possible go around", "be prepared for a go around", "expect possible go around",
    // "possible go around".
    {
      const save = c.i;
      if (w === 'be' && c.peek(1) === 'prepared') c.i += 2;
      else c.accept('prepare', 'expect');
      const said = c.i > save;
      c.accept('for');
      c.accept('a', 'the');
      const possible = c.accept('possible');
      if ((said || possible) && (c.acceptSeq('go', 'around') || c.acceptSeq('missed', 'approach'))) {
        const prev = result.commands.at(-1);
        if (prev?.type === 'continueApproach') prev.goAround = true;
        else result.commands.push({ type: 'continueApproach', goAround: true });
        continue;
      }
      c.i = save;
    }
    // "expect late landing clearance" (also alone): continue the approach, the landing clearance follows late.
    if (w === 'expect' && c.peek(1) === 'late' && c.peek(2) === 'landing' && c.peek(3) === 'clearance') {
      c.i += 4;
      const prev = result.commands.at(-1);
      if (prev?.type === 'continueApproach') prev.lateLanding = true;
      else result.commands.push({ type: 'continueApproach', lateLanding: true });
      continue;
    }
    if (w === 'go' && c.peek(1) === 'around') {
      c.i += 2;
      // "go around, I say again, go around"
      while (c.peek() === 'i' || c.peek() === 'say' || c.peek() === 'again' || (c.peek() === 'go' && c.peek(1) === 'around')) c.i += c.peek() === 'go' ? 2 : 1;
      result.commands.push({ type: 'goAround' });
      continue;
    }
    if ((w === 'cancel' || w === 'abort') && (c.peek(1) === 'takeoff' || (c.peek(1) === 'take' && c.peek(2) === 'off'))) {
      c.i += c.peek(1) === 'takeoff' ? 2 : 3;
      c.accept('clearance');
      while (c.peek() === 'i' || c.peek() === 'say' || c.peek() === 'again' || c.peek() === 'cancel' || c.peek() === 'takeoff' || c.peek() === 'take' || c.peek() === 'off') c.next();
      result.commands.push({ type: 'cancelTakeoff' });
      continue;
    }
    // "backtrack runway 24 [, line up and wait]", "enter runway 24 and backtrack", "enter and backtrack runway 24"
    if (w === 'backtrack' || (w === 'enter' && (c.peek(1) === 'runway' || (c.peek(1) === 'and' && c.peek(2) === 'backtrack')))) {
      c.next();
      if (w === 'enter') {
        c.accept('and');
        if (c.accept('backtrack')) backtrack = true;
      } else backtrack = true;
      if (c.accept('runway')) pendingRunway = readRunway(c) ?? pendingRunway;
      if (c.peek() === 'and' && c.peek(1) === 'backtrack') {
        c.i += 2;
        backtrack = true;
      }
      continue;
    }
    // FAA "turn left at B5" (a landing aircraft): vacate there.
    if (w === 'turn' && (c.peek(1) === 'left' || c.peek(1) === 'right') && c.peek(2) === 'at' && ctx.taxiways.has((c.peek(3) ?? '').toUpperCase())) {
      result.commands.push({ type: 'vacate', exit: c.peek(3)!.toUpperCase() });
      c.i += 4;
      continue;
    }
    // "take first left", "vacate next right", "take the second exit left", "vacate next convenient exit".
    if (w === 'vacate' || w === 'take') {
      const save = c.i;
      c.next();
      c.accept('the');
      const nth = NTH[c.peek() ?? ''];
      if (nth) {
        c.next();
        c.accept('convenient', 'available', 'possible');
        c.accept('exit', 'taxiway', 'intersection');
        c.accept('on');
        c.accept('the', 'your');
        const side = c.accept('left') ? 'left' : c.accept('right') ? 'right' : undefined;
        result.commands.push({ type: 'vacate', exit: '', nth, ...(side ? { side } : {}) });
        continue;
      }
      c.i = save;
    }
    // "clear the runway without delay", "vacate without delay", "vacate immediately".
    if ((w === 'vacate' || (w === 'clear' && ['the', 'of', 'runway'].includes(c.peek(1) ?? ''))) && hasUrgency()) {
      while (!c.done() && !['without', 'immediately', 'expeditiously'].includes(c.peek()!)) c.next();
      if (c.next() === 'without') c.accept('delay');
      result.commands.push({ type: 'expedite', what: 'vacating' });
      continue;
    }
    // FAA: "exit next left", "exit left when able", "turn right next taxiway", "first available left turn", "exit (the)
    // runway at A4", "exit left at A4".
    {
      const save = c.i;
      const exit = c.accept('exit');
      const turn = !exit && c.accept('turn');
      if (exit) {
        c.accept('the');
        c.accept('runway');
      }
      const side = (): 'left' | 'right' | undefined => (c.accept('left') ? 'left' : c.accept('right') ? 'right' : undefined);
      const nthWord = (): number | undefined => {
        const at = c.i;
        c.accept('at');
        c.accept('the');
        const n = NTH[c.peek() ?? ''];
        if (n) {
          c.next();
          c.accept('available');
        } else c.i = at;
        return n;
      };
      let s = side();
      let nth = nthWord();
      s ??= side();
      const able = c.acceptSeq('when', 'able');
      if (exit && (c.accept('at', 'via', 'onto', 'on') || s) && ctx.taxiways.has((c.peek(c.peek() === 'taxiway' ? 1 : 0) ?? '').toUpperCase())) {
        c.accept('taxiway');
        result.commands.push({ type: 'vacate', exit: c.next()!.toUpperCase() });
        continue;
      }
      if (s && (exit || (turn && (nth || able)) || (!turn && nth))) {
        nth ??= 1;
        c.accept('taxiway', 'exit', 'turn', 'intersection');
        c.acceptSeq('when', 'able');
        result.commands.push({ type: 'vacate', exit: '', side: s, nth });
        continue;
      }
      c.i = save;
    }
    if (w === 'vacate') {
      c.next();
      const side = c.peek() === 'left' || c.peek() === 'right' ? (c.peek() as 'left' | 'right') : undefined;
      c.accept('left', 'right');
      c.accept('via');
      c.accept('taxiway');
      const exit = c.peek();
      if (exit && ctx.taxiways.has(exit.toUpperCase())) {
        c.next();
        result.commands.push({ type: 'vacate', exit: exit.toUpperCase() });
      } else if (side) result.commands.push({ type: 'vacate', exit: '', side, nth: 1 });
      else result.unparsed.push('vacate');
      continue;
    }

    // ---------- cancel / stop / continue pushback
    if (w === 'cancel' && ['push', 'pushback', 'startup', 'start'].includes(c.peek(1) ?? '')) {
      c.i += 2;
      c.accept('back');
      result.commands.push({ type: 'cancelPushback' });
      continue;
    }
    if ((w === 'push' || w === 'pushback') && (c.peek(1) === 'cancelled' || (c.peek(1) === 'back' && c.peek(2) === 'cancelled'))) {
      c.i += c.peek(1) === 'back' ? 3 : 2;
      result.commands.push({ type: 'cancelPushback' });
      continue;
    }
    if (w === 'stop' && (c.peek(1) === 'push' || c.peek(1) === 'pushback' || (c.peek(1) === 'the' && ['push', 'pushback'].includes(c.peek(2) ?? '')))) {
      c.i += c.peek(1) === 'the' ? 3 : 2;
      c.accept('back');
      c.accept('immediately');
      result.commands.push({ type: 'stopPushback' });
      continue;
    }
    if (w === 'continue' && (c.peek(1) === 'push' || c.peek(1) === 'pushback')) {
      c.i += 2;
      c.accept('back');
      result.commands.push({ type: 'continue' });
      continue;
    }

    // ---------- sequence number / expected delay
    if (w === 'number' && /^\d$/.test(c.peek(1) ?? '')) {
      c.next();
      const n = Number(c.next());
      let what: string | undefined;
      if (c.accept('for')) {
        what = SEQUENCE_FOR[c.peek() ?? ''];
        if (what) {
          c.next();
          c.accept('back', 'up', 'off');
        }
      }
      result.commands.push({ type: 'sequence', number: n, for: what });
      continue;
    }
    // "expect 10 minutes delay due traffic", "expect a delay of 10 minutes".
    if (w === 'expect') {
      const save = c.i;
      c.next();
      c.accept('a', 'an');
      const first = c.accept('delay', 'delays');
      c.accept('of');
      c.accept('about', 'approximately');
      const n = /^\d{1,3}$/.test(c.peek() ?? '') ? Number(c.next()) : NaN;
      if (!Number.isNaN(n) && c.accept('minutes', 'minute', 'min') && (first || c.accept('delay', 'delays'))) {
        const reason = readReason();
        result.commands.push({ type: 'expect', what: 'delay', minutes: n, ...(reason ? { reason } : {}) });
        continue;
      }
      c.i = save;
    }
    // "expect start-up at 1435", "expect engine start at 1435" (FAA), "expect pushback in 5 minutes".
    if (w === 'expect' && (SEQUENCE_FOR[c.peek(1) ?? ''] || (['engine', 'engines'].includes(c.peek(1) ?? '') && c.peek(2) === 'start'))) {
      const engine = SEQUENCE_FOR[c.peek(1)!] === undefined;
      const what = engine ? 'start-up' : SEQUENCE_FOR[c.peek(1)!];
      const save = c.i;
      c.i += engine ? 3 : 2;
      c.accept('back', 'up', 'off', 'clearance');
      if (c.accept('at', 'time')) {
        c.accept('time');
        const at = readCode(c);
        if (at) {
          const reason = readReason();
          result.commands.push({ type: 'expect', what, minutes: 0, at, ...(reason ? { reason } : {}) });
          continue;
        }
      }
      c.accept('in');
      c.accept('about', 'approximately');
      const n = /^\d+$/.test(c.peek() ?? '') ? Number(c.next()) : NaN;
      if (!Number.isNaN(n)) {
        c.accept('minutes', 'minute', 'min');
        const reason = readReason();
        result.commands.push({ type: 'expect', what, minutes: n, ...(reason ? { reason } : {}) });
      } else {
        c.i = save + 1;
      }
      continue;
    }
    // "caution jet blast", "caution work in progress on taxiway N", "caution birds in the vicinity" (wake turbulence: above).
    if (w === 'caution') {
      c.next();
      const words: string[] = [];
      const stop = ['cleared', 'contact', 'taxi', 'line', 'hold', 'cross', 'push', 'pushback', 'squawk', 'continue', 'vacate', 'monitor', 'follow', 'give', 'behind', 'wind'];
      while (!c.done() && !stop.includes(c.peek()!) && !(c.peek() === 'runway' && ['cleared', 'line'].includes(c.peek(2) ?? ''))) words.push(c.next()!);
      if (words.length) result.commands.push({ type: 'caution', what: words.map((x) => (ctx.taxiways.has(x.toUpperCase()) ? x.toUpperCase() : x)).join(' ') });
      else result.unparsed.push('caution');
      continue;
    }

    // ---------- pushback / startup
    if (w === 'push' || w === 'pushback') {
      c.next();
      c.accept('back');
      let startup = false;
      const facing = readFacing();
      if (c.accept('and')) {
        if (c.accept('start', 'startup')) {
          c.accept('up');
          startup = true;
        } else c.i--;
      }
      c.accept('is', 'approved');
      c.accept('approved');
      result.commands.push({ type: 'pushback', facing: facing ?? readFacing(), startup });
      continue;
    }
    if (w === 'start' || w === 'startup') {
      c.next();
      c.accept('up');
      c.accept('approved');
      // "start-up at 1435"; "start-up at own discretion", "start-up at your own discretion" is an approval.
      const save = c.i;
      let at: string | undefined;
      if (c.accept('at')) {
        c.accept('time');
        at = readCode(c);
        if (!at) {
          c.accept('your');
          if (!c.acceptSeq('own', 'discretion') && !c.acceptSeq('pilots', 'discretion')) c.i = save;
        }
      }
      result.commands.push({ type: 'startup', ...(at ? { at } : {}) });
      continue;
    }

    // ---------- taxi
    // ---------- vehicles: "proceed [to DCEEO | to stand 14 | to base] [via N, F]", "return to base"
    if (w === 'proceed') {
      c.next();
      const p: Extract<Command, { type: 'proceed' }> = { type: 'proceed', via: [] };
      while (!c.done()) {
        if (c.accept('to')) {
          c.accept('the');
          if (c.accept('base')) p.base = true;
          else if (c.peek() === 'fire' && c.peek(1) === 'station') {
            c.i += 2;
            p.base = true;
          } else if (['holding', 'runway', 'stand', 'gate', 'parking'].includes(c.peek()!)) {
            const d = readTaxiDestination();
            if (d) p.destination = d;
          } else {
            const m = matchCallsign(c.t, c.i, ctx.callsigns);
            if (!m) break;
            c.i += m.consumed;
            p.target = m.callsign;
          }
          continue;
        }
        if (c.accept('via', 'along')) {
          readVia(p.via);
          continue;
        }
        if (c.accept('and')) continue;
        break;
      }
      result.commands.push(p);
      continue;
    }
    // "report position" / "say position" (vehicles and aircraft on the ground)
    if ((w === 'report' || w === 'say') && (c.peek(1) === 'position' || (c.peek(1) === 'your' && c.peek(2) === 'position'))) {
      c.i += c.peek(1) === 'your' ? 3 : 2;
      result.commands.push({ type: 'reportPosition' });
      continue;
    }
    if (w === 'return' && (c.peek(1) === 'to' || c.peek(1) === 'base')) {
      c.next();
      c.accept('to');
      c.accept('the');
      if (!c.accept('base') && c.peek() === 'fire' && c.peek(1) === 'station') c.i += 2;
      result.commands.push({ type: 'returnToBase' });
      continue;
    }

    // "follow the follow-me [to stand 14 via ...]" (before "follow <callsign>")
    const followMeAt = w === 'follow' ? (c.peek(1) === 'the' ? 2 : 1) : -1;
    if (followMeAt > 0 && ((c.peek(followMeAt) === 'follow' && c.peek(followMeAt + 1) === 'me') || c.peek(followMeAt) === 'followme')) {
      c.i += followMeAt + (c.peek(followMeAt) === 'followme' ? 1 : 2);
      if (/^\d$/.test(c.peek() ?? '')) c.next(); // "follow-me 1"
      result.commands.push({ type: 'followMe' });
      if (c.peek() !== 'to' && c.peek() !== 'via') continue;
      // the destination follows directly: parse it like a taxi instruction
      c.t[--c.i] = 'taxi';
    }
    // "tow back [onto|to] [the] [stand 14] approved": an aircraft whose engine will not start goes back onto its stand.
    if (w === 'tow' && c.peek(1) === 'back') {
      c.i += 2;
      const back: Command = { type: 'taxi', via: [], holdShort: [], cross: [], tow: true, back: true };
      if (c.accept('onto', 'to', 'on')) {
        c.accept('the');
        if (c.peek() === 'stand' && c.peek(1) !== 'approved' && c.peek(1) !== undefined) {
          const d = readTaxiDestination();
          if (d) back.destination = d;
        } else c.accept('stand', 'gate', 'parking');
      }
      c.accept('is');
      c.accept('approved');
      result.commands.push(back);
      continue;
    }
    // "taxi slower" (ICAO), "slow down", "reduce taxi speed"; "resume normal taxi speed".
    if ((w === 'taxi' && c.peek(1) === 'slower') || (w === 'slow' && c.peek(1) === 'down') || (w === 'reduce' && ['taxi', 'taxiing'].includes(c.peek(1) ?? '') && c.peek(2) === 'speed')) {
      c.i += w === 'reduce' ? 3 : 2;
      result.commands.push({ type: 'taxiSlower' });
      continue;
    }
    const tow = w === 'tow' && c.peek(1) === 'approved';
    if (c.peek() === 'taxi' || tow || (w === 'continue' && c.peek(1) === 'taxi' && ['to', 'via'].includes(c.peek(2) ?? ''))) {
      if (c.peek() === 'continue' || tow) c.next();
      c.next();
      taxi = { type: 'taxi', via: [], holdShort: [], cross: [] };
      if (tow) taxi.tow = true;
      while (!c.done()) {
        if (c.accept('to')) {
          const d = readTaxiDestination();
          if (d) taxi.destination = d;
          continue;
        }
        if (c.accept('via', 'along')) {
          readVia(taxi.via);
          continue;
        }
        if (['holding', 'runway', 'stand', 'gate', 'parking', 'deicing', 'de'].includes(c.peek()!) && !taxi.destination) {
          const d = readTaxiDestination();
          if (d) {
            taxi.destination = d;
            continue;
          }
        }
        if (c.peek() === 'hold' && c.peek(1) === 'short') {
          c.i += 2;
          const t = readHoldShortTarget();
          if (t) taxi.holdShort.push(t);
          continue;
        }
        if (c.peek() === 'cross' && c.peek(1) === 'runway') {
          c.i += 2;
          const r = readRunway(c);
          if (r) taxi.cross.push(r);
          continue;
        }
        if (c.peek() === 'and' || c.peek() === 'then') {
          c.next();
          continue;
        }
        break;
      }
      if (turnAt >= 0) taxi.turnAround = true;
      // FAA "runway 27, taxi via B": the runway in front is the clearance limit.
      if (!taxi.destination && pendingRunway) {
        taxi.destination = pendingEntry ? { kind: 'holdingPoint', name: pendingEntry, runway: pendingRunway } : { kind: 'runway', runway: pendingRunway };
      }
      result.commands.push(taxi);
      continue;
    }

    // ---------- hold short / hold position
    if (w === 'hold' || w === 'stop') {
      c.next();
      if (w === 'hold' && c.accept('short')) {
        const t = readHoldShortTarget();
        if (t) {
          if (taxi) taxi.holdShort.push(t);
          else pendingHoldShort.push(t);
        } else result.unparsed.push('hold short');
        continue;
      }
      c.accept('your');
      c.accept('position');
      c.accept('immediately');
      result.commands.push({ type: 'holdPosition' });
      continue;
    }

    if (w === 'continue') {
      c.next();
      c.accept('taxi', 'taxiing');
      result.commands.push({ type: 'continue' });
      continue;
    }

    // ---------- runway crossing
    if (w === 'cross') {
      c.next();
      c.accept('runway');
      const r = readRunway(c);
      // FAA "cross runway 27 at C6": where the crew holds already.
      if (r && c.peek() === 'at' && ctx.taxiways.has((c.peek(1) ?? '').toUpperCase())) c.i += 2;
      if (r) {
        if (taxi) taxi.cross.push(r);
        else pendingCross.push(r);
      } else result.unparsed.push('cross');
      continue;
    }

    // ---------- give way / follow
    if ((w === 'give' && c.peek(1) === 'way') || w === 'follow' || (w === 'behind' && false)) {
      const follow = w === 'follow';
      c.next();
      if (!follow) c.next();
      c.accept('to');
      c.accept('the');
      // optional type word before the callsign ("give way to the Airbus ...")
      let m: CallsignMatch | undefined;
      for (let k = 0; k < 4 && !m; k++) {
        m = matchCallsign(c.t, c.i + k, ctx.callsigns);
        if (m) c.i += k;
      }
      if (m) {
        c.i += m.consumed;
        result.commands.push(follow ? { type: 'follow', callsign: m.callsign } : { type: 'giveWay', callsign: m.callsign });
        // skip trailing description ("from the left", "passing left to right")
        while (!c.done() && !KEYWORDS.has(c.peek()!)) c.next();
      } else if (follow && (TYPE_WORD.test(c.peek() ?? '') || c.peek() === 'traffic' || skipOperator())) {
        // VFR: "number 2, follow the Cessna on downwind" - the traffic ahead in the circuit. On the ground: "follow
        // the A320 ahead", "follow the Lufthansa Airbus from your right".
        const word = c.next()!;
        const where: string[] = [];
        while (!c.done() && (!KEYWORDS.has(c.peek()!) || (c.peek() === 'short' && c.peek(1) === 'final'))) where.push(c.next()!);
        result.commands.push({ type: 'follow', callsign: '', traffic: word === 'traffic' ? undefined : word, where: where.join(' ') || undefined });
      } else result.unparsed.push(follow ? 'follow' : 'give way');
      continue;
    }

    // FAA "remain this frequency" / "stay with me" (after "turn left at B7"): the crew stays on the frequency anyway.
    if ((w === 'remain' && ['this', 'on', 'my'].includes(c.peek(1) ?? '')) || (w === 'stay' && c.peek(1) === 'with' && c.peek(2) === 'me')) {
      c.next();
      if (w === 'stay') c.i += 2;
      else {
        c.accept('on');
        c.accept('this', 'my');
        c.accept('frequency');
      }
      continue;
    }

    // ---------- frequency change
    // "when vacated / when airborne / when ready (for departure), contact ...": the change follows then.
    if (w === 'when' || w === 'once' || w === 'after') {
      const save = c.i;
      c.next();
      c.accept('you');
      c.accept('are', 'have');
      let when: HandoffWhen | undefined;
      if (c.accept('vacated', 'vacating', 'clear', 'landing')) {
        when = 'vacated';
        c.accept('of');
        c.accept('the');
        if (c.accept('runway')) readRunway(c);
      } else if (c.accept('airborne', 'departure', 'takeoff') || c.acceptSeq('take', 'off')) when = 'airborne';
      else if (c.accept('ready')) {
        when = 'ready';
        c.accept('for');
        c.accept('departure');
      }
      const next = c.peek();
      if (when && (next === 'contact' || next === 'monitor' || (next === 'standby' && c.peek(1) === 'for'))) {
        pendingWhen = when;
        continue;
      }
      // "when ready, pushback approved": nothing to wait for but the crew itself.
      if (when === 'ready') continue;
      c.i = save;
    }
    // "standby for Tower 118.805": the unit will call the crew ("standby for pushback" is a plain standby).
    const standbyFor = w === 'standby' && c.peek(1) === 'for' && [2, 3, 4].some((k) => STATION_WORDS[c.peek(k) ?? ''] !== undefined);
    if (w === 'contact' || w === 'monitor' || standbyFor) {
      c.i += standbyFor ? 2 : 1;
      let station: StationType | undefined;
      // skip airport name ("stuttgart tower")
      for (let k = 0; k < 3; k++) {
        const s = STATION_WORDS[c.peek(k) ?? ''];
        if (s) {
          station = s;
          c.i += k + 1;
          break;
        }
      }
      c.accept('on');
      // FAA abbreviated frequency: "contact ground point niner" (123.9).
      if (c.peek() === 'point' && /^\d$/.test(c.peek(1) ?? '')) c.i += 2;
      const frequency = readFrequency(c);
      const mode = standbyFor ? 'standbyFor' : w === 'monitor' ? 'monitor' : undefined;
      result.commands.push({ type: 'handoff', station, frequency, ...(mode ? { mode } : {}), ...(pendingWhen ? { when: pendingWhen } : {}) });
      pendingWhen = undefined;
      continue;
    }
    if (w === 'frequency' && c.peek(1) === 'change') {
      c.i += 2;
      c.accept('approved');
      result.commands.push({ type: 'handoff' });
      continue;
    }

    // ---------- "are you able intersection D?" / "advise able for departure from D"
    if (w === 'able' || (['are', 'advise', 'confirm', 'can', 'report'].includes(w) && [1, 2, 3].some((k) => ['able', 'accept'].includes(c.peek(k) ?? '')))) {
      const save = c.i;
      while (!c.done() && !['able', 'accept'].includes(c.peek()!)) c.next();
      c.next();
      while (!c.done() && ABLE_FILLER.has(c.peek()!)) c.next();
      const name = readDesignator(c, ctx.taxiways);
      if (name) {
        c.accept('runway');
        if (/^\d{2}[lrc]?$/.test(c.peek() ?? '')) readRunway(c);
        c.accept('departure');
        result.commands.push({ type: 'askIntersection', name });
        continue;
      }
      c.i = save;
    }

    // ---------- misc
    if (w === 'standby' || (w === 'stand' && c.peek(1) === 'by')) {
      c.i += w === 'standby' ? 1 : 2;
      result.commands.push({ type: 'standby' });
      continue;
    }
    // "expedite taxi", "expedite crossing (runway 25)", "expedite vacating (the runway)".
    // "..., without delay" after an instruction ("cross runway 25 without delay").
    if (w === 'without' && c.peek(1) === 'delay') {
      c.i += 2;
      const last = result.commands.at(-1)?.type;
      result.commands.push({ type: 'expedite', ...(last === 'cross' ? { what: 'crossing' as const } : last === 'vacate' ? { what: 'vacating' as const } : {}) });
      continue;
    }
    if (w === 'expedite') {
      c.next();
      const what = c.accept('crossing') ? 'crossing' : c.accept('vacating') ? 'vacating' : undefined;
      if (what) {
        c.accept('the');
        if (c.accept('runway')) readRunway(c);
      } else c.accept('taxi', 'taxiing');
      result.commands.push({ type: 'expedite', ...(what ? { what } : {}) });
      continue;
    }
    // "say reason [for (the) rejected take-off]", "report reason", "confirm reason", "reason for the rejected take-off"
    if (((w === 'say' || w === 'report' || w === 'confirm' || w === 'state') && c.peek(1) === 'reason') || (w === 'reason' && c.peek(1) === 'for')) {
      c.i += w === 'reason' ? 1 : 2;
      if (c.accept('for')) {
        c.accept('the');
        c.accept('rejected', 'aborted');
        if (!c.accept('takeoff')) {
          c.accept('take');
          c.accept('off');
        }
        c.accept('abort', 'rejection', 'stop');
      }
      result.commands.push({ type: 'sayReason' });
      continue;
    }
    if (w === 'say' && c.peek(1) === 'again') {
      c.i += 2;
      result.commands.push({ type: 'sayAgain' });
      continue;
    }
    // ---------- IFR clearance (Delivery)
    if (w === 'cleared' && c.peek(1) === 'to' && c.peek(2) === 'cross') {
      c.i += 2; // "cleared to cross runway 25" = "cross runway 25"
      continue;
    }
    if (w === 'cleared' && c.peek(1) === 'to') {
      c.i += 2;
      const clr: Extract<Command, { type: 'clearance' }> = { type: 'clearance' };
      const dest: string[] = [];
      while (!c.done() && !CLEARANCE_STOP.has(c.peek()!) && !matchSid(c, ctx.sids, false)) dest.push(c.next()!);
      // FAA: "cleared to the San Diego airport", "cleared to KSFO airport".
      while (dest.length && ['airport', 'the'].includes(dest[dest.length - 1])) dest.pop();
      if (dest[0] === 'the') dest.shift();
      if (dest.length) clr.destination = dest.join(' ');
      while (!c.done()) {
        if (c.accept('via', 'and', 'then', 'departure', 'sid', 'initially', 'initial', 'the')) continue;
        // FAA: "then as filed", "departure frequency 125.15" (the crew notes it), "expect FL350 10 minutes after
        // departure".
        if (c.peek() === 'as' && c.peek(1) === 'filed') {
          c.i += 2;
          continue;
        }
        if (c.peek() === 'frequency' && /^\d+\.\d+$/.test(c.peek(1) ?? '')) {
          c.i += 2;
          continue;
        }
        if (c.peek() === 'expect' && (/^(fl)?\d+$/.test(c.peek(1) ?? '') || c.peek(1) === 'flight' || c.peek(1) === 'fl')) {
          c.next();
          if (/^fl\d+$/.test(c.peek() ?? '')) c.next();
          else readAltitude(c);
          if (/^\d+$/.test(c.peek() ?? '') && ['minutes', 'minute'].includes(c.peek(1) ?? '')) {
            c.i += 2;
            c.accept('after');
            c.accept('departure');
          }
          continue;
        }
        // German style: "..., flight planned route, climb via SID to altitude 5000 feet, ...".
        if (c.peek() === 'flight' && c.peek(1) === 'planned' && c.peek(2) === 'route') {
          c.i += 3;
          continue;
        }
        if (c.peek() === 'climb' && c.peek(1) === 'via' && c.peek(2) === 'sid') {
          c.i += 3;
          // FAA: "climb via SID except maintain 5000".
          c.accept('except');
          c.accept('maintain');
          c.accept('to');
          c.accept('altitude');
          clr.climb = readAltitude(c);
          continue;
        }
        // Quito 18: "radar vectors" instead of a SID.
        if (c.peek() === 'radar' && ['vectors', 'vector', 'vectoring'].includes(c.peek(1) ?? '')) {
          c.i += 2;
          clr.sid = VECTORS;
          continue;
        }
        const sid = matchSid(c, ctx.sids, true);
        if (sid) {
          clr.sid = sid;
          continue;
        }
        // An unknown SID-like designator ("abc1x"): keep it, the pilot will query it.
        if (!clr.sid && /^[a-z]{2,5}\d[a-z]$/.test(c.peek() ?? '')) {
          clr.sid = c.next()!.toUpperCase();
          continue;
        }
        if (c.peek() === 'runway') {
          c.next();
          clr.runway = readRunway(c);
          continue;
        }
        if (c.accept('climb', 'maintain')) {
          clr.climb = readAltitude(c);
          continue;
        }
        if (c.accept('squawk')) {
          clr.squawk = readCode(c);
          continue;
        }
        if (c.accept('ctot', 'slot')) {
          c.accept('time');
          clr.ctot = readCode(c);
          continue;
        }
        break;
      }
      result.commands.push(clr);
      continue;
    }
    if (w === 'squawk') {
      c.next();
      // "squawk VFR": 7000 (USA 1200).
      const code = c.accept('vfr') ? (ctx.vfrSquawk ?? '7000') : readCode(c);
      if (code) result.commands.push({ type: 'squawk', code });
      else result.unparsed.push('squawk');
      continue;
    }
    // "information K is now current, QNH 1018" / "QNH 1018"
    if (w === 'information' && /^[a-z]$/.test(c.peek(1) ?? '')) {
      c.next();
      const letter = c.next()!.toUpperCase();
      c.accept('is');
      c.accept('now');
      c.accept('current');
      c.accept('and');
      let qnh: number | undefined;
      let altimeter: string | undefined;
      if (c.peek() === 'qnh' && /^\d+$/.test(c.peek(1) ?? '')) {
        c.next();
        qnh = readQnh(c);
      } else if (c.peek() === 'altimeter' && /^\d+(\.\d+)?$/.test(c.peek(1) ?? '')) {
        c.next();
        altimeter = readAltimeter(c);
      }
      result.commands.push({ type: 'information', letter, qnh, ...(altimeter ? { altimeter } : {}) });
      continue;
    }
    if (w === 'qnh' && /^\d+$/.test(c.peek(1) ?? '')) {
      c.next();
      const qnh = readQnh(c);
      if (qnh) result.commands.push({ type: 'qnh', qnh });
      else result.unparsed.push('qnh');
      continue;
    }
    // FAA: "altimeter 2992" (inches of mercury).
    if (w === 'altimeter' && /^\d+(\.\d+)?$/.test(c.peek(1) ?? '')) {
      c.next();
      const altimeter = readAltimeter(c);
      if (altimeter) result.commands.push({ type: 'qnh', qnh: Math.round(Number(altimeter) / 2.953), altimeter });
      else result.unparsed.push('altimeter');
      continue;
    }
    if (w === 'readback' || (w === 'read' && c.peek(1) === 'back')) {
      c.i += w === 'readback' ? 1 : 2;
      // "read back hold short instructions", "read back the hold short of runway 25".
      const save = c.i;
      c.accept('the', 'your');
      if (c.accept('hold', 'holding') && c.accept('short')) {
        c.accept('of');
        if (c.accept('runway')) readRunway(c);
        c.accept('instructions', 'instruction');
        result.commands.push({ type: 'readBackHoldShort' });
        continue;
      }
      c.i = save;
      c.accept('correct', 'is');
      c.accept('correct');
      result.commands.push({ type: 'readbackCorrect' });
      continue;
    }
    // "confirm (you are) holding short of runway 25": asks for the hold short that was missing in the read-back.
    if (w === 'confirm') {
      const save = c.i;
      c.next();
      c.accept('you');
      c.accept('are', 'will');
      if (c.accept('hold', 'holding') && c.accept('short')) {
        c.accept('of');
        if (c.accept('runway')) readRunway(c);
        result.commands.push({ type: 'readBackHoldShort' });
        continue;
      }
      c.i = save;
    }
    // A correction of the initial climb in the read-back: "negative, climb via SID to altitude 5000 feet",
    // "correction, altitude 5000 feet".
    if ((w === 'climb' && c.peek(1) === 'via') || (w === 'altitude' && ['negative', 'correction'].includes(c.t[c.i - 1] ?? ''))) {
      const save = c.i;
      if (w === 'climb') {
        c.i += 2;
        c.accept('the');
        c.accept('sid');
      }
      const altitude = readAltitude(c);
      if (altitude) {
        result.commands.push({ type: 'level', altitude, verb: 'climb' });
        continue;
      }
      c.i = save;
    }
    // A correction of the frequency in the read-back: "negative, 118.805", "tower is on 118.805", "the frequency is 118.805".
    {
      const save = c.i;
      const station = STATION_WORDS[c.peek() ?? ''];
      if (station) c.next();
      c.accept('is');
      c.accept('on');
      if (c.accept('frequency')) c.accept('is');
      const f = c.peek() ?? '';
      if (/^1[1-3]\d\.\d{1,3}$/.test(f)) {
        c.next();
        result.commands.push({ type: 'handoff', ...(station ? { station } : {}), frequency: f });
        continue;
      }
      c.i = save;
    }
    if ((w === 'ctot' || w === 'slot') && c.peek(1) !== undefined) {
      c.next();
      c.accept('time', 'is');
      const time = readCode(c);
      if (time) result.commands.push({ type: 'ctot', time });
      else result.unparsed.push(w);
      continue;
    }

    if (w === 'cleared' && (c.peek(1) === 'for' || c.peek(1) === 'takeoff')) {
      c.next();
      c.accept('for');
      const immediate = c.accept('immediate');
      c.accept('takeoff', 'take');
      c.accept('off');
      let runway = pendingRunway;
      if (c.accept('runway')) runway = readRunway(c) ?? runway;
      const t: Extract<Command, { type: 'takeoff' }> = { type: 'takeoff', runway };
      if (immediate) t.immediate = true;
      result.commands.push(t);
      continue;
    }
    // "..., no delay" after a take-off clearance
    if (w === 'no' && c.peek(1) === 'delay') {
      c.i += 2;
      const t = [...result.commands].reverse().find((x) => x.type === 'takeoff');
      if (t && t.type === 'takeoff') t.immediate = true;
      else result.unparsed.push('no delay');
      continue;
    }
    if (w === 'resume' && ['taxi', 'normal'].includes(c.peek(1) ?? '') && c.t.slice(c.i, c.i + 4).includes('taxi')) {
      c.next();
      while (!c.done() && ['normal', 'taxi', 'taxiing', 'speed'].includes(c.peek()!)) c.next();
      result.commands.push({ type: 'taxiSlower', resume: true });
      continue;
    }
    // ---------- speed control on final
    if ((w === 'reduce' || w === 'resume') && ['to', 'final', 'normal'].includes(c.peek(1) ?? '') && ['final', 'normal', 'approach'].some((x) => c.t.slice(c.i, c.i + 4).includes(x))) {
      // "reduce to final approach speed", "reduce final approach speed", "resume normal speed"
      const resume = w === 'resume';
      while (!c.done() && ['reduce', 'resume', 'to', 'final', 'approach', 'normal', 'speed'].includes(c.peek()!)) c.next();
      result.commands.push(resume ? { type: 'speed', resume: true } : { type: 'speed', final: true });
      continue;
    }
    if (((w === 'reduce' || w === 'increase') && (c.peek(1) === 'speed' || (c.peek(1) === 'to' && /^\d+$/.test(c.peek(2) ?? '')) || /^\d+$/.test(c.peek(1) ?? ''))) || (w === 'maintain' && /^\d+$/.test(c.peek(1) ?? '')) || (w === 'speed' && /^\d+$/.test(c.peek(1) ?? ''))) {
      c.next();
      c.accept('speed');
      c.accept('to');
      // Typed ("180") or spoken digit by digit ("one eight zero").
      const kt = readNumber(c) ?? NaN;
      c.accept('knots', 'knot');
      const sp: Extract<Command, { type: 'speed' }> = { type: 'speed', kt };
      if (c.accept('until')) {
        const nm = Number(c.peek());
        if (Number.isFinite(nm)) {
          c.next();
          sp.untilNm = nm;
          c.accept('miles', 'mile', 'nm', 'dme');
          c.accept('final', 'dme');
        }
      }
      if (Number.isFinite(kt)) result.commands.push(sp);
      else result.unparsed.push('speed');
      continue;
    }

    // filler words
    c.next();
    if (!FILLER.has(w)) result.unparsed.push(w);
  }

  // The wind on its own answers "wind check"; with a clearance it is information only.
  if (wind) {
    if (!result.commands.length && !result.unparsed.length) result.commands.push({ type: 'wind', ...wind });
    else result.wind = wind;
  }
  // "roger" on its own acknowledges the pilot's call (otherwise it is a filler word).
  if (!result.commands.length && !result.unparsed.length && tokens.includes('roger')) result.commands.push({ type: 'roger' });
  for (const t of pendingHoldShort) result.commands.push({ type: 'holdShort', target: t });
  for (const r of pendingCross) result.commands.push({ type: 'cross', runway: r });
  // "special VFR" with an entry, a crossing or an exit: part of that clearance.
  const svfrClearance = result.commands.find((x) => x.type === 'vfrEnter' || x.type === 'vfrCross' || x.type === 'vfrLeave');
  if (svfrClearance && result.commands.some((x) => x.type === 'specialVfr') && (svfrClearance.type === 'vfrEnter' || svfrClearance.type === 'vfrCross' || svfrClearance.type === 'vfrLeave')) {
    svfrClearance.svfr = true;
    result.commands = result.commands.filter((x) => x.type !== 'specialVfr');
  } else if (result.commands.some((x) => x.type === 'specialVfr')) {
    // On its own ("special VFR approved, runway 25 cleared for take-off"): first, so the take-off has it.
    result.commands = [...result.commands.filter((x) => x.type === 'specialVfr'), ...result.commands.filter((x) => x.type !== 'specialVfr')];
  }
  // "Cross runway 25 without delay": the crossing is meant.
  if (result.commands.some((x) => x.type === 'cross')) for (const x of result.commands) if (x.type === 'expedite' && !x.what) x.what = 'crossing';
  if (backtrack) {
    const targets = result.commands.filter((x) => x.type === 'lineUp' || x.type === 'takeoff' || x.type === 'vacate');
    // "backtrack runway 24" on its own: line up after the backtrack (and wait).
    if (!targets.length) result.commands.push({ type: 'lineUp', runway: pendingRunway, backtrack: true });
    for (const x of targets) if (x.type === 'lineUp' || x.type === 'takeoff' || x.type === 'vacate') x.backtrack = true;
  }
  return result;
}

const FILLER = new Set([
  'roger', 'wilco', 'please', 'good', 'day', 'bye', 'goodbye', 'tschuess', 'servus', 'ciao', 'thanks',
  'thank', 'you', 'is', 'approved', 'the', 'and', 'then', 'now', 'correction', 'affirm', 'affirmative',
  'stuttgart', 'via', 'to', 'of', 'on', 'at', 'for', 'your', 'a', 'request', 'information', 'right', 'left',
  'negative', 'correction', 'say', 'feet', 'break', 'langen', 'radar', 'director', 'arrival',
]);
