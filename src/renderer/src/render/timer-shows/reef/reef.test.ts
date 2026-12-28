import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { fishShapes, POINT, POINTS } from './fish-shape';
import { reefFrom, reefNumber, reefRing, reefTime, reefView } from './reef';
import { KINDS, MANY, ROUND, SHOAL, shoalNow, TOLD } from './shoal';

/*
 * What is seen of the coral reef (alpha.32): more fish as the time goes; a shoal joins the ring with each of the last ten
 * numbers; no fish before the time or a number, no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 29, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'reef', label },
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
] as const;
const fishAt = (f: ShowFrame): Float32Array => {
  const to = new Float32Array(SHOAL.length * TOLD);
  shoalNow(f, reefRing(f), to);
  return to;
};
/** How many fish are within `far` of the ring. */
const inRing = (f: ShowFrame, far: number): number => {
  const [to, ring] = [fishAt(f), reefRing(f)];
  return SHOAL.filter((_, i) => {
    const [x = 0, y = 0] = to.subarray(i * TOLD);
    return Math.abs(Math.hypot((x - ring.x) / ring.across, (y - ring.y) / ring.up) - 1) < far;
  }).length;
};
const there = (f: ShowFrame): number => fishAt(f).reduce((sum, v, i) => sum + (i % TOLD === 8 ? v : 0), 0);

describe('coral reef', () => {
  it('has more fish as the time goes, and all of them before the last ten seconds', () => {
    let was = there(at(TOTAL));
    expect(was).toBeGreaterThan(SHOAL.length * 0.25);
    expect(was).toBeLessThan(SHOAL.length * 0.6);
    for (let left = TOTAL; left > 10_000; left -= 1000) {
      const now = there(at(left));
      expect(now, `at ${String(left)}`).toBeGreaterThanOrEqual(was - 1e-3);
      was = now;
    }
    for (const total of [5000, 15_000, 60_000, TOTAL, 3_600_000])
      expect(there(at(Math.min(total, 9000), 1920, 1080, '', total)), String(total)).toBeCloseTo(
        SHOAL.length,
        3,
      );
  });

  it('has a shoal more in the ring with each of the last ten numbers, and all of them at zero', () => {
    for (let n = 10; n >= 1; n--) {
      const came = SHOAL.filter((one) => one.comes - 1.7 >= n - 1).length;
      expect(came, String(n)).toBe(Math.max(0, 10 - n) * 9);
    }
    expect(inRing(at(20), 0.2)).toBe(SHOAL.length);
    expect(MANY.reduce((a, b) => a + b, 0)).toBe(SHOAL.length);
    // After zero it opens, and then it rests.
    expect(inRing(at(-3200), 0.2)).toBeLessThan(SHOAL.length / 3);
    const [end, after] = [fishAt(at(-3300)), fishAt(at(-9000))];
    for (let i = 0; i < end.length; i += TOLD)
      expect(Math.abs((end[i] ?? 0) - (after[i] ?? 0)), String(i)).toBeLessThan(25);
  });

  it('keeps every fish from the time and from the numbers, on every screen', () => {
    for (const [w, h] of SCREENS)
      for (let left = 40_000; left > -4000; left -= 230) {
        const f = at(left, w, h);
        const [x, foot, across, up] = reefFrom(w, h);
        const box = left > 10_000 ? reefTime(f) : reefNumber(f);
        // The digits themselves: at the most so wide for their height.
        const high = Math.min(box.h, box.w / (left > 10_000 ? 2.22 : left > 9000 ? 1.26 : 0.62));
        const wide = high * (left > 10_000 ? 2.16 : left > 9000 ? 1.24 : 0.62);
        const to = fishAt(f);
        for (let i = 0; i < SHOAL.length; i++) {
          const sx = (((to[i * TOLD] ?? 0) / 1920 - x) / across) * w;
          const sy = (1 - (1 - (to[i * TOLD + 1] ?? 0) / 1080 - foot) / up) * h;
          const beside =
            Math.abs(sx - box.x - box.w / 2) > wide / 2 || Math.abs(sy - box.y - box.h / 2) > high / 2;
          expect(beside, `${String(w)} by ${String(h)} at ${String(left)}, fish ${String(i)}`).toBe(true);
        }
      }
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = fishAt(at(30_000));
    let view = reefView(at(30_000));
    for (let left = 29_984; left > -5000; left -= 16) {
      const said = `at ${String(left)}`;
      const now = fishAt(at(left));
      for (let i = 0; i < SHOAL.length; i++) {
        const by = (k: number): number => Math.abs((now[i * TOLD + k] ?? 0) - (was[i * TOLD + k] ?? 0));
        expect(Math.hypot(by(0), by(1)), said).toBeLessThan(20);
        expect(by(2), said).toBeLessThan(0.12);
        // It never turns about at once.
        expect(Math.hypot(by(4), by(5), by(6)), said).toBeLessThan(0.2);
        expect(by(8), said).toBeLessThan(0.05);
      }
      const seen = reefView(at(left));
      expect(Math.abs(seen.sun - view.sun) + Math.abs(seen.light - view.light), said).toBeLessThan(0.03);
      expect(Math.abs(seen.dark - view.dark), said).toBeLessThan(0.02);
      expect((seen.age - view.age + ROUND) % ROUND, said).toBeLessThan(0.017);
      [was, view] = [now, seen];
    }
  });

  it('stays in the ring while the timer is paused; a clock has a bright day and no ring', () => {
    const paused = at(1500);
    const later = fishAt({ ...paused, t: paused.t + 4000 });
    expect(later.every(Number.isFinite)).toBe(true);
    expect(inRing({ ...paused, t: paused.t + 4000 }, 0.2)).toBeGreaterThan(75);
    const clock = { ...paused, left: null, share: 1 };
    expect(reefView(clock).sun).toBeGreaterThan(0.85);
    expect(there(clock)).toBeGreaterThan(SHOAL.length * 0.6);
  });

  it('shows the time in the open water on a screen of any shape, nothing beside its picture, and room for a label', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = reefFrom(w, h);
      expect(Math.min(x, y), said).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
      expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
      for (const box of [reefTime(at(60_000, w, h)), reefNumber(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.95);
      }
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(reefTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
    expect(reefRing(named).label).toBeGreaterThan(200);
    expect(reefRing(at(60_000)).label).toBe(0);
  });

  it('has a shape for every kind', () => {
    const shapes = fishShapes();
    expect(shapes.length).toBe(KINDS.length * POINTS * POINT);
    expect(shapes.every(Number.isFinite)).toBe(true);
  });
});
