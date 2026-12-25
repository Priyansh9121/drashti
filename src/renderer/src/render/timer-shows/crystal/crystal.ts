import { type Chip, onChip, type Paint } from '../parts/chip';
import { BLOCK, CUT, FACES, ROOM } from './crystal-cut';
import { type Block, crystalPlain, CUT_MS, facesOf, type Scene, sceneOf } from './crystal-plain';
import { formOf } from '../parts/forms';
import type { DrawShow, ShowFrame } from '../frame';
import { between, mix, smooth, unit } from '../kit';
import { throwsBack } from '../others/matter';

/*
 * Crystal (alpha.31): the numbers are cut deep into a block of clear crystal on dark velvet, a pane of fluted glass at
 * either hand. A cold light comes from the left and a warm one from the right, nearer to each other as the time goes; a
 * new digit is cut by a thin line of light. In the last ten seconds the ten faces round the block light up one after
 * another; at zero the lights meet in it, every face throws them back at once, and it is calm.
 */

const TAU = 2 * Math.PI;

const slow = (on: Paint, f: ShowFrame, ...more: number[]): void => {
  on.set('uSlow', ((f.t % 47_000) / 47_000) * TAU, ((f.t % 61_000) / 61_000) * TAU, ...more);
};
/** How far each light is from the block's middle, in shares of half of it. */
const apart = (light: number): number => mix(0.05, 0.92, light);

function room(chip: Chip, f: ShowFrame, { at, light, strong }: Scene): void {
  const on = chip.with('crystal room', ROOM);
  on.set('uFloor', (at.y + at.b) / f.h, (at.x - at.a) / f.w, (at.x + at.a) / f.w);
  // In the panes they go as far as the block's sides.
  const [from, to] = [0.07, (at.x - 0.86 * at.a) / f.w];
  const x = mix(Math.max(from, to), from, light);
  on.set('uLights', x, 1 - x, (at.y - 0.25 * at.b) / f.h, strong);
  slow(on, f);
  on.over({ x: 0, y: 0, w: f.w, h: f.h });
}

const faces = new Float32Array(4 * FACES);
function block(chip: Chip, f: ShowFrame, { at, light, strong, dark, rest, flash, lit }: Scene): void {
  const on = chip.with('crystal block', BLOCK);
  facesOf(at).forEach((face, i) => {
    faces.set([...face, lit(i)], 4 * i);
  });
  on.list('uFaces[0]', 4, faces);
  on.set('uBlock', at.x, at.y, at.b, flash);
  const far = (at.a / at.b) * apart(light);
  on.set('uLights', -far, far, strong, dark);
  slow(on, f, rest);
  on.over({ x: at.x - at.a - 1, y: at.y - at.b - 1, w: 2 * at.a + 2, h: 2 * at.b + 2 });
}

function digit(chip: Chip, f: ShowFrame, at: Block, light: number, one: Scene['digits'][number]): void {
  const { was, since, seen } = one;
  const { x, y, w, h, ch } = one.cell;
  const on = chip.with('crystal cut', CUT);
  const turns = was !== '' && was !== ch;
  const p = turns ? unit(since / CUT_MS) : 1;
  if (p < 1) chip.picture(2, `${f.font} ${was}`, () => formOf(f, was));
  chip.picture(1, `${f.font} ${ch}`, () => formOf(f, ch));
  on.set('uCell', x, y, h);
  // The line goes from over the digit to under it, and is gone a little after.
  const after = turns ? 0.5 * (1 - between(since, CUT_MS, CUT_MS + 260)) : 0;
  on.set('uLine', mix(0.06, 0.94, smooth(p)), p < 1 ? 1 : after, p);
  const far = at.a * apart(light);
  on.set('uLights', (at.x - far - x) / h, (at.x + far - x) / h, 1, seen);
  slow(on, f);
  // The light falls in from above, a little from the left, and sways.
  const turn = 1.12 + 0.14 * Math.sin(((f.t % 19_000) / 19_000) * TAU);
  on.set('uTurn', Math.cos(turn), Math.sin(turn));
  on.set('uInk', ...throwsBack(f));
  const rim = 0.13 * h;
  on.over({ x: x - rim, y: y - rim, w: w + 2 * rim, h: h + 2 * rim });
}

export const crystal: DrawShow = (ctx, f) => {
  const own = sceneOf(f);
  const drawn = onChip(ctx, f.w, f.h, (chip) => {
    room(chip, f, own);
    block(chip, f, own);
    for (const one of own.digits) digit(chip, f, own.at, own.light, one);
  });
  if (!drawn) crystalPlain(ctx, f, own);
};
