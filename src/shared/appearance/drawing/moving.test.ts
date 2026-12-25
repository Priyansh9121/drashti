import { describe, expect, it } from 'vitest';
import { BLACK, MOTION_KINDS, WHITE } from '../colours/appearances';
import { isSlow, movingNow, SLOW_CORES, type MovingFacts } from './moving';
import { APPROVED_APPEARANCES_30 } from '../colours/approved-appearance';
import { APPROVED_COLOURS_30 } from '../colours/approved-look';
import { GLASS_COUNT } from '../colours/colour-count.fixture';

/*
 * Live appearances (Session 60, the owner's Q60-36 (3), his motion safety rule "Yes, A" and Q60-45): a live look's
 * touch moves only in the header, and only when nothing holds it: it is off without a graphics chip,
 * paused while streaming or recording on a slow computer (four logical cores or fewer), off with the computer's
 * Reduce motion or interface motion Off, off with Moving: Off, still while the window is opening and while it is
 * hidden. Made-up facts only.
 */

const FREE: MovingFacts = {
  look: ['sweep'],
  on: true,
  interfaceOff: false,
  reduced: false,
  noGpu: false,
  busy: false,
  slow: false,
  opened: true,
  hidden: false,
};

describe('when a live appearance moves (his safety rule)', () => {
  it('moves when nothing holds it', () => {
    expect(movingNow(FREE)).toBe('moving');
  });

  it.each([
    ['a still appearance', { look: [] }, 'still'],
    ['Moving: Off', { on: false }, 'off'],
    ['interface motion Off', { interfaceOff: true }, 'reduced'],
    ['the computer set to reduce motion', { reduced: true }, 'reduced'],
    ['no graphics chip', { noGpu: true }, 'no-chip'],
    ['streaming or recording on a slow computer', { busy: true, slow: true }, 'busy'],
    ['the window still opening', { opened: false }, 'opening'],
    ['the window hidden', { hidden: true }, 'hidden'],
  ] as const)('is held by %s', (_what, change, why) => {
    expect(movingNow({ ...FREE, ...change })).toBe(why);
  });

  it('streaming or recording holds it only on a slow computer', () => {
    expect(movingNow({ ...FREE, busy: true, slow: false })).toBe('moving');
    expect(movingNow({ ...FREE, busy: false, slow: true })).toBe('moving');
  });

  it('a slow computer has four logical cores or fewer (Q60-45)', () => {
    expect(SLOW_CORES).toBe(4);
    expect([1, 2, 3, 4].every(isSlow)).toBe(true);
    expect([5, 6, 8, 16].some(isSlow)).toBe(false);
  });
});

describe('the owner’s shiny colours move (23 Dec 2026: "rich movable colours")', () => {
  const kinds = (group: string) =>
    APPROVED_APPEARANCES_30.filter((a) => a.family === group).map((a) => a.moving?.kinds ?? []);

  it('a passing light in every shiny one, soft light too in each of Jewels and metals, five and a run along the metal in Palace Sunrise, and the two simple ones still', () => {
    // The owner, 23 Dec 2026: "such design can cause issues while live sabha, distraction", so every light rests while
    // anything is live; then, that evening, "bring the button and shiny and other required animations in all appearances".
    expect(kinds('Signature')).toEqual([...Array<string[]>(5).fill(['sweep']), ['light', 'blaze', 'sweep']]);
    expect(kinds('Jewels and metals')).toEqual(Array(13).fill(['light', 'sweep']));
    expect(kinds('Classic')).toEqual(Array(17).fill(['sweep']));
    expect(kinds('Shiny')).toEqual(Array(17).fill(['sweep']));
    expect(kinds('Simple')).toEqual([[], []]);
    // And of glass every one is still (the owner, 25 Dec 2026).
    for (const { id, t } of APPROVED_COLOURS_30)
      if ('mat' in t) expect(APPROVED_APPEARANCES_30.find((a) => a.id === id)?.moving, id).toBeUndefined();
    expect(APPROVED_APPEARANCES_30).toHaveLength(GLASS_COUNT + 6 + 13 + 17 + 17 + 2);
  });

  it('says in words what moves in each, as the Appearance window tells it', () => {
    for (const a of APPROVED_APPEARANCES_30.filter((x) => x.moving)) {
      expect(a.moving?.words, a.name).toMatch(/light/u);
      for (const k of a.moving?.kinds ?? []) expect(MOTION_KINDS, `${a.name} ${k}`).toContain(k);
    }
    // No touch of a colour of its own over the bar: the passing light is white, and its strength is the colour's own
    // (`shn`), held to the bar's words in approved-colours.test.ts.
    expect(APPROVED_COLOURS_30.filter((c) => c.t.shn !== '0')).toHaveLength(53);
  });

  it.each([
    ['Moving: Off', { on: false }, 'off'],
    ['interface motion Off', { interfaceOff: true }, 'reduced'],
    ['the computer set to reduce motion', { reduced: true }, 'reduced'],
    ['no graphics chip', { noGpu: true }, 'no-chip'],
    ['streaming or recording on a slow computer', { busy: true, slow: true }, 'busy'],
    ['the window hidden', { hidden: true }, 'hidden'],
  ] as const)('every one of them is held by %s', (_what, change, why) => {
    for (const a of APPROVED_APPEARANCES_30) {
      const look = a.moving?.kinds ?? [];
      expect(movingNow({ ...FREE, look }), a.name).toBe(look.length ? 'moving' : 'still');
      expect(movingNow({ ...FREE, look, ...change }), a.name).toBe(look.length ? why : 'still');
    }
  });
});

it('Black and White are still', () => {
  expect(BLACK.moving).toBeUndefined();
  expect(WHITE.moving).toBeUndefined();
});
