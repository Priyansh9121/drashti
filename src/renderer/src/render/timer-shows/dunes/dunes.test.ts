import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import { END_MS, type ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { CREST } from './crest';
import { dunesFrom, dunesNumber, dunesTime, dunesView, GUSTS, noView } from './dunes';
import { CREST_POINTS, ROUND } from './dunes-shaders';

/*
 * What is seen of the dunes (alpha.32): the sun goes down with the time; a gust with each of the last ten numbers, then a
 * calm, and the greatest gust at zero; nothing hangs in the air once it rests; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'dunes', label },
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
const view = (f: ShowFrame) => dunesView(f, noView());
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;

describe('desert dunes', () => {
  it('has the sun go down with the time, and never up again', () => {
    let was = Infinity;
    for (let left = TOTAL; left > -END_MS; left -= 500) {
      const { sun } = view(at(left));
      expect(sun, `at ${String(left)}`).toBeLessThanOrEqual(was);
      was = sun;
    }
    expect(view(at(TOTAL)).sun - view(at(20)).sun).toBeGreaterThan(5);
  });

  it('has a stronger gust with each number from 10 to 4, a calm from 3 to 1, and the greatest at zero', () => {
    const [zero, ...numbers] = GUSTS;
    expect(numbers).toHaveLength(10);
    for (let n = 9; n >= 4; n--) expect(numbers[n - 1], String(n)).toBeGreaterThan(numbers[n] ?? 0);
    for (let n = 3; n >= 1; n--) expect(numbers[n - 1], String(n)).toBeLessThan(0.4);
    expect(zero).toBeGreaterThan(Math.max(...numbers));
  });

  it('tells the gusts the time to zero, and rests with no sand in the air', () => {
    expect(view(at(9400)).togo).toBeCloseTo(9.4);
    expect(view(at(-1000)).togo).toBeCloseTo(-1);
    const end = view(at(-END_MS));
    expect(end.wind + end.last).toBeCloseTo(0);
    expect(view(at(-END_MS - 5000))).toEqual({ ...end, age: expect.any(Number) as number });
  });

  it('keeps the light of the hour while the timer is paused; a clock and a count up have no gusts', () => {
    const paused = at(60_000);
    expect(view({ ...paused, t: paused.t + 4000 })).toEqual({
      ...view(paused),
      age: expect.any(Number) as number,
    });
    const clock = view({ ...paused, left: null, share: 1 });
    expect(clock.togo).toBeGreaterThan(100);
    expect(clock.wind).toBe(1);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = view(at(30_000));
    for (let left = 29_984; left > -5000; left -= 16) {
      const now = view(at(left));
      const said = `at ${String(left)}`;
      for (const [key, by] of [
        ['sun', 0.02],
        ['low', 0.01],
        ['late', 0.01],
        ['wind', 0.03],
        ['last', 0.05],
        ['togo', 0.017],
      ] as const)
        expect(Math.abs(now[key] - was[key]), `${key} ${said}`).toBeLessThan(by);
      expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
      was = now;
    }
  });

  it('knows the crest from our feet on, each point farther along it', () => {
    expect(CREST).toHaveLength(CREST_POINTS);
    CREST.slice(1).forEach(([, , , , along], i) => {
      expect(along, String(i)).toBeGreaterThan(CREST[i]?.[4] ?? 0);
    });
  });

  it('shows the time in the shade on a screen of any shape, and nothing beside or under its picture', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = dunesFrom(w, h);
      expect(Math.min(x, y), said).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
      // The picture is never drawn out: as many points of it across as up.
      expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
      for (const box of [dunesTime(at(60_000, w, h)), dunesNumber(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.96);
      }
      const named = dunesTime(at(60_000, w, h, 'Placeholder begins in'));
      expect(named.y / h, said).toBeGreaterThanOrEqual(LABEL_FOOT);
    }
  });
});
