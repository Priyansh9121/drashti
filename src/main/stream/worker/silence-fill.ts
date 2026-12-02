import { STREAM_SOUND_QUIET_MS } from '../../../shared/stream';

/*
 * When the stream's encoder writes silence in place of sound (pipeline.ts fillSilence: "Sound keeps the clock; without
 * any for a moment, silence takes its place"). Its timer asks every 50 ms; once no sound has been taken for
 * STREAM_SOUND_QUIET_MS, the whole quiet stretch is written as silence, so the pictures go on.
 */

/** How long a quiet stretch is due as silence at a tick at `now`, the last sound having been taken at `lastAudioAt`: 0 for none. */
export class SilenceFill {
  due(now: number, lastAudioAt: number): number {
    const quiet = now - lastAudioAt;
    return quiet < STREAM_SOUND_QUIET_MS ? 0 : quiet;
  }
}
