import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { auroraTime, night } from './aurora';

/*
 * Northern lights (alpha.32): the lights only grow while the time falls, without a leap, and keep the most for zero; then they
 * stay as they are.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'aurora', label },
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
    W,
    H,
  );

describe('Northern lights', () => {
  it('has them grow while the time falls, fill the sky after zero, and stay', () => {
    let was = night(at(TOTAL - 16)).far;
    expect(was).toBeLessThan(0.2);
    for (let left = TOTAL - 32; left > -4000; left -= 16) {
      const { far } = night(at(left));
      expect(far, String(left)).toBeGreaterThanOrEqual(was - 1e-9);
      expect(far - was, String(left)).toBeLessThan(0.01);
      if (left > 0) expect(far, String(left)).toBeLessThan(0.85);
      was = far;
    }
    expect(was).toBe(1);
    expect(night(at(-END_MS - 100)).far).toBe(night(at(-END_MS)).far);
  });

  it('has the time in the sky, over the trees and under the lowest line of a label', () => {
    for (const label of ['', 'The sabha starts in']) {
      const time = auroraTime(at(74_400, label));
      expect(time.y + time.h).toBeLessThan(0.5 * H);
      if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
    }
  });
});
