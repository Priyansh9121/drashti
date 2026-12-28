import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { comesAt, marbleFrom, marbleNumber, marbleTime, marbleView } from './marble';
import { MOST, ROUND } from './marble-shaders';
import { STONES } from './stones';

/*
 * What is seen of the marble gateway (alpha.32): how much of it stands is how much time is gone; a stone of the arch comes
 * with each of the last ten numbers, the keystone after zero; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'marble', label },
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
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
] as const;
const ALL = STONES.length;

describe('marble gateway', () => {
  it('stands as far as the time is gone, stone after stone, and never loses one', () => {
    expect(marbleView(at(TOTAL)).count).toBe(0);
    let was = 0;
    for (let left = TOTAL; left > 0; left -= 500) {
      const { count } = marbleView(at(left));
      expect(count - was, `at ${String(left)}`).toBeOneOf([0, 1]);
      was = count;
    }
    expect(Math.abs(marbleView(at(TOTAL / 2)).count / ALL - 0.46)).toBeLessThan(0.05);
  });

  it('has a stone of the arch with each of the last ten numbers, and the keystone after zero', () => {
    for (let second = 9; second >= 0; second--) {
      expect(marbleView(at(second * 1000 + 990)).count, String(second)).toBe(ALL - 2 - second);
      expect(marbleView(at(second * 1000 + 20)).count, String(second)).toBe(ALL - 1 - second);
    }
    expect(marbleView(at(-500)).count).toBe(ALL - 1);
    expect(marbleView(at(-500)).flare).toBe(0);
    expect(marbleView(at(-1000)).count).toBe(ALL);
    const end = marbleView(at(-4400));
    expect(end.flare).toBeGreaterThan(0.5);
    expect(marbleView(at(-4600))).toEqual({ ...end, age: expect.any(Number) as number });
    expect(end.coming).toEqual([]);
  });

  it('is part built when a short time begins, so that never too many are on their way', () => {
    for (const total of [5000, 10_000, 15_000, 30_000, 60_000, TOTAL, 3_600_000]) {
      const said = `of ${String(total)}`;
      for (let left = total; left > -2000; left -= 90)
        expect(marbleView(at(left, 1920, 1080, '', total)).coming.length, said).toBeLessThanOrEqual(MOST);
      for (let n = 2; n <= ALL; n++) expect(comesAt(n, total), said).toBeLessThan(comesAt(n - 1, total));
    }
    expect(marbleView(at(30_000, 1920, 1080, '', 30_000)).count).toBeGreaterThan(40);
  });

  it('stands still in the air while the timer is paused; a clock has it finished, and a count up builds it', () => {
    const paused = at(60_000);
    expect(marbleView({ ...paused, t: paused.t + 4000 }).coming).toEqual(marbleView(paused).coming);
    const clock = { ...paused, left: null, share: 1 };
    expect(marbleView(clock).count).toBe(ALL);
    expect(marbleView({ ...clock, counted: 31_000 }).count).toBe(10);
    expect(marbleView({ ...clock, counted: 3_600_000 }).count).toBe(ALL);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = marbleView(at(30_000));
    for (let left = 29_984; left > -5000; left -= 16) {
      const now = marbleView(at(left));
      const said = `at ${String(left)}`;
      expect(Math.abs(now.flare - was.flare), said).toBeLessThan(0.1);
      expect(Math.abs(now.dawn - was.dawn), said).toBeLessThan(0.03);
      expect(Math.abs(now.petals - was.petals), said).toBeLessThan(0.02);
      expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
      for (const stone of now.coming) {
        const before = was.coming.find(({ n }) => n === stone.n);
        // One that was not there comes out of nothing; one that comes down is in its place by then.
        if (!before) expect(stone.way[3], said).toBeLessThan(0.02);
        else
          for (const [i, by] of [12, 40, 0.03, 0.12].entries())
            expect(Math.abs((stone.way[i] ?? 0) - (before.way[i] ?? 0)), said).toBeLessThan(by);
      }
      was = now;
    }
  });

  it('shows the arch and the time in it on a screen of any shape, and nothing beside or under its picture', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = marbleFrom(w, h);
      expect(Math.min(x, y), said).toBeGreaterThanOrEqual(0);
      expect(x + across, said).toBeLessThan(1.001);
      // The picture is never drawn out: as many points of it across as up.
      expect((across * 2560) / w, said).toBeCloseTo((up * 1440) / h, 5);
      for (const box of [marbleTime(at(60_000, w, h)), marbleNumber(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.95);
      }
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(marbleTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });
});
