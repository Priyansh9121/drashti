import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { mandirFrom, mandirTime, mandirView } from './mandir';
import type { MandirSeen } from './mandir-gl';
import { DIYAS, FINIALS } from './mandir-parts';
import { FLAGS, FLAMES, KALASHES, ROUND } from './mandir-shaders';

/*
 * What is seen of the mandir (alpha.32): it is built as the time goes and stands whole ten seconds before zero; a kalash
 * turns to gold with each of the last numbers; the sun comes at zero; the time never stands over the stone.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
interface Asked {
  w?: number;
  h?: number;
  label?: string;
  total?: number;
  message?: boolean;
}
const at = (
  left: number,
  { w = 1920, h = 1080, label = '', total = TOTAL, message = false }: Asked = {},
): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'mandir', label, atZero: message ? 'message' : 'stay' },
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
/** The view as it is now: the show writes the next into the same one. */
const view = (f: ShowFrame): MandirSeen => structuredClone(mandirView(f));
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [1080, 1080],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;
const GREAT = FINIALS.findIndex(({ second }) => second === 0);

describe('mandir', () => {
  it('is told of as many flames, kalashes and flags as the chip draws', () => {
    expect(DIYAS.length).toBe(FLAMES);
    expect(FINIALS.length).toBe(KALASHES);
    expect(FINIALS.filter(({ pole }) => pole).length).toBe(FLAGS);
  });

  it('is built as the time goes, and stands whole ten seconds before zero', () => {
    expect(view(at(TOTAL)).built).toBeCloseTo(0.22, 5);
    let was = 0;
    for (let left = TOTAL; left > 10_000; left -= 500) {
      const { built } = view(at(left));
      expect(built, `at ${String(left)}`).toBeGreaterThan(was);
      was = built;
    }
    for (const total of [5000, 10_000, 15_000, 60_000, TOTAL, 3_600_000]) {
      const seen = view(at(Math.min(total, 10_000), { total }));
      expect(seen.built, String(total)).toBeGreaterThanOrEqual(1);
      expect(Math.min(...seen.there), String(total)).toBe(1);
    }
  });

  it('turns a kalash to gold with each of the last ten numbers, its flag going up, and the great one at zero', () => {
    for (let second = 10; second > 0; second--) {
      const before = view(at(second * 1000 + 20));
      const after = view(at(second * 1000 - 500));
      FINIALS.forEach((one, i) => {
        const said = `${String(second)}, that of ${String(one.second)}`;
        expect(before.gold[i], said).toBe(one.second > second ? 1 : 0);
        expect(after.gold[i], said).toBe(one.second >= second ? 1 : 0);
        expect((after.up[i] ?? 0) > 0, said).toBe(one.second >= second);
      });
    }
    expect(view(at(20)).gold[GREAT]).toBe(0);
    expect(view(at(-500)).gold[GREAT]).toBe(1);
  });

  it('has the first sun at zero, from the great kalash down, and rests', () => {
    expect(view(at(20)).sun).toBeGreaterThan(100);
    expect(view(at(-1200)).sun).toBeLessThan(view(at(-800)).sun);
    const end = view(at(-3200));
    expect(end.sun).toBeCloseTo(-12, 0);
    expect(view(at(-9000))).toEqual({ ...end, age: expect.any(Number) as number });
  });

  it('stands finished under a clock, and still while the timer is paused', () => {
    const paused = at(60_000);
    const seen = view(paused);
    expect(view({ ...paused, t: paused.t + 4000 })).toEqual({ ...seen, age: expect.any(Number) as number });
    const clock = view({ ...paused, left: null, share: 1 });
    expect(clock.built).toBeGreaterThan(1);
    expect([Math.min(...clock.gold), clock.petals, clock.dawn]).toEqual([1, 0, 1]);
    expect(clock.sun).toBeCloseTo(-12, 5);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    for (const message of [false, true]) {
      let was = view(at(14_000, { message }));
      for (let left = 13_984; left > -5000; left -= 16) {
        const now = view(at(left, { message }));
        const said = `at ${String(left)}`;
        for (const [key, by] of [
          ['dawn', 0.02],
          ['lit', 0.02],
          ['lamps', 0.02],
          ['sun', 2],
          ['x', 25],
          ['y', 20],
          ['h', 20],
        ] as const)
          expect(Math.abs(now[key] - was[key]), `${key} ${said}`).toBeLessThan(by);
        for (const key of ['there', 'gold', 'up', 'gleam'] as const)
          now[key].forEach((v, i) => {
            expect(Math.abs(v - (was[key][i] ?? 0)), `${key} ${said}`).toBeLessThan(0.08);
          });
        expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
        was = now;
      }
    }
  });

  it('has the whole mandir and the time beside or above it on a screen of any shape', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in']) {
        const said = `${String(w)} by ${String(h)} ${label}`;
        const f = at(60_000, { w, h, label });
        const from = mandirFrom(f, 0);
        expect(from.w / w, said).toBeCloseTo(from.h / h, 5);
        // Its whole width, from the great flag's pole to the court's end.
        expect(from.x, said).toBeLessThan(120);
        expect(from.x + from.w, said).toBeGreaterThan(1470);
        expect(from.y, said).toBeLessThanOrEqual(0);
        expect(from.y + from.h, said).toBeCloseTo(1080, 5);
        const time = mandirTime(f);
        expect(Math.min(time.x / w, time.y / h), said).toBeGreaterThan(0.04);
        expect((time.x + time.w) / w, said).toBeLessThan(0.97);
        if (label !== '') expect(time.y / h, said).toBeGreaterThanOrEqual(LABEL_FOOT);
        // In the picture's points: under it no flag, or no part of the great shikhar.
        const [left, foot] = [from.x + (time.x / w) * from.w, from.y + ((time.y + time.h) / h) * from.h];
        const clear = foot < 73 || (left >= 900 && foot <= 385) || left >= 1280;
        expect(clear, said).toBe(true);
      }
  });
});
