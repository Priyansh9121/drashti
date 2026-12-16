import { describe, expect, it } from 'vitest';
import { HIDE_FADE_MS, isStall, WORDS_STEP, wordsStepLimit } from './ui29-lt-takeover-steps';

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
