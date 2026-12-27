import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { twoTime, twoWorlds } from './two';

/*
 * Two worlds (alpha.32): the other one only comes nearer while the time falls, and the morning on, without a leap; it is there
 * a moment after zero, and then stands. The time never stands over it nor under a label's lowest line.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'two', label },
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

describe('Two worlds', () => {
  it('has the other world come nearer without a leap, and stand after zero', () => {
    let was = twoWorlds(at(TOTAL - 16));
    expect(was.rise).toBeLessThan(0.01);
    for (let left = TOTAL - 32; left > -4000; left -= 16) {
      const now = twoWorlds(at(left));
      for (const what of ['far', 'rise'] as const) {
        expect(now[what], String(left)).toBeGreaterThanOrEqual(was[what] - 1e-9);
        expect(now[what] - was[what], String(left)).toBeLessThan(0.01);
      }
      was = now;
    }
    expect([was.far, was.rise]).toEqual([1, 1]);
    expect(twoWorlds(at(-END_MS - 100)).rise).toBe(twoWorlds(at(-END_MS)).rise);
  });

  it('has the time in the open sky: beside the other world, over the clouds, under a label', () => {
    for (const label of ['', 'The sabha starts in']) {
      const time = twoTime(at(74_400, label));
      expect(time.x + time.w).toBeLessThan(0.5 * W);
      expect(time.y + time.h).toBeLessThan(0.55 * H);
      if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
    }
  });
});
