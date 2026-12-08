/*
 * Where the stream's sound has got to in the capture's own time (P1, alpha.27 rc3, full native run 48108904638).
 *
 * The stream's time is its sound: one picture for every 1/fps s of sound written (pipeline.ts writeAudio). The sound
 * page's capture hands its 10 ms frames to a worker through a queue of 300 ms (encoder-audio.ts PCM_QUEUE_CHUNKS);
 * when that worker is not run for long enough, the queue drops its oldest frames. The encoder writes silence by itself
 * only once it has had no sound for 300 ms (./silence-fill.ts), and a worker held while already behind fills its queue
 * before that: on CI's two-processor Windows the worker was held 273 ms with ~120 ms already waiting, six frames were
 * dropped, and nothing took their place, so every sound after them came 61 ms early in the stream. With the encoder's
 * own process held too, its silence waits (STALLED_MS) and 230 + 90 ms went the same way (rc3 Windows black part 3).
 *
 * Each frame comes with the time the capture took it (AudioData.timestamp, µs on the capture's clock). A frame that
 * comes LOST_SOUND_MIN_MS or more after where the sound has got to means sound the capture lost: as much silence takes
 * its place, so the stream keeps the capture's time. Where the sound has got to counts the encoder's own silence as
 * well, so a stall it filled is never filled twice: the frames that waited come after that silence, as they always
 * have (the stream then runs up to 300 ms longer). It moves on by each frame's own length from wherever is later, the
 * frame's time or where it had got to, so frames that come in bursts with one time, or a little after their place
 * (CI's frames come up to ~10 ms after it, at most 21 ms), are never taken for sound lost.
 */

/** A frame this far (ms) or more after where the sound has got to: the capture lost sound before it. */
export const LOST_SOUND_MIN_MS = 30;
/** Beyond this (ms), either way, a new timeline (another capture's clock), not sound lost: nothing is filled. */
export const LOST_SOUND_MOST_MS = 2000;

export class SoundTimeline {
  /** The capture's time (µs) the stream's sound has got to, silence written included; null before its first frame. */
  private reached: number | null = null;

  constructor(private readonly sampleRate: number) {}

  /**
   * The silence (frames) due before a frame of `frames` the capture took at `timestampUs` (none without a time), and
   * that frame counted as written.
   */
  before(timestampUs: number | undefined, frames: number): number {
    if (timestampUs === undefined || !Number.isFinite(timestampUs)) return 0;
    const reached = this.reached;
    let silence = 0;
    let from = reached ?? timestampUs;
    if (reached !== null) {
      const lostUs = timestampUs - reached;
      if (lostUs >= LOST_SOUND_MIN_MS * 1000 && lostUs <= LOST_SOUND_MOST_MS * 1000)
        silence = Math.round((lostUs / 1e6) * this.sampleRate);
      // Further back than a late frame could be: a new clock, so its time is where the sound has got to from now on
      // (kept ahead, every drop after it would go unseen until the next encoder; review9).
      if (lostUs < -LOST_SOUND_MOST_MS * 1000) from = timestampUs;
    }
    this.reached = Math.max(from, timestampUs) + (frames / this.sampleRate) * 1e6;
    return silence;
  }

  /** Silence the encoder wrote by itself (`frames` of it): it stands for the capture's time that follows. */
  filled(frames: number): void {
    if (this.reached !== null) this.reached += (frames / this.sampleRate) * 1e6;
  }

  /** A new encoder: its stream starts its own time. */
  reset(): void {
    this.reached = null;
  }
}
