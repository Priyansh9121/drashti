import { describe, expect, it } from 'vitest';
import { noticesMaxHeight } from './LiveColumn';

describe('the notice allocation under LIVE', () => {
  it('keeps a long last card from taking the cue controls out of LIVE’s visible room', () => {
    // The supported long notice is taller than the whole column; its words must scroll below LIVE.
    expect(noticesMaxHeight(533, 459, 521)).toBe(74);
    expect(noticesMaxHeight(533, 459, 2_000)).toBe(74);
  });

  it('lets an ordinary stack use forty percent, or a taller last card fit whole when there is room', () => {
    expect(noticesMaxHeight(800, 300, 60)).toBe(320);
    expect(noticesMaxHeight(800, 300, 400)).toBe(400);
    expect(noticesMaxHeight(800, 300, 501)).toBe(500);
  });

  it('keeps the minimum notice room in a short window, leaving the rest of LIVE scrollable', () => {
    expect(noticesMaxHeight(428, 410, 521)).toBe(72);
    expect(noticesMaxHeight(428, 500, 521)).toBe(72);
  });

  it('never consumes LIVE’s block to fit a last card across supported column heights', () => {
    for (const column of [428, 533, 608, 788])
      for (const block of [280, 360, 459])
        for (const last of [0, 42.5, 200, 521, 2_000]) {
          const room = noticesMaxHeight(column, block, last);
          expect(room).toBeGreaterThanOrEqual(72);
          expect(column - room).toBeGreaterThanOrEqual(Math.min(block, column - 72));
        }
  });
});
