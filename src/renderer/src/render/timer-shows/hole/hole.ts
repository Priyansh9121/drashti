import { drawsWithoutChip } from '../../lower-third/chipless';
import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { greatBox, METALS, metalFor, mix, resting, settle, smooth, underLabel, unit } from '../kit';
import { drawCarved, drawQuiet, layAsItGoes } from '../others/carved';
import still from '../rendered-pictures/hole/still.webp';
import { drawHole, holdHole, type HoleView, letGoHole, NEAREST, WHOLE_UP } from './hole-gl';

/*
 * Black hole (alpha.32; the owner, 25 Dec: "a real black hole"): a disc of glowing gas turns about the dark, its light
 * bent over and under it as it truly would be (hole-shaders.ts), with the time in the empty space below. In the last ten
 * seconds we come near, and each number stands in the dark itself; at zero a wave of light runs out through the gas, and
 * we are far away again.
 */
let holds = false;
const ART = art(
  'hole',
  { still },
  {
    ready: async () => {
      if (drawsWithoutChip()) return;
      holds = true;
      await holdHole();
    },
    letGo: () => {
      if (holds) letGoHole();
      holds = false;
    },
  },
);

/** The gas comes round to itself in this long, ms. */
const ROUND = 12_000;
const LAST = 10_000;

/** What lies behind words that come. */
const hush = '#070302';

/** What is seen at a moment: far, or near for the last ten numbers, and far again once zero is past. */
export function holeView(f: ShowFrame): HoleView {
  const past = resting(f.past ?? 0);
  const last = f.left === null ? 0 : unit(1 - f.left / LAST);
  const back = f.past === null ? 0 : smooth(unit(past / 1300));
  const near = f.left === null ? 0 : smooth(unit((LAST + 700 - f.left) / 1500)) * (1 - back);
  const wave = f.past === null ? 0 : unit(past / 1900);
  const time = holeTime(f);
  const [x, y] = [(time.x + time.w / 2) / f.w, (time.y + time.h / 2) / f.h];
  return {
    near: mix(1, mix(1.9, NEAREST, last), near),
    up: mix(WHOLE_UP, 0.02, near),
    // The gas turns a little faster towards zero.
    age: ((f.t + 2600 * last * last) / ROUND) % 1,
    bright: mix(1, 1.12, last * (1 - back)),
    wave: [mix(2.5, 18, wave), Math.sin(Math.PI * wave) * 0.55],
    // It is dark where the time stands, or the number in the middle.
    quiet: [
      mix(x * 2 - 1, 0, near),
      mix(1 - y * 2, 0.02, near),
      mix(0.62, 0.56, near),
      mix(0.34, 0.66, near),
      mix(0.45, 0.8, near) * (f.text === '' ? 1 - back : 1),
    ],
  };
}

export const hole: DrawShow = (ctx, f) => {
  const view = holeView(f);
  const own = drawHole(f.w, f.h, view);
  if (own) ctx.drawImage(own, 0, 0);
  else {
    // The same moment from its still, as near and as high.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k * view.near, ART.still.height * k * view.near];
    ctx.drawImage(ART.still, (f.w - w) / 2, (f.h * (1 - view.up) - h * (1 - WHOLE_UP)) / 2, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  numbers(ctx, f, holeTime(f));
};

/** The time stands in the empty space under the disc. */
export const holeTime = (f: ShowFrame): Box => ({
  x: f.w * 0.1,
  y: f.h * 0.735,
  w: f.w * 0.8,
  h: f.h * 0.205,
});

function numbers(ctx: CanvasRenderingContext2D, f: ShowFrame, time: Box): void {
  const metal = metalFor(f, METALS.gold);
  const arrive = (come: number) => ({
    dy: 0,
    alpha: smooth(unit(come * 3.2 - 0.3)),
    scale: mix(1.12, 1, settle(come)),
  });
  // The one before is drawn in and gone.
  const leave = (p: number) => ({ dy: 0, alpha: 1 - smooth(p), scale: mix(1, 0.72, p) });
  if (f.past !== null && f.text !== '') drawQuiet(ctx, f, hush, 0.5 * smooth(unit((f.past - 500) / 700)));
  const great = greatBox(f);
  const { y, h } = underLabel(ctx, f, { y: great.y + great.h / 2, h: great.h * 0.8 }, 0.04, 1.05);
  layAsItGoes(f, time, { ...great, y: y - h / 2, h }, f.message ? 240 : 420, (one, box, strength) => {
    ctx.globalAlpha = strength;
    drawCarved(ctx, one, box, metal, arrive, leave, 0);
    ctx.globalAlpha = 1;
  });
}
