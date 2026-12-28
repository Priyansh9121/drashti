import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { nothingSeen, type Seen } from './drops-gl';
import { ROUND, type World } from './drops-shaders';
import { seeWorlds } from './drops-way';
import { numberBox, timeBox } from './universes';

/*
 * The way through the worlds (alpha.32): out of the dew into the clouds, a world a minute, one with each of the last ten
 * numbers, and rest at zero; no leap from one picture to the next; and the time in its place on every screen.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'universes', label },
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
const see = (f: ShowFrame): Seen => seeWorlds(f, nothingSeen(), timeBox(f));
/** The drop's radius, how much of it is there, and the world that fills the screen. */
const drop = ({ say }: Seen): { size: number; there: number } => ({ size: say[6] ?? 0, there: say[7] ?? 0 });
const inside = (seen: Seen): World => (drop(seen).there > 0 && drop(seen).size > 0.3 ? seen.to : seen.from);
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;
/** Every whole number of minutes up to twenty, and the shortest and the longest. */
const TOTALS = [
  ...[3000, 10_000, 15_000, 30_000, 90_000, 3_900_000, 86_400_000],
  ...Array.from({ length: 20 }, (_, i) => (i + 1) * 60_000),
];

describe('journey through universes', () => {
  it('goes out of the dew into the clouds and away from the Earth, and never from a world into the same', () => {
    for (const total of TOTALS) {
      const said = `of ${String(total)}`;
      const way: World[] = [];
      for (let left = total; left > -2000; left -= Math.min(200, total / 400)) {
        const seen = see(at(left, 1920, 1080, '', total));
        if (drop(seen).there > 0) expect(seen.to, `${String(left)} ms left ${said}`).not.toBe(seen.from);
        if (way.at(-1) !== inside(seen)) way.push(inside(seen));
      }
      expect(way.at(-1), said).toBe('dawn');
      if (total >= 60_000) expect(way.slice(0, 2), said).toEqual(['dew', 'sea']);
      if (total >= 180_000) expect(way[2], said).toBe('globe');
      if (total > 100_000) expect(way.at(-12), said).toBe('dew');
    }
  });

  it('comes into a world about once a minute, and in the last ten seconds with every number', () => {
    const comes: number[] = [];
    let was = false;
    for (let left = TOTAL; left > -1000; left -= 20) {
      const seen = see(at(left));
      const now = drop(seen).there > 0 && (seen.say[8] ?? 1) < 1;
      if (now && !was) comes.push(Math.round(Math.max(0, left) / 1000));
      was = now;
    }
    expect(comes).toEqual([288, 242, 184, 126, 68, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  });

  it('moves from one picture to the next without a leap', () => {
    for (const [w, h] of SCREENS)
      for (const from of [290_300, 243_900, 12_200, 1500]) {
        let was = see(at(from, w, h));
        for (let left = from - 16; left > from - (from < 13_000 ? 5500 : 3500); left -= 16) {
          const now = see(at(left, w, h));
          const said = `${String(w)} by ${String(h)}, at ${String(left)}`;
          const [a, b] = [drop(was), drop(now)];
          // Another drop comes from afar; the same one grows, and does not start.
          if (was.to !== now.to) expect(b.there * b.size, said).toBeLessThan(0.02);
          else if (a.there > 0 && b.there > 0) {
            expect(Math.abs(b.there - a.there), said).toBeLessThan(0.15);
            expect(Math.abs(Math.log(b.size / a.size)), said).toBeLessThan(0.16);
          }
          // A world that stays is held a little otherwise, and one that was in the drop is held as it was there.
          for (const line of [12, 20]) {
            const kind = now.say[line + 4];
            const before = was.say[16] === kind ? 12 : 20;
            if ((line === 20 && b.there === 0) || was.say[before + 4] !== kind) continue;
            for (const [i, by] of [0.06, 0.1, 0.05, 0.01, 0.01, 0.02].entries())
              expect(
                Math.abs((now.say[line + i] ?? 0) - (was.say[before + i] ?? 0)),
                `${said}, ${String(i)}`,
              ).toBeLessThan(by);
          }
          expect(((now.say[32] ?? 0) - (was.say[32] ?? 0) + ROUND) % ROUND, said).toBeLessThan(0.017);
          was = now;
        }
      }
  });

  it('fills every corner with the next world before the drop is gone', () => {
    for (const [w, h] of SCREENS)
      for (const left of [242_000 - 1049, 9000 - 495, -1149]) {
        const { say } = see(at(left, w, h));
        const [x, y, size] = [(say[4] ?? 0) - (say[2] ?? 0), say[5] ?? 0, say[6] ?? 0];
        const far = Math.hypot(Math.abs(x) + (say[0] ?? 0) / 2, Math.abs(y) + (say[1] ?? 0) / 2);
        expect(size, `${String(w)} by ${String(h)}, ${String(left)}`).toBeGreaterThan(far);
      }
  });

  it('comes to rest at zero and stays there; a clock goes on, a world a minute', () => {
    const end = see(at(-3200));
    expect(end).toMatchObject({ from: 'dawn', to: 'dawn' });
    expect(end.say[11]).toBe(1);
    const later = see(at(-60_000));
    expect(later.say.slice(0, 32)).toEqual(end.say.slice(0, 32));
    const clock = { ...at(60_000), left: null, share: 1 };
    const worlds = Array.from({ length: 30 }, (_, i) => see({ ...clock, t: i * 60_000 + 30_000 }).from);
    for (const [i, world] of worlds.entries()) expect(world).not.toBe(worlds[i + 1]);
    expect(new Set(worlds)).toEqual(new Set(['dew', 'sea', 'globe', 'valley', 'ringed', 'spiral']));
  });

  it('has the time in one place, on a screen of any shape, clear of a label', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      expect(timeBox(at(4500, w, h)), said).toEqual(timeBox(at(60_000, w, h)));
      for (const box of [timeBox(at(60_000, w, h)), numberBox(at(4500, w, h))]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.03);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.97);
      }
      expect(timeBox(at(60_000, w, h, 'Placeholder begins in')).y / h, said).toBeGreaterThanOrEqual(
        LABEL_FOOT,
      );
    }
  });
});
