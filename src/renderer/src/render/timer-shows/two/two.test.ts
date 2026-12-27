import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { showMoment } from '../moment';
import { twoTime, twoWorlds } from './two';

/*
 * Two worlds (alpha.32): they only ever draw nearer while the time falls, never onto the numbers between them; they
 * touch where no time stays; the sun is not there before zero.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, atZero: 'stay' | 'gone' = 'stay', w = 1920, h = 1080): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'two', atZero },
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

describe('two worlds', () => {
  it('draw nearer while the time falls, morning comes, and there is no sun before zero', () => {
    let was = twoWorlds(at(TOTAL - 100));
    for (let left = TOTAL - 1000; left > 0; left -= 500) {
      const now = twoWorlds(at(left));
      expect(now.apart, String(left)).toBeLessThanOrEqual(was.apart);
      expect(now.morning, String(left)).toBeGreaterThanOrEqual(was.morning);
      expect(now.light).toBe(0);
      was = now;
    }
    expect(was.morning).toBeGreaterThan(0.99);
  });

  it('never come onto the time that stands between them, nor onto a number alone', () => {
    for (const left of [200_000, 11_000, 9_500, 500, -900, -4000]) {
      const f = at(left);
      const high = twoTime(f).h * (left < 10_000 && left > 0 ? 1.4 : 1);
      expect(twoWorlds(f).apart * f.h, String(left)).toBeGreaterThan(high);
    }
  });

  it('come to rest without a leap', () => {
    let was = twoWorlds(at(200));
    for (let left = 184; left > -4000; left -= 16) {
      const now = twoWorlds({ ...at(left), text: 'any' });
      expect(Math.abs(now.apart - was.apart), String(left)).toBeLessThan(0.02);
      expect(Math.abs(now.light - was.light), String(left)).toBeLessThan(0.08);
      was = now;
    }
  });
});
