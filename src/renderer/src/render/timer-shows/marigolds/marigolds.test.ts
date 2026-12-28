import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { gardenFrom, gardenView, marigoldsNumber, marigoldsTime, openNow } from './marigolds';
import { ROUND } from './marigolds-shaders';

/*
 * What is seen of the garden (alpha.32): the day comes and the blossoms open as the time goes; with each of the last ten
 * numbers one of the two opens a ring and lets a drop go; at zero both are full; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 29, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'marigolds', label },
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
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [1000, 1000],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;

describe('garden of marigolds', () => {
  it('opens a ring with each of the last ten numbers, left and right in turn, and is full at zero', () => {
    for (let n = 10; n > 0; n--) {
      const turn = n % 2 === 0 ? 0 : 1;
      const [before, after] = [at(n * 1000), at(n * 1000 - 999)];
      expect(openNow(after, turn) - openNow(before, turn), String(n)).toBeCloseTo(0.8, 5);
      const other = turn === 0 ? 1 : 0;
      expect(openNow(after, other), String(n)).toBeCloseTo(openNow(before, other), 5);
      // On a narrow screen only one of them is seen: it opens with every number.
      expect(openNow(after, null) - openNow(before, null), String(n)).toBeCloseTo(0.4, 5);
    }
    for (const turn of [0, 1, null] as const) {
      expect(openNow(at(TOTAL), turn)).toBeCloseTo(0, 2);
      expect(openNow(at(1), turn)).toBe(5);
      expect(openNow(at(-500), turn)).toBe(5);
    }
  });

  it('has a drop of dew that hangs before each number and falls with it', () => {
    for (let n = 10; n > 0; n--) {
      const [x, y, size] = gardenView(at(n * 1000 + 30)).drop;
      expect(size, String(n)).toBeGreaterThan(8);
      const later = gardenView(at(n * 1000 - 300)).drop;
      expect(later[0], String(n)).toBe(x);
      expect(later[1], String(n)).toBeGreaterThan(y + 40);
    }
    expect(gardenView(at(20_000)).drop[2]).toBe(0);
    expect(gardenView(at(-100)).drop[2]).toBe(0);
  });

  it('comes to its day as the time goes, never back, however long it is', () => {
    for (const total of [5000, 10_000, 15_000, 60_000, TOTAL, 3_600_000]) {
      let was = gardenView(at(total, 1920, 1080, '', total));
      for (let left = total; left > -3000; left -= total / 400) {
        const now = gardenView(at(left, 1920, 1080, '', total));
        const said = `${String(left)} of ${String(total)}`;
        expect(now.day, said).toBeGreaterThanOrEqual(was.day - 1e-9);
        expect(now.open[0], said).toBeGreaterThanOrEqual(was.open[0] - 1e-9);
        expect(now.open[1], said).toBeGreaterThanOrEqual(was.open[1] - 1e-9);
        was = now;
      }
      expect(gardenView(at(-3000, 1920, 1080, '', total)).day, String(total)).toBe(1);
    }
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = gardenView(at(30_000));
    for (let left = 29_984; left > -5000; left -= 16) {
      const now = gardenView(at(left));
      const said = `at ${String(left)}`;
      expect(Math.abs(now.day - was.day), said).toBeLessThan(0.01);
      expect(Math.abs(now.warm - was.warm), said).toBeLessThan(0.02);
      expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
      for (let i = 0; i < 4; i++) {
        expect(Math.abs((now.sway[i] ?? 0) - (was.sway[i] ?? 0)), said).toBeLessThan(3);
        expect(Math.abs((now.open[i] ?? 0) - (was.open[i] ?? 0)), said).toBeLessThan(0.03);
      }
      expect(Math.abs(now.gust[1] - was.gust[1]), said).toBeLessThan(0.08);
      // A breath of wind begins again far off only when it is not felt; so does a drop when none is seen.
      if (Math.abs(now.gust[0] - was.gust[0]) > 0.1) expect(now.gust[1], said).toBeLessThan(0.08);
      expect(Math.abs(now.drop[2] - was.drop[2]), said).toBeLessThan(2.2);
      expect(Math.abs(now.drop[3] - was.drop[3]), said).toBeLessThan(0.16);
      was = now;
    }
  });

  it('is open and in full light under a clock, and a count up opens it', () => {
    const clock = { ...at(60_000), left: null, share: 1 };
    expect(gardenView(clock).open[0]).toBe(5);
    expect(openNow({ ...clock, counted: 0 }, 0)).toBe(0);
    expect(openNow({ ...clock, counted: 3_600_000 }, 0)).toBe(5);
  });

  it('shows a blossom and the time over the rows on a screen of any shape, and nothing beside its picture', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = gardenFrom(w, h);
      expect(Math.min(x, y + 432), said).toBeGreaterThan(0);
      expect(x + across, said).toBeLessThanOrEqual(1896);
      expect(y + up, said).toBeLessThan(1080);
      expect(across / w, said).toBeCloseTo(up / h, 5);
      for (const label of ['', 'Placeholder begins in'])
        for (const box of [marigoldsTime(at(60_000, w, h, label)), marigoldsNumber(at(4500, w, h, label))]) {
          expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
          expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.95);
        }
      expect(marigoldsTime(at(60_000, w, h, 'Placeholder begins in')).y / h, said).toBeGreaterThanOrEqual(
        LABEL_FOOT,
      );
    }
  });
});
