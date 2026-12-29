import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import heart from '../rendered-pictures/padma/heart.webp';
import pads from '../rendered-pictures/padma/pads.webp';
import petalsSky from '../rendered-pictures/padma/petals-sky.webp';
import petalsSun from '../rendered-pictures/padma/petals-sun.webp';
import still from '../rendered-pictures/padma/still.webp';
import waterSky from '../rendered-pictures/padma/water-sky.webp';
import waterSun from '../rendered-pictures/padma/water-sun.webp';
import { type Bloom, Padma } from './padma-gl';

/*
 * Lotus at dawn (alpha.32): a bud on still water opens, petal after petal, while the time falls; at zero the first sun comes
 * through its petals and a ring runs out over the pond.
 */
const chip = oneChip('padma', () => new Padma());
const ART = art('padma', { petalsSky, petalsSun, waterSky, waterSun, pads, heart, still }, chip, ['still']);
const hush = '#070b16';
/** How far it is open when the time runs out; the last of it opens with the sun. */
const NEARLY = 0.95;

export function bloom(f: ShowFrame): Bloom {
  const [age, size] = [f.t / 1000, labelled(f) ? 0.84 : 1];
  if (f.left === null && f.past === null) return { open: 0.6, sky: 1.15, sun: 0, age, since: -1, size };
  const gone = f.past === null ? unit(1 - f.share) : 1;
  const rise = f.past === null ? 0 : smooth(unit(resting(f.past) / 2500));
  return {
    open: f.past === null ? NEARLY * mix(gone, smooth(gone), 0.5) : mix(NEARLY, 1, rise),
    sky: mix(0.5, 1.2, gone) - 0.25 * rise,
    sun: 0.12 * smooth(unit((gone - 0.7) / 0.3)) + 0.88 * rise,
    age,
    since: f.past === null ? -1 : f.past / 1000,
    size,
  };
}

/** The time stands in the sky, above the flower. */
export const padmaTime = (f: ShowFrame): Box => ({
  x: f.w * 0.23,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.265 : 0.12),
  w: f.w * 0.54,
  h: f.h * (labelled(f) ? 0.2 : 0.25),
});

export const padma: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, bloom(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same flower, standing still.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k, ART.still.height * k];
    ctx.drawImage(ART.still, (f.w - w) / 2, f.h - h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.86 * smooth(unit((f.past ?? 0) / 700)));
  const time = padmaTime(f);
  const alone = { ...time, y: time.y - time.h * 0.1, h: time.h * 1.2 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
