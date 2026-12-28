import { art } from '../art';
import { picture, unit } from '../kit';
import barn from '../rendered-pictures/chicks/barn.webp';
import before from '../rendered-pictures/chicks/before.webp';
import brood from '../rendered-pictures/chicks/brood.webp';
import hen from '../rendered-pictures/chicks/hen.webp';
import { PLACES } from './places';

/*
 * Who plays in "Ten little chicks" (alpha.32): our own render of a barn, a hen, eggs and one chick in its poses, all by one
 * light (layers.py beside its film). Each piece lies in a sheet where places.ts says, and is laid down squashed or turned.
 */

export const ART = art('chicks', { barn, before, brood, hen });

export type PartName = keyof typeof PLACES;
/** What a chick can be seen doing: a piece each, but a blink, which is the plain one with its lids over it. */
export type Pose =
  | 'plain'
  | 'blink'
  | 'sideL'
  | 'sideR'
  | 'up'
  | 'wow'
  | 'cheer'
  | 'cheer2'
  | 'yawn'
  | 'doze'
  | 'dizzy'
  | 'sneeze'
  | 'sit'
  | 'smug'
  | 'fall';
/** The hen's looks. */
export type Look = 'sleep' | 'half' | 'awake' | 'left' | 'cry' | 'wide' | 'cluck' | 'proud';

/** How a part is laid down: `u` canvas pixels to a unit of it, about the point it stands on. */
export interface Laid {
  x: number;
  y: number;
  u: number;
  /** Turned, squashed (above 0) or stretched (below it). */
  turn?: number;
  squash?: number;
  a?: number;
}

/** Below this share of its size a part is laid from a smaller copy: a small screen would take every third pixel and glitter. */
const SMALL = 0.7;

export function lay(ctx: CanvasRenderingContext2D, name: PartName, how: Laid): void {
  const { x, y, u, turn = 0, squash = 0, a = 1 } = how;
  if (a <= 0.01 || u <= 0) return;
  const [sheet, left, top, w, h, footX, footY, one] = PLACES[name];
  const k = u / one;
  ctx.save();
  ctx.translate(x, y);
  if (turn !== 0) ctx.rotate(turn);
  ctx.scale((1 + squash * 0.8) * k, (1 - squash) * k);
  ctx.globalAlpha *= unit(a);
  if (k < SMALL) {
    const step = 2 ** (Math.ceil(Math.log2(k) * 2) / 2);
    const made = picture(`chicks|${name}|${step.toFixed(4)}`, w * step, h * step, (on, wide, high) => {
      on.imageSmoothingQuality = 'high';
      on.drawImage(ART[sheet], left, top, w, h, 0, 0, wide, high);
    });
    ctx.drawImage(made, -footX, -footY, w, h);
  } else ctx.drawImage(ART[sheet], left, top, w, h, -footX, -footY, w, h);
  ctx.restore();
}
