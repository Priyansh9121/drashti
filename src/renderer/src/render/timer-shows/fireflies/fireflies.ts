import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { mix, quietLabel, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import lit from '../rendered-pictures/fireflies/lit.webp';
import map from '../rendered-pictures/fireflies/map.webp';
import night from '../rendered-pictures/fireflies/night.webp';
import { Forest, type ForestSeen } from './fireflies-gl';
import { fliesNow, type Ring, ROUND } from './flies';

/*
 * Fireflies (alpha.32; the owner's list of 25 Dec: "Fireflies in a night forest"): over a brook between old trees, the moon
 * behind them, fireflies wander and glow, more of them as the time goes. For the last ten numbers many come and fly a ring
 * round them, and all glow together with each; at zero they rise up the glade to the moon.
 */
const chip = oneChip('fireflies', () => new Forest());
const ART = art('fireflies', { night, lit, map }, chip, ['night', 'lit']);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;

/** What lies behind words that come. */
const hush = '#04070d';

/** What of the forest changes with the time, but for its flies. */
export function forestView(f: ShowFrame): Pick<ForestSeen, 'age' | 'moon' | 'dark'> {
  const past = resting(f.past ?? 0);
  const seconds = (f.t - (f.past ?? 0) + past) / 1000;
  const over = f.past === null ? 0 : smooth(unit(past / 1500));
  return { age: ((seconds % ROUND) + ROUND) % ROUND, moon: mix(0.12, 1, over), dark: mix(0.6, 0, over) };
}

/** The part of the picture that is seen: all of it on a 16:9 screen, and the glade in the middle on any other. */
export function forestFrom(w: number, h: number): ForestSeen['from'] {
  const [across, up] = [Math.min(1, w / (h * SHAPE)), Math.min(1, (h * SHAPE) / w)];
  return [mix(0.52, 0.5, across) - across / 2, (1 - up) * 0.56, across, up];
}

/** So wide a place in the picture's middle, on the screen; on a narrow one it is as wide as that allows. */
const placed = (f: ShowFrame, y: number, wide: number, high: number): Box => {
  const [, foot, , up] = forestFrom(f.w, f.h);
  const size = f.h / (up * HIGH);
  const w = Math.min(wide * size, f.w * 0.86);
  return { x: (f.w - w) / 2, y: f.h - (HIGH - y - foot * HIGH) * size, w, h: high * size };
};
/** The time stands in the glade, over the brook. */
export const flyTime = (f: ShowFrame): Box => placed(f, 372, 780, 250);
/** Each of the last numbers stands there too, large, in the flies' ring. */
export const flyNumber = (f: ShowFrame): Box => placed(f, 330, 600, 340);

export const fireflies: DrawShow = (ctx, f) => {
  const from = forestFrom(f.w, f.h);
  const own = chip.here();
  const [middle, y] = [from[0] + from[2] / 2, 1 - 500 / HIGH];
  const ring: Ring = [2 * middle - 1, 2 * y - 1, Math.min(0.43, from[2] * 0.8), 0.53];
  const light = own && fliesNow(f, ring, own.flies);
  const time = [middle, y, 0.27, 0.24] as const;
  if (own?.draw(f.w, f.h, { ...forestView(f), from, light: light ?? [], time }))
    layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest: the forest, with some of the flies' light.
    const [x, foot, w, h] = from;
    for (const [picture, much] of [
      [ART.night, 1],
      [ART.lit, 0.5],
    ] as const) {
      ctx.globalAlpha = much;
      const [pw, ph] = [picture.width, picture.height];
      ctx.drawImage(picture, x * pw, (1 - foot - h) * ph, w * pw, h * ph, 0, 0, f.w, f.h);
    }
    ctx.globalAlpha = 1;
  }
  quietLabel(ctx, f, 0.8);
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, flyTime(f), flyNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
