import { describe, expect, it } from 'vitest';
import { givesRoom, LIVE_GIVE_PX, LIVE_REST_MIN_PX, noticesMaxHeight } from './LiveColumn';

/*
 * The LIVE block gives 2 px of the empty room at its top, and only where that alone lets it stand (the owner's "Yes,
 * fix it", 11 Dec 2026: Simple Mode at 1024 × 700 left 138 px of the 140 the rest needs, and the whole column scrolled
 * with nothing open). The 140 is never lowered: what the rest needs stays what it was.
 */
describe('what the LIVE block gives so that it stands', () => {
  it('needs the same room under it as before, and gives at most 2 px', () => {
    expect(LIVE_REST_MIN_PX).toBe(140);
    expect(LIVE_GIVE_PX).toBe(2);
  });

  it('gives where the room is a pixel or two short: Simple Mode at 1024 × 700 (138 px) and 701 (139)', () => {
    expect(typeof givesRoom).toBe('function');
    expect(givesRoom(138)).toBe(true);
    expect(givesRoom(139)).toBe(true);
    expect(138 + LIVE_GIVE_PX).toBeGreaterThanOrEqual(LIVE_REST_MIN_PX);
  });

  it('gives nothing where the block stands as it is, nor where it would still be short (nothing moves there)', () => {
    expect(typeof givesRoom).toBe('function');
    // Standing as it is: Simple Mode at 1024 × 702 (140), Pro Mode at 1024 × 700 (170), the owner's 1280 × 720 (158).
    for (const room of [140, 141, 158, 170, 420]) expect(givesRoom(room), `${String(room)} px`).toBe(false);
    // Short by more than it gives: the whole column scrolls as before (1280 × 740 with a box up: 134 px).
    for (const room of [137, 134, 100, 0, -20]) expect(givesRoom(room), `${String(room)} px`).toBe(false);
  });
});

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
