import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { garlandNumber, garlandTime, hallFrom, scaleOf } from './garland';
import { along, given, LOTUSES, lotusShare, MANY, planOf, shadeOf, swayed } from './garland-string';
import { Things } from './garland-things';
import { FLOWERS, LEAVES, LYING, PAINTED, SHEET } from './places';

/*
 * The garland (alpha.32): half of the time, half of its flowers; ten lotuses close it in the last ten seconds; nothing
 * leaps; the time stands free of the flowers on a screen of any shape.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'garland', label },
      timer: {
        id: 't',
        name: '',
        kind: 'countdown',
        durationMs: total,
        targetTime: null,
        allowsOverrun: false,
        startedAt: T0,
        elapsedMs: 0,
      },
      shownAt: T0 - 700,
      style: null,
    },
    T0 + total - left,
    w,
    h,
  );
/** A font whose digits are as tall as most. */
const ctx = {
  font: '',
  measureText: () => ({ actualBoundingBoxAscent: 72 }),
} as unknown as CanvasRenderingContext2D;
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;
/** How many small flowers and how many lotuses hang there. */
function hang(f: ShowFrame): [number, number] {
  const { landed, closed } = planOf(f);
  const there = (many: number, since: (i: number) => number) =>
    Array.from({ length: many }, (_, i) => since(i)).filter((ms) => ms >= 0).length;
  return [there(MANY, landed), there(LOTUSES, closed)];
}

describe('garland', () => {
  it.each([60_000, TOTAL, 3_600_000])('of %d ms: half of the time, half of its flowers', (total) => {
    const of = (left: number) => hang(at(left, 1920, 1080, '', total));
    expect(of(total)).toEqual([0, 0]);
    expect(Math.abs(of(10_400 + (total - 10_400) / 2)[0] - MANY / 2)).toBeLessThanOrEqual(1);
    expect(of(10_400)).toEqual([MANY, 0]);
  });

  it('is closed by ten lotuses, one in each of the last ten seconds, and whole at zero', () => {
    for (let second = 10; second > 0; second--) {
      expect(hang(at(second * 1000 - 100))[1]).toBe(10 - second);
      expect(hang(at((second - 1) * 1000 + 1))[1]).toBe(11 - second);
    }
    expect(hang(at(0))).toEqual([MANY, LOTUSES]);
    // Shorter than the lotuses need, its flowers are there from the first.
    expect(hang(at(8000, 1920, 1080, '', 8000))[0]).toBe(MANY);
    // A clock has the whole of it; a count up threads it.
    const clock = { ...at(60_000), left: null, share: 1 };
    expect(hang(clock)).toEqual([MANY, LOTUSES]);
    expect(hang({ ...clock, counted: 31_000 })).toEqual([10, 0]);
    expect(hang({ ...clock, counted: 3_600_000 })).toEqual([MANY, LOTUSES]);
  });

  it('is threaded from both ends to the middle, and each thing is painted once', () => {
    const shares = FLOWERS.map((one) => (one[6] ?? 0) / 1000);
    shares.forEach((share, i) => {
      expect(share < 0.5).toBe(i % 2 === 0);
      expect(Math.abs(share - 0.5)).toBeGreaterThan(0.12);
    });
    for (let k = 0; k < LOTUSES; k++) expect(Math.abs(lotusShare(k) - 0.5)).toBeLessThan(0.15);
    expect([...PAINTED].sort((a, b) => a - b)).toEqual(
      Array.from({ length: MANY + LEAVES.length }, (_, i) => i),
    );
    expect([...LYING].sort((a, b) => a - b)).toEqual(Array.from({ length: LOTUSES }, (_, i) => i));
    for (const [x = 0, y = 0, halfWide = 0, halfHigh = 0] of FLOWERS) {
      expect(Math.min(x - halfWide, y - halfHigh)).toBeGreaterThanOrEqual(0);
      expect(x + halfWide).toBeLessThanOrEqual(SHEET[0]);
      expect(y + halfHigh).toBeLessThanOrEqual(SHEET[2]);
    }
  });

  it('gives and sways without a leap, and is held at its ends', () => {
    const swing = 0.01;
    for (const share of [0, 1]) {
      const sway = { t: 5000, swing, plan: planOf(at(9300)) };
      expect(Math.abs(given(share, sway))).toBeLessThan(1e-6);
      expect(Math.abs(swayed(share, sway))).toBeLessThan(0.1);
    }
    for (const share of [0.1, 0.36, 0.5]) {
      let [was, shaded] = [NaN, NaN];
      for (let left = 16_000; left > 0; left -= 16) {
        const f = at(left);
        const plan = planOf(f);
        const now = given(share, { t: f.t, swing, plan });
        const shade = shadeOf(plan.landed(MANY - 1), plan);
        if (!Number.isNaN(was)) {
          expect(Math.abs(now - was), `at ${String(left)}`).toBeLessThan(5);
          expect(Math.abs(shade - shaded), `at ${String(left)}`).toBeLessThan(0.02);
        }
        [was, shaded] = [now, shade];
      }
    }
  });

  it('leaves the time free of the thread and the flowers on a screen of any shape', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in'])
        for (const f of [at(60_000, w, h, label), at(4500, w, h, label)]) {
          const said = `${String(w)} by ${String(h)} ${label}`;
          const [x, y, across, up] = hallFrom(w, h);
          expect(Math.min(x, y), said).toBeGreaterThanOrEqual(0);
          expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
          // Never drawn out: as many points of it across as up.
          expect((across * 2560) / w, said).toBeCloseTo((up * 1440) / h, 5);
          const s = scaleOf(w, h);
          for (const box of [garlandTime(f, ctx), garlandNumber(f)]) {
            expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
            // The lowest lotuses reach 130 over the middle of the thread.
            const foot = 1440 - (h - box.y - 0.9 * box.h) / s;
            expect(foot, said).toBeLessThan(along(0.5, 1) - 130);
          }
          if (label) expect(garlandTime(f, ctx).y / h, said).toBeGreaterThanOrEqual(LABEL_FOOT - 0.06);
        }
  });

  it('never tells more than there is room for', () => {
    const things = new Things(2);
    for (let i = 0; i < 5; i++) things.picture([1, 2, 3, 4], i, 0);
    expect(things.many).toBe(2);
    things.clear();
    expect(things.many).toBe(0);
  });
});
