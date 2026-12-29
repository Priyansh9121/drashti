import { art } from '../art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import day from '../rendered-pictures/dunes/day.webp';
import eve from '../rendered-pictures/dunes/eve.webp';
import low from '../rendered-pictures/dunes/low.webp';
import map from '../rendered-pictures/dunes/map.webp';
import wind from '../rendered-pictures/dunes/wind.webp';
import { Dunes, type DunesSeen, type Part } from './dunes-gl';
import { ROUND } from './dunes-shaders';

/*
 * Desert dunes in the wind (alpha.32; the owner's list of 25 Dec): one great dune in the last sun, the time in its shade. As
 * the time goes the sun goes down and the shade climbs the slope, while the wind takes sand off the crest. With each of the
 * last ten numbers a gust runs up the crest to the summit; then the wind holds its breath, and at zero it lifts the whole
 * crest's sand as one curtain of gold.
 */

/** How strong the gust is that comes with zero, and with each number from 1 to 10. */
export const GUSTS = [1.25, 0.16, 0.24, 0.36, 1, 0.9, 0.82, 0.74, 0.66, 0.58, 0.5] as const;

const chip = oneChip('dunes', () => new Dunes(GUSTS));
const ART = art('dunes', { day, low, eve, map, wind }, chip, ['low']);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;
/** How high the sun stands when the time begins, and at zero, degrees. */
const [HIGH_SUN, LOW_SUN] = [12.4, 6.5];
/** Far from zero, for a clock and a count up, seconds; and how far their sun has gone down. */
const NEVER = 1000;
const NO_END = 0.45;

/** What lies behind words that come. */
const hush = '#100806';

/** What of the dunes changes with the time, written into `into`. */
export function dunesView(f: ShowFrame, into: DunesSeen): DunesSeen {
  const past = resting(f.past ?? 0);
  const seconds = (f.t - (f.past ?? 0) + past) / 1000;
  const gone = f.left === null ? NO_END : unit(1 - f.share);
  const over = f.past === null ? 0 : unit(past / resting(END_MS));
  into.age = ((seconds % ROUND) + ROUND) % ROUND;
  into.togo = f.left === null ? NEVER : f.past === null ? Math.min(NEVER, f.left / 1000) : -past / 1000;
  into.sun = mix(HIGH_SUN, LOW_SUN, gone) - 0.8 * smooth(over);
  into.low = smooth(unit(gone / 0.9));
  into.late = 0.3 * smooth(unit((gone - 0.5) / 0.5)) + 0.2 * smooth(over);
  into.calm = 0.3;
  into.top = labelled(f) ? 0.5 : 0;
  into.wind = 1 - smooth(over);
  into.last = 1 - smooth(unit((past - 1700) / (resting(END_MS) - 1700)));
  return into;
}
const seen = noView();
/** One to be written into. */
export function noView(): DunesSeen {
  return { age: 0, togo: 0, sun: 0, low: 0, late: 0, calm: 0, top: 0, wind: 0, last: 0 };
}

/**
 * The part of the picture that is seen: all of it on a 16:9 screen; a wide one's top and foot are cut, and on a narrow one
 * the sides are: the crest and the shade beside it stay.
 */
export function dunesFrom(w: number, h: number): Part {
  const [across, up] = [Math.min(1, w / (h * SHAPE)), Math.min(1, (h * SHAPE) / w)];
  return [(1 - across) * 0.46, (1 - up) * 0.69, across, up];
}

/** So large a place about a point of the picture, on the screen; on a narrow one it is in the middle, as wide as that allows. */
function placed(f: ShowFrame, x: number, y: number, wide: number, high: number): Box {
  const [left, foot, across, up] = dunesFrom(f.w, f.h);
  const size = f.h / (up * HIGH);
  const w = Math.min(wide * size, f.w * 0.86);
  const middle = Math.min((x - left * WIDE) * size, f.w * 0.955 - w / 2);
  const h = Math.min(high * size, f.h * 0.56);
  return {
    x: across < 0.7 ? (f.w - w) / 2 : middle - w / 2,
    y: Math.min(f.h - (HIGH - y - foot * HIGH) * size - h / 2, f.h * 0.94 - h),
    w,
    h,
  };
}
/** The time stands in the shade, right of the crest. */
export const dunesTime = (f: ShowFrame): Box => placed(f, 1230, 610, 780, 250);
/** Each of the last numbers stands there too, large. */
export const dunesNumber = (f: ShowFrame): Box => placed(f, 1230, 610, 640, 360);

export const dunes: DrawShow = (ctx, f) => {
  const from = dunesFrom(f.w, f.h);
  const box = dunesTime(f);
  const time = [
    from[0] + ((box.x + box.w / 2) / f.w) * from[2],
    from[1] + (1 - (box.y + box.h / 2) / f.h) * from[3],
    ((box.w * 0.62) / f.w) * from[2],
    ((box.h * 0.95) / f.h) * from[3],
  ] as const;
  const own = chip.here();
  if (own?.draw(f.w, f.h, dunesView(f, seen), from, time)) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest: the dune in the low sun.
    const { width, height } = ART.low;
    const [x, foot, w, h] = from;
    ctx.drawImage(ART.low, x * width, (1 - foot - h) * height, w * width, h * height, 0, 0, f.w, f.h);
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, box, dunesNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
