import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import { drawQuiet, drawTime } from '../others/carved';
import clouds from '../rendered-pictures/sunset/clouds.webp';
import slopes from '../rendered-pictures/sunset/slopes.webp';
import still from '../rendered-pictures/sunset/still.webp';
import { type Evening, Sunset } from './sunset-gl';

/*
 * Sea at sunset (alpha.32): a long swell under broken clouds. The sun sinks while the time falls, its path of light runs over
 * the waves to our feet; at zero it touches the sea and goes down, and the evening star comes out.
 */
const chip = oneChip('sunset', () => new Sunset());
const ART = art('sunset', { clouds, slopes, still }, chip, ['still']);
const hush = '#0c0a18';
/** How high the sun stands at the start, at zero (its edge on the sea) and at last. */
const [HIGH, ZERO, GONE] = [0.125, 0.0165, -0.03];

export function evening(f: ShowFrame): Evening {
  const age = f.t / 1000;
  if (f.left === null && f.past === null) return { far: 0.5, sun: 0.06, star: 0, age };
  if (f.past === null) {
    const gone = unit(1 - f.share);
    return { far: 0.85 * gone, sun: mix(HIGH, ZERO, gone), star: 0, age };
  }
  const down = smooth(unit(resting(f.past) / 2500));
  return {
    far: mix(0.85, 1, down),
    sun: mix(ZERO, GONE, down),
    star: smooth(unit((resting(f.past) - 1200) / 1300)),
    age,
  };
}

/** The time stands in the sky, over the sea. */
export const sunsetTime = (f: ShowFrame): Box => ({
  x: f.w * 0.23,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.265 : 0.12),
  w: f.w * 0.54,
  h: f.h * (labelled(f) ? 0.2 : 0.25),
});

export const sunset: DrawShow = (ctx, f) => {
  const own = chip.here();
  if (own?.draw(f.w, f.h, evening(f))) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same evening, standing still.
    const k = Math.max(f.w / ART.still.width, f.h / ART.still.height);
    const [w, h] = [ART.still.width * k, ART.still.height * k];
    ctx.drawImage(ART.still, (f.w - w) / 2, f.h - h, w, h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.86 * smooth(unit((f.past ?? 0) / 700)));
  const time = sunsetTime(f);
  const alone = { ...time, y: time.y - time.h * 0.1, h: time.h * 1.2 };
  drawTime(ctx, f, time, alone, { hush, quiet: 0, from: 0.92, to: 1.06 });
};
