import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { cells, LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { popcornPlace, popcornTime } from './popcorn';
import { play, roundOf } from './popcorn-acts';
import { CAST, type Pose } from './popcorn-cast';
import { MOST } from './popcorn-gl';
import { ROOM } from './popcorn-shaders';
import { type Kitchen, type Stage, type Tops, WHO } from './popcorn-stage';

/*
 * What is seen of the popcorn (alpha.31, rendered anew in alpha.32): the bath with its pushes at the lid, a trick with each of
 * the last ten numbers, the end; nobody leaps from one picture to the next; and where all of it stands on any screen.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = ''): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'popcorn', label },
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

interface One {
  pose: Pose;
  x: number;
  y: number;
  size: number;
  there: number;
}
/** Everybody at a moment, by who they are; how many places are drawn; how far the lid is open and the heap has come. */
function seen(f: ShowFrame): { who: Map<number, One>; on: Map<number, One>; many: number; now: Kitchen } {
  const who = new Map<number, One>();
  const on = new Map<number, One>();
  let many = 0;
  const stage: Stage = {
    put: (n, pose, x, y, size, _turn, _squash, there, _lit, pivot) => {
      many++;
      // Told by the foot, whatever they turn about.
      who.set(n, { pose, x, y: y + CAST[pose][3] * pivot * size, size, there });
    },
    lid: () => many++,
    spot: () => many++,
    heap: () => many++,
  };
  const tops: Tops = {
    top: (n, pose, x, y, size, _turn, _squash, there) => on.set(n, { pose, x, y, size, there }),
  };
  const box = { x: 0, y: 0, w: 1, h: 1 };
  const now = { seen: box, time: box, seconds: 0, heat: 0, fire: 1, dusk: 0, steep: 0, hides: 1, grown: 0 };
  play(stage, tops, f, popcornPlace(f), now);
  return { who, on, many, now };
}
const SCREENS = [
  [1920, 1080],
  [1920, 1200],
  [1024, 768],
  [1080, 1080],
  [2560, 1080],
  [3840, 1080],
  [1080, 1920],
  [384, 216],
] as const;

describe('popcorn', () => {
  it('has rounds of 12 s, of 6 in the last minute, each with one push at the lid', () => {
    expect(roundOf(at(133_000)).at).toBe(11_000);
    expect(roundOf(at(121_000)).push).toBeCloseTo(2500, 5);
    expect(roundOf(at(49_000)).at).toBe(5000);
    // Slapped down the lid is shut, and at rest it leans on their heads.
    expect(seen(at(121_700)).now.steep).toBeLessThan(0.06);
    expect(seen(at(127_000)).now.steep).toBeGreaterThan(0.3);
  });

  it('has a trick with each of the last ten numbers, and those who are out stay to the end', () => {
    for (const n of [10, 9, 7, 6, 2])
      for (const left of [n * 1000 - 300, 500]) {
        const { who, on } = seen(at(left));
        expect(who.has(WHO.trick + n) || on.has(WHO.trick + n), `${String(n)} at ${String(left)}`).toBe(true);
      }
    expect(seen(at(9990)).who.has(WHO.trick + 9)).toBe(false);
    // At 7 it stands on the number itself; at 8 it comes down and sits on the sleeper; he sleeps on.
    expect(seen(at(6400)).on.get(WHO.trick + 7)?.pose).toBe('fluffy-bow');
    const { who } = seen(at(4500));
    expect((who.get(WHO.trick + 8)?.y ?? 0) + 200).toBeLessThan(who.get(WHO.sleeper)?.y ?? 0);
    expect(who.get(WHO.sleeper)?.pose).toBe('asleep');
  });

  it('ends with the heap, and he who slept pops last', () => {
    expect(seen(at(-100)).now.grown).toBe(0);
    expect(seen(at(-2000)).now.grown).toBe(1);
    expect(seen(at(-1900)).who.get(WHO.sleeper)?.pose).toBe('asleep');
    expect(seen(at(-2300)).who.get(WHO.sleeper)?.pose).toBe('woken');
    expect(seen(at(-3200)).who.get(WHO.sleeper)?.pose).toBe('late-glad');
    expect(seen(at(-3300)).now.fire).toBe(0);
  });

  it('moves from one picture to the next without a leap, and never has more than there is room for', () => {
    for (const [from, to] of [
      [126_000, 112_000],
      [62_000, 46_000],
      [13_000, -3400],
    ] as const) {
      let was = seen(at(from));
      for (let left = from - 16; left > to; left -= 16) {
        const now = seen(at(left));
        const said = `at ${String(left)}`;
        expect(now.many, said).toBeLessThanOrEqual(MOST);
        expect(Math.abs(now.now.grown - was.now.grown), said).toBeLessThan(0.02);
        for (const [n, one] of [...now.who, ...now.on]) {
          const before = was.who.get(n) ?? was.on.get(n);
          // Crumbs and what a pop throws up come anew each time.
          if (!before || n >= WHO.crumb || one.there < 0.05 || before.there < 0.05) continue;
          const who = `${String(n)} ${said}`;
          expect(Math.hypot(one.x - before.x, one.y - before.y), who).toBeLessThan(100);
          expect(Math.abs(one.size - before.size), who).toBeLessThan(0.16);
        }
        was = now;
      }
    }
  });

  it('shows the time beside the pot, or over it on a tall screen, whole and clear of a label', () => {
    for (const [w, h] of SCREENS)
      for (const label of ['', 'Placeholder begins in']) {
        const said = `${String(w)} by ${String(h)} ${label}`;
        const f = at(61_000, w, h, label);
        const { seen: part, tall } = popcornPlace(f);
        // The picture stands on its foot, is never drawn out, and has the whole pot and the sleeper.
        expect(part.y + part.h, said).toBeCloseTo(ROOM[1], 5);
        expect(part.w / part.h, said).toBeCloseTo(w / h, 5);
        expect(part.x, said).toBeLessThan(840);
        expect(part.x + part.w, said).toBeGreaterThan(1890);
        const box = popcornTime(f);
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.02);
        expect((box.x + box.w) / w, said).toBeLessThan(0.97);
        if (label !== '') expect(box.y / h, said).toBeGreaterThan(LABEL_FOOT);
        // It ends before the pot, or above it.
        const own = cells(f, box);
        const last = own[own.length - 1];
        const [right, foot] = [(last?.x ?? 0) + (last?.w ?? 0), (last?.y ?? 0) + (last?.h ?? 0)];
        const [pot, lid] = [((1190 - part.x) / part.w) * w, ((100 - part.y) / part.h) * h];
        expect(tall ? foot : right, said).toBeLessThan(tall ? lid : pot);
      }
  });
});
