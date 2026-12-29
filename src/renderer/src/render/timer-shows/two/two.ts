import { CloudSea, type Moment } from '../above/above-gl';
import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import clouds from '../rendered-pictures/two/clouds.webp';
import earths from '../rendered-pictures/two/earths.webp';
import still from '../rendered-pictures/two/still.webp';
import { DAY, SKY } from './two-sky';

/*
 * Two worlds (alpha.32; the owner, 27 Dec: "dont look real enough"): high over a sea of clouds, and another Earth fills the
 * sky, India's lights upon it. While the time falls it comes nearer and morning goes over it; at zero its edge comes down to
 * the clouds, which light up as the two airs touch.
 */
const chip = oneChip('two', () => new CloudSea(DAY, SKY));
const ART = art('two', { clouds, earths, still }, chip, ['still']);
const hush = '#07060c';

export function twoWorlds(f: ShowFrame): Moment {
  const age = f.t / 1000;
  if (f.left === null && f.past === null) return { far: 0.5, rise: 0.45, age };
  if (f.past === null) {
    const way = unit(1 - f.share);
    return { far: 0.84 * way, rise: 0.86 * way, age };
  }
  const met = smooth(unit(resting(f.past) / 2500));
  return { far: 0.84 + 0.16 * met, rise: 0.86 + 0.14 * met, age };
}

/** The time stands in the dark sky, beside the other world. */
export const twoTime = (f: ShowFrame): Box => ({
  x: f.w * 0.04,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.27 : 0.17),
  w: f.w * 0.42,
  h: f.h * (labelled(f) ? 0.18 : 0.21),
});

export const two: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, twoWorlds(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same sky, standing still.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k, ART.still.height * k];
    ctx.drawImage(ART.still, (f.w - w) / 2, f.h - h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.86 * smooth(unit((f.past ?? 0) / 700)));
  const time = twoTime(f);
  const alone = { ...time, y: time.y - time.h * 0.15, h: time.h * 1.3 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
