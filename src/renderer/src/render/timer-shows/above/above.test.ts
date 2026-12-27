import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { aboveTime, morning } from './above';

/*
 * Above the clouds (alpha.32): the morning only comes on while the time falls, without a leap; the sun stays under the far
 * clouds until zero, comes up after it, and then stands.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'above', label },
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

describe('Above the clouds', () => {
  it('has the light come on while the time falls, and the sun come up only after zero, to stand', () => {
    let was = morning(at(TOTAL - 16));
    expect(was.far).toBeLessThan(0.01);
    for (let left = TOTAL - 32; left > -4000; left -= 16) {
      const now = morning(at(left));
      expect(now.far, String(left)).toBeGreaterThanOrEqual(was.far - 1e-9);
      expect(now.far - was.far, String(left)).toBeLessThan(0.01);
      expect(now.rise, String(left)).toBeGreaterThanOrEqual(was.rise - 1e-9);
      expect(now.rise - was.rise, String(left)).toBeLessThan(0.001);
      // Its disc reaches 0.0165 to each side: all of it under the clouds' edge.
      if (left > 0) expect(now.rise, String(left)).toBeLessThan(-0.0165);
      was = now;
    }
    expect(was.far).toBe(1);
    expect(was.rise).toBeGreaterThan(0.0165);
    expect(morning(at(-END_MS - 100)).rise).toBe(morning(at(-END_MS)).rise);
  });

  it('has the time in the sky, over the clouds and under the lowest line of a label', () => {
    for (const label of ['', 'The sabha starts in']) {
      const time = aboveTime(at(74_400, label));
      expect(time.y + time.h).toBeLessThan(0.58 * H);
      if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
    }
  });
});
