import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import clouds from '../rendered-pictures/himalaya/clouds.webp';
import light from '../rendered-pictures/himalaya/light.webp';
import still from '../rendered-pictures/himalaya/still.webp';
import way from '../rendered-pictures/himalaya/way.webp';
import { Himalaya, type Morning } from './himalaya-gl';

/*
 * Sunrise over the Himalaya (alpha.32): a range over a sea of clouds, before dawn. While the time falls the first light
 * comes to the highest summit and creeps down the faces; at zero it reaches the clouds. The sun is behind us.
 */
const chip = oneChip('himalaya', () => new Himalaya());
const ART = art('himalaya', { light, way, clouds, still }, chip, ['still']);

/** How high the sun stands, in degrees: at first, ten seconds before the end, at zero, and at rest. */
const [FIRST, LATE, ZERO, REST] = [-1.6, 3.1, 4.6, 8.8];
const LAST = 10_000;
const hush = '#070c18';

export function morning(f: ShowFrame): Morning {
  const age = f.t / 1000;
  const aside = 0.07 * Math.sin(age / 37);
  if (f.left === null && f.past === null) return { sun: 3.4, age, aside };
  const rise = f.past === null ? 0 : smooth(unit(resting(f.past) / 2500));
  const last = f.left === null ? 1 : unit(1 - f.left / LAST);
  return { sun: mix(mix(mix(FIRST, LATE, unit(1 - f.share)), ZERO, last), REST, rise), age, aside };
}

/** The time stands in the sky, over the lower end of the range. */
export const himalayaTime = (f: ShowFrame): Box => ({
  x: f.w * 0.2,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.27 : 0.15),
  w: f.w * 0.5,
  h: f.h * (labelled(f) ? 0.22 : 0.25),
});

export const himalaya: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, morning(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same morning, standing still.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k, ART.still.height * k];
    ctx.drawImage(ART.still, (f.w - w) * 0.72, f.h - h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.86 * smooth(unit((f.past ?? 0) / 700)));
  const time = himalayaTime(f);
  const alone = { ...time, y: time.y - time.h * 0.1, h: time.h * 1.2 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
