import { toSpoken } from './phraseology/speech';

export type MessageKind = 'atc' | 'pilot' | 'system' | 'warning';

export interface RadioMessage {
  id: number;
  /** Simulation time the transmission started. */
  time: number;
  kind: MessageKind;
  /** Who is speaking: "ATC", a callsign, or "SYSTEM". */
  from: string;
  /** Callsign the message is addressed to / concerns. */
  callsign?: string;
  text: string;
  spoken: string;
  /** Frequency the message was transmitted on, if any. */
  frequency?: string;
  /**
   * Two stations transmitted at the same time: nobody could understand either of them (the controller hears a
   * squeal). The callsigns are for the simulation and the tests - the frequency does not tell who it was.
   */
  blocked?: { callsigns: string[]; seconds: number };
}

/** What the message window shows for a blocked transmission. */
export const BLOCKED_TEXT = '(blocked - two stations transmitting at the same time)';

interface QueuedTransmission {
  callsign: string;
  text: string;
  /** Earliest time the transmission may start. */
  notBefore: number;
  priority: number;
  /** Queued as if made this much earlier (seconds): goes ahead of the newer calls of the same priority, not of older ones. */
  headStart: number;
  onTransmit?: () => void;
  /** Dropped if not transmitted before this time... */
  expiresAt: number;
  /** ...unless the call still applies then: it stays queued for another `ttl`. */
  stillValid?: () => boolean;
  ttl: number;
  /** The call was blocked by another station's call and is waiting to be made again. */
  retry?: boolean;
}

/**
 * Models a single radio frequency: only one station can transmit at a time.
 * Controller transmissions are sent immediately (the controller decides when
 * to talk); pilot transmissions are queued and start once the frequency is
 * free, read-backs before new calls.
 */
/**
 * Radio discipline: after a pilot's call the others leave the controller time to answer before they call themselves
 * (seconds after the end of the call); after a controller transmission they leave the gap for the read-back.
 */
export const CALL_GAP_AFTER_CALL_S = 5;
/** Longest time the frequency is kept free for a read-back after the instruction ended (seconds). */
export const READBACK_WAIT_S = 5;
export const CALL_GAP_AFTER_ATC_S = 2;
/** Transmissions with at least this priority (read-backs, urgent reports such as "stopping") ignore these gaps. */
const URGENT_PRIORITY = 5;
/** Priority of read-backs. */
export const READBACK_PRIORITY = 10;
/** Longest time push-to-talk blocks the frequency (seconds), in case its release gets lost. */
export const PTT_MAX_S = 30;
/** After a blocked transmission no other one for this long (seconds): the stations sort themselves out. */
export const BLOCK_COOLDOWN_S = 30;
/** The controller's "say again" reaches the stations of a blocked transmission for this long after it (seconds). */
export const BLOCKED_REPLY_S = 30;
/**
 * After the controller's "blocked, say again" the stations call again this long after the end of it (seconds): the
 * first one gets through, the second hears it and waits for the controller's answer (radio discipline).
 */
export const BLOCKED_REPEAT_S = [0.6, 1.4];

export class Frequency {
  private busyUntil = 0;
  /** New calls (not read-backs) wait until then. */
  private callsFrom = 0;
  private queue: QueuedTransmission[] = [];
  /**
   * After an instruction the frequency belongs to the addressed station until
   * it has read back: other pilots do not call in between (radio discipline).
   */
  private reserved?: { callsign: string; until: number };
  private nextId = 1;
  /** The controller holds the push-to-talk key (until then at the latest): no pilot starts a transmission. */
  private keyedUntil = 0;
  /**
   * Two calls that start at the same moment (both waited for the frequency to become free): decides whether they block
   * each other, and if so returns the time (s) after the blocked transmission at which each station calls again when
   * nobody answers. Set by the simulation (seeded, only with the option); undefined: calls never block each other.
   */
  contention?: (a: string, b: string, waiting: number, now: number) => [number, number] | undefined;
  /** Time of the last blocked transmission. */
  private lastBlockAt = -Infinity;
  /** The last blocked transmission: when it ended and which stations it was. */
  private lastBlocked?: { endsAt: number; callsigns: string[] };

  /**
   * The controller presses (or releases) push-to-talk: while it is held nobody starts to transmit - a pilot who
   * hears the frequency being used waits. At most PTT_MAX_S, in case a release gets lost.
   */
  setKeyed(now: number, on: boolean): void {
    this.keyedUntil = on ? now + PTT_MAX_S : 0;
    // After the release the pilots leave the same gap as after a transmission.
    if (!on) this.callsFrom = Math.max(this.callsFrom, now + CALL_GAP_AFTER_ATC_S);
  }

  /** True while the controller holds push-to-talk. */
  isKeyed(now: number): boolean {
    return now < this.keyedUntil;
  }

  constructor(
    readonly frequency: string,
    private readonly emit: (m: RadioMessage) => void,
    /** Wording of the pilots' transmissions (FAA style at US airports). */
    private readonly pilotStyle: (text: string) => string = (t) => t,
    /** US radio: frequencies with "point" instead of "decimal". */
    private readonly usSpeech = false,
  ) {}

  private spoken(text: string): string {
    const s = toSpoken(text);
    return this.usSpeech ? s.replace(/\bdecimal\b/g, 'point') : s;
  }

  /**
   * Airtime of a message in seconds, from its spoken form ("Eurowings two two Alpha Sierra", "one two one decimal
   * niner": every spelled character is a word) at the pace of the pilot voices, so the frequency is free when the
   * voice has finished reading - and the radio-discipline gaps start from there.
   */
  static duration(spoken: string): number {
    const words = spoken.split(/\s+/).filter(Boolean).length;
    return 0.4 + words * 0.32;
  }

  /** Time the current transmission ends. */
  get freeAt(): number {
    return this.busyUntil;
  }

  isBusy(now: number): boolean {
    return now < this.busyUntil;
  }

  controllerTransmit(now: number, text: string, callsign?: string): RadioMessage {
    const m: RadioMessage = {
      id: this.nextId++,
      time: now,
      kind: 'atc',
      from: 'ATC',
      callsign,
      text,
      spoken: this.spoken(text),
      frequency: this.frequency,
    };
    this.busyUntil = Math.max(this.busyUntil, now) + Frequency.duration(m.spoken);
    // The controller has answered: the wait after the pilot's call is over, only the gap for the read-back remains.
    this.callsFrom = this.busyUntil + CALL_GAP_AFTER_ATC_S;
    this.emit(m);
    return m;
  }

  /**
   * Queues a pilot transmission.
   * @param priority  higher goes first (read-backs: 10, requests: 0)
   * @param headStart  among the same priority the call goes ahead of the calls made less than this long (s) before it
   *                   (an arrival on final cannot wait as long as a start-up request) - never of calls waiting longer
   */
  pilotTransmit(
    now: number,
    callsign: string,
    text: string,
    opts: { delay?: number; priority?: number; headStart?: number; onTransmit?: () => void; ttl?: number; stillValid?: () => boolean } = {},
  ): void {
    this.queue.push({
      stillValid: opts.stillValid,
      ttl: opts.ttl ?? 120,
      callsign,
      text,
      notBefore: now + (opts.delay ?? 0),
      priority: opts.priority ?? 0,
      headStart: opts.headStart ?? 0,
      onTransmit: opts.onTransmit,
      expiresAt: now + (opts.ttl ?? 120),
    });
  }

  /** Keeps the frequency free for the read-back of `callsign` (until it has transmitted, at most until `until`). */
  expectReply(callsign: string, until: number): void {
    this.reserved = { callsign, until };
  }

  /** Station whose read-back the frequency is waiting for, if any. */
  awaitingReplyFrom(now: number): string | undefined {
    return this.reserved && now < this.reserved.until ? this.reserved.callsign : undefined;
  }

  /** True if the pilot already has a transmission waiting. */
  hasQueued(callsign: string): boolean {
    return this.queue.some((q) => q.callsign === callsign);
  }

  /** Removes the queued calls of a pilot that no longer apply (their `stillValid` says no). */
  dropStale(callsign: string): void {
    this.queue = this.queue.filter((q) => q.callsign !== callsign || !q.stillValid || q.stillValid());
  }

  /** Removes queued (not yet spoken) transmissions of a pilot, e.g. after a frequency change. */
  cancel(callsign: string): void {
    this.queue = this.queue.filter((q) => q.callsign !== callsign);
  }

  /** Removes the queued calls of a pilot (requests, reports) but keeps a read-back it is about to give. */
  cancelCalls(callsign: string): void {
    this.queue = this.queue.filter((q) => q.callsign !== callsign || q.priority >= READBACK_PRIORITY);
  }

  /** Like `cancel`, and releases a reservation for that station (it left the frequency). */
  release(callsign: string): void {
    this.cancel(callsign);
    if (this.reserved?.callsign === callsign) this.reserved = undefined;
  }

  /**
   * Two calls go out at the same time: the frequency is busy for the longer one, nobody understands either. Both
   * stay queued and are made again `retry` seconds after the blocked transmission (unless the controller asks
   * for them sooner, see repeatBlocked).
   */
  private block(now: number, a: QueuedTransmission, b: QueuedTransmission, retry: [number, number]): void {
    const seconds = Math.max(...[a, b].map((x) => Frequency.duration(this.spoken(this.pilotStyle(x.text)))));
    this.busyUntil = now + seconds + 0.6;
    // As after any call, the others leave the controller time to answer ("blocked, say again").
    this.callsFrom = Math.max(this.callsFrom, this.busyUntil + CALL_GAP_AFTER_CALL_S);
    this.lastBlockAt = now;
    this.lastBlocked = { endsAt: this.busyUntil, callsigns: [a.callsign, b.callsign] };
    [a, b].forEach((x, i) => {
      x.retry = true;
      this.delayKeepingPlace(x, this.busyUntil + retry[i]);
      x.expiresAt = Math.max(x.expiresAt, x.notBefore + x.ttl);
    });
    this.emit({
      id: this.nextId++,
      time: now,
      kind: 'pilot',
      from: '',
      text: BLOCKED_TEXT,
      spoken: '',
      frequency: this.frequency,
      blocked: { callsigns: [a.callsign, b.callsign], seconds },
    });
  }

  /**
   * The controller asked for the blocked calls again ("blocked, say again", "station calling, say again"): the
   * stations of the last blocked transmission that still wait to call again do so right after it, one after the
   * other. Returns their callsigns (empty if there is nobody to repeat).
   */
  repeatBlocked(now: number): string[] {
    const last = this.lastBlocked;
    if (!last || now - last.endsAt > BLOCKED_REPLY_S) return [];
    const waiting = last.callsigns.filter((cs) => this.queue.some((q) => q.callsign === cs && q.retry));
    waiting.forEach((cs, i) => {
      for (const q of this.queue) if (q.callsign === cs && q.retry) this.delayKeepingPlace(q, Math.max(now, this.busyUntil) + BLOCKED_REPEAT_S[Math.min(i, BLOCKED_REPEAT_S.length - 1)]);
    });
    this.lastBlocked = undefined;
    return waiting;
  }

  /**
   * A queued call is made later (`notBefore`) but keeps its place in the queue: once it may go again it goes before
   * the calls that were waiting behind it (a station whose call was blocked does not start queuing anew).
   */
  private delayKeepingPlace(q: QueuedTransmission, notBefore: number): void {
    q.headStart += notBefore - q.notBefore;
    q.notBefore = notBefore;
  }

  /** True while stations of a recent blocked transmission still wait to call again (a "say again" would reach them). */
  hasBlockedWaiting(now: number): boolean {
    const last = this.lastBlocked;
    return !!last && now - last.endsAt <= BLOCKED_REPLY_S && last.callsigns.some((cs) => this.queue.some((q) => q.callsign === cs && q.retry));
  }

  update(now: number): void {
    // A call that could not get through in time is dropped - or, while it still applies (the aircraft still waits
    // where it called from), kept: a busy frequency must not swallow a call that is made only once.
    this.queue = this.queue.filter((q) => {
      if (q.expiresAt > now) return true;
      if (!q.stillValid?.()) return false;
      q.expiresAt = now + q.ttl;
      return true;
    });
    if (this.isBusy(now) || this.isKeyed(now)) return;
    const waitingFor = this.awaitingReplyFrom(now);
    if (!waitingFor) this.reserved = undefined;
    const ready = this.queue.filter((q) => q.notBefore <= now && (!waitingFor || q.callsign === waitingFor) && (q.priority >= URGENT_PRIORITY || now >= this.callsFrom));
    if (!ready.length) return;
    ready.sort((a, b) => b.priority - a.priority || a.notBefore - a.headStart - (b.notBefore - b.headStart));
    const q = ready[0];
    // Two pilots who both waited for the frequency key at the same moment now and then: nobody understands either.
    if (q.priority < URGENT_PRIORITY && this.contention && now - this.lastBlockAt >= BLOCK_COOLDOWN_S) {
      const calls = ready.filter((r) => r.priority < URGENT_PRIORITY);
      const other = calls.find((r) => r.callsign !== q.callsign);
      const retry = other && this.contention(q.callsign, other.callsign, new Set(calls.map((r) => r.callsign)).size, now);
      if (other && retry) {
        this.block(now, q, other, retry);
        return;
      }
    }
    this.queue.splice(this.queue.indexOf(q), 1);
    if (this.reserved?.callsign === q.callsign) this.reserved = undefined;
    const text = this.pilotStyle(q.text);
    const m: RadioMessage = {
      id: this.nextId++,
      time: now,
      kind: 'pilot',
      from: q.callsign,
      callsign: q.callsign,
      text,
      spoken: this.spoken(text),
      frequency: this.frequency,
    };
    // small gap between transmissions
    this.busyUntil = now + Frequency.duration(m.spoken) + 0.6;
    // A call (not a read-back): the others wait for the controller's answer.
    if (q.priority < URGENT_PRIORITY) this.callsFrom = Math.max(this.callsFrom, this.busyUntil + CALL_GAP_AFTER_CALL_S);
    q.onTransmit?.();
    this.emit(m);
  }
}
