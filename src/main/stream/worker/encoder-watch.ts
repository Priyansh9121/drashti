/*
 * The encoder watchdog (alpha.27 encwatch, after the 1 Dec stall: n-streamdiag §7, §9). An encoder FFmpeg that is
 * still running but gives nothing (no cluster, and its frame count no longer rising) while the worker goes on giving
 * it pictures is started again, the way a change of size starts it: a place on air says so until its new try is on
 * air (S02 B2), and a place not on air keeps its clock (P8). The Stall watch's line (5 s) is in the log first.
 * - Timed by a monotonic clock (monotonic below: performance.now, as the power log's), never the wall clock.
 * - Armed only after this encoder's first cluster: an encoder that never gives a picture is S02's bound's (W1).
 * - Only while it is given pictures the whole time. The worker gives the encoder a picture for each 1/30 s of sound,
 *   and silence when the page is quiet, so its pictures stop only when the worker itself is held up (asleep, paused,
 *   given no CPU): a gap of FEED_GAP_MS starts the wait afresh. A picture held back because the encoder's input is
 *   full still counts as given, for an encoder that hangs stops reading.
 * - The wait starts afresh at every encoder start (and is unarmed until its first cluster), when the computer wakes
 *   ('resume', told by the main process), and while neither the stream nor the recording is on (quietIfIdle) or the
 *   worker is stopping, when it never acts.
 * - Capped: at most CAP_RESTARTS restarts in any CAP_MS. Past that it says so once and leaves the encoder as it is;
 *   S02's bound and the encoder's own restart when it ends are as they were.
 * Its two lines are fixed words and numbers.
 */

/** Nothing from the encoder this long, while it is given pictures: it is stuck. */
export const STUCK_MS = 15_000;
/** No picture given to the encoder this long: the worker was held up, and the wait starts afresh. */
export const FEED_GAP_MS = 2000;
/** At most this many restarts… */
export const CAP_RESTARTS = 2;
/** …in any this long. */
export const CAP_MS = 2 * 60_000;

/** The worker's clock: performance.now called on its own object (taken from it, it throws: ERR_INVALID_THIS). */
export const monotonic = (): number => performance.now();

export interface EncoderWatchOptions {
  /** A monotonic clock in ms. */
  now: () => number;
  say: (line: string) => void;
}

export class EncoderWatch {
  /** Since when the encoder has given nothing while given pictures; null: unarmed (no cluster from it yet). */
  private since: number | null = null;
  /** The encoder's frame count, from its progress. */
  private frame: number | null = null;
  /** When the worker last gave the encoder pictures (null: not yet). */
  private fedAt: number | null = null;
  /** When it started the encoder again, within the last CAP_MS. */
  private readonly restarts: number[] = [];
  private capSaid = false;

  constructor(private readonly o: EncoderWatchOptions) {}

  /** An encoder started (the first, or again): unarmed until its first cluster. */
  started(): void {
    this.since = null;
    this.frame = null;
  }

  /** A cluster from the current encoder: armed, and the wait starts now. */
  cluster(): void {
    this.since = this.o.now();
  }

  /** The current encoder's progress: its frame count rising is something given too. */
  progress(frame: number | null): void {
    if (frame === null) return;
    if (this.frame !== null && frame > this.frame) this.afresh(this.o.now());
    if (this.frame === null || frame > this.frame) this.frame = frame;
  }

  /** The worker gave the encoder pictures (or held them back only because its input was full). */
  fed(): void {
    const now = this.o.now();
    if (this.fedAt !== null && now - this.fedAt >= FEED_GAP_MS) this.afresh(now);
    this.fedAt = now;
  }

  /** The computer woke from sleep. */
  resumed(): void {
    this.afresh(this.o.now());
  }

  /**
   * Every second. `wanted`: an encoder runs, for the stream or the recording, and the worker is not stopping. True:
   * start it again now.
   */
  tick(wanted: boolean): boolean {
    const now = this.o.now();
    if (this.since === null) return false;
    if (!wanted || this.fedAt === null || now - this.fedAt >= FEED_GAP_MS) {
      this.since = now;
      return false;
    }
    const quiet = now - this.since;
    if (quiet < STUCK_MS) return false;
    const gave = `The encoder gave nothing for ${String(Math.floor(quiet / 1000))} s while it was given pictures`;
    while ((this.restarts[0] ?? now) < now - CAP_MS) this.restarts.shift();
    if (this.restarts.length >= CAP_RESTARTS) {
      if (!this.capSaid)
        this.o.say(
          `${gave}, but it was started again ${String(CAP_RESTARTS)} times in the last ${String(CAP_MS / 60_000)} minutes: it is left as it is`,
        );
      this.capSaid = true;
      return false;
    }
    this.restarts.push(now);
    this.capSaid = false;
    this.o.say(`${gave}: starting it again`);
    return true;
  }

  /** The wait starts afresh now (when armed). */
  private afresh(now: number): void {
    if (this.since !== null) this.since = now;
  }
}
