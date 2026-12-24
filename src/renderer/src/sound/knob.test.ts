import { describe, expect, it } from 'vitest';
import {
  giveAt,
  type Hand,
  handAt,
  LAMPS,
  lampsAt,
  markAt,
  typedAfter,
  typedLevel,
  typesNumber,
  wheelAt,
  wheeled,
} from './knob';

const held = (x: number, y: number, level = 50): Hand => ({ at: { x, y }, level, turns: null, past: 0 });
/** The hand taken through these places in turn. */
const through = (hand: Hand, ...places: [number, number][]) =>
  places.reduce((now, [x, y]) => handAt(now, { x, y }), hand);

describe('a hand on a round knob', () => {
  it('turns it louder going up and quieter going down, on its right side as on its left', () => {
    for (const x of [-15, 0, 15]) {
      expect(through(held(x, 0), [x, -12]).level, String(x)).toBeCloseTo(60, 6);
      expect(through(held(x, 0), [x, 12]).level, String(x)).toBeCloseTo(40, 6);
    }
  });

  it('goes round with a hand that takes it at its top or its foot', () => {
    // A quarter of a round clockwise is a third of the way from silence to full.
    const top = through(held(0, -15), [6, -14], [12, -9], [15, 0]);
    expect(top.turns).toBe('round');
    expect(top.level).toBeCloseTo(50 + 100 / 3, 6);
    expect(through(held(0, 15), [-6, 14], [-12, 9], [-15, 0]).level).toBeCloseTo(50 + 100 / 3, 6);
    expect(through(held(0, -15), [-6, -14], [-12, -9], [-15, 0]).level).toBeCloseTo(50 - 100 / 3, 6);
    // Across the left, where the angle's sign turns over.
    expect(through(held(-14, 7), [-8, 14]).turns).toBe('up');
    expect(through(held(-8, 14, 20), [-15, 1], [-15, -1]).level).toBeLessThan(45);
  });

  it('held at its middle, right is louder', () => {
    expect(through(held(0, 2), [12, 2])).toMatchObject({ turns: 'aside', level: 60 });
  });

  it('is only pressed until the hand has moved, and keeps the way it began', () => {
    expect(through(held(0, -15), [1, -16])).toEqual(held(0, -15));
    const up = through(held(0, -15), [0, -20], [30, -20]);
    expect(up.turns).toBe('up');
    expect(up.level).toBeCloseTo(50 + 100 / 24, 6);
  });

  it('stops at silence and at full, and turns back from there at once', () => {
    const full = through(held(0, 0, 95), [0, -60]);
    expect(full.level).toBe(100);
    expect(through(full, [0, -48]).level).toBeCloseTo(90, 6);
    expect(through(held(0, 0, 5), [0, 60]).level).toBe(0);
  });

  it('gives a little to a hand that turns on past its end, and none once that turns back', () => {
    const full = through(held(0, 0, 90), [0, -60]);
    expect(full.past).toBeCloseTo(40, 6);
    // Aside, it is held where it is; on again, a little further.
    expect(through(full, [9, -60]).past).toBeCloseTo(40, 6);
    expect(through(full, [0, -90]).past).toBeCloseTo(65, 6);
    expect(through(full, [0, -59]).past).toBe(0);
    expect(through(held(0, 0, 10), [0, 60]).past).toBeCloseTo(-40, 6);
    expect([giveAt(0), giveAt(20), giveAt(-20)]).toEqual([0, 3, -3]);
    expect(giveAt(10_000)).toBeLessThan(6);
  });
});

describe('what the knob shows', () => {
  it('has its mark at the left foot at silence, at the top half-way and at the right foot at full', () => {
    expect([0, 50, 100, 140].map(markAt)).toEqual([-135, 0, 135, 135]);
  });

  it('lights one lamp after another, none at silence and all at full', () => {
    const lit = Array.from({ length: 101 }, (_, level) => lampsAt(level));
    expect([lit[0], lit[1], lit[100]]).toEqual([0, 1, LAMPS]);
    for (let level = 1; level <= 100; level++)
      expect([0, 1]).toContain((lit[level] ?? 0) - (lit[level - 1] ?? 0));
  });
});

describe('the wheel over a knob', () => {
  it('is the knob’s when it starts there, never a scroll that ran on under the pointer', () => {
    const ranOn = wheelAt(null, 1000, 1040);
    expect(ranOn.ours).toBe(false);
    const still = wheelAt(ranOn, 1000, 1190);
    expect(still.ours).toBe(false);
    // The scroll came to rest; this is a new turn.
    const own = wheelAt(still, 1000, 1500);
    expect(own.ours).toBe(true);
    expect(wheelAt(own, 1000, 1510).ours).toBe(true);
    expect(wheelAt(null, 1000, 1600).ours).toBe(true);
  });

  it('is louder up and quieter down, a mouse’s notch five in a hundred', () => {
    expect([wheeled(50, -100), wheeled(50, 100), wheeled(98, -100), wheeled(1, 100)]).toEqual([
      55, 45, 100, 0,
    ]);
  });
});

it('takes a typed number, of three digits at most, and nothing above full', () => {
  const type = (...keys: string[]) => keys.reduce(typedAfter, '');
  expect([type('7', '0'), type('7', '0', 'Backspace'), type('7', 'Backspace', 'Backspace')]).toEqual([
    '70',
    '7',
    '',
  ]);
  expect([typedLevel('70'), typedLevel('007'), typedLevel(type('9', '9', '9', '9'))]).toEqual([70, 7, 100]);
  expect(['7', 'Backspace', 'ArrowUp', 'F1', ' ', 'Enter'].map(typesNumber)).toEqual([
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
});
