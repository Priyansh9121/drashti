import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { chickAt } from './chicks';
import { chicksTime, eggNow, henNow, sceneOf, sneakOf } from './henhouse';

/*
 * What is seen of the ten little chicks (alpha.32): an egg opens with each of the last ten numbers; nobody leaps from one
 * place to another between two pictures; the hen, the eggs and the time have room on a screen of any shape.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'chicks', label },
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

describe('ten little chicks', () => {
  it('has one more of them with each of the last ten numbers, so that both together make ten', () => {
    const out = (left: number): number =>
      Array.from({ length: 9 }, (_, i) => chickAt(at(left), i)).filter((one) => one !== null).length;
    expect(out(60_000)).toBe(0);
    for (let n = 10; n >= 1; n--) {
      expect(out(n * 1000 - 10), String(n)).toBe(10 - n);
      expect(out(n * 1000 - 990), String(n)).toBe(10 - n);
    }
    expect(out(-3000)).toBe(9);
  });

  it('moves each from one picture to the next without a leap, before zero and past it', () => {
    const was = new Map<number, { x: number; y: number; u: number }>();
    for (let left = 10_400; left > -5000; left -= 8) {
      const f = at(left);
      for (let i = -1; i < 9; i++) {
        const now = chickAt(f, i);
        const before = was.get(i);
        if (now && before) {
          const said = `${String(i)} at ${String(left)}`;
          expect(Math.hypot(now.x - before.x, now.y - before.y), said).toBeLessThan(75);
          expect(Math.abs(now.u - before.u), said).toBeLessThan(14);
        }
        if (now) was.set(i, now);
      }
    }
  });

  it('has all of them come to rest before the end stands still: none is left between two poses', () => {
    for (let i = -1; i < 9; i++) expect(chickAt(at(-4600), i)?.since, String(i)).toBeGreaterThan(130);
  });

  it('lets eggs tiptoe off while the hen sleeps, and has them sit and shut their eyes when she looks', () => {
    let sat = 0;
    for (let left = TOTAL; left > 60_000; left -= 200) {
      const f = at(left);
      const sneak = sneakOf(f);
      if (!sneak || henNow(f, sneak).is !== 'left' || henNow(f, sneak).for < 200) continue;
      const egg = eggNow(f, sceneOf(f), sneak.who, sneak);
      expect([egg.legs, egg.peeps], String(left)).toEqual([0, 'shut']);
      sat++;
    }
    expect(sat).toBeGreaterThan(20);
    for (let left = 58_000; left > 0; left -= 500) expect(sneakOf(at(left))).toBeNull();
  });

  it('has room for the time between its label, the hen and the eggs on a screen of any shape', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in']) {
        const said = `${String(w)} by ${String(h)} ${label}`;
        const f = at(100_000, w, h, label);
        const s = sceneOf(f);
        const [, top, foot] = s.time;
        const time = chicksTime(f);
        expect(time.x, said).toBeGreaterThanOrEqual(0);
        expect(time.x + time.w, said).toBeLessThanOrEqual(w);
        expect(foot - top, said).toBeGreaterThan(0.17 * h);
        expect(s.num.foot - s.num.top, said).toBeGreaterThan(0.2 * h);
        if (label !== '') expect(Math.min(top, s.num.top) / h, said).toBeGreaterThan(LABEL_FOOT);
        for (const egg of s.eggs) {
          expect(egg.y - 2 * egg.u, said).toBeGreaterThan(foot);
          expect(egg.x - 0.8 * egg.u, said).toBeGreaterThan(0);
          expect(egg.x + 0.8 * egg.u, said).toBeLessThan(w);
          expect(egg.y, said).toBeLessThan(h);
        }
      }
  });
});
