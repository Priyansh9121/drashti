import { describe, expect, it } from 'vitest';
import type { Appearance } from './appearances';
import {
  APPEARANCE_FAMILIES,
  BLACK,
  BUILT_IN,
  COMBO_FAMILY,
  HEADER_MOTIONS,
  MOTION_KINDS,
  onOwnGround,
  WHITE,
  familyOf,
} from './appearances';
import { isSlow, movingNow, SLOW_CORES, type MovingFacts } from './moving';
import { APPROVED_APPEARANCES_30 } from './approved-appearance30';
import { APPROVED_COLOURS_30 } from './approved-look30';
import { measureMoving } from './rules';

/*
 * Live appearances (Session 60, the owner's Q60-36 (3), his motion safety rule "Yes, A" and Q60-45): a live look's
 * touch moves only in the header and the band, and only when nothing holds it: it is off without a graphics chip,
 * paused while streaming or recording on a slow computer (four logical cores or fewer), off with the computer's
 * Reduce motion or interface motion Off, off with Moving: Off, still while the window is opening and while it is
 * hidden. The 28 marked live on the sheet move; every header touch keeps the header's words and controls at their
 * contrast. Made-up facts only.
 */

const FREE: MovingFacts = {
  look: ['drift'],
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

  it('a passing light in every shiny one, soft light too in each Extreme master, five and a run along the metal in Palace Sunrise, and the two simple ones still', () => {
    // The owner, 23 Dec 2026: "such design can cause issues while live sabha, distraction", so every light rests while
    // anything is live; then, that evening, "bring the button and shiny and other required animations in all appearances".
    expect(kinds('Ultra Pro Max')).toEqual([
      ...Array<string[]>(5).fill(['sweep']),
      ['light', 'blaze', 'sweep'],
    ]);
    expect(kinds('Extreme master')).toEqual(Array(13).fill(['light', 'sweep']));
    expect(kinds('Master')).toEqual(Array(17).fill(['sweep']));
    expect(kinds('Shiny')).toEqual(Array(17).fill(['sweep']));
    expect(kinds('Simple')).toEqual([[], []]);
    expect(APPROVED_APPEARANCES_30).toHaveLength(6 + 13 + 17 + 17 + 2);
  });

  it('says in words what moves in each, as the Appearance window tells it', () => {
    for (const a of APPROVED_APPEARANCES_30.filter((x) => x.moving)) {
      expect(a.moving?.words, a.name).toMatch(/light/u);
      for (const k of a.moving?.kinds ?? []) expect(MOTION_KINDS, `${a.name} ${k}`).toContain(k);
    }
    // No touch of a colour of its own over the bar: the passing light is white, and its strength is the colour's own
    // (`shn`), held to the bar's words in a31-approved-colours.test.ts.
    expect(APPROVED_APPEARANCES_30.every((a) => a.moving?.touch === undefined)).toBe(true);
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

describe('the live appearances (Q60-45: the 28 marked live move)', () => {
  const live = BUILT_IN.filter((a) => a.moving);

  it('twenty-eight move, each saying in words what moves, with motions from the list; Black and White are still', () => {
    expect(live.length).toBe(28);
    for (const a of live) {
      expect(a.moving?.words.length, a.name).toBeGreaterThan(10);
      expect(a.moving?.kinds.length, a.name).toBeGreaterThan(0);
      for (const k of a.moving?.kinds ?? []) expect(MOTION_KINDS, `${a.name} ${k}`).toContain(k);
      // A touch over the header has a colour to be measured in; one only over the band needs none.
      const overHeader = (a.moving?.kinds ?? []).some((k) => HEADER_MOTIONS.includes(k));
      expect(a.moving?.touch !== undefined, a.name).toBe(overHeader);
    }
    expect(BLACK.moving).toBeUndefined();
    expect(WHITE.moving).toBeUndefined();
  });

  it('every header touch keeps the header’s words at 4.5:1 and its controls at 3:1, as on the header itself', () => {
    const missed = live.flatMap((a) =>
      measureMoving(a)
        .filter((m) => !m.ok)
        .map((m) => `${a.name}: ${m.what} ${m.value.toFixed(2)}`),
    );
    expect(missed).toEqual([]);
    expect(live.filter((a) => a.moving?.touch).every((a) => measureMoving(a).length >= 5)).toBe(true);
  });

  it('would see a failure: a touch as light as the header’s words', () => {
    const diwali = BUILT_IN.find((a) => a.id === 'diwali');
    const moving = diwali?.moving;
    if (!diwali || !moving) throw new Error('Diwali moves');
    const bright: Appearance = { ...diwali, moving: { ...moving, touch: diwali.decoration['on-header'] } };
    expect(measureMoving(bright).some((m) => !m.ok && m.what.startsWith('words on the header’s touch'))).toBe(
      true,
    );
  });

  it('each appearance is one entry: its family, its moving touch and its zones’ tints are its own', () => {
    for (const a of BUILT_IN) {
      expect(APPEARANCE_FAMILIES, a.name).toContain(familyOf(a));
      // Black, White and their colour combos (alpha.28): no tinted zones, their base's own ground.
      expect(a.tints === undefined, a.name).toBe(onOwnGround(a));
      expect(a.moving === undefined || !onOwnGround(a), a.name).toBe(true);
    }
    // The families in the window's order: Plain, the colour combos and Flags first, and each family's together.
    const order = BUILT_IN.map(familyOf);
    const combos = order.filter((f) => f === COMBO_FAMILY).length;
    // White's eight colour combos and Black's eight twins (alpha.28).
    expect(combos).toBe(16);
    expect(order.slice(0, 2 + combos + 2)).toEqual([
      'Plain',
      'Plain',
      ...Array<string>(combos).fill(COMBO_FAMILY),
      'Flags',
      'Flags',
    ]);
  });
});
