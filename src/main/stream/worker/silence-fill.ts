import { STREAM_SOUND_QUIET_MS } from '../../../shared/stream';

/*
 * When the stream's encoder writes silence in place of sound (pipeline.ts fillSilence: "Sound keeps the clock; without
 * any for a moment, silence takes its place"). Its timer asks every 50 ms; once no sound has been taken for
 * STREAM_SOUND_QUIET_MS, the whole quiet stretch is written as silence, so the pictures go on.
 *
 * Only for time the encoder itself was running (S5's retry, run 46839043276): when its own process has not been run for
 * a while, the sound sent meanwhile is waiting in its port, and Node runs the late tick before those messages. Written
 * as silence then, that sound comes after it: the stream's sound and pictures ran 453-462 ms late from then on. So a
 * tick that comes over STALLED_MS after the one before writes nothing and the waiting sound is taken first; a silence
 * that is real is written at the next tick. Once in a row: a tick that is late every time still writes silence.
 *
 * Nor for time that never passed here (alpha.31): the computer's clock set on by an hour wrote an hour of silence into
 * the encoder at once, as its sleep did, and set back by one it wrote none for the hour, so the stream stood still. The
 * ticks are counted by a clock nobody can set (pipeline.ts, monotonic); the computer's sleep may still be in it.
 */

/** pipeline.ts's silence timer asks every 50 ms: a tick more than this after the one before came after a stall. */
export const STALLED_MS = 100;
/** A tick this long after the one before, or before it: the computer slept. */
export const NOT_HERE_MS = 10_000;

/**
 * How long a quiet stretch is due as silence at a tick at `now`, the last sound having been taken at `lastAudioAt`: 0
 * for none, null when the time from it says nothing (NOT_HERE_MS): the quiet is counted again from this tick.
 */
export class SilenceFill {
  private lastTickAt: number | null = null;
  private held = false;

  due(now: number, lastAudioAt: number): number | null {
    const passed = this.lastTickAt === null ? 0 : now - this.lastTickAt;
    this.lastTickAt = now;
    if (passed < 0 || passed > NOT_HERE_MS) return null;
    const stalled = passed > STALLED_MS;
    const quiet = now - lastAudioAt;
    if (quiet < STREAM_SOUND_QUIET_MS) {
      this.held = false;
      return 0;
    }
    if (stalled && !this.held) {
      this.held = true;
      return 0;
    }
    this.held = false;
    return quiet;
  }
}
