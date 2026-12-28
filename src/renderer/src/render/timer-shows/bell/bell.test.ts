import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { bellFrom, bellNumber, bellTime, bellView } from './bell';
import { ROUND } from './bell-shaders';

/*
 * What is seen of the bell (alpha.32): it hardly moves until the last ten seconds, then goes through its middle with every
 * number, once to each side; the lamps behind wake only after zero; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'bell', label },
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

const DEGREE = Math.PI / 180;
/** The bell as it hangs, in parts of the picture from the left. */
const BELL = [0.53, 0.89] as const;

describe('bell and diya', () => {
  it('hardly moves until the last ten seconds, and is at rest again after zero', () => {
    for (let left = 60_000; left > 36_000; left -= 90)
      expect(Math.abs(bellView(at(left)).swing)).toBeLessThan(0.4 * DEGREE);
    expect(Math.abs(bellView(at(-4400)).swing)).toBeLessThan(0.4 * DEGREE);
  });

  it('goes through its middle with every number, once to each side, and widest after zero', () => {
    let was = 0;
    for (let second = 8; second > 0; second--) {
      expect(Math.abs(bellView(at(second * 1000)).swing), String(second)).toBeLessThan(0.4 * DEGREE);
      const side = Math.sign(bellView(at(second * 1000 - 500)).swing);
      expect(Math.abs(bellView(at(second * 1000 - 500)).swing)).toBeGreaterThan(2.5 * DEGREE);
      expect(side).not.toBe(was);
      was = side;
    }
    expect(Math.abs(bellView(at(-500)).swing)).toBeGreaterThan(5 * DEGREE);
  });

  it('wakes the lamps only after zero', () => {
    for (const left of [60_000, 5000, 20]) expect(bellView(at(left)).lamps).toBe(0);
    expect(bellView(at(-2500)).lamps).toBeGreaterThan(0.99);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = bellView(at(30_000));
    for (let left = 29_984; left > -5000; left -= 16) {
      const now = bellView(at(left));
      const said = `at ${String(left)}`;
      expect(Math.abs(now.near - was.near), said).toBeLessThan(0.002);
      expect(Math.abs(now.lamps - was.lamps), said).toBeLessThan(0.02);
      // It turns about the top of its chain: at its lip this is less than nine points of a full HD screen.
      expect(Math.abs(now.swing - was.swing), said).toBeLessThan(0.42 * DEGREE);
      expect((now.age - was.age + ROUND) % ROUND, said).toBeCloseTo(0.016, 3);
      was = now;
    }
  });

  it('never looks past its picture, and has its numbers beside the bell, on a screen of any shape', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      for (let left = 11_000; left > -3000; left -= 100) {
        const [x, y, across, up] = bellFrom(w, h, bellView(at(left, w, h)).near);
        expect(Math.min(x, y), said).toBeGreaterThan(-0.001);
        expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
      }
      const [x, , across] = bellFrom(w, h, 1);
      for (const box of [bellTime(at(60_000, w, h)), bellNumber(at(4500, w, h))])
        expect((box.x + box.w) / w, said).toBeLessThan((BELL[0] - x) / across + 0.01);
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(bellTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });
});
