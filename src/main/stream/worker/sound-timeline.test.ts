import { describe, expect, it } from 'vitest';
import { LOST_SOUND_MIN_MS, LOST_SOUND_MOST_MS, SoundTimeline } from './sound-timeline';

const RATE = 48_000;
/** One 10 ms frame of the capture. */
const FRAME = 480;

/**
 * The capture's own frame times (ms from the first, each frame 480 samples) as CI's S5 case kept them (its
 * s5-capture-queue.json rows), rc3 full native run 48108904638.
 *
 * Windows part 3, attempt 1, 14.40-15.30 s after the stream started: the worker held from 14847 to 15120 ms, and the
 * frame after 351.1 is at 422.4, six frames (61.3 ms) dropped. The recording heard the sound 87-92 ms early from that
 * moment on (its limit 50).
 */
const WINDOWS_ATTEMPT_1 = [
  0.0, 12.1, 21.7, 30.3, 39.6, 51.8, 61.1, 71.5, 80.7, 92.6, 101.2, 110.5, 120.7, 133.8, 143.0, 152.3, 160.7,
  173.7, 182.0, 191.3, 200.6, 213.6, 222.0, 232.4, 241.6, 253.7, 263.0, 272.3, 280.9, 293.6, 302.2, 311.5,
  320.2, 333.2, 341.6, 351.1, 422.4, 431.9, 443.3, 462.5, 471.9, 481.2, 483.3, 502.6, 511.9, 521.2, 523.3,
  543.5, 551.9, 562.2, 564.3, 582.6, 591.9, 601.2, 603.3, 622.1, 632.5, 641.8, 643.8, 662.6, 672.7, 681.8,
  683.9, 693.3, 712.6, 721.9, 724.0, 733.4, 752.1, 762.1, 764.1, 773.4, 792.9, 801.5, 803.4, 814.4, 833.1,
  841.5,
];
/**
 * Windows black part 3, attempt 1, 73.90-74.75 s: the worker held 545 ms and then 103 ms, with the encoder's own
 * process held as well (its silence waited); 230 then 90 ms dropped. The recording heard the sound 345 ms early.
 */
const BLACK_ATTEMPT_1 = [
  0.0, 2.0, 11.5, 21.8, 40.7, 42.7, 52.1, 61.4, 80.7, 82.7, 92.1, 102.5, 342.4, 442.9, 453.1, 462.5, 471.8,
  484.9, 492.7, 503.0, 512.3, 524.5, 532.7, 543.0, 551.9, 563.9, 573.3, 583.6, 593.0, 603.9, 614.3, 622.6,
  632.0, 645.0, 653.2, 663.7, 672.0, 685.0, 693.3, 703.6, 712.9, 724.3, 733.1, 743.2, 752.6, 764.0, 773.3,
  782.6, 792.4, 804.4, 812.8, 822.4, 832.8, 843.8,
];

/** The silence (ms) due before each frame of `times` (ms), none filled by the encoder itself. */
function silences(times: number[]): number[] {
  const timeline = new SoundTimeline(RATE);
  return times.map((t) => (timeline.before(t * 1000, FRAME) / RATE) * 1000);
}

/** Where silence is due: [index of the frame it goes before, ms]. */
const filled = (times: number[]) =>
  silences(times).flatMap((ms, i) => (ms > 0 ? [[i, Math.round(ms * 10) / 10] as const] : []));

describe('where the stream’s sound has got to in the capture’s own time (P1)', () => {
  it('CI’s Windows frames: silence only for the six dropped, before the frame after them', () => {
    const at = filled(WINDOWS_ATTEMPT_1);
    expect(at.map(([i]) => i)).toEqual([WINDOWS_ATTEMPT_1.indexOf(422.4)]);
    // 61.3 ms were lost; the times before came up to ~10 ms after their place, so a little less is filled.
    expect(at[0]?.[1]).toBeGreaterThanOrEqual(50);
    expect(at[0]?.[1]).toBeLessThanOrEqual(61.3);
  });

  it('CI’s Windows black frames: silence for the 230 and the 90 ms dropped, nowhere else', () => {
    const at = filled(BLACK_ATTEMPT_1);
    expect(at.map(([i]) => i)).toEqual([BLACK_ATTEMPT_1.indexOf(342.4), BLACK_ATTEMPT_1.indexOf(442.9)]);
    const total = at.reduce((sum, [, ms]) => sum + ms, 0);
    expect(total).toBeGreaterThanOrEqual(310);
    expect(total).toBeLessThanOrEqual(320.4);
  });

  it('none for frames in step, a little after their place, or in bursts with one time', () => {
    const inStep = Array.from({ length: 500 }, (_, i) => i * 10);
    expect(filled(inStep)).toEqual([]);
    // Up to 21 ms after their place (the most CI's frames were, with none dropped), never before it.
    const late = inStep.map((t, i) => t + ([0, 21, 3, 9.5, 0, 18, 2][i % 7] ?? 0));
    expect(filled(late)).toEqual([]);
    // Eight frames with the first one's time, then the next eight with theirs.
    expect(filled(inStep.map((t) => Math.floor(t / 80) * 80))).toEqual([]);
  });

  it('none for a quiet stretch the encoder filled itself: its silence stands for the capture’s time that follows', () => {
    const timeline = new SoundTimeline(RATE);
    for (let t = 0; t < 1000; t += 10) timeline.before(t * 1000, FRAME);
    // The worker held 800 ms: the encoder writes 600 ms of silence meanwhile.
    timeline.filled(0.6 * RATE);
    // Then the frame it had read and the queue's newest 300 ms: they come after that silence, as always.
    expect(timeline.before(1000 * 1000, FRAME)).toBe(0);
    for (let t = 1500; t < 2500; t += 10) expect(timeline.before(t * 1000, FRAME)).toBe(0);
  });

  it('the rest of a stretch the encoder filled only in part', () => {
    const timeline = new SoundTimeline(RATE);
    for (let t = 0; t < 1000; t += 10) timeline.before(t * 1000, FRAME);
    timeline.filled(0.3 * RATE);
    // 500 ms of the capture's time gone, 300 of it filled: 200 ms more.
    expect(timeline.before(1500 * 1000, FRAME)).toBe(0.2 * RATE);
  });

  it(`from ${String(LOST_SOUND_MIN_MS)} ms lost; a jump over ${String(LOST_SOUND_MOST_MS)} ms or back is a new clock, not sound lost`, () => {
    const after = (gapMs: number) => {
      const timeline = new SoundTimeline(RATE);
      timeline.before(0, FRAME);
      return (timeline.before((10 + gapMs) * 1000, FRAME) / RATE) * 1000;
    };
    expect(after(LOST_SOUND_MIN_MS - 1)).toBe(0);
    expect(after(LOST_SOUND_MIN_MS)).toBe(LOST_SOUND_MIN_MS);
    expect(after(LOST_SOUND_MOST_MS)).toBe(LOST_SOUND_MOST_MS);
    expect(after(LOST_SOUND_MOST_MS + 1)).toBe(0);
    expect(after(-5000)).toBe(0);
  });

  it(`after a jump either way over ${String(LOST_SOUND_MOST_MS)} ms, the new clock’s lost sound is filled as before`, () => {
    const lostOn = (startMs: number) => {
      const timeline = new SoundTimeline(RATE);
      timeline.before(9000 * 1000, FRAME);
      timeline.before(9010 * 1000, FRAME);
      const first = timeline.before(startMs * 1000, FRAME);
      const inStep = timeline.before((startMs + 10) * 1000, FRAME);
      // Six frames (60 ms) dropped on the new clock.
      const dropped = (timeline.before((startMs + 80) * 1000, FRAME) / RATE) * 1000;
      return { first, inStep, dropped };
    };
    expect(lostOn(1000), 'back 8 s: a new clock').toEqual({ first: 0, inStep: 0, dropped: 60 });
    expect(lostOn(9020 - LOST_SOUND_MOST_MS - 1), 'back just over the most').toEqual({
      first: 0,
      inStep: 0,
      dropped: 60,
    });
    expect(lostOn(20_000), 'forward 11 s: a new clock').toEqual({ first: 0, inStep: 0, dropped: 60 });
  });

  it(`a frame up to ${String(LOST_SOUND_MOST_MS)} ms behind is late on the same clock, never a new one`, () => {
    const timeline = new SoundTimeline(RATE);
    timeline.before(9000 * 1000, FRAME);
    timeline.before(9010 * 1000, FRAME);
    // Where the sound has got to: 9020 ms. A frame stamped the most behind it changes nothing...
    expect(timeline.before((9020 - LOST_SOUND_MOST_MS) * 1000, FRAME)).toBe(0);
    // ...so its 10 ms moved the sound on, and the next frame in the old clock's place is in step.
    expect(timeline.before(9030 * 1000, FRAME)).toBe(0);
    expect((timeline.before(9100 * 1000, FRAME) / RATE) * 1000).toBe(60);
  });

  it('a frame without its time changes nothing; a new encoder starts its own time', () => {
    const timeline = new SoundTimeline(RATE);
    timeline.before(0, FRAME);
    expect(timeline.before(undefined, FRAME)).toBe(0);
    expect(timeline.before(10_000, FRAME)).toBe(0);
    timeline.reset();
    expect(timeline.before(900_000, FRAME), 'the first frame of a new encoder').toBe(0);
    expect(timeline.before(910_000, FRAME)).toBe(0);
  });
});
