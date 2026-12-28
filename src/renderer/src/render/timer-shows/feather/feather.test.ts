import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { featherFrom, featherNumber, featherTime, featherView } from './feather';
import { ROUND } from './feather-shaders';

/*
 * What is seen of the peacock feather (alpha.32): how far the light has come round is how much time is gone; each of the last
 * ten numbers wakes one more part of it; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'feather', label },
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
  [1200, 1200],
  [1080, 1920],
  [384, 216],
] as const;

describe('peacock feather', () => {
  it('has the light go round it as the time goes, and down before the last ten', () => {
    expect(featherView(at(TOTAL)).light).toBeCloseTo(0.12, 2);
    let was = 0;
    for (let left = TOTAL; left > 0; left -= 250) {
      const { light } = featherView(at(left));
      expect(light, `at ${String(left)}`).toBeGreaterThanOrEqual(was);
      was = light;
    }
    expect(featherView(at(14_500)).light).toBeCloseTo(2, 2);
    expect(featherView(at(10_050)).light).toBe(3);
  });

  it('wakes one more part with each of the last ten numbers, from its foot to the tip, then its rings from outside', () => {
    for (let n = 10; n >= 1; n--) {
      const [low, high, outer, inner] = featherView(at(n * 1000 - 500)).wake;
      if (n > 3) expect(high, String(n)).toBeGreaterThan(low);
      else expect(inner, String(n)).toBeLessThan(outer);
      if (n === 1) break;
      // The next one begins where this one ends.
      const next = featherView(at(n * 1000 - 1500)).wake;
      expect([next[0], next[2]], String(n)).toEqual([high, inner]);
    }
  });

  it('has a number’s light run out and be gone within its second', () => {
    for (let n = 10; n >= 1; n--) {
      const [from, weak] = featherView(at(n * 1000 - 1)).run;
      expect(from).toBeLessThan(-0.3);
      expect(weak).toBeLessThan(0.01);
      expect(featherView(at(n * 1000 - 400)).run[1]).toBeGreaterThan(0.9);
      const [to, gone] = featherView(at(n * 1000 - 980)).run;
      expect(to).toBeCloseTo(1.35, 3);
      expect(gone).toBe(0);
    }
  });

  it('opens at zero, goes down, and then keeps its light', () => {
    const [, , before] = featherView(at(-1)).run;
    expect(before).toBeLessThan(-0.1);
    expect(featherView(at(-1100)).run[2]).toBeGreaterThan(1.1);
    expect(featherView(at(-1100)).run[3]).toBe(0);
    const end = featherView(at(-4400));
    expect(end.run[3]).toBe(1);
    const { age, turned, ...later } = featherView(at(-4600));
    expect(end).toEqual({ ...later, age: end.age, turned: end.turned });
    expect(age).toBeGreaterThan(end.age);
    expect(Math.abs(turned)).toBeLessThanOrEqual(1);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    for (const total of [TOTAL, 12_000, 8000]) {
      let was = featherView(at(Math.min(30_000, total), 1920, 1080, '', total));
      for (let left = Math.min(30_000, total) - 16; left > -5000; left -= 16) {
        const now = featherView(at(left, 1920, 1080, '', total));
        const said = `at ${String(left)} of ${String(total)}`;
        expect(Math.abs(now.light - was.light), said).toBeLessThan(0.02);
        expect(Math.abs(now.turned - was.turned), said).toBeLessThan(0.02);
        expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
        expect(Math.abs(now.run[1] - was.run[1]), said).toBeLessThan(0.2);
        expect(Math.abs(now.run[3] - was.run[3]), said).toBeLessThan(0.05);
        // A light that begins anew does so before the shaft, where none is seen.
        if (now.run[0] > was.run[0] && was.run[0] > -0.9)
          expect(now.run[0] - was.run[0], said).toBeLessThan(0.06);
        was = now;
      }
    }
  });

  it('goes there and back for a clock and a count up, which have no end', () => {
    const clock = { ...at(60_000), left: null, share: 1 };
    for (let t = 0; t < 960_000; t += 7000) {
      expect(featherView({ ...clock, t }).light).toBeGreaterThanOrEqual(0.19);
      expect(featherView({ ...clock, t }).light).toBeLessThanOrEqual(2);
    }
    const paused = { ...clock, counted: 31_000 };
    expect(featherView({ ...paused, t: paused.t + 4000 }).light).toBe(featherView(paused).light);
  });

  it('keeps the time beside the feather, or above it on an upright screen, whatever its shape', () => {
    for (const label of ['', 'Placeholder begins in'])
      for (const [w, h] of SCREENS) {
        const said = `${String(w)} by ${String(h)} ${label}`;
        const [x, y, across, high] = featherFrom(w, h);
        // The picture is never drawn out, and a little of it is left at its edges for the sway.
        expect(across / w, said).toBeCloseTo(high / h, 5);
        expect(x, said).toBeGreaterThan(20);
        expect(y + high, said).toBeLessThanOrEqual(1061);
        for (const box of [featherTime(at(60_000, w, h, label)), featherNumber(at(4500, w, h, label))]) {
          expect(box.x / w, said).toBeGreaterThan(0.05);
          expect((box.x + box.w) / w, said).toBeLessThan(0.98);
          expect((box.y + box.h) / h, said).toBeLessThan(0.95);
          expect(box.h / h, said).toBeGreaterThan(0.09);
          const beside = x + (box.x / w) * across > 1060;
          const above = y + ((box.y + box.h) / h) * high < 1;
          expect(beside || above, said).toBe(true);
        }
        if (label)
          expect(featherTime(at(60_000, w, h, label)).y / h, said).toBeGreaterThanOrEqual(LABEL_FOOT);
      }
  });
});
