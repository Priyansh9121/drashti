import { describe, expect, it } from 'vitest';
import type { ShowFrame } from './frame';
import { LOTUSES, lotusShare, MANY, planOf, ropeOf, shareOf } from './garland-string';

const frame = (total: number | null, left = 0, w = 1920, h = 1080): ShowFrame => ({
  w,
  h,
  numbers: { x: 0, y: 0, w, h },
  text: '1:00',
  was: '1:01',
  since: 500,
  left: total === null ? null : left,
  counted: null,
  share: total === null ? 1 : left / total,
  t: total === null ? 5000 : total - left,
  past: null,
  message: false,
  color: null,
  warn: null,
  font: 'sans-serif',
});
/** How many small flowers and how many lotuses hang there. */
function hang(total: number | null, left = 0): [number, number] {
  const { landed, closed } = planOf(frame(total, left));
  const there = (many: number, since: (i: number) => number) =>
    Array.from({ length: many }, (_, i) => since(i)).filter((ms) => ms >= 0).length;
  return [there(MANY, landed), there(LOTUSES, closed)];
}

describe('the garland', () => {
  it.each([60_000, 300_000, 3_600_000])('of %d ms: half of the time, half of its flowers', (total) => {
    expect(hang(total, total)).toEqual([0, 0]);
    // The last ten seconds are the lotuses' own.
    const half = hang(total, 10_400 + (total - 10_400) / 2)[0];
    expect(Math.abs(half - MANY / 2)).toBeLessThanOrEqual(1);
    expect(hang(total, 10_400)).toEqual([MANY, 0]);
  });

  it('is closed by ten lotuses, one in each of the last ten seconds, and whole at zero', () => {
    for (let second = 10; second > 0; second--) {
      expect(hang(300_000, second * 1000 - 100)[1]).toBe(10 - second);
      expect(hang(300_000, (second - 1) * 1000 + 1)[1]).toBe(11 - second);
    }
    expect(hang(300_000, 0)).toEqual([MANY, LOTUSES]);
    // Shorter than the lotuses need, its flowers are there from the first.
    expect(hang(8000, 8000)[0]).toBe(MANY);
    // A clock and a count up have no end to thread it to.
    expect(hang(null)).toEqual([MANY, LOTUSES]);
  });

  it('is threaded from both ends to the middle, and every flower has a place of its own', () => {
    const small = Array.from({ length: MANY }, (_, i) => shareOf(i));
    const great = Array.from({ length: LOTUSES }, (_, k) => lotusShare(k));
    small.forEach((share, i) => {
      if (i >= 2) expect(Math.abs(share - 0.5)).toBeLessThan(Math.abs((small[i - 2] ?? 0) - 0.5));
    });
    const inner = Math.max(...small.filter((share) => share < 0.5));
    // The last lotus hangs under the one in the middle.
    expect(new Set([...small, ...great]).size).toBe(MANY + LOTUSES - 1);
    for (const share of great) expect(Math.abs(share - 0.5)).toBeLessThan(0.5 - inner);
  });

  it.each([
    [1920, 1080],
    [1440, 1080],
    [1080, 1920],
    [1920, 480],
    [64, 36],
  ])('hangs in the picture at %d by %d, both sides alike, lowest in the middle', (w, h) => {
    const f = { ...frame(300_000, 0, w, h), t: 0 };
    const { now, size, ends } = ropeOf(f, planOf({ ...f, left: null }), 0);
    const [a, b, middle] = [now(0), now(1), now(0.5)];
    expect(a.x + b.x).toBeCloseTo(w, 3);
    expect(a.y).toBeCloseTo(ends[0]?.[1] ?? NaN, 3);
    expect(a.x).toBeGreaterThan(0.4 * size);
    for (let share = 0; share <= 1; share += 0.05) {
      const { y } = now(share);
      expect(y).toBeLessThanOrEqual(middle.y + 0.1 * size);
      expect(y).toBeGreaterThan(size);
    }
    // The last lotus, 2.7 flowers wide, hangs a whole one under it.
    expect(middle.y + 2 * size).toBeLessThan(h);
  });
});
