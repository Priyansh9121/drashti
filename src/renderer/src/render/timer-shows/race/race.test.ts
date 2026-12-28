import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { type Hare, hareOf, NOSE, REACH, RIBBON, sceneOf, stretch } from './race-story';
import { groundOf, raceNumber, raceTime } from './race-toys';

/*
 * The race (alpha.31, new pictures in alpha.32): the tortoise never stops, and where he is is the time left; the hare has a
 * joke for each of the last ten numbers, and nobody leaps from one place to another between two pictures.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'race', label },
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
const scene = (f: ShowFrame) => sceneOf(f, () => undefined);
const hare = (left: number, w = 1920, h = 1080): Hare | null => hareOf(scene(at(left, w, h)));
const SCREENS = [
  [1920, 1080],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;

describe('tortoise and hare', () => {
  it('has the tortoise on his way at every moment, and his nose at the ribbon at zero', () => {
    for (const [w, h] of SCREENS) {
      let was = -Infinity;
      for (let left = TOTAL; left > 0; left -= 250) {
        const { slow } = scene(at(left, w, h));
        expect(slow, `${String(w)}: at ${String(left)}`).toBeGreaterThan(was);
        was = slow;
      }
      expect(scene(at(1, w, h)).slow + NOSE + REACH, String(w)).toBeCloseTo(RIBBON, 0);
    }
    expect(stretch(at(2000))).toBe(0);
    expect(stretch(at(1))).toBeCloseTo(REACH, 0);
  });

  it('has a joke with each of the last ten numbers', () => {
    const poses = (second: number): string[] =>
      [30, 200, 450, 700, 950].map((ms) => hare(second * 1000 - ms)?.pose ?? 'out');
    expect(hare(15_000)?.pose).toBe('sleep');
    expect(poses(10)).toEqual(['sleep', 'shock', 'shock', 'oops', 'oops']);
    expect(poses(9)[0]).toBe('oops');
    expect(poses(9)[4]).toMatch(/^run/);
    expect(poses(8)[4]).toBe('slip');
    expect(hare(6500)?.left).toBe(true);
    expect(poses(7)[4]).toBe('out');
    expect(poses(6)[1]).toBe('oops');
    expect(poses(5)[2]).toBe('shock');
    expect(poses(4)).toEqual(Array.from({ length: 5 }, () => 'hang'));
    expect(poses(3)[4]).toBe('slip');
    expect(poses(2)[4]).toMatch(/^run/);
    expect(poses(1)[4]).toBe('run3');
    const after = [100, 400, 800, 1000, 1300, 1800, 2600].map((past) => hare(-past)?.pose);
    expect(after).toEqual(['run3', 'slip', 'oops', 'shock', 'oops', 'laugh', 'lift']);
  });

  it('never has the hare in another place from one picture to the next, but where nobody sees him', () => {
    const kind = (h: Hare): string => h.pose.replace(/\d/u, '');
    for (const [w, h] of SCREENS) {
      const { x: from, w: wide } = groundOf(at(1000, w, h));
      const out = (one: Hare | null): boolean => !one || one.x < from - 225 || one.x > from + wide + 225;
      let was = hare(200_016, w, h);
      for (let left = 200_000; left > -4000; left -= 16) {
        const now = hare(left, w, h);
        const said = `${String(w)} by ${String(h)}, at ${String(left)}`;
        if (!now || !was || (out(now) && out(was))) expect(out(now) && out(was), said).toBe(true);
        else {
          // In 16 ms: at his fastest he crosses a very wide screen in less than a second.
          expect(Math.abs(now.x - was.x), said).toBeLessThan(105);
          // The point he stands on is not in the same place of every pose: thrown up, he is told from another.
          if (kind(now) === kind(was)) {
            expect(Math.abs(now.y - (now.high ?? 0) - was.y + (was.high ?? 0)), said).toBeLessThan(75);
            expect(Math.abs((now.turn ?? 0) - (was.turn ?? 0)), said).toBeLessThan(0.1);
          }
        }
        was = now;
      }
    }
  });

  it('sees all of the picture’s foot and the gate on a screen of any shape, never drawn out', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const g = groundOf(at(60_000, w, h));
      expect(g.y + g.h, said).toBeCloseTo(1080, 5);
      expect(g.x + g.w, said).toBeGreaterThan(1880);
      expect(g.w / w, said).toBeCloseTo(g.h / h, 5);
      for (const box of [raceTime(at(60_000, w, h)), raceNumber(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.03);
        // Clear of the sleeper's nose and of the tortoise.
        expect(g.y + (box.y + box.h) / g.one, said).toBeLessThan(640);
      }
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(raceTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });

  it('lifts the winner beside a time that stands low under a label, and stands still at last', () => {
    const named = at(-3000, 1920, 1080, 'Placeholder begins in');
    const time = raceTime(named);
    expect(scene(named).place - 205).toBeGreaterThan(960 + time.h);
    expect(hare(-4000)).toEqual(hare(-5000));
  });
});
