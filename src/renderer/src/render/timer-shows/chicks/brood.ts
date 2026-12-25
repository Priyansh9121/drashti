import { art } from '../art';
import type { Box } from '../frame';
import { picture, unit } from '../kit';
import bits from '../rendered-pictures/chicks/bits.webp';
import body from '../rendered-pictures/chicks/body.webp';
import chick from '../rendered-pictures/chicks/chick.webp';
import cosy from '../rendered-pictures/chicks/cosy.webp';
import head from '../rendered-pictures/chicks/head.webp';
import nest from '../rendered-pictures/chicks/nest.webp';

/*
 * Who plays in "Ten little chicks" (alpha.31): the chick in its poses, the hen's head in its looks, her body, the eggs
 * and their halves, the nest. They were rendered in Blender (their scripts are kept with the notes of alpha.31) and lie
 * in six files, each a sheet of equal cells; here is where each one is, and how it is laid down squashed, turned, or
 * looking the other way.
 */

const ART = art('chicks', { chick, head, body, cosy, bits, nest });

/** A cell of a sheet: which file, where, and how many of its pixels a chick's (a hen's, an egg's) half width takes. */
interface Part {
  file: keyof typeof ART;
  cell: Box;
  /** Pixels to one unit of its model. */
  unit: number;
  /** The point it stands on, or turns about, as a share of the cell. */
  foot: readonly [number, number];
}
const sheet = <K extends string>(
  file: Part['file'],
  names: readonly K[],
  cols: number,
  [w, h]: readonly [number, number],
  px: number,
  foot: Part['foot'],
): Record<K, Part> =>
  Object.fromEntries(
    names.map((name, i) => [
      name,
      { file, cell: { x: (i % cols) * w, y: Math.floor(i / cols) * h, w, h }, unit: px, foot },
    ]),
  ) as Record<K, Part>;

const CHICK = sheet(
  'chick',
  [
    'plain',
    'blink',
    'cheer',
    'cheer2',
    'yawn',
    'side',
    'up',
    'wow',
    'dizzy',
    'sneeze',
    'sit',
    'doze',
    'smug',
    'flap',
    'fall',
  ],
  5,
  [375, 400],
  400 / 3.75,
  [0.5, 0.868],
);
const HEAD = sheet(
  'head',
  ['sleep', 'half', 'awake', 'left', 'cry', 'wide', 'cluck', 'proud'],
  4,
  [330, 360],
  120,
  [0.5, 0.62],
);
const BITS = sheet(
  'bits',
  [
    'cream',
    'honey',
    'cupCream',
    'cupHoney',
    'lidCream',
    'lidHoney',
    'leftCream',
    'rightCream',
    'leftHoney',
    'rightHoney',
    'leg',
    'step',
    'white',
    'gold',
    'brown',
    'bit0',
    'bit1',
    'bit2',
  ],
  6,
  [200, 240],
  100,
  [0.5, 0.5],
);
const HEN: Record<'body' | 'cosy', Part> = {
  body: { file: 'body', cell: { x: 0, y: 0, w: 720, h: 520 }, unit: 720 / 4.6, foot: [0.457, 0.93] },
  cosy: { file: 'cosy', cell: { x: 0, y: 0, w: 720, h: 520 }, unit: 720 / 5.2, foot: [0.554, 0.935] },
};
const NEST: Record<'back' | 'front', Part> = {
  back: { file: 'nest', cell: { x: 0, y: 0, w: 1500, h: 300 }, unit: 100, foot: [0, 0.114] },
  front: { file: 'nest', cell: { x: 0, y: 300, w: 1500, h: 300 }, unit: 100, foot: [0, 0] },
};
/** Made of the others: an egg in whose crack the chick has its eyes shut, and the tuft on a chick's head. */
const MADE: Record<'shutCream' | 'shutHoney' | 'tuft', Part> = {
  shutCream: BITS.leftCream,
  shutHoney: BITS.leftHoney,
  tuft: { ...CHICK.plain, cell: { x: 148, y: 60, w: 84, h: 42 }, foot: [0.5, 0.9] },
};
const PARTS = { ...CHICK, ...HEAD, ...BITS, ...HEN, ...NEST, ...MADE };
export type PartName = keyof typeof PARTS;
export type Pose = keyof typeof CHICK;
export type Look = keyof typeof HEAD;

/** How a part is laid down: `u` canvas pixels to a unit of its model, about the point it stands on. */
export interface Laid {
  x: number;
  y: number;
  u: number;
  /** Turned, squashed (above 0) or stretched (below it), looking the other way. */
  turn?: number;
  squash?: number;
  flip?: boolean;
  a?: number;
  /** It does not move: made once at the very size it is drawn at, which costs a page without a graphics chip least. */
  stands?: boolean;
  /** Another point to stand on or turn about, as a share of its cell. */
  foot?: readonly [number, number];
}

/** The edge of the crack in an egg that somebody looks out of, in its cell. */
const HOLE: [number, number][] = [
  [27, 106],
  [50, 88],
  [60, 93],
  [88, 73],
  [106, 88],
  [134, 74],
  [150, 95],
  [172, 104],
  [151, 131],
  [136, 127],
  [110, 148],
  [90, 137],
  [66, 147],
  [49, 129],
];
/** A part drawn down to `w` by `h`, once. */
const drawnDown = (name: PartName, w: number, h: number): HTMLCanvasElement =>
  picture(`chicks|${name}|${w.toFixed(1)}|${h.toFixed(1)}`, w, h, (on, wide, high) => {
    const { file, cell } = PARTS[name];
    on.imageSmoothingQuality = 'high';
    on.drawImage(ART[file], cell.x, cell.y, cell.w, cell.h, 0, 0, wide, high);
    if (name !== 'shutCream' && name !== 'shutHoney') return;
    // The face of the one that dozes lies in the crack, where the open eyes were.
    on.scale(wide / cell.w, high / cell.h);
    on.beginPath();
    for (const point of HOLE) on.lineTo(...point);
    on.clip();
    const { cell: face } = CHICK.doze;
    on.drawImage(ART.chick, face.x, face.y, face.w, face.h, -30, -21, face.w * 0.68, face.h * 0.68);
  });

/**
 * Lays a part down, from a copy near the size it is needed at: a small screen would else take every tenth pixel of it and
 * glitter.
 */
export function lay(ctx: CanvasRenderingContext2D, name: PartName, how: Laid): void {
  const { x, y, u, turn = 0, squash = 0, flip = false, a = 1 } = how;
  if (a <= 0.01 || u <= 0) return;
  const { cell, unit: px, foot: own } = PARTS[name];
  const foot = how.foot ?? own;
  const k = u / px;
  if (how.stands) {
    const [w, h] = [Math.round(cell.w * k), Math.round(cell.h * k)];
    ctx.drawImage(drawnDown(name, w, h), Math.round(x - foot[0] * w), Math.round(y - foot[1] * h));
    return;
  }
  const step = Math.min(1, 2 ** (Math.ceil(Math.log2(k) * 2) / 2));
  const made = drawnDown(name, cell.w * step, cell.h * step);
  ctx.save();
  ctx.translate(x, y);
  if (turn !== 0) ctx.rotate(turn);
  ctx.scale((flip ? -1 : 1) * (1 + squash * 0.8), 1 - squash);
  ctx.globalAlpha *= unit(a);
  ctx.drawImage(made, -foot[0] * cell.w * k, -foot[1] * cell.h * k, cell.w * k, cell.h * k);
  ctx.restore();
}
