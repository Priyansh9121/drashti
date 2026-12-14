import { describe, expect, it } from 'vitest';
import {
  GIVE_SLOTS,
  givesRoom,
  LIVE_GIVE_PX,
  LIVE_REMAINDER_GAP_MIN_PX,
  LIVE_REMAINDER_GAP_PX,
  LIVE_REST_MIN_PX,
  LIVE_SPACING_GIVE_MAX_PX,
  noticesMaxHeight,
  remainderGive,
  spacingGive,
  spacingTakes,
} from './LiveColumn';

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

  it('gives nothing below 700 px tall, where the block is compact and nothing in it changes (as its spacing)', () => {
    // Simple Mode at 1024 × 645 with LIVE's own rows up (a timer for the audience, the picture-in-picture strip): with
    // the status bar's room the column's since alpha.28.1, they left 138 px, and its 2 px moved LIVE's picture, Back
    // and Next as they came (video-cue-still :608). There the whole column scrolls instead, as it did with the bar.
    for (const room of [138, 139]) {
      expect(givesRoom(room, true), `${String(room)} px, compact`).toBe(false);
      expect(givesRoom(room, false), `${String(room)} px, from 700 px tall`).toBe(true);
    }
    for (const room of [140, 170, 137])
      expect(givesRoom(room, true), `${String(room)} px, compact`).toBe(false);
  });
});

describe('the empty spacing the LIVE block gives where its room is short by more (wide and short windows)', () => {
  // Simple Mode from 1400 px wide (LIVE 420, P3b) and 700 to 723 px tall left 115 to 139 px (the lead, 11 Dec ~16:5x,
  // option A): the block gives of its empty spacing exactly what is short, 140 kept. At most 28, all of it with the row
  // under Next and Back (the lead, ~18:2x: Pro Mode with a video input from 1400 wide left 112 to 114 at 700 to 702).
  it('gives exactly what is short, at most 28 px: 112 → 28, 114 → 26, 115 → 25, 125 → 15, 135 → 5, 137 → 3', () => {
    expect(typeof spacingGive).toBe('function');
    expect(LIVE_SPACING_GIVE_MAX_PX).toBe(28);
    expect(LIVE_REST_MIN_PX).toBe(140);
    for (const [room, give] of [
      [112, 28],
      [113, 27],
      [114, 26],
      [115, 25],
      [116, 24],
      [125, 15],
      [134, 6],
      [135, 5],
      [137, 3],
    ] as const)
      expect(spacingGive(room), `${String(room)} px`).toBe(give);
  });

  it('gives none of it where the 2 px at its top is enough (138, 139), where it stands, or where 28 would not do', () => {
    expect(typeof spacingGive).toBe('function');
    for (const room of [138, 139]) {
      expect(spacingGive(room), `${String(room)} px`).toBe(0);
      expect(givesRoom(room), `${String(room)} px: the 2 px instead`).toBe(true);
    }
    for (const room of [140, 141, 155, 420, 111, 100, 0, -20])
      expect(spacingGive(room), `${String(room)} px`).toBe(0);
  });

  it('takes only empty spacing, ignoring content names and counting each empty slot once', () => {
    const slots = ['picture', 'text', ...Object.keys(GIVE_SLOTS).flatMap((slot) => [slot, slot]), 'button'];
    for (let requested = 1; requested <= LIVE_SPACING_GIVE_MAX_PX + 4; requested += 1) {
      const takes = spacingTakes(requested, slots);
      expect(Object.keys(takes).every((slot) => Object.hasOwn(GIVE_SLOTS, slot))).toBe(true);
      expect(Object.values(takes).reduce((sum, take) => sum + take, 0)).toBe(
        Math.min(requested, LIVE_SPACING_GIVE_MAX_PX),
      );
    }
    expect(spacingTakes(28, ['picture', 'text', 'button'])).toEqual({});
  });

  it('takes the least seen first, each slot down to 4 px: the top 12 → 4, the LIVE row 8 → 4, then Next and Back, the row under them, the levels', () => {
    expect(typeof spacingTakes).toBe('function');
    expect(GIVE_SLOTS).toEqual({ top: 8, gap: 4, next: 4, row: 4, 'levels-top': 4, 'levels-bottom': 4 });
    const all = ['top', 'gap', 'next', 'row', 'levels-top', 'levels-bottom'];
    expect(spacingTakes(5, all)).toEqual({ top: 5 });
    expect(spacingTakes(15, all)).toEqual({ top: 8, gap: 4, next: 3 });
    expect(spacingTakes(25, all)).toEqual({
      top: 8,
      gap: 4,
      next: 4,
      row: 4,
      'levels-top': 4,
      'levels-bottom': 1,
    });
    expect(spacingTakes(28, all)).toEqual({
      top: 8,
      gap: 4,
      next: 4,
      row: 4,
      'levels-top': 4,
      'levels-bottom': 4,
    });
    // Pro Mode with no video input has no row under Next and Back: the levels give in its place.
    const pro = ['top', 'gap', 'next', 'levels-top', 'levels-bottom'];
    expect(spacingTakes(20, pro)).toEqual({ top: 8, gap: 4, next: 4, 'levels-top': 4 });
    // Never more than the slots there hold: what is given is always what is taken.
    expect(spacingTakes(25, pro)).toEqual({ top: 8, gap: 4, next: 4, 'levels-top': 4, 'levels-bottom': 4 });
    expect(spacingTakes(0, all)).toEqual({});
  });

  it('at the cap only, takes what is left under a pixel from the gap under Back and Next, never below 5 px: 111.5 → 0.5', () => {
    expect(typeof remainderGive).toBe('function');
    expect(LIVE_REMAINDER_GAP_PX).toBe(6);
    expect(LIVE_REMAINDER_GAP_MIN_PX).toBe(5);
    // Pro Mode with a video input at 1400 × 700: its block 471.5 px, 111.5 under it, 28.5 short, half a pixel more than
    // all 28 of its empty spacing (the lead, 11 Dec ~19:3x, (c): no tolerance on 140). Rooms in layout's 1/64 px.
    for (const [room, take] of [
      [111.5, 0.5],
      [111.25, 0.75],
      [111.75, 0.25],
      [111.015625, 0.984375],
      [111.984375, 0.015625],
      // A measurement's float noise never counts: what is short is taken whole.
      [111.5 + 1e-6, 0.5],
      [111.5 - 1e-6, 0.5],
    ] as const)
      expect(remainderGive(room), `${String(room)} px`).toBe(take);
    // None where the spacing alone does (112 and up), where a whole pixel or more would be left (111 and less), or where
    // it stands as it is.
    for (const room of [112, 112 - 1e-6, 113, 115, 139, 140, 155, 111, 111 + 1e-6, 110.5, 100, 0, -20])
      expect(remainderGive(room), `${String(room)} px`).toBe(0);
    // Not an empty-spacing slot (GIVE_SLOTS, the allowlist pinned above): spacingTakes never takes it; only this
    // remainder, at the cap, does.
    expect(spacingTakes(LIVE_SPACING_GIVE_MAX_PX, [...Object.keys(GIVE_SLOTS), 'under'])).not.toHaveProperty(
      'under',
    );
    // The gap keeps more than its least, whatever is taken.
    for (const room of [111.015625, 111.5, 111.984375])
      expect(LIVE_REMAINDER_GAP_PX - remainderGive(room)).toBeGreaterThan(LIVE_REMAINDER_GAP_MIN_PX);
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
