import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMER_LOOK } from '../../../../../shared/messages-and-timers/timer-look';
import type { ShowFrame } from '../frame';
import { LABEL_FOOT } from '../kit';
import { showMoment } from '../moment';
import { penguinsView } from './penguins';
import { PARTS, SHEET } from './penguins-atlas';
import { CHICK, POOL, ROW, rowX, wetAt } from './penguins-crew';
import { OF_SPLASH, SPLASHES } from './penguins-gl';
import { KIND, MOST, TOLD } from './penguins-shaders';
import { FAR, placeOf, slideAt } from './penguins-snow';

/*
 * What is seen of the penguins (alpha.32): one goes in with each of the last ten numbers and comes up in its place; ten pairs
 * of glasses at the end; no leap from one picture to the next; the numbers on a screen of any shape.
 */
const T0 = new Date(2026, 11, 28, 18, 0).getTime();
const TOTAL = 300_000;
const at = (left: number, w = 1920, h = 1080, label = '', total = TOTAL): ShowFrame =>
  showMoment(
    {
      look: { ...DEFAULT_TIMER_LOOK, digits: 'penguins', label },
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

interface Laid {
  part: string;
  x: number;
  y: number;
  a: number;
  /** All of it is under the water. */
  under: boolean;
}
const NAMES = new Map(Object.entries(PARTS).map(([name, [x, y]]) => [`${String(x)} ${String(y)}`, name]));
/** Every picture of a moment, by its name. */
function laid(f: ShowFrame): Laid[] {
  const { crew, many } = penguinsView(f);
  const all: Laid[] = [];
  for (let n = 0; n < many * TOLD; n += TOLD)
    if (crew[n + 3] === KIND.bird)
      all.push({
        part: NAMES.get(`${String(crew[n + 4])} ${String(crew[n + 5])}`) ?? '?',
        x: crew[n] ?? 0,
        y: crew[n + 1] ?? 0,
        a: crew[n + 14] ?? 0,
        under: (crew[n + 13] ?? 0) > 0 && (crew[n + 1] ?? 0) - 340 > (crew[n + 13] ?? 0),
      });
  return all;
}
const has = (all: readonly Laid[], part: string): boolean =>
  all.some((one) => one.part === part && one.a > 0.9);

describe('penguin slide', () => {
  it('has all ten from the beginning, and nobody in the water', () => {
    const all = laid(at(TOTAL - 1000));
    for (let i = 1; i <= 7; i++) expect(has(all, `stand${String(i)}`), String(i)).toBe(true);
    expect(has(all, 'build')).toBe(true);
    expect(has(all, 'climb') || has(all, 'slide0')).toBe(true);
    expect(all.some(({ part }) => part.startsWith('swim'))).toBe(false);
  });

  it('sees one go in with each of the last ten numbers, and come up in its place', () => {
    for (let i = 0; i < CHICK; i++) {
      const wet = wetAt(i) * 1000;
      const seen = penguinsView(at(wet - 200));
      let near = false;
      for (let n = 0; n < seen.thrown * OF_SPLASH; n += OF_SPLASH)
        near ||=
          Math.abs((seen.splashes[n + 1] ?? 0) - POOL) < 20 &&
          Math.abs((seen.splashes[n + 3] ?? 0) - 0.2) < 0.01;
      expect(near, String(i)).toBe(true);
      const up = laid(at(wet - 960)).filter(
        ({ part }) => part === `swim${String(i)}` || part === `fly${String(i)}`,
      );
      expect(
        up.some(({ x, y }) => Math.abs(x - rowX(i)) < 1 && y > ROW),
        String(i),
      ).toBe(true);
    }
  });

  it('ends with golden glasses on all ten and on the one of snow, and then stands still', () => {
    const end = laid(at(-3200));
    expect(end.filter(({ part }) => part === 'glasses').length).toBe(11);
    for (let i = 0; i <= CHICK; i++) expect(has(end, `swim${String(i)}`), String(i)).toBe(true);
    expect(laid(at(-3300)).length).toBe(end.length);
  });

  it('never lays more than there is room for', () => {
    let [most, thrown] = [0, 0];
    for (let left = 90_000; left > -3300; left -= 40) {
      const seen = penguinsView(at(left));
      most = Math.max(most, seen.many);
      thrown = Math.max(thrown, seen.thrown);
    }
    expect(most).toBeLessThan(MOST);
    expect(thrown).toBeLessThan(SPLASHES);
  });

  it('moves from one picture to the next without a leap, before zero and past it', () => {
    // Water changes from one of its pictures to the next as it flies, a blink is quick, one spins like a top; and who has left is gone.
    const calm = ({ part, x, under }: Laid): boolean =>
      x > -120 && !under && !/^(?:splash|shut|slide2|turned2)/u.test(part);
    let was = laid(at(100_000));
    const met = (one: Laid, all: readonly Laid[]): number =>
      all.reduce(
        (most, o) =>
          o.part === one.part && Math.hypot(o.x - one.x, o.y - one.y) < 60 ? Math.max(most, o.a) : most,
        0,
      );
    for (let left = 99_984; left > -3300; left -= left > 60_000 ? 32 : 16) {
      const now = laid(at(left));
      for (const one of now.filter(calm))
        expect(one.a - met(one, was), `${one.part} comes at ${String(left)}`).toBeLessThan(0.62);
      for (const one of was.filter(calm))
        expect(one.a - met(one, now), `${one.part} goes at ${String(left)}`).toBeLessThan(0.62);
      was = now;
    }
  });

  it('slides along a smooth line', () => {
    let was = { ...slideAt(0) };
    for (let i = 1; i <= 400; i++) {
      const now = { ...slideAt(i / 400) };
      expect(Math.hypot(now.x - was.x, now.y - was.y), String(i)).toBeLessThan(9);
      expect(Math.abs(now.far - was.far), String(i)).toBeLessThan(0.03);
      was = now;
    }
  });

  it('shows the numbers on a screen of any shape, and nothing beside its picture', () => {
    for (const [w, h] of SCREENS) {
      const said = `${String(w)} by ${String(h)}`;
      const p = placeOf(at(60_000, w, h));
      // The picture is never drawn out: as many points of it across as up.
      expect(p.across / w, said).toBeCloseTo(p.down / h, 5);
      expect(p.left, said).toBeGreaterThanOrEqual(FAR.left);
      expect(p.left + p.across, said).toBeLessThan(FAR.left + FAR.wide + 1);
      for (const box of [p.time, p.great]) {
        expect(Math.min(box.x / w, box.y / h), said).toBeGreaterThan(0.03);
        expect(Math.max((box.x + box.w) / w, (box.y + box.h) / h), said).toBeLessThan(0.99);
        expect(box.h / h, said).toBeGreaterThan(0.12);
      }
      const named = placeOf(at(60_000, w, h, 'Placeholder begins in'));
      expect(Math.min(named.time.y, named.great.y) / h, said).toBeGreaterThanOrEqual(LABEL_FOOT);
    }
  });

  it('has every part inside its sheet', () => {
    for (const [name, [x, y, w, h]] of Object.entries(PARTS)) {
      expect(x + w, name).toBeLessThan(SHEET[0]);
      expect(y + h, name).toBeLessThan(SHEET[1]);
    }
  });
});
