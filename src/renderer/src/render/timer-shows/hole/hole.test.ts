import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { showMoment } from '../moment';
import { holeFrom, holeNumber, holeTime, holeView } from './hole';
import { ROUND } from './hole-gl';
import { WAY } from './hole-shaders';

/*
 * What is seen of the black hole (alpha.32): the whole of it while the time stands in the sky beside it, near for the
 * last ten numbers, which stand in its dark, and the whole again after zero; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'hole' },
      timer: {
        id: 't',
        name: '',
        kind: 'countdown',
        durationMs: TOTAL,
        targetTime: null,
        allowsOverrun: false,
        startedAt: T0,
        pausedAt: null,
        elapsedMs: 0,
        running: true,
        status: 'running',
        pausedMs: 0,
      },
      shownAt: T0 - 700,
      style: null,
    } as unknown as Parameters<typeof showMoment>[0],
    T0 + TOTAL - left,
    w,
    h,
  );

/** How far the fine ring stands from the middle of the hole, as a part of the picture's height, where it is seen whole. */
const RING = 0.293;

describe('black hole', () => {
  it('is whole while the time stands, near for the last ten, and whole again after zero', () => {
    expect(holeView(at(60_000)).near).toBe(1);
    expect(holeView(at(9_100)).near).toBeGreaterThan(1.6);
    expect(holeView(at(1_000)).near).toBeGreaterThan(1.6);
    expect(holeView(at(-2_000)).near).toBe(1);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = holeView(at(12_000));
    for (let left = 11_984; left > -4000; left -= 16) {
      const now = holeView(at(left));
      expect(Math.abs(now.near - was.near), `near at ${String(left)}`).toBeLessThan(0.02);
      expect(Math.abs(now.place[0] - was.place[0]), `across at ${String(left)}`).toBeLessThan(0.01);
      expect(Math.abs(now.place[1] - was.place[1]), `height at ${String(left)}`).toBeLessThan(0.01);
      expect(Math.abs(now.wave[1] - was.wave[1]), `light at ${String(left)}`).toBeLessThan(0.05);
      expect((now.age - was.age + ROUND) % ROUND, `gas at ${String(left)}`).toBeCloseTo(0.016, 3);
      was = now;
    }
  });

  it('sends its wave of light only after zero, and once', () => {
    expect(holeView(at(500)).wave[1]).toBe(0);
    expect(holeView(at(-950)).wave[1]).toBeGreaterThan(1.5);
    expect(holeView(at(-3_000)).wave[1]).toBeCloseTo(0);
  });

  it('has its numbers in the dark: beside the hole, then inside its ring', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1366, 768],
      [640, 360],
    ] as const) {
      const far = at(60_000, w, h);
      const time = holeTime(far);
      const whole = holeView(far);
      // The corner of the time that is nearest to the hole is still outside its ring.
      expect(
        Math.hypot(time.x + time.w - whole.place[0] * w, time.y + time.h - (1 - whole.place[1]) * h) / h,
      ).toBeGreaterThan(RING);
      const last = at(4_500, w, h);
      const { near, place } = holeView(last);
      const box = holeNumber(last);
      // A number is no wider than it is high, and "10" is not a third wider.
      for (const x of [w / 2 - box.h * 0.65, w / 2 + box.h * 0.65])
        for (const y of [box.y, box.y + box.h])
          expect(Math.hypot(x - place[0] * w, y - (1 - place[1]) * h) / h).toBeLessThan(RING * near);
    }
  });

  it('never looks past its picture, on a screen of any shape', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1920, 1200],
      [1024, 768],
      [2560, 1080],
      [3840, 1080],
      [1080, 1920],
    ] as const)
      for (let left = 11_000; left > -2000; left -= 100) {
        const [x, y, across, up] = holeFrom(w, h, 4416 / 2408, holeView(at(left, w, h)));
        expect(Math.min(x, y), `${String(w)} by ${String(h)} at ${String(left)}`).toBeGreaterThan(-0.001);
        expect(Math.max(x + across, y + up), `${String(w)} by ${String(h)} at ${String(left)}`).toBeLessThan(
          1.001,
        );
      }
  });

  it('comes round to itself: its round is a whole number of its ways', () => {
    expect(ROUND % WAY).toBe(0);
  });
});
