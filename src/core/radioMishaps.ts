import type { Aircraft } from './aircraft';
import type { ParsedTransmission } from './phraseology/commands';
import type { Simulation, TransmitResult } from './simulation';

/**
 * Radio mishaps (an option, off unless chosen): what makes a busy frequency hard in real life.
 *
 * - **Blocked transmissions**: two pilots who both waited for the frequency key at the same moment now and then. Nobody
 *   understands either of them - the controller hears a squeal. The controller answers `blocked` or `station calling,
 *   say again` and the two call again, one after the other; without an answer each calls again after a few seconds.
 * - **Say again**: now and then a crew does not get all of a long instruction (a taxi route, a clearance) and asks
 *   for it again - nothing is executed until the controller repeats it.
 *
 * The draws use `sim.variation`, not `sim.rng`: the traffic of a seed is the same with the option on or off.
 */

/** Chance that two calls starting at the same moment block each other, per further station waiting to call ... */
export const BLOCK_CHANCE = 0.02;
/** ... at most (three or more stations waiting): on a congested frequency a blocked transmission every 10-15 minutes. */
export const BLOCK_CHANCE_MAX = 0.03;
/** Without an answer, each station of a blocked transmission calls again this long after it (seconds). */
export const BLOCK_RETRY_MIN_S = 6;
export const BLOCK_RETRY_MAX_S = 12;

/** A crew asks for a long instruction again: chance for one of at least ... words (spoken, without the callsign) ... */
export const REPEAT_WORDS = 14;
export const REPEAT_CHANCE = 0.03;
/** ... and for a very long one (an IFR clearance, a taxi route over several taxiways). */
export const REPEAT_WORDS_LONG = 22;
export const REPEAT_CHANCE_LONG = 0.06;
/** A crew that just asked for an instruction again understands the next one (seconds). */
export const REPEAT_COOLDOWN_S = 180;

/** True while the option is on (never in tutorials: they switch the random read-back errors off). */
export function radioMishapsOn(sim: Simulation): boolean {
  return !!sim.config.radioMishaps && sim.readbackErrors === 'random';
}

/**
 * The frequency's contention rule (see Frequency.contention): whether two calls starting at the same moment block each
 * other, and when each station calls again if nobody answers.
 */
export function contention(sim: Simulation, a: string, b: string, waiting: number, now: number): [number, number] | undefined {
  const key = `${a}:${b}:${Math.round(now * 5)}`;
  if (sim.forceRadioMishap === 'block') sim.forceRadioMishap = undefined;
  else {
    if (!radioMishapsOn(sim)) return undefined;
    const chance = Math.min(BLOCK_CHANCE_MAX, BLOCK_CHANCE * Math.max(1, waiting - 1));
    if (sim.variation(`block:${key}`) >= chance) return undefined;
  }
  const span = BLOCK_RETRY_MAX_S - BLOCK_RETRY_MIN_S;
  const ra = BLOCK_RETRY_MIN_S + span * sim.variation(`blockRetry:${a}:${key}`);
  // The second station a little later or earlier, never at the same moment again.
  let rb = BLOCK_RETRY_MIN_S + span * sim.variation(`blockRetry:${b}:${key}`);
  if (Math.abs(rb - ra) < 2) rb = ra + (ra + 2 <= BLOCK_RETRY_MAX_S ? 2 : -2);
  return [ra, rb];
}

/**
 * The controller's answer to a blocked transmission: `blocked`, `two stations (transmitting)`, `station calling
 * (Stuttgart Ground), say again (your callsign)`, `last station (calling), say again`, `say again` - each may start
 * with `blocked` and end with `say again`.
 */
const BLOCKED_REPLY = /^(?:blocked\b|(?:two|2) stations\b|(?:the )?(?:last )?stations? calling\b|last station\b|last caller\b)/i;

/** True if the text answers a blocked transmission (a plain "say again" only while there is one to repeat). */
export function isBlockedReply(sim: Simulation, text: string, parsed?: ParsedTransmission): boolean {
  const t = clean(text);
  if (BLOCKED_REPLY.test(t)) return true;
  // "Say again" without a callsign right after a blocked transmission is meant for the stations in it.
  return /^say again\b/.test(t) && !parsed?.explicitCallsign && sim.frequency.hasBlockedWaiting(sim.time);
}

function clean(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[.,;:!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The controller asks the stations of the last blocked transmission to call again. */
export function answerBlocked(sim: Simulation, text: string): TransmitResult {
  const said = text.trim().replace(/\s+/g, ' ');
  sim.frequency.controllerTransmit(sim.time, said.charAt(0).toUpperCase() + said.slice(1));
  const who = sim.frequency.repeatBlocked(sim.time);
  if (!who.length) return { ok: false, hint: 'No blocked transmission to repeat (nobody called at the same time in the last 30 s).' };
  sim.stats.blockedAnswered++;
  return { ok: true };
}

/** Command types whose instructions can be long enough to be asked for again. */
const LONG_COMMANDS = new Set(['taxi', 'clearance', 'proceed']);

/**
 * Whether the crew asks for the instruction again instead of executing it (a long one, now and then). Returns the
 * crew's reply, or undefined if it got all of it.
 */
export function askToRepeat(sim: Simulation, ac: Aircraft, parsed: ParsedTransmission, spoken: string): string | undefined {
  if (ac.category === 'tow' || !parsed.commands.some((c) => LONG_COMMANDS.has(c.type))) return undefined;
  // Something urgent in it (stop, hold position, go around) is never missed.
  if (parsed.commands.some((c) => ['holdPosition', 'stopPushback', 'goAround', 'cancelTakeoff'].includes(c.type))) return undefined;
  if (sim.forceRadioMishap === 'repeat') sim.forceRadioMishap = undefined;
  else {
    if (!radioMishapsOn(sim)) return undefined;
    if (ac.repeatAskedAt !== undefined && sim.time - ac.repeatAskedAt < REPEAT_COOLDOWN_S) return undefined;
    const words = spoken.split(/\s+/).filter(Boolean).length;
    const chance = words >= REPEAT_WORDS_LONG ? REPEAT_CHANCE_LONG : words >= REPEAT_WORDS ? REPEAT_CHANCE : 0;
    if (!chance || sim.variation(`${ac.callsign}:repeat:${Math.round(sim.time)}`) >= chance) return undefined;
  }
  ac.repeatAskedAt = sim.time;
  sim.stats.repeatRequests++;
  const what = parsed.commands.some((c) => c.type === 'clearance') ? 'the clearance' : parsed.commands.some((c) => c.type === 'taxi' || c.type === 'proceed') ? 'the taxi instructions' : 'your last transmission';
  return `Say again ${what}, ${sim.tel(ac)}`;
}
