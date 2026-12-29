import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import land from '../rendered-pictures/aurora/land.webp';
import still from '../rendered-pictures/aurora/still.webp';
import { Aurora, type Night } from './aurora-gl';

/*
 * Northern lights over snow (alpha.32): a clearing in the far north, spruces bent under snow, one cabin with warm windows. A
 * faint arc stands in the sky at first; while the time falls the lights rise and fold, and the snow shines in their colour; at
 * zero they stand over the whole sky, with a rose hem.
 */
const chip = oneChip('aurora', () => new Aurora());
const ART = art('aurora', { land, still }, chip, ['still']);
const hush = '#040a14';

export function night(f: ShowFrame): Night {
  const age = f.t / 1000;
  if (f.left === null && f.past === null) return { far: 0.72, age };
  if (f.past === null) return { far: mix(0.18, 0.84, unit(1 - f.share)), age };
  return { far: mix(0.84, 1, smooth(unit(resting(f.past) / 2500))), age };
}

/** The time stands in the sky, over the trees. */
export const auroraTime = (f: ShowFrame): Box => ({
  x: f.w * 0.23,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.265 : 0.12),
  w: f.w * 0.54,
  h: f.h * (labelled(f) ? 0.2 : 0.25),
});

export const aurora: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, night(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same night, standing still.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k, ART.still.height * k];
    ctx.drawImage(ART.still, (f.w - w) / 2, f.h - h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.86 * smooth(unit((f.past ?? 0) / 700)));
  const time = auroraTime(f);
  const alone = { ...time, y: time.y - time.h * 0.1, h: time.h * 1.2 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
