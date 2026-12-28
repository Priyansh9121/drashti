import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { circleNumber, circleTime, circleView, riseAt, standOf } from './circle';
import { ROUND } from './circle-shaders';

/*
 * What is seen of the circle of light: its light goes round evenly and closes, its sun comes up in the last minute, a point
 * is lit with each of the last ten numbers; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', message = false): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'circle', label, atZero: message ? 'message' : 'stay' },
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
  [384, 216],
] as const;

describe('Circle of light', () => {
  it('goes round as the time does, evenly, and is whole only at zero', () => {
    for (const left of [TOTAL, 200_000, 60_000, 10_000]) {
      const [gone, closes] = circleView(at(left)).gone;
      expect(gone).toBeCloseTo(1 - left / TOTAL, 5);
      expect(closes).toBe(0);
    }
    expect(circleView(at(500)).gone[1]).toBeLessThan(1);
    expect(circleView(at(-10)).gone.slice(0, 2)).toEqual([1, 1]);
    const clock = { ...at(60_000), left: null, share: 1 };
    expect(circleView(clock).gone.slice(0, 2)).toEqual([1, 1]);
  });

  it('breaks the day while the time says 1:00, and has the sun up from 0:59 to 0:10, evenly and once', () => {
    expect(riseAt(60_000)).toEqual({ day: 0, up: 0 });
    expect(riseAt(59_000)).toEqual({ day: 1, up: 0 });
    for (const left of [10_000, 4000, 0, -END_MS, null]) expect(riseAt(left)).toEqual({ day: 1, up: 1 });
    for (let left = 58_000; left >= 10_000; left -= 1000)
      expect(riseAt(left).up - riseAt(left + 1000).up).toBeCloseTo(1 / 49, 6);
    // Behind the hills until then, and whole over them after.
    expect(circleView(at(59_000)).sun[1]).toBe(0);
    expect(circleView(at(10_000)).sun[1]).toBe(1);
  });

  it('lights a point with each of the last ten numbers, and never one before', () => {
    expect(circleView(at(10_001)).run[2]).toBe(0);
    for (let second = 10; second > 0; second--)
      expect(Math.ceil(circleView(at(second * 1000 - 20)).run[2]), String(second)).toBe(11 - second);
  });

  it('sends the sun up out of the ring under a message, and the ring is gone', () => {
    const end = circleView(at(-END_MS, 1920, 1080, '', true));
    expect(end.ring[3]).toBe(0);
    expect(end.sun[2]).toBe(0);
    expect(end.light).toBe(1);
    expect(end.calm[1]).toBe(1);
    expect(circleView(at(-END_MS)).ring[3]).toBe(1);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    for (const message of [false, true]) {
      let was = circleView(at(62_000, 1920, 1080, '', message));
      for (let left = 61_984; left > -END_MS - 500; left -= 16) {
        const now = circleView(at(left, 1920, 1080, '', message));
        const said = `at ${String(left)}, ${message ? 'a message' : 'none'}`;
        const steps = (list: (of: typeof now) => readonly number[]): number =>
          Math.max(...list(now).map((v, i) => Math.abs(v - (list(was)[i] ?? NaN))));
        expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
        expect(
          steps((of) => [of.day, of.light, of.calm[1], of.ring[3], of.sun[1], of.sun[2]]),
          said,
        ).toBeLessThan(0.05);
        expect(Math.abs(now.sun[0] - was.sun[0]), said).toBeLessThan(11);
        expect(
          steps((of) => of.gone),
          said,
        ).toBeLessThan(0.02);
        expect(
          steps((of) => of.parts.slice(0, 3)),
          said,
        ).toBeLessThan(0.03);
        expect(
          steps((of) => [of.run[1], of.run[3]]),
          said,
        ).toBeLessThan(0.08);
        was = now;
      }
    }
  });

  it('has the ring whole on a screen of any shape, the time in it over the sun, and clear of a label', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in']) {
        const said = `${String(w)} by ${String(h)}, ${label}`;
        const f = at(60_000, w, h, label);
        const { from, x, y, r, sun } = standOf(f);
        const [left, foot, across, up] = from;
        expect(Math.min(left, foot), said).toBeGreaterThanOrEqual(0);
        expect(left + across, said).toBeLessThan(1.001);
        // The picture is never drawn out: as many points of it across as up.
        expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
        const size = w / (across * 1920);
        const high = (py: number): number => h - (1080 - py - foot * 1080) * size;
        const middle = (x - left * 1920) * size;
        expect(middle - r * size, said).toBeGreaterThan(0.02 * w);
        expect(high(y - r), said).toBeGreaterThan((label ? LABEL_FOOT - 0.03 : 0.01) * h);
        expect(high(y + r), said).toBeLessThan(0.97 * h);
        for (const [box, wide] of [
          [circleTime(f), 2.16],
          [circleNumber(at(4500, w, h, label)), 1.24],
        ] as const) {
          expect(box.h / h, said).toBeGreaterThan(0.13);
          expect(box.y + 0.9 * box.h, said).toBeLessThan(high(sun.y - sun.r));
          // The digits' corners are within the ring.
          for (const corner of [box.y + 0.1 * box.h, box.y + 0.9 * box.h])
            expect(Math.hypot((wide * box.h) / 2, corner - high(y)), said).toBeLessThan(0.93 * r * size);
        }
      }
  });
});
