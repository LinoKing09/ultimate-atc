import type { Aircraft } from './aircraft';
import type { StationType } from './airport/types';
import type { HoldShortTarget } from './phraseology/commands';
import { formatHoldShort } from './phraseology/format';
import type { Simulation } from './simulation';

/**
 * Read-back mistakes the controller has to hear ("crew mistakes" in the start dialog and the settings):
 *
 * - A "hold short of runway 25" left out of the read-back. Clearances and instructions to hold short of, enter or
 *   cross a runway are always read back (SERA.8015 (e), FAA JO 7110.65 3-7-2); the controller asks for it again.
 * - A wrong frequency: the crew changes to it, hears nobody and comes back on the old one a minute later.
 *
 * The wrong holding point and the wrong turn are in pilot.ts, the wrong squawk or initial climb in delivery.ts.
 */

/** Share of "hold short of runway" instructions that are left out of the read-back. */
export const HOLD_SHORT_OMITTED_CHANCE = 0.06;
/** Not asked for within this time (s): it counts as missed. */
export const HOLD_SHORT_CATCH_S = 40;
/** Share of frequency changes on the ground read back with a wrong frequency. */
export const WRONG_FREQUENCY_CHANCE = 0.03;
/** The crew changes to the wrong frequency after this long (s); until then it still hears the correction. */
export const WRONG_FREQUENCY_CATCH_S = 20;
/** Time it calls in vain on the wrong frequency before it comes back (s). */
const WRONG_FREQUENCY_AWAY_MIN_S = 45;
const WRONG_FREQUENCY_AWAY_MAX_S = 80;

/** Crews make mistakes with your instructions: chosen in the settings, never in tutorials. */
function mistakesOn(sim: Simulation, ac: Aircraft): boolean {
  return !!sim.config.crewMistakes && sim.readbackErrors === 'random' && sim.isOnMyFrequency(ac);
}

function draw(sim: Simulation, ac: Aircraft, what: string, chance: number): boolean {
  return sim.variation(`${ac.callsign}:${Math.floor(sim.time)}:${what}`) < chance;
}

function caught(sim: Simulation): void {
  sim.stats.readbackErrorsCaught++;
  sim.updateScore();
}

function missed(sim: Simulation, ac: Aircraft, text: string): void {
  sim.stats.readbackErrorsMissed++;
  sim.updateScore();
  sim.system(text, 'warning', ac.callsign);
}

// ====================================================================== hold short of runway

/**
 * The runway whose "hold short" the crew leaves out of the read-back of this instruction (undefined: none). Asking for
 * it again, or repeating the instruction, is the correction.
 */
export function omittedHoldShort(sim: Simulation, ac: Aircraft, targets: HoldShortTarget[]): string | undefined {
  const target = targets.find((t) => t.kind === 'runway');
  const pending = ac.holdShortOmitted;
  if (!target || target.kind !== 'runway') return undefined;
  if (pending) {
    ac.holdShortOmitted = undefined;
    if (pending.runway === target.runway) caught(sim);
    return undefined;
  }
  const forced = sim.forceCrewMistake === 'holdShort';
  if (!forced && (sim.forceCrewMistake || !mistakesOn(sim, ac) || !draw(sim, ac, 'holdShortRb', HOLD_SHORT_OMITTED_CHANCE))) return undefined;
  if (forced) sim.forceCrewMistake = undefined;
  ac.holdShortOmitted = { runway: target.runway, at: sim.time };
  return target.runway;
}

/** "Read back hold short instructions": the crew says where it holds short. */
export function readBackHoldShort(sim: Simulation, ac: Aircraft): string | undefined {
  const pending = ac.holdShortOmitted;
  if (pending) {
    ac.holdShortOmitted = undefined;
    caught(sim);
    return formatHoldShort({ kind: 'runway', runway: pending.runway });
  }
  const stops = [...ac.stops, ...(ac.stoppedAt ? [ac.stoppedAt] : [])].filter((s) => s.kind === 'runway' || s.kind === 'holdShort').sort((a, b) => a.s - b.s);
  const next = stops[0];
  if (!next) return undefined;
  return next.kind === 'runway' ? `hold short of runway ${sim.activeEndOn(next.target) ?? next.target}` : `hold short of taxiway ${next.target}`;
}

// ====================================================================== wrong frequency

/** A frequency the crew could have understood instead: two digits swapped, or one digit next to it. */
function mixUp(sim: Simulation, ac: Aircraft, frequency: string): string | undefined {
  const [mhz, dec = ''] = frequency.split('.');
  const options: string[] = [];
  // 118.805 -> 118.850: the last two digits swapped.
  if (dec.length === 3 && dec[1] !== dec[2]) options.push(`${mhz}.${dec[0]}${dec[2]}${dec[1]}`);
  // 118.3 -> 118.4, 121.905 -> 121.805: a digit next to the right one.
  const d = Number(dec[0]);
  options.push(`${mhz}.${d >= 9 ? d - 1 : d + 1}${dec.slice(1)}`, `${mhz}.${d <= 0 ? d + 1 : d - 1}${dec.slice(1)}`);
  // Not the frequency of another unit here - somebody would answer.
  const known = new Set(sim.config.airport.stations.flatMap((s) => sim.frequenciesOf(s.type)));
  const free = options.filter((f) => f !== frequency && !known.has(f));
  return free.length ? free[Math.floor(sim.variation(`${ac.callsign}:${frequency}:mixUp`) * free.length) % free.length] : undefined;
}

/** The wrong frequency the crew reads back instead of `correct` (undefined: it has it right). */
export function wrongFrequency(sim: Simulation, ac: Aircraft, station: StationType, correct: string): string | undefined {
  const pending = ac.frequencyError;
  if (pending) {
    // Given again before the crew was gone: caught. (After it came back the miss is counted already.)
    ac.frequencyError = undefined;
    caught(sim);
    return undefined;
  }
  const forced = sim.forceCrewMistake === 'frequency';
  if (!forced && (sim.forceCrewMistake || !ac.onGround || !mistakesOn(sim, ac) || ac.lostContact || !draw(sim, ac, 'freqRb', WRONG_FREQUENCY_CHANCE))) return undefined;
  const said = mixUp(sim, ac, correct);
  if (!said) return undefined;
  if (forced) sim.forceCrewMistake = undefined;
  ac.frequencyError = { station, correct, said, at: sim.time };
  return said;
}

/** The crew is on a wrong frequency: nobody hears it, and it hears nobody. */
export function offFrequency(ac: Aircraft): boolean {
  return ac.frequencyError?.backAt !== undefined;
}

// ====================================================================== step

/**
 * Time runs out on a mistake that was not corrected. Returns true when the crew comes back from a wrong frequency and
 * has to call (the caller makes the call, see pilot.ts).
 */
export function updateCrewMistakes(sim: Simulation, ac: Aircraft): boolean {
  const h = ac.holdShortOmitted;
  if (h && (sim.time - h.at > HOLD_SHORT_CATCH_S || !sim.isOnMyFrequency(ac))) {
    ac.holdShortOmitted = undefined;
    missed(sim, ac, `${ac.callsign} left "hold short of runway ${h.runway}" out of its read-back - it must always be read back: repeat it or say "read back hold short instructions".`);
  }
  const f = ac.frequencyError;
  if (!f) return false;
  if (f.backAt === undefined) {
    if (sim.time - f.at <= WRONG_FREQUENCY_CATCH_S) return false;
    f.backAt = sim.time + WRONG_FREQUENCY_AWAY_MIN_S + (WRONG_FREQUENCY_AWAY_MAX_S - WRONG_FREQUENCY_AWAY_MIN_S) * sim.variation(`${ac.callsign}:${f.at}:away`);
    sim.frequency.cancel(ac.callsign);
    return false;
  }
  if (sim.time < f.backAt) return false;
  ac.frequencyError = undefined;
  ac.lostContact = true;
  missed(sim, ac, `${ac.callsign} had read back ${f.said} instead of ${f.correct} and found nobody there - listen to the frequency in the read-back and correct it ("negative, ${f.correct}").`);
  ac.triedFrequency = { said: f.said, station: f.station };
  return true;
}
