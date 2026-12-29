import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import clouds from '../rendered-pictures/above/clouds.webp';
import still from '../rendered-pictures/above/still.webp';
import { CloudSea, type Moment } from './above-gl';
import { DAY, SKY } from './above-sky';

/*
 * Above the clouds at sunrise (alpha.32): a slow glide over a sea of clouds, out of which towers stand. The morning comes on
 * while the time falls; at zero the sun's edge comes over the far clouds, and gold runs over all their tops.
 */
const chip = oneChip('above', () => new CloudSea(DAY, SKY));
const ART = art('above', { clouds, still }, chip, ['still']);
const hush = '#0a0c1c';
/** How high the sun stands: under the far clouds until zero, over them at last. */
const [UNDER, OVER] = [-0.022, 0.034];

export function morning(f: ShowFrame): Moment {
  const age = f.t / 1000;
  if (f.left === null && f.past === null) return { far: 0.74, rise: UNDER, age };
  if (f.past === null) return { far: 0.84 * unit(1 - f.share), rise: UNDER, age };
  const up = smooth(unit(resting(f.past) / 2500));
  return { far: mix(0.84, 1, up), rise: mix(UNDER, OVER, up), age };
}

/** The time stands in the sky, over the clouds. */
export const aboveTime = (f: ShowFrame): Box => ({
  x: f.w * 0.23,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.265 : 0.12),
  w: f.w * 0.54,
  h: f.h * (labelled(f) ? 0.2 : 0.25),
});

export const above: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, morning(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same morning, standing still.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k, ART.still.height * k];
    ctx.drawImage(ART.still, (f.w - w) / 2, f.h - h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.86 * smooth(unit((f.past ?? 0) / 700)));
  const time = aboveTime(f);
  const alone = { ...time, y: time.y - time.h * 0.1, h: time.h * 1.2 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
