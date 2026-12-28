import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { petalAt, PETALS, rangoliFrom, rangoliNumber, rangoliTime, rangoliView } from './rangoli';
import { SHAPES } from './rangoli-design';
import { type Falling, falling, MIDDLE, MOST, STREWN } from './rangoli-lands';
import { AROUND, LAMPS } from './rangoli-shaders';

/*
 * What is seen of the rangoli (alpha.32): how much of it lies is how much time is gone; a lamp is lit with each of the last
 * ten numbers; a light runs out at zero, and petals come down beside the time; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'rangoli', label },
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
/** What is seen, on its own: the show fills one and the same object. */
const view = (f: ShowFrame) => {
  const { lamps, ...rest } = rangoliView(f);
  return { ...rest, lamps: Array.from(lamps) };
};
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;

describe('the rangoli timer', () => {
  it('lies as far as the time is gone, half of it at half the time, and whole for the last ten seconds', () => {
    expect(view(at(TOTAL)).lies).toBe(0);
    expect(Math.abs(view(at(155_000)).lies - 0.5)).toBeLessThan(0.001);
    let was = 0;
    for (let left = TOTAL; left > -4000; left -= 500) {
      const { lies } = view(at(left));
      expect(lies, `at ${String(left)}`).toBeGreaterThanOrEqual(was);
      was = lies;
    }
    for (const left of [10_000, 4500, -1000]) expect(view(at(left)).lies).toBe(1);
    // A time shorter than its lamps begins with all of it; a clock has it whole, and a count up strews it.
    expect(view(at(8000, 1920, 1080, '', 8000)).lies).toBe(1);
    const clock = { ...at(60_000), left: null, share: 1 };
    expect(view(clock).lies).toBe(1);
    expect(view({ ...clock, counted: 300_000 }).lies).toBe(0.5);
  });

  it('has one lamp more alight with each of the last ten numbers, and all of them after zero', () => {
    const alight = (left: number): number => view(at(left)).lamps.filter((one) => one > 0.9).length;
    expect(view(at(10_100)).lamps.filter((one) => one > 0)).toEqual([]);
    for (let n = 10; n >= 1; n--) {
      expect(view(at(n * 1000)).lamps.filter((one) => one > 0).length, String(n)).toBe(10 - n);
      expect(alight(n * 1000 - 700), String(n)).toBe(11 - n);
    }
    expect(alight(-3000)).toBe(LAMPS);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    let was = view(at(12_000));
    for (let left = 11_984; left > -5000; left -= 16) {
      const now = view(at(left));
      const said = `at ${String(left)}`;
      expect(Math.abs(now.lies - was.lies), said).toBeLessThan(0.001);
      expect(Math.abs(now.shine - was.shine), said).toBeLessThan(0.1);
      expect(Math.abs(now.stays - was.stays), said).toBeLessThan(0.03);
      now.lamps.forEach((one, i) => {
        expect(Math.abs(one - (was.lamps[i] ?? 0)), said).toBeLessThan(0.09);
      });
      was = now;
    }
  });

  it('is strewn part after part, its streams within its rings and never one leaping while it falls', () => {
    expect(STREWN.length).toBe(SHAPES.length);
    const to: Falling = { ink: 'white', many: 0, at: new Float32Array(2 * MOST), strong: 0 };
    let [r, a, part] = [0, 0, -1];
    for (let i = 0; i < 20_000; i++) {
      const lies = i / 20_000;
      expect(falling(lies, to)).toBe(true);
      expect(to.many).toBeLessThanOrEqual(MOST);
      const [r1, a1] = [to.at[0] ?? 0, to.at[1] ?? 0];
      expect(r1).toBeGreaterThan(MIDDLE);
      expect(r1).toBeLessThan(1.1);
      const now = STREWN.findIndex((one) => one.to > lies);
      if (now === part && to.strong > 0.3)
        expect(Math.hypot(r1 - r, r1 * (a1 - a)), String(lies)).toBeLessThan(0.03);
      if (now !== part) expect(to.strong, String(lies)).toBeLessThan(0.3);
      [r, a, part] = [r1, a1, now];
    }
    expect(falling(1, to)).toBe(false);
  });

  it('lets no petal fall across the time', () => {
    const f = at(-1000);
    const box = rangoliTime(f);
    for (let i = 0; i < PETALS; i++)
      for (let go = 0.02; go <= 1; go += 0.02) {
        const [x, y, high] = petalAt(i, go);
        const over =
          x > box.x - 10 && x < box.x + box.w + 10 && y - high > box.y && y - high < box.y + box.h * 0.94;
        expect(over, `petal ${String(i)} at ${go.toFixed(2)}`).toBe(false);
      }
  });

  it('shows the lamps on both sides and the time between them on a screen of any shape, and nothing beside its picture', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const [x, y, across, up] = rangoliFrom(w, h);
      expect(x, said).toBeGreaterThanOrEqual(AROUND[0]);
      expect(x + across, said).toBeLessThanOrEqual(AROUND[0] + AROUND[2]);
      expect(y, said).toBeGreaterThanOrEqual(AROUND[1]);
      expect(y + up, said).toBeLessThanOrEqual(AROUND[1] + AROUND[3]);
      expect(x, said).toBeLessThanOrEqual(0.05);
      // The picture is never drawn out: as many points of it across as up.
      expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
      for (const box of [rangoliTime(at(60_000, w, h)), rangoliNumber(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.05);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.95);
      }
    }
    const named = at(60_000, 1920, 1080, 'Placeholder begins in');
    expect(rangoliTime(named).y / named.h).toBeGreaterThanOrEqual(LABEL_FOOT);
  });
});
