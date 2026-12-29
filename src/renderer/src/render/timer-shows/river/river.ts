import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import bowls from '../rendered-pictures/river/bowls.webp';
import still from '../rendered-pictures/river/still.webp';
import { type Dawn, River } from './river-gl';

/*
 * Diyas on a river at dawn (alpha.32): leaf bowls with marigolds and a lit diya drift past us, down to points of light.
 * While the time falls the east grows warm and more of them come; at zero the sun rises over the far bank.
 */
const chip = oneChip('river', () => new River());
const ART = art('river', { bowls, still }, chip, ['still']);
const hush = '#060812';

export function dawn(f: ShowFrame): Dawn {
  const age = f.t / 1000;
  if (f.left === null && f.past === null) return { day: 0.55, age };
  const rise = f.past === null ? 0 : smooth(unit(resting(f.past) / 2500));
  return { day: f.past === null ? mix(0.05, 1, unit(1 - f.share)) : 1 + rise, age };
}

/** The time stands in the sky, over the far bank. */
export const riverTime = (f: ShowFrame): Box => ({
  x: f.w * 0.23,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.265 : 0.12),
  w: f.w * 0.54,
  h: f.h * (labelled(f) ? 0.2 : 0.25),
});

export const river: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, dawn(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same dawn, standing still.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k, ART.still.height * k];
    ctx.drawImage(ART.still, (f.w - w) / 2, f.h - h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.86 * smooth(unit((f.past ?? 0) / 700)));
  const time = riverTime(f);
  const alone = { ...time, y: time.y - time.h * 0.1, h: time.h * 1.2 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
