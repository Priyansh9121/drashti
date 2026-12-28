import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { flyNumber, flyTime, forestFrom, forestView } from './fireflies';
import { FLIES, fliesNow, type Ring, ROUND, TOLD, together } from './flies';

/*
 * What is seen of the fireflies (alpha.32): more of them glow as the time goes, all together with each of the last ten
 * numbers, and for good after zero; many fly round the number, none leaps, and at the end they stand still.
 */
const T0 = new Date(2026, 11, 28, 19, 20).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'fireflies', label },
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
const RING: Ring = [0, 0.07, 0.43, 0.53];
const told = (f: ShowFrame): { light: number[]; flies: Float32Array } => {
  const flies = new Float32Array(FLIES * TOLD);
  return { light: fliesNow(f, RING, flies), flies };
};
const mean = (of: readonly number[]): number => of.reduce((sum, one) => sum + one, 0) / of.length;
/** What all of them give in a stretch of time, for none glows all the time. */
const glows = (from: number, to: number): number => {
  const each = Array.from({ length: 24 }, (_, i) => mean(told(at(from + ((to - from) * i) / 24)).light));
  return mean(each);
};

describe('fireflies', () => {
  it('are more as the time goes, and light the forest the more', () => {
    const [first, half, last] = [glows(TOTAL, 285_000), glows(150_000, 135_000), glows(28_000, 13_000)];
    expect(half).toBeGreaterThan(first * 1.3);
    expect(last).toBeGreaterThan(half * 1.2);
    expect(first).toBeGreaterThan(0.05);
  });

  it('glow together with each of the last nine numbers, and stay bright from zero on', () => {
    for (let second = 8; second >= 0; second--) {
      const said = `at ${String(second + 1)}`;
      expect(mean(told(at(second * 1000 + 990)).light), said).toBeLessThan(0.35);
      expect(mean(told(at(second * 1000 + 760)).light), said).toBeGreaterThan(0.8);
    }
    expect([together(0), together(1000)]).toEqual([0, 0]);
    for (const past of [500, 1500, 4000]) expect(mean(told(at(-past)).light)).toBeGreaterThan(0.6);
  });

  it('fly round the last numbers in their ring, not through them, and then rise to the moon', () => {
    const [round, risen] = [told(at(4000)).flies, told(at(-4000)).flies];
    for (let i = 0; i < FLIES; i += 4) {
      if (i % 47 === 5) continue;
      const [x, y] = [(round[i * TOLD] ?? 0) * 2 - 1, (round[i * TOLD + 1] ?? 0) * 2 - 1];
      const out = Math.hypot((x - RING[0]) / RING[2], (y - RING[1]) / RING[3]);
      expect(out, String(i)).toBeGreaterThan(0.6);
      expect(out, String(i)).toBeLessThan(1.45);
      // In the glade, between the trees.
      expect(Math.abs((risen[i * TOLD] ?? 0) - 0.54), String(i)).toBeLessThan(0.17);
    }
  });

  it('go from one picture to the next without a leap, and stand still in the end', () => {
    let was = told(at(14_000));
    for (let left = 13_984; left > -4000; left -= 16) {
      const now = told(at(left));
      let [far, bright] = [0, 0];
      for (let i = 0; i < FLIES; i++) {
        const [a, b] = [i * TOLD, i * TOLD + 1];
        // Of those that can be seen in the picture.
        if (Math.abs((now.flies[a] ?? 0) - 0.5) > 0.5 || Math.abs((now.flies[b] ?? 0) - 0.5) > 0.5) continue;
        far = Math.max(
          far,
          Math.hypot((now.flies[a] ?? 0) - (was.flies[a] ?? 0), (now.flies[b] ?? 0) - (was.flies[b] ?? 0)),
        );
        bright = Math.max(bright, Math.abs((now.flies[a + 6] ?? 0) - (was.flies[a + 6] ?? 0)));
      }
      expect(far, `at ${String(left)}`).toBeLessThan(0.02);
      expect(bright, `at ${String(left)}`).toBeLessThan(0.16);
      was = now;
    }
    // Nothing but the forest's own small movements goes on there.
    const end = at(-4400);
    const later = { ...at(-4600), t: end.t };
    expect(told(later).flies).toEqual(told(end).flies);
    expect(forestView(later)).toEqual(forestView(end));
  });

  it('come round to where they were, and a clock has all of them, with no ring', () => {
    const clock = { ...at(60_000), left: null, share: 1, since: Infinity };
    const [one, other] = [told({ ...clock, t: 5000 }), told({ ...clock, t: 5000 + ROUND * 1000 })];
    for (const [i, much] of one.flies.entries()) expect(other.flies[i]).toBeCloseTo(much, 3);
    expect(mean(one.light)).toBeGreaterThan(0.15);
  });

  it('shows the glade and the time in it on a screen of any shape, and nothing beside its picture', () => {
    for (const [w, h] of [
      [1920, 1080],
      [1920, 1200],
      [1024, 768],
      [2560, 1080],
      [3840, 1080],
      [1080, 1920],
    ] as const) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = forestFrom(w, h);
      expect(Math.min(x, y), said).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + across, y + up), said).toBeLessThan(1.001);
      expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
      for (const box of [flyTime(at(60_000, w, h)), flyNumber(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.95);
      }
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(flyTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });
});
