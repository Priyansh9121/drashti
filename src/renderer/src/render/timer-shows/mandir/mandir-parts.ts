import { chance, mix } from '../kit';

/*
 * What the mandir is put together from (alpha.31): Swaminarayan Akshardham in Robbinsville as it stands, built and
 * rendered in Blender from its measures, part by part, once before dawn and once in the morning sun. All places are in
 * the pixels of the photograph it was measured on: x from the mandir's middle, y down.
 */

/** The top of the great flag's pole, the horizon, the ground before the steps; half of its whole width. */
export const POLE = 71;
export const HORIZON = 765;
export const GROUND = 884;
export const HALF = 612;

/** A frame of the photograph: left, top, right, bottom. */
export type Frame = readonly [number, number, number, number];
export type PartName = 'great' | 'farL' | 'farR' | 'nearL' | 'nearR' | 'mandap' | 'porch' | 'ground';
export type GoldName = 'goldL' | 'goldM' | 'goldR';
/** Where each picture was taken (akshardham/model/layers.py). */
export const FRAMES: Readonly<Record<PartName | GoldName | 'lamps', Frame>> = {
  great: [-160, 160, 160, 580],
  farL: [-510, 430, -130, 790],
  farR: [130, 430, 510, 790],
  nearL: [-385, 425, -95, 790],
  nearR: [95, 425, 385, 790],
  mandap: [-170, 375, 170, 600],
  porch: [-170, 435, 170, 770],
  ground: [-625, 690, 625, 890],
  goldL: [-400, 345, -170, 520],
  goldM: [-90, 60, 90, 500],
  goldR: [170, 345, 400, 520],
  lamps: [-625, 480, 625, 890],
};

/** From the farthest to the nearest, and when each is built: 0 the first stone of all, 1 the last. */
const BUILT: readonly (readonly [PartName, from: number, to: number])[] = [
  ['great', 0.55, 1],
  ['farL', 0.2, 0.76],
  ['farR', 0.22, 0.79],
  ['nearL', 0.15, 0.67],
  ['nearR', 0.17, 0.7],
  ['mandap', 0.42, 0.72],
  ['porch', 0.13, 0.5],
  ['ground', 0, 0.17],
];

/** A stone: where it lies, and when it is laid (0 to 1). */
interface Stone {
  frame: Frame;
  at: number;
}
/** One course of a part: how high it reaches, when the last of its stones lies. */
interface Course {
  top: number;
  done: number;
  stones: readonly Stone[];
}
/** A course's height and a stone's width, about. */
const HIGH = 13;
const WIDE = 74;

/** How a part is laid: course on course from its foot up, each from its two ends to the middle. */
function coursesOf(name: PartName, from: number, to: number, salt: number): Course[] {
  const [x0, top, x1, foot] = FRAMES[name];
  const n = Math.round((foot - top) / HIGH);
  const edge = (i: number): number =>
    i === 0 || i === n
      ? mix(foot, top, i / n)
      : Math.round(mix(foot, top, (i + 0.5 * chance(i, salt) - 0.25) / n));
  return Array.from({ length: n }, (_, i) => {
    const many = Math.round((x1 - x0) / WIDE) + (chance(i, salt + 1) < 0.5 ? 0 : 1);
    const cut = (j: number): number =>
      j === 0 || j === many
        ? mix(x0, x1, j / many)
        : Math.round(mix(x0, x1, (j + 0.4 * chance(i * 31 + j, salt + 2) - 0.2) / many));
    const stones = Array.from({ length: many }, (_stone, j): Stone => {
      const turn = Math.min(many, 2 * Math.min(j, many - 1 - j) + (j < many / 2 ? 1 : 2));
      return {
        frame: [cut(j), edge(i + 1), cut(j + 1), edge(i)],
        at: mix(from, to, (i + turn / many) / n),
      };
    });
    return { top: edge(i + 1), done: mix(from, to, (i + 1) / n), stones };
  });
}
export const PARTS = BUILT.map(([name, from, to], i) => ({
  name,
  foot: FRAMES[name][3],
  courses: coursesOf(name, from, to, i * 7),
}));

/** A kalash with the flag's pole beside it: its piece of a picture, the kalash's own middle, the pole. */
export interface Finial {
  art: GoldName;
  frame: Frame;
  kalash: readonly [x: number, y: number, r: number];
  pole: { x: number; top: number; foot: number } | null;
  /** The last second it turns to gold in and its flag goes up in; how far all is built when it is set in its place. */
  second: number;
  there: number;
}
const finial = (
  second: number,
  there: number,
  art: GoldName,
  frame: Frame,
  kalash: Finial['kalash'],
  [x, top, foot]: readonly [number, number, number],
): Finial => ({ second, there, art, frame, kalash, pole: { x, top, foot } });
/** From the outermost in, the great one at zero; before them the three of the porch, which have no flag. */
export const FINIALS: readonly Finial[] = [
  finial(9, 0.77, 'goldL', [-396, 410, -358, 498], [-368, 473, 9], [-385, 416, 495]),
  finial(8, 0.8, 'goldR', [358, 410, 396, 498], [368, 473, 9], [382, 416, 495]),
  finial(7, 0.69, 'goldL', [-300, 407, -269, 516], [-285, 492, 9], [-279, 412, 512]),
  finial(6, 0.71, 'goldR', [272, 407, 304, 516], [285, 492, 9], [293, 412, 512]),
  finial(5, 0.75, 'goldL', [-263, 368, -226, 466], [-239, 446, 8], [-252, 373, 461]),
  finial(4, 0.78, 'goldR', [214, 368, 250, 466], [239, 446, 8], [226, 373, 461]),
  finial(3, 0.69, 'goldL', [-222, 348, -174, 446], [-185, 419, 10], [-204, 353, 441]),
  finial(2, 0.72, 'goldR', [174, 348, 214, 446], [185, 419, 10], [204, 353, 441]),
  { art: 'goldM', frame: [-90, 422, 90, 500], kalash: [0, 436, 9], pole: null, second: 10, there: 0.52 },
  finial(1, 0.74, 'goldM', [-24, 290, 24, 402], [0, 374, 9], [-10, 295, 398]),
  finial(0, 1, 'goldM', [-34, 60, 34, 176], [0, 150, 16], [-9, 71, 171]),
];
