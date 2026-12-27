import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { greatBox } from '../kit';
import { showMoment } from '../moment';
import { holeTime, holeView } from './hole';

/*
 * What is seen of the black hole (alpha.32): the whole of it while the time stands under it, near for the last ten
 * numbers, which stand in its dark, and the whole again after zero; no leap from one picture to the next.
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

describe('black hole', () => {
  it('is whole while the time stands, near for the last ten, and whole again after zero', () => {
    expect(holeView(at(60_000)).near).toBe(1);
    expect(holeView(at(9_100)).near).toBeGreaterThan(1.85);
    expect(holeView(at(1_000)).near).toBeGreaterThan(2.1);
    expect(holeView(at(-2_000)).near).toBe(1);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = holeView(at(12_000));
    for (let left = 11_984; left > -4000; left -= 16) {
      const now = holeView(at(left));
      expect(Math.abs(now.near - was.near), `near at ${String(left)}`).toBeLessThan(0.05);
      expect(Math.abs(now.up - was.up), `height at ${String(left)}`).toBeLessThan(0.02);
      const turned = (now.age - was.age + 1) % 1;
      expect(turned, `gas at ${String(left)}`).toBeLessThan(0.004);
      was = now;
    }
  });

  it('is darkest where the numbers stand: under the time, then in the middle', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1024, 768],
      [640, 360],
    ] as const) {
      const far = at(60_000, w, h);
      const time = holeTime(far);
      expect(holeView(far).quiet[0]).toBeCloseTo(0);
      expect(holeView(far).quiet[1]).toBeCloseTo(1 - ((time.y + time.h / 2) / h) * 2);
      const near = at(4_500, w, h);
      const great = greatBox(near);
      expect(holeView(near).quiet[1]).toBeCloseTo(1 - ((great.y + great.h / 2) / h) * 2, 1);
      expect(holeView(near).quiet[4]).toBeGreaterThan(0.75);
    }
  });
});
