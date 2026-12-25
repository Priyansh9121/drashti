import { describe, expect, it } from 'vitest';
import {
  lowerThirdTakeoverFrame,
  lowerThirdTakeoverLength,
} from '../../../../src/shared/lower-thirds/lifecycle/lower-third-live';
import {
  HIDE_FADE_MS,
  isStall,
  drawnPastEnd,
  LATE_MS,
  meetsWholeAtStart,
  stallNote,
  stallsOver,
  stepsOver,
  wholeAtStart,
  WORDS_STEP,
  wordsGoing,
  wordsStepLimit,
  wordsSteps,
} from './lt-takeover-steps';

const FRAME_MS = 17;

describe('a hide part-way into a handover: how far the words may move a step', () => {
  it('a step drawn on time moves them at most 0.3, up to two frames long', () => {
    expect(isStall(FRAME_MS, FRAME_MS)).toBe(false);
    expect(isStall(2 * FRAME_MS, FRAME_MS)).toBe(false);
    expect(wordsStepLimit(FRAME_MS, FRAME_MS)).toBe(WORDS_STEP);
    expect(wordsStepLimit(2 * FRAME_MS, FRAME_MS)).toBe(WORDS_STEP);
  });

  it('a snap from 0.4 to 1.0 across a 40 ms stall is a jump', () => {
    expect(isStall(40, FRAME_MS)).toBe(true);
    expect(1.0 - 0.4).toBeGreaterThan(wordsStepLimit(40, FRAME_MS));
  });

  it('the fade’s own move across a stall is not', () => {
    for (const ms of [35, 40, 60, 100])
      expect(ms / HIDE_FADE_MS, `${String(ms)} ms`).toBeLessThan(wordsStepLimit(ms, FRAME_MS));
  });
});

describe('the one taken over: when its words go, on the handover’s own clock', () => {
  it('Calm (250 ms) from the start, over all of it; Bold (600 ms) whole to 45% of it, gone at its end', () => {
    for (const movement of ['bold', 'calm'] as const) {
      const ms = lowerThirdTakeoverLength({ tier: 'max', movement });
      const going = wordsGoing(ms);
      const words = (t: number) => lowerThirdTakeoverFrame(t, { tier: 'max', movement }).from.words;
      expect(words(going.from), movement).toBe(1);
      expect(words(going.from + 1), movement).toBeLessThan(1);
      expect(words(going.from + going.ms), movement).toBe(0);
    }
  });
});

describe('a stall over the going (takeover-screen :327, reh1 mac-R12 replayed)', () => {
  // Bold, slide-left-quick over lt28-golden-streak: the hall drew the handover from 41 ms on, a frame each 16.7 ms to
  // 208 ms with A whole and B's words not yet come, then one frame 397 ms long (no script), then B alone and whole.
  const SHOWN = 1_000_000;
  const frame = (ms: number, a: number) => ({ t: ms, now: SHOWN + ms, a, b: 1 - a });
  const drawn = Array.from({ length: 11 }, (_, i) => frame(41 + i * 16.7, 1));
  const going = wordsGoing(600);
  const from = SHOWN + going.from;
  const stepsOf = (frames: ReturnType<typeof frame>[], one: 'a' | 'b') =>
    wordsSteps(frames.map((f) => ({ t: f.t, now: f.now, words: f[one] })));

  it('as recorded: one value each on the frames with both (red as "> 2 values"); each step by its time passes', () => {
    const recorded = [...drawn, frame(41 + 10 * 16.7 + 397, 0)];
    expect(new Set(drawn.map((f) => f.a)).size).toBe(1);
    expect(new Set(drawn.map((f) => f.b)).size).toBe(1);
    for (const one of ['a', 'b'] as const) {
      const steps = stepsOf(recorded, one);
      expect(stallsOver(steps, from, from + going.ms, FRAME_MS), one).toHaveLength(1);
      expect(stepsOver(steps, FRAME_MS, going.ms), one).toEqual([]);
    }
  });

  it('a stall over the going, then the words snapped on time: caught by the snap’s step', () => {
    const snapped = [...drawn, frame(400, 1), frame(417, 0)];
    for (const one of ['a', 'b'] as const) {
      const steps = stepsOf(snapped, one);
      expect(stallsOver(steps, from, from + going.ms, FRAME_MS), one).toHaveLength(1);
      expect(
        stepsOver(steps, FRAME_MS, going.ms).map((s) => s.ms),
        one,
      ).toEqual([17]);
    }
  });

  it('no stall over the going (on time, or a stall before it): judged as before, three values or more', () => {
    const snapOnTime = [
      ...Array.from({ length: 24 }, (_, i) => frame(41 + i * 17, 1)),
      frame(41 + 24 * 17, 0),
    ];
    const stallBefore = [
      frame(41, 1),
      frame(220, 1),
      ...Array.from({ length: 12 }, (_, i) => frame(237 + i * 17, 1)),
    ];
    for (const frames of [snapOnTime, stallBefore])
      expect(stallsOver(stepsOf(frames, 'a'), from, from + going.ms, FRAME_MS)).toEqual([]);
  });
});

describe('A whole at a handover’s start, on the engine’s clock (takeover-screen :892, the recorded reds replayed)', () => {
  const calm = { tier: 'max', movement: 'calm' } as const;
  const passes = (late: number, ms: number, words: number) => {
    const bar = wholeAtStart(late, ms);
    return bar !== null && meetsWholeAtStart(words, bar);
  };

  it('CI j2m, the Screens card, Calm, 50 ms late: 0.896, the clock’s own; red at the flat 0.9, a pass now', () => {
    expect(lowerThirdTakeoverFrame(50, calm).from.words).toBeCloseTo(0.896, 3);
    expect(0.896).toBeLessThan(0.9);
    expect(passes(50, 250, 0.896)).toBe(true);
  });

  it('locally (tk4), the Screens card, Calm, 97 ms late: 0.66519, the clock’s own; a pass now', () => {
    expect(lowerThirdTakeoverFrame(97, calm).from.words).toBeCloseTo(0.66519, 4);
    expect(passes(97, 250, 0.66519)).toBe(true);
  });

  it('over 120 ms late (150 ms; a busy Mac’s 511 ms, Bold, read 0.18): too late, failed as the Take’s lateness', () => {
    expect(wholeAtStart(LATE_MS, 250)).not.toBeNull();
    expect(wholeAtStart(150, 250)).toBeNull();
    expect(wholeAtStart(511, 600)).toBeNull();
    expect(lowerThirdTakeoverFrame(511, { tier: 'max', movement: 'bold' }).from.words).toBeCloseTo(0.18, 2);
  });

  it('A cut at the Take (0 at the start) fails at any lateness judged; on time it is over 0.9, as before', () => {
    for (const late of [0, 30, 48, 49, 97, LATE_MS])
      for (const ms of [250, 600])
        expect(passes(late, ms, 0), `${String(late)} ms, ${String(ms)}`).toBe(false);
    expect(wholeAtStart(20, 250)).toEqual({ min: 0.9, over: true, left: 1 });
    expect(passes(20, 250, 0.9)).toBe(false);
    expect(passes(20, 600, 1)).toBe(true);
    // Bold's words wait to 270 ms: to 120 ms late they are whole, at least 0.95.
    expect(wholeAtStart(100, 600)?.min).toBeCloseTo(0.95, 5);
  });
});

describe('a Take with under 50 ms of its handover left (takeover-screen :328, j3m replayed)', () => {
  // CI's Mac, the 48 motions taken over, Calm (250 ms): two Takes reached the hall 200 and 206 ms late. Each drew what
  // was left of its handover on the clock (bothMs 49.4 and 32.7), then B alone.
  const SHOWN = 1_000_000;
  const end = SHOWN + 250;
  const drawn = (late: number, count: number, step: number) =>
    Array.from({ length: count }, (_, i) => ({ now: SHOWN + late + i * step }));
  const cornerBrackets = drawn(200, 4, 49.4 / 3);
  const sidebarRise = drawn(206, 3, 32.7 / 2);

  it('as recorded: more than two frames (red at "at most two"), none past the end', () => {
    expect(cornerBrackets.length).toBeGreaterThan(2);
    expect(sidebarRise.length).toBeGreaterThan(2);
    expect(drawnPastEnd(cornerBrackets, end)).toEqual([]);
    expect(drawnPastEnd(sidebarRise, end)).toEqual([]);
  });

  it('a handover drawn on past its end is still caught', () => {
    expect(drawnPastEnd(drawn(200, 8, 16.7), end).map(Math.round)).toEqual([50, 67]);
    expect(drawnPastEnd(drawn(230, 12, 16.7), end).length).toBeGreaterThan(0);
  });
});

describe('a stall named in a failure’s message (takeover-screen :414, tk2m replayed)', () => {
  // CI's Mac, the 48 motions taken over, Calm: letter-drop over hairline-type got the Take 114 ms late, drew 3 frames
  // with both, then none for 1737.9 ms (a 1741 ms long frame on the page, no script, render 12 ms), and the watch ended
  // on the next: "B alone at the end" failed with no frame after A.
  const SHOWN = 1_000_000;
  const T0 = 160_000;
  const frame = (t: number, drew: string) => ({ t: T0 + t, now: SHOWN + 114 + Math.round(t), drew });
  const both = 'A (from) 0.55 + B (to) 0.45';
  const letterDrop = [frame(0, both), frame(16.7, both), frame(33.4, both), frame(1771.3, 'B 1')];
  const loaf = { start: T0 + 30, duration: 1741, renderMs: 12, scripts: '' };
  const take = { at: SHOWN, label: 'the Take' };
  const calm = { ms: 250, label: 'its 250 ms handover' };

  it('names its length, when, over the handover, the long frame with no script, and the frames either side', () => {
    const note = stallNote(letterDrop, [loaf], take, calm, FRAME_MS);
    expect(note).toBe(
      " [a stall: no frame for 1738 ms, 147 ms after the Take to 1885 ms after the Take, over its 250 ms handover; a long frame of 1741 ms, no script, render 12 ms; 3 frame(s) before it, the last A (from) 0.55 + B (to) 0.45; then B 1, the watch's last frame]",
    );
  });

  it('a script that ran there, a stall with no long frame on the page, and one after the window', () => {
    const scripted = stallNote(
      letterDrop,
      [{ ...loaf, scripts: 'FrameRequestCallback :1700' }],
      take,
      calm,
      FRAME_MS,
    );
    expect(scripted).toContain('a long frame of 1741 ms, script FrameRequestCallback :1700, render 12 ms');
    expect(stallNote(letterDrop, ['none: no long-animation-frame here'], take, calm, FRAME_MS)).toContain(
      'no long frame on the page over it',
    );
    const late = [frame(300, 'B 1'), frame(317, 'B 1'), frame(700, 'B 1'), frame(717, 'B 1')];
    expect(stallNote(late, [], take, calm, FRAME_MS)).toContain(
      'after its 250 ms handover; no long frame on the page over it; 2 frame(s) before it, the last B 1; then B 1, and 1 frame(s) more',
    );
  });

  it('nothing where the screen drew every frame on time (two frames at most a step)', () => {
    const onTime = Array.from({ length: 30 }, (_, i) => frame(i * 2 * FRAME_MS, both));
    expect(stallNote(onTime, [loaf], take, calm, FRAME_MS)).toBe('');
  });
});
