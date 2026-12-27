import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { fallFrom, fallNumber, fallTime, fallView } from './waterfall';
import { ROUND, WAY } from './waterfall-shaders';

/*
 * What is seen of the waterfall (alpha.32): in shade until zero, a little nearer for the last ten numbers, the sun only
 * after zero; no leap from one picture to the next, and the time beside the water, never over it.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'waterfall', label },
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
] as const;

describe('forest waterfall', () => {
  it('stands in shade until zero, and the sun has come two and a half seconds after it', () => {
    for (const left of [60_000, 5000, 20]) expect(fallView(at(left)).sun).toBe(0);
    expect(fallView(at(-1200)).sun).toBeGreaterThan(0.3);
    expect(fallView(at(-2500)).sun).toBeGreaterThan(0.99);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = fallView(at(12_000));
    for (let left = 11_984; left > -4000; left -= 16) {
      const now = fallView(at(left));
      expect(Math.abs(now.near - was.near), `near at ${String(left)}`).toBeLessThan(0.002);
      expect(Math.abs(now.sun - was.sun), `sun at ${String(left)}`).toBeLessThan(0.02);
      expect((now.age - was.age + ROUND) % ROUND, `water at ${String(left)}`).toBeCloseTo(0.016, 3);
      was = now;
    }
  });

  it('never looks past its picture, and has the fall right of the middle, on a screen of any shape', () => {
    for (const [w, h] of SCREENS)
      for (let left = 11_000; left > -3000; left -= 100) {
        const said = `${String(w)} by ${String(h)} at ${String(left)}`;
        const [x, y, across, up] = fallFrom(w, h, fallView(at(left, w, h)).near);
        expect(Math.min(x, y), said).toBeGreaterThan(-0.001);
        expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
        expect((0.605 - x) / across, said).toBeGreaterThan(0.55);
      }
  });

  it('has its numbers beside the water: what they stand on is never the fall, and a label has room over them', () => {
    for (const [w, h] of SCREENS) {
      const [x, , across] = fallFrom(w, h, 1);
      for (const box of [fallTime(at(60_000, w, h)), fallNumber(at(4500, w, h))])
        // The main fall begins here in its picture.
        expect((box.x + box.w) / w, `${String(w)} by ${String(h)}`).toBeLessThan((0.532 - x) / across);
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(fallTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });

  it('comes round to itself: its round is a whole number of its ways', () => {
    expect((ROUND / WAY) % 1).toBeCloseTo(0);
  });
});
