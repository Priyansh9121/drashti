import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { cells, LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { watchFrom, watchNumber, watchTime, watchView } from './watch';

/*
 * What is seen of Grand watch (alpha.32): the thread of light is as long as the time that is over; the works make one step
 * with each of the last ten numbers; at zero both hands stand at twelve and a light runs once round the rim, no leap between.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'watch', label },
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
/** What is seen, kept: the show fills the same object for each moment. */
const seen = (f: ShowFrame) => {
  const now = watchView(f);
  return {
    ...now,
    swing: now.swing + 0,
    wheels: [...now.wheels],
    hands: [...now.hands],
    faces: [...now.faces],
  };
};
/** Where a hand points, in marks of the ring before twelve. */
const marks = (hands: number[], i: number): number =>
  (-Math.atan2(hands[i] ?? 0, hands[i + 1] ?? 0) / (2 * Math.PI)) * 60;
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;

describe('Grand watch', () => {
  it('has as much of its thread lit as time is over', () => {
    expect(seen(at(TOTAL)).over).toBe(0);
    expect(seen(at(TOTAL / 2)).over).toBeCloseTo(0.5, 6);
    expect(seen(at(1)).over).toBeGreaterThan(0.999);
    expect(seen(at(-100)).over).toBe(1);
  });

  it('makes one step with each of the last ten numbers, and stands between them', () => {
    for (let n = 9; n >= 1; n--) {
      const after = seen(at(n * 1000 - 350));
      expect(marks(after.hands, 2), String(n)).toBeCloseTo(n, 4);
      expect(seen(at(n * 1000 - 950)).wheels, String(n)).toEqual(after.wheels);
      expect(seen(at(n * 1000 - 90)).step, String(n)).toBeGreaterThan(0.6);
      expect(seen(at(n * 1000 - 990)).step, String(n)).toBeLessThan(0.01);
    }
  });

  it('has both hands at twelve at zero, its rim lit once, and its balance at rest', () => {
    const end = seen(at(-4400));
    expect(marks(end.hands, 0)).toBeCloseTo(0, 6);
    expect(marks(end.hands, 2)).toBeCloseTo(0, 6);
    expect(end.strong).toBe(0);
    expect(Math.abs(end.swing)).toBe(0);
    expect(seen(at(-900)).strong).toBe(1);
    expect(seen(at(-4600))).toEqual({ ...end, lamp: expect.any(Number) as number });
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = seen(at(13_000));
    for (let left = 12_984; left > -5000; left -= 16) {
      const now = seen(at(left));
      const said = `at ${String(left)}`;
      now.wheels.forEach((v, i) => {
        // The third of each four is how far it has turned, round and round.
        const by = Math.abs(v - (was.wheels[i] ?? 0)) % (2 * Math.PI);
        expect(Math.min(by, 2 * Math.PI - by), said).toBeLessThan(i === 22 ? 0.45 : 0.04);
      });
      now.hands.forEach((v, i) => {
        expect(Math.abs(v - (was.hands[i] ?? 0)), said).toBeLessThan(0.04);
      });
      now.faces.forEach((v, i) => {
        expect(Math.abs(v - (was.faces[i] ?? 0)), said).toBeLessThan(0.12);
      });
      expect(Math.abs(now.step - was.step), said).toBeLessThan(0.3);
      expect(Math.abs(now.strong - was.strong), said).toBeLessThan(0.13);
      expect(Math.abs(now.head - was.head), said).toBeLessThan(0.02);
      expect(Math.abs(now.warm - was.warm) + Math.abs(now.stays - was.stays), said).toBeLessThan(0.02);
      was = now;
    }
  });

  it('stands still while the timer is paused; a clock and a count up go on past their minutes', () => {
    const paused = at(60_050);
    expect(seen({ ...paused, t: paused.t + 4000 })).toEqual({
      ...seen(paused),
      lamp: expect.any(Number) as number,
    });
    const clock = { ...paused, left: null, share: 1 };
    for (const minute of [60_000, 600_000]) {
      const [a, b] = [seen({ ...clock, t: minute - 8 }), seen({ ...clock, t: minute + 8 })];
      expect(marks(a.hands, 2) - marks(b.hands, 2)).toBeCloseTo(0, 1);
      for (const i of [2, 6, 10, 14, 18])
        expect(Math.abs(Math.sin(((a.wheels[i] ?? 0) - (b.wheels[i] ?? 0)) / 2))).toBeLessThan(0.01);
    }
    expect(marks(seen({ ...clock, counted: 900_000 }).hands, 0)).toBeCloseTo(-15, 5);
  });

  it('shows the great bridge and the time on it on a screen of any shape', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = watchFrom(w, h);
      // What stands round about reaches so far, and there is nothing under the picture.
      expect(x, said).toBeGreaterThanOrEqual(-0.36);
      expect(x + across, said).toBeLessThanOrEqual(1.36);
      expect(y, said).toBeGreaterThanOrEqual(-0.62);
      expect(y + up, said).toBeLessThan(1.001);
      // The picture is never drawn out: as many points of it across as up.
      expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
      for (const box of [watchTime(at(60_000, w, h)), watchNumber(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.95);
      }
      const long = { ...at(60_000, w, h), text: '1:00:00' };
      expect(Math.min(...cells(long, watchTime(long)).map((cell) => cell.h / h)), said).toBeGreaterThan(0.1);
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(watchTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });
});
