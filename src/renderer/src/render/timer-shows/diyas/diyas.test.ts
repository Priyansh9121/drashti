import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { diyasNumber, diyasTime, kundFrom, kundView } from './diyas';
import { lampsTold } from './diyas-gl';
import { ROUND } from './diyas-shaders';

/*
 * What is seen of the thousand diyas (alpha.32): half the time is half the lamps, all of them burn for the last ten seconds;
 * a swell of light goes up to each of the last numbers, every flame rises at zero; no leap from one picture to the next.
 */
const T0 = new Date(2026, 11, 29, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'diyas', label },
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

describe('the thousand diyas', () => {
  it('are lit one from another that burns already, but for the near ones, which always burn', () => {
    const lamps = lampsTold();
    const many = lamps.length / 8;
    expect(many).toBeGreaterThan(700);
    const byPlace = new Map<string, number>();
    const place = (from: number): string => [...lamps.slice(from, from + 3)].join();
    for (let i = 0; i < many; i++) byPlace.set(place(i * 8), lamps[i * 8 + 3] ?? NaN);
    let first = 0;
    for (let i = 0; i < many; i++) {
      const when = lamps[i * 8 + 3] ?? NaN;
      expect(when).toBeLessThanOrEqual(1);
      expect(lamps[i * 8 + 2]).toBeGreaterThan(0);
      if (when < 0.013) first++;
      else expect(byPlace.get(place(i * 8 + 4)), String(i)).toBeLessThan(when);
    }
    // Some two dozen burn as it begins.
    expect(first).toBeGreaterThan(15);
    expect(first).toBeLessThan(30);
  });

  it('burn as far as the time is gone, and all of them for the last ten seconds, however long it was', () => {
    expect(kundView(at(TOTAL)).burn).toBeCloseTo(0.013, 3);
    expect(kundView(at(155_000)).burn).toBeCloseTo(0.5, 1);
    for (const total of [5000, 12_000, 15_000, 60_000, TOTAL, 3_600_000]) {
      let was = 0;
      for (let left = total; left > 0; left -= total / 400) {
        const { burn, span } = kundView(at(left, 1920, 1080, '', total));
        const said = `${String(left)} of ${String(total)}`;
        expect(burn, said).toBeGreaterThanOrEqual(was);
        // The last to be lit has grown by then.
        if (left <= 10_000) expect((burn - 1) * span, said).toBeGreaterThan(699);
        was = burn;
      }
    }
    const clock = { ...at(60_000), left: null, share: 1 };
    expect(kundView(clock)).toMatchObject({ burn: 2, rise: 0, motes: 0 });
  });

  it('send their light up with each of the last ten numbers, the more the nearer it is, and rise at zero', () => {
    let was = 0;
    for (let second = 9; second >= 0; second--) {
      const said = String(second + 1);
      // From under the first step at the turn of the second to beyond the last one at its end.
      expect(kundView(at(second * 1000 + 990)).swell[0], said).toBeLessThan(-0.38);
      expect(kundView(at(second * 1000 + 10)).swell[0], said).toBeGreaterThan(1.4);
      const come = kundView(at(second * 1000 + 350)).swell[3];
      expect(come, said).toBeGreaterThan(was);
      for (const edge of [995, 5])
        expect(kundView(at(second * 1000 + edge)).swell[3], said).toBeLessThan(0.01);
      was = come;
    }
    expect(kundView(at(11_000))).toMatchObject({ rise: 0, near: 0, motes: 0 });
    expect(kundView(at(-1500)).rise).toBeGreaterThan(0.95);
    const end = kundView(at(-4400));
    expect(end).toMatchObject({ rise: 1, near: 0, motes: 0 });
    expect(kundView(at(-4600))).toEqual({ ...end, age: expect.any(Number) as number });
  });

  it('goes from one picture to the next without a leap, before zero and past it', () => {
    let was = kundView(at(14_000));
    for (let left = 13_984; left > -5000; left -= 16) {
      const now = kundView(at(left));
      const said = `at ${String(left)}`;
      for (const what of ['rise', 'near', 'motes', 'dark'] as const)
        expect(Math.abs(now[what] - was[what]), said).toBeLessThan(0.055);
      expect(Math.abs(now.swell[3] - was.swell[3]), said).toBeLessThan(0.08);
      // The swell starts anew only where nothing of it is on the steps, nor is it stronger but there.
      if (Math.abs(now.swell[0] - was.swell[0]) > 0.04) {
        const seen = Math.max(...[now, was].map(({ swell }) => (swell[0] > 0.5 ? swell[0] - 1 : -swell[0])));
        expect(seen, said).toBeGreaterThan(0.35);
      }
      expect((now.age - was.age + ROUND) % ROUND, said).toBeLessThan(0.017);
      was = now;
    }
  });

  it('shows the last step and the time over it on a screen of any shape, and nothing beside or under its picture', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in']) {
        const said = `${String(w)} by ${String(h)} ${label}`;
        const [x, y, across, up] = kundFrom(w, h, label !== '');
        expect(Math.min(x, y), said).toBeGreaterThanOrEqual(0);
        expect(x + across, said).toBeLessThan(1.001);
        // The picture is never drawn out: as many points of it across as up.
        expect((across * 1920) / w, said).toBeCloseTo((up * 1080) / h, 5);
        expect(y, said).toBeLessThan(0.51);
        for (const box of [diyasTime(at(60_000, w, h, label)), diyasNumber(at(4500, w, h, label))]) {
          // A digit is four fifths as tall as its place.
          expect((box.y + 0.1 * box.h) / h, said).toBeGreaterThan(label === '' ? 0.05 : LABEL_FOOT - 0.012);
          expect((box.y + 0.9 * box.h) / h, said).toBeLessThan(0.75);
          expect(Math.min(box.x, w - box.x - box.w) / w, said).toBeGreaterThan(0.05);
        }
      }
  });
});
