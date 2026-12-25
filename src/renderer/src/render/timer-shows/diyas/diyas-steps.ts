import { art } from '../art';
import { chance } from '../kit';
import gold from '../rendered-pictures/diyas/gold.webp';
import light0 from '../rendered-pictures/diyas/light0.webp';
import light1 from '../rendered-pictures/diyas/light1.webp';
import light10 from '../rendered-pictures/diyas/light10.webp';
import light11 from '../rendered-pictures/diyas/light11.webp';
import light12 from '../rendered-pictures/diyas/light12.webp';
import light2 from '../rendered-pictures/diyas/light2.webp';
import light3 from '../rendered-pictures/diyas/light3.webp';
import light4 from '../rendered-pictures/diyas/light4.webp';
import light5 from '../rendered-pictures/diyas/light5.webp';
import light6 from '../rendered-pictures/diyas/light6.webp';
import light7 from '../rendered-pictures/diyas/light7.webp';
import light8 from '../rendered-pictures/diyas/light8.webp';
import light9 from '../rendered-pictures/diyas/light9.webp';
import steps from '../rendered-pictures/diyas/steps.webp';
import { inParts } from '../store';

/*
 * The steps of the thousand diyas (alpha.31), rendered in Blender: at dusk with no lamp lit, and the light that the lamps
 * of each step throw on the stone, the clay and the water, each alone on black, so that light is added to light as it is
 * lit; and where every lamp stands in those pictures, by the same sums as the scene was built with (its lay.py).
 */

export const ART = art('diyas', {
  steps,
  gold,
  light0,
  light1,
  light2,
  light3,
  light4,
  light5,
  light6,
  light7,
  light8,
  light9,
  light10,
  light11,
  light12,
});
/** The light of each step, from the water up. */
export const LIGHTS = [
  'light0',
  'light1',
  'light2',
  'light3',
  'light4',
  'light5',
  'light6',
  'light7',
  'light8',
  'light9',
  'light10',
  'light11',
  'light12',
] as const;

/** The scene's own pixels: how wide it is, where its pictures begin, where the last step and the water's edge are, its foot. */
export const SCENE = { wide: 1920, from: 440, top: 497, water: 880, foot: 1080 } as const;

/** Its eye, and its steps in metres (lay.py): the middle they lie about is RING from the first, before the eye. */
const [EYE_PX, FAR, HIGH, LEVEL] = [1300, 4.3, 1.24, 505];
const [RING, RISE, TREAD, SPACE] = [4.7, 0.1, 0.46, 0.15354];
/** From the middle of a lamp to its wick, and how high that is. */
const [LIP, WICK] = [0.069, 0.046];

export interface Diya {
  row: number;
  step: number;
  /** Its wick in the scene, and how many of the scene's pixels a metre is there. */
  x: number;
  y: number;
  metre: number;
  /** Whose flame it is lit from, by its place in the list; its own where it is the first. */
  from: number;
}
/** So many lamps there are. */
export const LAMPS = 1000;
/** How many rows there are: one on the edge of each step, and one behind it on the lowest, where that is seen. */
export const ROWS = LIGHTS.length + 5;

/** They stand there, in the order they are lit. */
function stand(): Omit<Diya, 'from'>[] {
  const all: (Omit<Diya, 'from'> & { when: number })[] = [];
  let row = 0;
  const put = (step: number, behind: number): void => {
    const far = RING + step * TREAD + behind;
    for (let j = -60; j <= 60; j++) {
      const n = row * 1000 + j + 500;
      const about = ((j + (row % 2) / 2) * SPACE + (chance(n, 1) - 0.5) * 0.03) / far;
      const out = far + (chance(n, 2) - 0.5) * 0.02;
      const [x, y] = [out * Math.sin(about), out * Math.cos(about) - RING];
      if (Math.abs((EYE_PX * x) / (FAR + y)) > SCENE.wide / 2) continue;
      const turn = (chance(n, 3) - 0.5) * 0.9 - about;
      const metre = EYE_PX / (FAR + y - Math.cos(turn) * LIP);
      all.push({
        row,
        step,
        x: SCENE.wide / 2 + metre * (x + Math.sin(turn) * LIP),
        y: LEVEL + metre * (HIGH - (step + 1) * RISE - WICK),
        metre,
        // From the front to the back, the middle of a row before its ends, and never in a line.
        when: row + 2.6 * chance(n, 4) + 3.2 * Math.abs(about),
      });
    }
    row++;
  };
  for (let step = 0; step < LIGHTS.length; step++) {
    put(step, 0.062);
    if (step < ROWS - LIGHTS.length) put(step, 0.25);
  }
  all.sort((a, b) => a.when - b.when);
  return all;
}
/** One flame lights the next: the nearest to the lamp `i` that burns already. */
function litFrom(all: readonly Omit<Diya, 'from'>[], i: number): number {
  const { x: x1 = 0, y: y1 = 0 } = all[i] ?? {};
  let [from, near] = [i, Infinity];
  for (let j = Math.max(0, i - 160); j < i; j++) {
    const { x: x0 = 0, y: y0 = 0 } = all[j] ?? {};
    const away = (x0 - x1) ** 2 + 4 * (y0 - y1) ** 2;
    if (away < near) [from, near] = [j, away];
  }
  return from;
}
/** The thousand lamps, in the order they are lit, each row's own, and by which of them the whole of it burns. */
interface Diyas {
  lamps: readonly Diya[];
  rows: readonly (readonly Diya[])[];
  whole: readonly number[];
}
let standing: Diyas | null = null;
/** So many are placed at a time: a timer that is up already goes on meanwhile. */
const LOT = 50;
export function diyasLit(): Diyas {
  if (standing) return standing;
  const { lamps } = inParts(
    'diyas lamps',
    () => ({ all: stand(), lamps: [] as Diya[] }),
    LAMPS / LOT,
    ({ all, lamps }, part) => {
      for (const [i, lamp] of all.slice(part * LOT, (part + 1) * LOT).entries())
        lamps.push({ ...lamp, from: litFrom(all, part * LOT + i) });
      return undefined;
    },
  );
  const rows = Array.from({ length: ROWS }, (_, row) => lamps.filter((d) => d.row === row));
  const whole = Array.from({ length: ROWS }, (_, row) => lamps.findLastIndex((d) => d.row === row));
  return (standing = { lamps, rows, whole });
}
