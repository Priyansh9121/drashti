import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { hourglassFrom, hourglassNumber, hourglassTime, hourglassView } from './hourglass';
import { ROUND } from './hourglass-shaders';

/*
 * What is seen of the hourglass (alpha.32): how much sand is above is how much time there is; it stands still while the timer
 * is paused; the last grain falls after zero and no sand is above any more; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'hourglass', label },
      timer: {
        id: 't',
        name: '',
        kind: 'countdown',
        durationMs: TOTAL,
        targetTime: null,
        allowsOverrun: false,
        startedAt: T0,
        elapsedMs: 0,
      },
      shownAt: T0 - 700,
      style: null,
    },
    T0 + TOTAL - left,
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

/** Where the glass begins in the picture, a part of it from the left; and its neck, in points from the top. */
const GLASS = 0.58;
const NECK = 719.3;

describe('golden hourglass', () => {
  it('has as much sand above as there is time left, and the rest below', () => {
    let was = hourglassView(at(TOTAL));
    expect(was.level + was.part).toBe(0);
    for (let left = TOTAL - 1000; left > 0; left -= 1000) {
      const now = hourglassView(at(left));
      const said = `at ${String(left)}`;
      expect(now.level + now.part, said).toBeCloseTo(6 * (1 - left / TOTAL), 5);
      // The one above goes down, the one below comes up.
      expect(now.top[0], said).toBeGreaterThan(was.top[0]);
      expect(now.heaps[0][0], said).toBeLessThan(was.heaps[0][0]);
      was = now;
    }
    expect(hourglassView(at(1)).top[0]).toBeLessThan(NECK);
    expect(hourglassView(at(-1)).top[1]).toBe(0);
  });

  it('runs with the time, so that a paused one stands still, and a clock’s runs on', () => {
    const paused = at(60_000);
    expect(hourglassView({ ...paused, t: paused.t + 4000 }).run).toBe(hourglassView(paused).run);
    const clock = { ...paused, left: null, share: 1 };
    expect(hourglassView(clock).level + hourglassView(clock).part).toBe(3);
    expect(hourglassView({ ...clock, t: clock.t + 4000 }).run).not.toBe(hourglassView(clock).run);
    const counting = { ...clock, counted: 8000 };
    expect(hourglassView({ ...counting, t: clock.t + 4000 }).run).toBe(hourglassView(counting).run);
  });

  it('sends a light down it with each of the last ten numbers, and no other', () => {
    expect(hourglassView(at(10_500)).light).toBeLessThan(0);
    for (let second = 9; second >= 0; second--) {
      expect(hourglassView(at(second * 1000 + 990)).light, String(second)).toBeLessThan(200);
      expect(hourglassView(at(second * 1000 + 20)).light, String(second)).toBeGreaterThan(1390);
    }
    expect(hourglassView(at(-500)).light).toBeLessThan(0);
  });

  it('lets the last grain fall after zero, and then the sun come through', () => {
    for (const left of [60_000, 5000, 20]) {
      const { out, last, flare } = hourglassView(at(left));
      expect([out, last, flare]).toEqual([-1, 0, 0]);
    }
    expect(hourglassView(at(-300)).last).toBe(0);
    expect(hourglassView(at(-900)).last).toBeGreaterThan(NECK);
    expect(hourglassView(at(-900)).flare).toBe(0);
    const end = hourglassView(at(-4400));
    expect(end.last).toBe(0);
    expect(end.flare).toBeGreaterThan(0.3);
    expect(hourglassView(at(-4600)).flare).toBe(end.flare);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = hourglassView(at(30_000));
    for (let left = 29_984; left > -5000; left -= 16) {
      const now = hourglassView(at(left));
      const said = `at ${String(left)}`;
      expect(Math.abs(now.near - was.near), said).toBeLessThan(0.002);
      expect(Math.abs(now.flare - was.flare), said).toBeLessThan(0.07);
      expect(Math.abs(now.heaps[0][0] - was.heaps[0][0]), said).toBeLessThan(0.1);
      expect((now.age - was.age + ROUND) % ROUND, said).toBeCloseTo(0.016, 3);
      expect((now.run - was.run + ROUND) % ROUND, said).toBeLessThan(0.017);
      was = now;
    }
  });

  it('never looks past its picture, and has its numbers beside the glass, on a screen of any shape', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      for (let left = 11_000; left > -3000; left -= 100) {
        const [x, y, across, up] = hourglassFrom(w, h, hourglassView(at(left, w, h)).near);
        expect(Math.min(x, y), said).toBeGreaterThan(-0.001);
        expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
      }
      const [x, , across] = hourglassFrom(w, h, 1);
      for (const box of [hourglassTime(at(60_000, w, h)), hourglassNumber(at(4500, w, h))])
        expect((box.x + box.w) / w, said).toBeLessThan((GLASS - x) / across + 0.01);
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(hourglassTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });
});
