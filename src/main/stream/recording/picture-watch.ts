/*
 * The stream's picture (Session 18): live or recording, the encoder chosen, but no picture from the stream's page
 * (its port went astray, or its capture failed). The page is given a new port, waiting longer each time (5 s, then
 * 10 s, 20 s, to a minute), so a capture that keeps failing is not flooded; a picture resets the wait.
 *
 * The wait counts from the later of the port and the worker's encoder being chosen (Session 55, alpha.14's gate):
 * until the encoder is chosen, no picture can be taken, however soon the page sends one. On CI's Mac the worker took
 * 15 s to choose (VideoToolbox's test encode hung until its 15 s limit, then x264), and those 15 s were counted as no
 * picture, although the page had sent its first frame at once.
 */

import type { WorkerStatus } from '../worker/protocol';

/** No picture from the stream's page for this long, while wanted: it is given its port again. */
export const NO_PICTURE_MS = 5000;
/** The longest wait between two new ports. */
const LONGEST_WAIT_MS = 60_000;

export class PictureWatch {
  private pairedAt = 0;
  /** When this worker's first status with its encoder chosen came (null: not yet). */
  private chosenAt: number | null = null;
  private tries = 0;
  /** The worker's encoder stopped and its words stand ("Trying to start it again"; x71's take). */
  private restarting = false;

  constructor(private readonly firstWaitMs = NO_PICTURE_MS) {}

  /** A new worker started (it chooses its encoder afresh). */
  newWorker(): void {
    this.chosenAt = null;
    this.restarting = false;
  }

  /**
   * The worker's encoder stopped and another starts (its words in the worker's error, an encoder chosen): true once,
   * as those words come, for the page to be given its port again at once. A page given a new port sends its newest
   * picture straight away (program/capture.ts), the fresh picture the next encoder's words wait for: a still slide sends
   * no other. It also brings back a capture or port that went with the encoder. Once until the words go, so an encoder
   * that keeps failing to start does not have the page given a port each time.
   */
  encoderRestarting(status: Pick<WorkerStatus, 'encoder' | 'encoding' | 'error'>): boolean {
    const now = status.encoder !== null && status.error !== null;
    const began = now && !this.restarting;
    this.restarting = now;
    return began;
  }

  /** The stream's page was given a new port to the encoder, now. */
  paired(now: number): void {
    this.pairedAt = now;
  }

  /**
   * A status from the worker: `wanted` while live or recording is wanted and the stream's page is ready. Answers the
   * wait that ran out when the page should be given a new port now, else null.
   */
  heard(p: {
    wanted: boolean;
    encoderChosen: boolean;
    encoding: boolean;
    failed: boolean;
    now: number;
  }): number | null {
    if (p.encoderChosen) this.chosenAt ??= p.now;
    if (p.encoding || !p.wanted || !p.encoderChosen || p.failed) {
      if (p.encoding) this.tries = 0;
      return null;
    }
    const wait = Math.min(LONGEST_WAIT_MS, this.firstWaitMs * 2 ** this.tries);
    if (p.now - Math.max(this.pairedAt, this.chosenAt ?? p.now) < wait) return null;
    this.tries++;
    return wait;
  }
}

/**
 * What the watch hears from a worker's status: `wanted` (live or recording wanted, the stream's page ready) and `now`
 * are Main's own. Only a lasting fault holds the watch: no encoder works on this computer. An encoder starting again
 * (x71: its words are in the error until a fresh picture is encoded) is none: the page may need its port again with it.
 */
export function heardFrom(
  status: Pick<WorkerStatus, 'encoder' | 'encoding' | 'error'>,
  wanted: boolean,
  now: number,
): Parameters<PictureWatch['heard']>[0] {
  return {
    wanted,
    encoderChosen: status.encoder !== null,
    encoding: status.encoding,
    failed: status.encoder === null && status.error !== null,
    now,
  };
}
