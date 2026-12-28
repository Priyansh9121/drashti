import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { HOMES, litAt, valleyFrom, valleyNumber, valleyTime, valleyView } from './valley';
import { ROUND } from './valley-shaders';

/*
 * What is seen of the quiet valley (alpha.32): ten houses light their lamps one after another over the whole time; with each
 * of the last ten numbers one shines out, the lantern after zero; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 29, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'valley', label },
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
const lit = (f: ShowFrame, over = 0.2): number => valleyView(f).homes.filter((much) => much > over).length;

describe('snow on a quiet valley', () => {
  it('lights a house for each tenth of the time, low, and grows dark', () => {
    expect(lit(at(TOTAL), 0)).toBe(0);
    expect(lit(at(TOTAL / 2))).toBe(5);
    expect(lit(at(10_500))).toBe(10);
    expect(lit(at(10_500), 0.5)).toBe(0);
    let [homes, night] = [0, 0];
    for (let left = TOTAL; left > 0; left -= 500) {
      const now = valleyView(at(left));
      const count = now.homes.filter((much) => much > 0.2).length;
      expect(count - homes, `at ${String(left)}`).toBeOneOf([0, 1]);
      expect(now.night, `at ${String(left)}`).toBeGreaterThanOrEqual(night);
      [homes, night] = [count, now.night];
    }
    expect(night).toBeGreaterThan(0.99);
  });

  it('has one house shine out with each of the last ten numbers, the nearest last, and the lantern after zero', () => {
    for (let second = 9; second >= 0; second--) {
      const said = String(second + 1);
      expect(lit(at(second * 1000 + 995), 0.7), said).toBe(9 - second);
      expect(lit(at(second * 1000 + 300), 0.7), said).toBe(10 - second);
      const [x, y, much] = valleyView(at(second * 1000 + 580)).call;
      expect(HOMES, said).toContainEqual([x, y]);
      expect(much, said).toBeGreaterThan(0.9);
    }
    expect(valleyView(at(1300)).homes[0]).toBeLessThan(0.5);
    expect(valleyView(at(300)).homes[0]).toBeGreaterThan(0.95);
    expect(valleyView(at(10)).lantern).toBe(0);
    expect(valleyView(at(-1400)).lantern).toBeGreaterThan(0.9);
  });

  it('comes to rest in the end; a clock has its night with every lamp lit, and a count up lights them', () => {
    expect(valleyView(at(-4600))).toEqual(valleyView({ ...at(-4400), t: at(-4600).t }));
    const paused = at(60_000);
    const clock = { ...paused, left: null, share: 1 };
    expect(lit(clock, 0.6)).toBe(10);
    expect(valleyView(clock).night).toBe(1);
    expect(lit({ ...clock, counted: 95_000 })).toBe(4);
    expect(lit({ ...clock, counted: 3_600_000 })).toBe(10);
  });

  it('lights them in their order whatever the time’s length', () => {
    for (const total of [5000, 11_000, 15_000, 60_000, TOTAL, 3_600_000])
      for (let n = 1; n < HOMES.length; n++)
        expect(litAt(n, total), String(total)).toBeLessThanOrEqual(litAt(n - 1, total));
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = valleyView(at(30_000));
    for (let left = 29_984; left > -5000; left -= 16) {
      const now = valleyView(at(left));
      const said = `at ${String(left)}`;
      for (const [i, much] of now.homes.entries())
        expect(Math.abs(much - (was.homes[i] ?? 0)), said).toBeLessThan(0.06);
      expect(Math.abs(now.night - was.night), said).toBeLessThan(0.001);
      expect(Math.abs(now.lantern - was.lantern), said).toBeLessThan(0.03);
      expect(Math.abs(now.soft - was.soft), said).toBeLessThan(0.01);
      expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
      // Its light goes from house to house only while there is none.
      if (now.call[0] !== was.call[0]) expect(Math.min(now.call[2], 0.07), said).toBe(now.call[2]);
      expect(Math.abs(now.call[2] - was.call[2]), said).toBeLessThan(0.07);
      was = now;
    }
  });

  it('shows the village and the time on a screen of any shape, and nothing beside its picture', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1920, 1200],
      [1024, 768],
      [2560, 1080],
      [3840, 1080],
      [1080, 1920],
      [384, 216],
    ] as const) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = valleyFrom(w, h);
      expect(Math.min(x, y), said).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
      // The picture is never drawn out: as many points of it across as up.
      expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
      // The nearest house is always seen.
      expect(1235 / 1920 - x, said).toBeGreaterThan(0.05);
      expect(x + across - 1235 / 1920, said).toBeGreaterThan(0.05);
      expect(1 - 880 / 1080, said).toBeGreaterThan(y);
      for (const label of ['', 'Placeholder begins in']) {
        const time = valleyTime(at(60_000, w, h, label));
        for (const box of [time, valleyNumber(at(4500, w, h, label))]) {
          expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
          expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.95);
        }
        if (label !== '') expect(time.y / h, said).toBeGreaterThanOrEqual(LABEL_FOOT);
      }
    }
  });
});
