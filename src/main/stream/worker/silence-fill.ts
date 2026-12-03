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
 */

/** pipeline.ts's silence timer asks every 50 ms: a tick more than this after the one before came after a stall. */
export const STALLED_MS = 100;

/** How long a quiet stretch is due as silence at a tick at `now`, the last sound having been taken at `lastAudioAt`: 0 for none. */
export class SilenceFill {
  private lastTickAt: number | null = null;
  private held = false;

  due(now: number, lastAudioAt: number): number {
    const stalled = this.lastTickAt !== null && now - this.lastTickAt > STALLED_MS;
    this.lastTickAt = now;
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

/*
 * Where the stream's sound has got to, in the time it was captured (design B, the lead's rulings of 3 Dec 2026, 06:48 and
 * 07:03; S5 on CI's two-core Windows, AMD EPYC 7763: pipeline-capture-stall.test.ts). Each chunk from the sound page
 * carries its capture time (AudioData.timestamp, µs: ../../../renderer/src/program/pcm-forwarder.ts). Time goes missing
 * from the sound sent when the capture drops its oldest chunks for a worker held up past 300 ms (H1), or when the sound
 * page's renders are not run (H2); the stamps show it either way. So a chunk stamped later than where the sound has got
 * to is put after that much silence, and sound for time already covered (by the quiet's silence) is cut.
 *
 * The stamps are Chromium's clock at each render's push, not a count of samples: they wander by up to a render's period,
 * and drift slowly against the sound's own clock (20-100 ppm on real hardware). So only a difference over
 * CAPTURE_TOLERANCE_MS is set right, and then right to the stamps (a cut goes on over the next chunks until it is done);
 * within it, where the sound has got to follows the stamps over CAPTURE_FOLLOW_MS, which keeps 100 ppm of drift about
 * 1 ms behind and never jumps. A stamp over a second back, or further on than the time since the last sound or silence
 * was written (plus 100 ms), is a new capture clock (a new sound page): followed at once, nothing written or cut for it.
 *
 * Its known cost (accepted for alpha.27, 07:19): stamps that bunch after a gap with no sound lost (an AudioWorklet's
 * catch-up, with captions on) are heard as the gap's silence, then a skip of the bunched part; aligned after.
 */

/** A chunk this far from where the stream's sound has got to (ms) is set right; nearer, it is followed slowly. */
export const CAPTURE_TOLERANCE_MS = 30;
/** How slowly the stamps are followed within the tolerance (ms: the time it takes to close most of a difference). */
export const CAPTURE_FOLLOW_MS = 10_000;
/** A stamp this far back (ms) is a new capture clock. */
const NEW_CLOCK_BACK_MS = 1000;
/** A stamp further on than the time since the last sound or silence, plus this (ms), is a new capture clock. */
const NEW_CLOCK_AHEAD_MS = 100;

/** What is written for one chunk: this much silence first, then the chunk from frame `from` on (none past its end). */
export interface CapturePlace {
  silence: number;
  from: number;
}

export class CaptureTime {
  /** Where the stream's sound has got to (µs of the capture's clock); null before the first stamped chunk. */
  private at: number | null = null;
  /** A cut begun and not yet at the stamps: it goes on, under the tolerance too. */
  private cutting = false;

  constructor(private readonly sampleRate: number) {}

  /** A chunk of `frames`, captured at `stamp` (µs), taken `sinceMs` after the last sound or silence was written. */
  place(stamp: number, frames: number, sinceMs: number): CapturePlace {
    const lengthUs = (frames / this.sampleRate) * 1e6;
    const at = this.at;
    const offUs = at === null ? 0 : stamp - at;
    if (at === null || offUs < -NEW_CLOCK_BACK_MS * 1000 || offUs > (sinceMs + NEW_CLOCK_AHEAD_MS) * 1000) {
      this.at = stamp + lengthUs;
      this.cutting = false;
      return { silence: 0, from: 0 };
    }
    if (offUs > CAPTURE_TOLERANCE_MS * 1000) {
      // Time missing from the sound sent: written as silence, exactly.
      this.at = stamp + lengthUs;
      this.cutting = false;
      return { silence: this.frames(offUs), from: 0 };
    }
    if (offUs < -CAPTURE_TOLERANCE_MS * 1000 || (this.cutting && offUs < 0)) {
      // Time already covered: cut, right to the stamps.
      const from = this.frames(-offUs);
      this.cutting = from >= frames;
      if (!this.cutting) this.at = stamp + lengthUs;
      return { silence: 0, from: Math.min(from, frames) };
    }
    // Within the tolerance: written whole, and where the sound has got to follows the stamps slowly.
    this.cutting = false;
    this.at = at + lengthUs + offUs * Math.min(1, lengthUs / (CAPTURE_FOLLOW_MS * 1000));
    return { silence: 0, from: 0 };
  }

  /** Silence written for a quiet stretch (frames): the stream's sound has got that much further. */
  silence(frames: number): void {
    if (this.at !== null) this.at += (frames / this.sampleRate) * 1e6;
  }

  /** Sound with no stamps, or no encoder to take it: the next stamped chunk starts afresh. */
  reset(): void {
    this.at = null;
    this.cutting = false;
  }

  private frames(us: number): number {
    return Math.round((us * this.sampleRate) / 1e6);
  }
}
