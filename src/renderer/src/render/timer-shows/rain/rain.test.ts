import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { rainFrom, rainNumber, rainTime, rainView } from './rain';
import { TIP } from './rain-places';
import { BEADS, ROUND, ROUNDS } from './rain-shaders';

/*
 * What is seen of the rain (alpha.32): it rains until zero, one drop falls from the leaf with each of the last ten numbers,
 * the sun comes only after zero; no leap from one picture to the next, and the time beside the leaf.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'rain', label },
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

describe('rain on leaves', () => {
  it('rains until zero, and only then the sun comes', () => {
    for (const left of [60_000, 5000, 20]) expect(rainView(at(left))).toMatchObject({ rains: 1, sun: 0 });
    expect(rainView(at(-1200)).rains).toBe(0);
    expect(rainView(at(-2900)).sun).toBeGreaterThan(0.99);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = rainView(at(30_000));
    for (let left = 29_984; left > -4000; left -= 16) {
      const now = rainView(at(left));
      const said = `at ${String(left)}`;
      expect(Math.abs(now.near - was.near), said).toBeLessThan(0.002);
      expect(Math.abs(now.sun - was.sun), said).toBeLessThan(0.02);
      expect(Math.abs(now.rains - was.rains), said).toBeLessThan(0.04);
      // A strike is quick, and yet no part of the leaf goes further in one picture than two points of a full HD screen.
      for (const i of [0, 1] as const)
        expect(Math.abs(now.give[i] - was.give[i]), said).toBeLessThan(2.6 / 1080);
      expect((now.age - was.age + ROUND) % ROUND, said).toBeCloseTo(0.016, 3);
      was = now;
    }
  });

  it('lets one drop fall from the leaf with each of the last ten numbers', () => {
    for (let second = 10; second > 0; second--) {
      const [x, top, size] = rainView(at(second * 1000 + 40)).drop;
      expect(x).toBe(TIP[0]);
      expect(size, 'whole as its second ends').toBeGreaterThan(0.95);
      expect(top).toBeGreaterThan(TIP[1] - 0.02);
      const falling = rainView(at(second * 1000 - 250)).drop;
      expect(falling[1], 'and it falls as the number changes').toBeLessThan(TIP[1] - 0.12);
    }
  });

  it('has never more water that runs, nor more rounds, than the chip is given', () => {
    for (let left = 60_000; left > 36_000; left -= 40) {
      const { beads, rounds } = rainView(at(left));
      expect(beads).toHaveLength(BEADS);
      expect(rounds.length).toBeLessThanOrEqual(ROUNDS);
    }
  });

  it('never looks past its picture, and has its numbers beside the point of the leaf, on a screen of any shape', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      for (let left = 11_000; left > -3000; left -= 100) {
        const [x, y, across, up] = rainFrom(w, h, rainView(at(left, w, h)).near);
        expect(Math.min(x, y), said).toBeGreaterThan(-0.001);
        expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
      }
      const [x, , across] = rainFrom(w, h, 1);
      for (const box of [rainTime(at(60_000, w, h)), rainNumber(at(4500, w, h))])
        expect((box.x + box.w) / w, said).toBeLessThan((TIP[0] - x) / across + 0.01);
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(rainTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });
});
