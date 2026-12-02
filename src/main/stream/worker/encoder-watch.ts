/*
 * The encoder watchdog (alpha.27 encwatch). RED: the plainest rule only (nothing from the encoder for STUCK_MS since it
 * started or gave its last cluster: start it again), with none of the lead's conditions yet.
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
  private since: number | null = null;

  constructor(private readonly o: EncoderWatchOptions) {}

  started(): void {
    this.since = this.o.now();
  }

  cluster(): void {
    this.since = this.o.now();
  }

  progress(_frame: number | null): void {
    // RED: its frame count is not read yet.
  }

  fed(): void {
    // RED: whether it is given pictures is not read yet.
  }

  resumed(): void {
    // RED: a wake is not read yet.
  }

  // RED: whether an encoder is wanted is not read yet.
  tick(_wanted: boolean): boolean {
    const now = this.o.now();
    if (this.since === null) return false;
    const quiet = now - this.since;
    if (quiet < STUCK_MS) return false;
    this.since = now;
    this.o.say(
      `The encoder gave nothing for ${String(Math.floor(quiet / 1000))} s while it was given pictures: starting it again`,
    );
    return true;
  }
}
