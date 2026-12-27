import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { ringsTime, ringsView } from './rings';
import { WIDE } from './rings-gl';

/*
 * Saturn's rings (alpha.32): we only sink while the time falls, never leap, Saturn never comes onto the time, and the end
 * comes to rest.
 */
const T0 = new Date(2026, 11, 27, 18, 0).getTime();
const TOTAL = 300_000;
const [W, H] = [1920, 1080];
const at = (left: number, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'rings', label },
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

/** Where Saturn begins, in points from the left, at a height of the picture: its outline is a little flatter than round. */
const edge = (f: ShowFrame, y: number): number => {
  const { saturn, horizon } = ringsView(f);
  const up = (horizon * H - y) / (0.9 * WIDE * H);
  return saturn * W - WIDE * H * Math.sqrt(Math.max(0, 1 - up * up));
};

describe('Saturn’s rings', () => {
  it('has us sink while the time falls, always over the rings, and Saturn beside the time', () => {
    let was = ringsView(at(TOTAL - 100)).high;
    for (let left = TOTAL - 1000; left > 0; left -= 500) {
      const { high } = ringsView(at(left));
      expect(high, String(left)).toBeLessThanOrEqual(was + 1e-9);
      expect(high, String(left)).toBeGreaterThan(0.4);
      was = high;
    }
    for (const label of ['', 'The sabha starts in'])
      for (const left of [TOTAL - 1000, 74_400, 0, -4000]) {
        const f = at(left, label);
        const time = ringsTime(f);
        expect(edge(f, time.y + time.h), `${label} ${String(left)}`).toBeGreaterThan(time.x + time.w);
        expect(time.y + time.h).toBeLessThan(ringsView(f).horizon * H);
        if (label) expect(time.y).toBeGreaterThanOrEqual(LABEL_FOOT * H);
      }
  });

  it('drifts on evenly, and rises without a leap', () => {
    let was = ringsView(at(12_000));
    for (let left = 11_984; left > -4000; left -= 16) {
      const now = ringsView(at(left));
      expect(now.along - was.along, String(left)).toBeGreaterThanOrEqual(-1e-9);
      expect(now.along - was.along, String(left)).toBeLessThan(0.03);
      expect(Math.abs(now.high - was.high), String(left)).toBeLessThan(0.06);
      expect(Math.abs(now.horizon - was.horizon), String(left)).toBeLessThan(0.004);
      expect(Math.abs(now.saturn - was.saturn), String(left)).toBeLessThan(0.004);
      was = now;
    }
  });
});
