import { afterEach, describe, expect, it } from 'vitest';
import {
  type FrameSample,
  setSlowVideoTeller,
  SLOW_SETTLE_MS,
  SLOW_SHOWN_BELOW,
  SLOW_WINDOW_MS,
  SLOW_WINDOWS,
  SlowVideoJudge,
  slowVideoTeller,
  windowShown,
} from './slow-video';

/*
 * s60-video4k3: a large background losing frames on this computer. The fixtures are numbers, not files: each copy of
 * CI run 46837598112 (video4k-playback.spec.ts, 8 s per copy) as a stream of presented frames with its frame rate, the
 * share of its frames presented and its media time against the wall's.
 */

/** A copy as the probe measured it: its clip's frame rate, the share presented, and media seconds per wall second. */
interface Copy {
  name: string;
  fps: number;
  shown: number;
  mediaRate: number;
}

/**
 * The samples a copy gives over `seconds`: one at each presented frame, its media time moving at `mediaRate` (looping
 * every `loopS` media seconds when given) and every media frame decoded.
 */
function play(
  copy: Copy,
  seconds: number,
  o: { from?: number; loopS?: number; rate?: number } = {},
): FrameSample[] {
  const samples: FrameSample[] = [];
  const step = 1000 / (copy.fps * copy.shown * copy.mediaRate);
  const from = o.from ?? 0;
  for (let i = 0; i * step <= seconds * 1000; i++) {
    const at = from + i * step;
    const media = ((at - from) / 1000) * copy.mediaRate;
    samples.push({
      at,
      mediaTime: o.loopS ? media % o.loopS : media,
      presented: i,
      decoded: Math.floor(media * copy.fps),
      rate: o.rate ?? 1,
    });
  }
  return samples;
}

/** Parts played one after another: each part's clock, media time and counts carry on from the part before. */
function chain(parts: FrameSample[][]): FrameSample[] {
  const out: FrameSample[] = [];
  for (const part of parts) {
    const end = out.at(-1);
    const step = 1000 / 60;
    for (const s of part)
      out.push({
        at: s.at + (end ? end.at + step : 0),
        mediaTime: s.mediaTime + (end ? end.mediaTime : 0),
        presented: s.presented + (end ? end.presented + 1 : 0),
        decoded: s.decoded + (end ? end.decoded : 0),
        rate: s.rate,
      });
  }
  return out;
}

/** What a fresh judge says over the samples: the first verdict and when, or null. */
function judge(samples: FrameSample[]): { at: number; shown: number; fps: number } | null {
  const j = new SlowVideoJudge();
  for (const s of samples) {
    const said = j.sample(s);
    if (said) return { at: s.at, ...said };
  }
  return null;
}

/** Shares presented by mediaRate: presented % / 100 over (wall × fps × mediaRate)'s frames, as the probe counted. */
const copy = (name: string, fps: number, presentedPct: number, mediaRate: number): Copy => ({
  name,
  fps,
  shown: presentedPct / 100 / mediaRate,
  mediaRate,
});

// Every 2160p copy in run 46837598112 that could not keep up (two VP9 2160p60 copies at once).
const LOSING: Copy[] = [
  copy('win screen+live vp9-2160p60 screen (probe)', 60, 67.6, 0.88),
  copy('win screen+live vp9-2160p60 live (probe)', 60, 59.7, 0.828),
  copy('win screen+live vp9-2160p60 screen (case)', 60, 57.2, 0.661),
  copy('mac screen+live vp9-2160p60 screen (probe)', 60, 56, 0.704),
  copy('mac screen+live vp9-2160p60 live (probe)', 60, 50.2, 0.736),
  copy('mac screen+live vp9-2160p60 live (case)', 60, 34.5, 0.372),
];
// The 2160p copies that kept up, the lowest of them first (the Mac VM's, a 3-core runner, two H.264 copies).
const KEEPING_UP: Copy[] = [
  copy('mac screen+live h264-2160p30 screen (probe)', 30, 81.5, 0.828),
  copy('mac live-only h264-2160p30 live (probe)', 30, 89.7, 0.897),
  copy('mac screen+live hevc-2160p30 screen (probe)', 30, 91.2, 0.912),
  copy('win screen+live h264-2160p30 screen (probe)', 30, 98.7, 0.987),
  copy('win live-only vp9-2160p60 live (probe)', 60, 98.5, 1),
  copy('win screen+live av1-2160p30 screen (probe)', 30, 100.2, 1.002),
];

describe('the share of a window’s frames presented', () => {
  it('is its presented frames over its wall time at its frame rate (decoded frames over media time played)', () => {
    const first = { at: 0, mediaTime: 0, presented: 0, decoded: 0, rate: 1 };
    // Windows' VP9 2160p60 screen copy beside LIVE's: 8.003 s, 420 decoded over 7.04 s played, 325 presented.
    const last = { at: 8003, mediaTime: 7.04, presented: 325, decoded: 420, rate: 1 };
    const said = windowShown(first, last, 7.04);
    expect(said?.fps).toBeCloseTo(59.7, 1);
    expect(said?.shown).toBeCloseTo(0.68, 2);
  });
  it('counts the playback rate the sync set: frames at 1.05 times are all shown', () => {
    const first = { at: 0, mediaTime: 0, presented: 0, decoded: 0, rate: 1.05 };
    const last = { at: 8000, mediaTime: 8.4, presented: 252, decoded: 252, rate: 1.05 };
    expect(windowShown(first, last, 8.4)?.shown).toBeCloseTo(1, 5);
  });
  it('says nothing of a still, a stall, or a window with no time', () => {
    const first = { at: 0, mediaTime: 0, presented: 0, decoded: 0, rate: 1 };
    expect(
      windowShown(first, { ...first, at: 8000, mediaTime: 8, presented: 8, decoded: 8 }, 8),
      '1 a second',
    ).toBe(null);
    expect(
      windowShown(first, { ...first, at: 8000, mediaTime: 1, presented: 30, decoded: 30 }, 1),
      'all stall',
    ).toBe(null);
    expect(windowShown(first, first, 0)).toBe(null);
  });
});

describe('a large background judged losing frames', () => {
  it.each(LOSING)('is said for $name, after its settling and two windows', (c) => {
    const said = judge(play(c, 60));
    expect(said).not.toBe(null);
    expect(said?.shown).toBeLessThan(SLOW_SHOWN_BELOW);
    expect(said?.shown).toBeCloseTo(c.shown * c.mediaRate, 1);
    expect(said?.fps).toBeCloseTo(c.fps, 0);
    // Not before its settling and SLOW_WINDOWS windows of play, and soon after (a frame or two late at most).
    expect(said?.at).toBeGreaterThanOrEqual(SLOW_SETTLE_MS + SLOW_WINDOWS * SLOW_WINDOW_MS);
    expect(said?.at).toBeLessThan(SLOW_SETTLE_MS + SLOW_WINDOWS * SLOW_WINDOW_MS + 200);
  });
  it.each(KEEPING_UP)('is never said for $name, in a minute of play', (c) => {
    expect(judge(play(c, 60))).toBe(null);
  });
  it('is said through a loop’s turn, and not said of one that keeps up through it', () => {
    const losing = LOSING[0];
    const keeping = KEEPING_UP[0];
    if (!losing || !keeping) throw new Error('fixtures');
    expect(judge(play(losing, 60, { loopS: 5 }))).not.toBe(null);
    expect(judge(play(keeping, 60, { loopS: 5 }))).toBe(null);
  });
  it('is not said of one window losing frames between windows that keep up', () => {
    const losing = LOSING[0];
    const keeping = KEEPING_UP[3];
    if (!losing || !keeping) throw new Error('fixtures');
    // Settling and one good window, one bad window, then good windows: never two bad in a row.
    const samples = chain([play(keeping, 12), play(losing, 8), play(keeping, 40)]);
    expect(judge(samples)).toBe(null);
    // The same with two bad windows in a row is said.
    expect(judge(chain([play(keeping, 12), play(losing, 17), play(keeping, 40)]))).not.toBe(null);
  });
  it('begins again after a seek: its settling and two windows, from the seek', () => {
    const losing = LOSING[1];
    if (!losing) throw new Error('fixtures');
    const j = new SlowVideoJudge();
    const before = play(losing, 18);
    for (const s of before) expect(j.sample(s)).toBe(null);
    j.restart();
    const from = (before.at(-1)?.at ?? 0) + 10;
    let saidAt: number | null = null;
    for (const s of play(losing, 40, { from })) {
      if (j.sample(s) && saidAt === null) saidAt = s.at;
    }
    expect(saidAt).not.toBe(null);
    expect((saidAt ?? 0) - from).toBeGreaterThanOrEqual(SLOW_SETTLE_MS + SLOW_WINDOWS * SLOW_WINDOW_MS);
  });
  it('is said once only, even after a restart', () => {
    const losing = LOSING[2];
    if (!losing) throw new Error('fixtures');
    const j = new SlowVideoJudge();
    let times = 0;
    for (const s of play(losing, 60)) if (j.sample(s)) times++;
    j.restart();
    for (const s of play(losing, 60, { from: 70_000 })) if (j.sample(s)) times++;
    expect(times).toBe(1);
  });
});

describe('who is told', () => {
  afterEach(() => {
    setSlowVideoTeller(null);
  });
  it('is no one until the operator window says, and no one after it stops', () => {
    expect(slowVideoTeller()).toBe(null);
    const tell = () => undefined;
    setSlowVideoTeller(tell);
    expect(slowVideoTeller()).toBe(tell);
    setSlowVideoTeller(null);
    expect(slowVideoTeller()).toBe(null);
  });
});
