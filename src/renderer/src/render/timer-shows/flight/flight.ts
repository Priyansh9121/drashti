import { art } from '../art';
import type { DrawShow } from '../frame';
import { drawQuiet, drawTime } from '../others/carved';
import { labelled, quietLabel, smooth, unit } from '../kit';
import { layOn, oneChip } from '../one-chip';
import cranes from '../rendered-pictures/flight/cranes.webp';
import far from '../rendered-pictures/flight/far.webp';
import firs from '../rendered-pictures/flight/firs.webp';
import floor from '../rendered-pictures/flight/floor.webp';
import high from '../rendered-pictures/flight/high.webp';
import hills from '../rendered-pictures/flight/hills.webp';
import map from '../rendered-pictures/flight/map.webp';
import noise from '../rendered-pictures/flight/noise.webp';
import sea from '../rendered-pictures/flight/sea.webp';
import still from '../rendered-pictures/flight/still.webp';
import { Flight } from './flight-gl';
import { flightNumber, flightTime, wayAt } from './flight-way';

/*
 * Flight to sunrise (alpha.31, made anew in alpha.32 with our render of the valley): one flight as long as the time
 * itself. It begins among the stars over a sea of cloud, goes down through it, comes out over a dark valley with a river
 * and lit villages, and follows the river toward the morning. In the last ten seconds the edge of the land burns brighter
 * with each; at zero the sun comes over it, its light runs down the valley to us, and the cranes that flew with us turn to it.
 */
const chip = oneChip('flight', () => new Flight());
const ART = art('flight', { floor, map, noise, high, hills, far, cranes, firs, sea, still }, chip, ['still']);

/** What lies behind words that come. */
const hush = '#0a0b1c';

export const flight: DrawShow = (ctx, f) => {
  const { w, h } = f;
  const way = wayAt(f);
  const time = flightTime(f, ctx);
  const own = chip.here();
  const dusk = [
    w / 2,
    time.y + time.h / 2,
    Math.min(0.42 * w, 0.62 * h),
    0.27 * Math.min(h, 1.2 * w),
  ] as const;
  if (own?.draw(w, h, way, f.t, dusk)) layOn(ctx, own.canvas, w, h);
  else {
    // At rest the sun is about to rise; its horizon stands where the flight's does.
    const { width, height } = ART.still;
    const size = Math.max(w / width, h / height);
    ctx.drawImage(ART.still, (w - width * size) * 0.62, (h - height * size) / 2, width * size, height * size);
    if (labelled(f)) drawQuiet(ctx, f, hush, 0.45);
  }
  quietLabel(ctx, f, 0.4);
  if (f.message) drawQuiet(ctx, f, hush, 0.85 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, time, flightNumber(f), { hush, quiet: 0, from: 1.12, to: 0.8 });
};
