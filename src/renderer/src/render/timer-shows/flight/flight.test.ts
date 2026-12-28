import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { MOST } from './flight-shaders';
import { banksAt, cranesAt, firsAt, hillsAt, things } from './flight-things';
import { flightNumber, flightTime, INSIDE, nearOf, wayAt } from './flight-way';

/*
 * What is seen of the flight to sunrise: one story for a timer of any length, a step of the morning with each of the last
 * ten numbers, the sun after zero; and no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'flight', label },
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
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;
/** All that a digit's height is asked of here. */
const ctx = {
  font: '',
  measureText: () => ({ actualBoundingBoxAscent: 72 }),
} as unknown as CanvasRenderingContext2D;

describe('the flight to sunrise', () => {
  it('tells the whole of its story in one minute as in one hour', () => {
    for (let i = 0; i <= 200; i++) {
      // The last ten seconds are of the same length in both.
      const gone = (i / 200) * 0.83;
      const [short, long] = [60_000, 3_600_000].map((total) =>
        wayAt(at(total * (1 - gone), 1920, 1080, '', total)),
      );
      for (const key of ['day', 'glow', 'up', 'over', 'grey', 'moon', 'lamps', 'cranes', 'land'] as const)
        expect(Number(short?.[key]), `${key} at ${String(gone)}`).toBeCloseTo(Number(long?.[key]), 2);
    }
    expect(wayAt(at(TOTAL)).land).toBe(false);
    expect(wayAt(at(1)).along).toBeCloseTo(0, 2);
  });

  it('goes from the clouds to the valley where nothing is seen but cloud', () => {
    for (let left = TOTAL; left > 0; left -= 100) {
      const now = wayAt(at(left));
      if (now.land !== wayAt(at(left + 100)).land) expect(now.grey).toBe(1);
    }
    expect(wayAt(at(TOTAL * (1 - INSIDE))).grey).toBe(1);
  });

  it('has the morning come one step with each of the last ten numbers, and the sun only after zero', () => {
    for (let n = 9; n >= 1; n--) {
      const [stood, come] = [wayAt(at(n * 1000 + 5)), wayAt(at((n - 1) * 1000 + 400))];
      expect(come.glow - stood.glow, String(n)).toBeGreaterThan(0.045);
      expect(come.gold, String(n)).toBeLessThan(stood.gold);
      expect(come.line, String(n)).toBeLessThan(stood.line);
      expect(come.sun).toBe(0);
    }
    expect(wayAt(at(10)).glow).toBeCloseTo(1, 1);
    const end = wayAt(at(-3200));
    expect(end.sun).toBe(1);
    expect(end.out).toBeLessThan(5);
    expect(wayAt(at(-4000)).along).toBe(end.along);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    const [now, was] = [things(MOST), things(MOST)];
    let before = wayAt(at(TOTAL));
    for (let left = TOTAL - 16; left > -3600; left -= left > 30_000 ? 160 : 16) {
      const f = at(left);
      const way = wayAt(f);
      const said = `at ${String(left)}`;
      for (const [key, most] of [
        ['day', 0.012],
        ['glow', 0.012],
        ['sun', 0.012],
        ['grey', 0.03],
        ['line', 0.4],
        ['cranes', 0.02],
        ['firs', 0.02],
        ['horizon', 0.003],
      ] as const)
        expect(Math.abs(way[key] - before[key]), `${key} ${said}`).toBeLessThan(most);
      expect(way.along - before.along, said).toBeLessThan(0.07);
      hillsAt(now, way, 0.667);
      hillsAt(was, before, 0.667);
      // One that comes or goes is not seen then.
      if (now.many !== was.many) {
        const { more, many } = now.many > was.many ? now : was;
        expect(Math.min(more[1] ?? 1, more[4 * many - 3] ?? 1), said).toBeLessThan(0.01);
      }
      before = way;
    }
  });

  it('never has more things than the chip is told of, at any time and on any screen', () => {
    const all = things(MOST);
    for (const [w, h] of SCREENS)
      for (let left = TOTAL; left > -3200; left -= 700) {
        const way = wayAt(at(left, w, h));
        const half = w / 2 / nearOf(w, h);
        hillsAt(all, way, half);
        expect(all.many).toBeLessThanOrEqual(MOST);
        for (let n = 1; n < all.many; n++)
          expect(all.more[4 * n], 'far to near').toBeLessThan(all.more[4 * n - 4] ?? 0);
        banksAt(all, way, half, MOST);
        expect(all.many).toBe(MOST);
        cranesAt(all, way, left, half);
        expect(all.many).toBeLessThanOrEqual(6);
        firsAt(all, way, half, 0.36);
        expect(all.many).toBeLessThanOrEqual(7);
      }
  });

  it('flies on before dawn with a clock or a count up, for they have no end', () => {
    for (const t of [0, 60_000, 86_400_000]) {
      const way = wayAt({ ...at(60_000), left: null, share: 1, t });
      expect(way.land).toBe(true);
      expect(way.day).toBeLessThan(0.2);
      expect(way.sun).toBe(0);
    }
  });

  it('has its time in the sky over the land, on a screen of any shape, and under a label', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in']) {
        const said = `${String(w)} by ${String(h)} ${label}`;
        const f = at(60_000, w, h, label);
        const time = flightTime(f, ctx);
        expect(time.x / w, said).toBeGreaterThan(0.05);
        expect((time.x + time.w) / w, said).toBeLessThan(0.95);
        // The digits themselves are four fifths of their place.
        for (const box of [time, flightNumber(at(4500, w, h, label))])
          expect((box.y + 0.88 * box.h) / h, said).toBeLessThan(wayAt(f).horizon + 0.01);
        if (label) expect((time.y + 0.1 * time.h) / h, said).toBeGreaterThanOrEqual(LABEL_FOOT - 0.001);
      }
  });
});
