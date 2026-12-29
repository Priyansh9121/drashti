import { art } from '../art';
import { type Box, type DrawShow, END_MS, type ShowFrame } from '../frame';
import { acrossOf, between, labelled, mix, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import day from '../rendered-pictures/circle/day.webp';
import light from '../rendered-pictures/circle/light.webp';
import map from '../rendered-pictures/circle/map.webp';
import night from '../rendered-pictures/circle/night.webp';
import share from '../rendered-pictures/circle/share.webp';
import { type CircleSeen, Lake } from './circle-gl';
import { ROUND } from './circle-shaders';

/*
 * Circle of light (alpha.31; a real place in alpha.32): on a still lake in the last of the night stands a fine gold hoop,
 * and a light runs round it from the top and closes as the time goes. With the last minute the day breaks, and the sun
 * rises between the hills, slowly and evenly, until 0:10; then with each number a point is lit on the ring. At zero the
 * ring is whole and a light runs once round it; under a message the sun goes up out of it into a light morning. The ring is
 * open: within it is the same sky as round it, never a dark disc.
 */
const chip = oneChip('circle', () => new Lake());
const ART = art('circle', { night, day, light, share, map }, chip, ['day']);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;
/** What lies behind words that come. */
const hush = '#0a1030';

/** The day breaks while the time says 1:00; the sun is behind the hills at 0:59, and up at 0:10. */
const [BREAKS, BROKEN, RISEN] = [59_900, 59_000, 10_000];
/** The line of the woods that the sun comes up behind. */
const WOODS = 744;

/** How far the day has broken and how far the sun has come up, 0 to 1 each. No end: it is up. */
export function riseAt(left: number | null): { day: number; up: number } {
  if (left === null) return { day: 1, up: 1 };
  return { day: smooth(1 - between(left, BROKEN, BREAKS)), up: 1 - between(left, RISEN, BROKEN) };
}

/** What is seen of the picture, and in its points the ring and the sun as it is up. */
export interface Stand {
  /** The part of the picture that is seen: its corner from the left and from below, and its size. */
  from: CircleSeen['from'];
  x: number;
  y: number;
  r: number;
  sun: { y: number; r: number };
}
/**
 * All of the picture is seen on a 16:9 screen; of a wide one its top and foot are cut, and the ring is smaller; of a narrow
 * one the sides are, but never the ring: there the sky goes on above it. Under a label the ring is smaller too.
 */
export function standOf(f: ShowFrame): Stand {
  const across = Math.min(1, Math.max(0.5, f.w / (f.h * SHAPE)));
  const up = (across * SHAPE * f.h) / f.w;
  const seen = Math.min(1, up);
  const cut = 1 - seen;
  const under = labelled(f) && up < 1.3;
  // Its foot on the water, and how far down the screen that is.
  const foot = 902 + (under ? 44 - 200 * cut : 0);
  const down = under ? 0.876 + 0.108 * cut : 0.835 + 0.11 * cut;
  const r = seen * HIGH * (under ? 0.31 + 0.05 * cut : 0.385 + 0.07 * cut);
  const sun = 50 * Math.max(0.58, r / 416);
  const low = up > 1 ? 0 : Math.max(0, 1 - foot / HIGH - up * (1 - down));
  return {
    from: [(1 - across) / 2, low, across, up],
    x: WIDE / 2,
    y: foot - r,
    r,
    sun: { y: WOODS - sun, r: sun },
  };
}

/** What is seen at a moment. */
export function circleView(f: ShowFrame): CircleSeen {
  const past = f.past === null ? null : resting(f.past);
  const seconds = (f.t - (f.past ?? 0) + (past ?? 0)) / 1000;
  // Whole for a timer with no end, and once it is over.
  const gone = f.left === null || past !== null ? 1 : unit(1 - f.share);
  const { day: broken, up } = riseAt(f.left);
  const last = f.left === null ? 0 : between(f.left, 10_000, 0);
  const closes = f.left === null || past !== null ? 1 : smooth(last);
  const words = f.message && past !== null ? past : null;
  const stays = words === null ? 1 : 1 - smooth(unit(words / 700));
  // Under a message the sun goes up out of the picture, and leaves its light.
  const lifts = words === null ? 0 : smooth(between(words, 150, END_MS - 700));
  const { from, x, y: middle, r, sun } = standOf(f);
  const y = mix(WOODS + sun.r + 12, sun.y, up) - 1000 * lifts;
  // At zero it shines its fullest, and rests.
  const risen = past === null || words !== null ? 0 : smooth(unit(past / 1300));
  // Behind the words it is a soft light in thin cloud.
  const behind = words === null ? 0 : smooth(unit(words / 700));
  const veiled =
    1 - 0.8 * behind * smooth(1 - unit(Math.abs((1 - y / HIGH - from[1]) / from[3] - 0.5) / 0.3));
  // The last of its numbers lights the place a little more, and it settles.
  const since = f.left !== null && f.left <= 10_000 ? (10_000 - f.left) / 1000 : 0;
  const step = past === null && since > 0 ? since % 1 : 9;
  const swell = step < 1 ? 0.12 * smooth(unit(step / 0.3)) * smooth(1 - step) : 0;
  const run =
    f.left === null
      ? ([(f.t / 14_000) % 1, 0.45] as const)
      : past === null
        ? ([0, 0] as const)
        : ([
            unit(past / 1500) * 1.12,
            stays * smooth(unit(past / 320)) * (1 - smooth(between(past, 1150, 1900))),
          ] as const);
  const lit = (from: number, to: number): number =>
    Math.max(closes, smooth(between(gone, from, to))) * (1 + swell + 0.2 * run[1]);
  return {
    from,
    age: ((seconds % ROUND) + ROUND) % ROUND,
    day: Math.min(1, 0.3 * gone ** 2 + 0.12 * broken + 0.62 * smooth(up)),
    light: words === null ? 0.3 * risen : lifts,
    ring: [x, middle, r, stays],
    gone: [
      gone,
      closes,
      f.left === null
        ? 0
        : past === null
          ? unit(gone * 12) * (1 - 0.7 * last)
          : 0.3 * (1 - smooth(unit(past / 900))),
      (1 - 0.6 * gone) * (1 - unit(2.2 * up)),
    ],
    run: [
      ...run,
      past === null ? since : since + 10,
      mix(1, 0.75, past === null ? 0 : smooth(unit(past / 1200))),
    ],
    sun: [
      y,
      unit((WOODS + sun.r - y) / (2 * sun.r)),
      veiled * (1 + 0.6 * risen) * (1 - smooth(between(lifts, 0.75, 1))),
    ],
    calm: [sun.r, behind],
    parts: [lit(0.03, 0.36), lit(0.32, 0.68), lit(0.62, 0.97), step],
  };
}

/** A text in the ring, `up` over its middle and clear of the sun: so wide, high and far up at the most, in its radii. */
function inRing(f: ShowFrame, text: string, wide: number, high: number, up: number, top: number): Box {
  const { from, x, y, r, sun } = standOf(f);
  const foot = sun.y - sun.r - 0.16 * r;
  const h = Math.min(high * r, (wide * r) / Math.max(1, acrossOf(text)), (foot - y + top * r) / 0.8);
  const middle = Math.min(y - up * r, foot - 0.4 * h);
  const size = f.w / (from[2] * WIDE);
  const w = 1.6 * r;
  return {
    x: (x - w / 2 - from[0] * WIDE) * size,
    y: f.h - (HIGH - middle + h / 2 - from[1] * HIGH) * size,
    w: w * size,
    h: h * size,
  };
}
/** Where the time stands. */
export const circleTime = (f: ShowFrame): Box => inRing(f, f.text, 1.46, 0.7, 0.13, 0.56);
/** Each of the last numbers stands there too, large. */
export const circleNumber = (f: ShowFrame): Box => inRing(f, '10', 1.3, 0.9, 0.2, 0.72);

/** At rest: the morning, and the ring whole. */
function still(ctx: CanvasRenderingContext2D, f: ShowFrame, { from, ring, gone }: CircleSeen): void {
  const [left, foot, across, tall] = from;
  const size = f.w / (across * WIDE);
  const top = f.h - (1 - foot) * HIGH * size;
  if (tall > 1) {
    ctx.fillStyle = '#12386a';
    ctx.fillRect(0, 0, f.w, f.h);
  }
  ctx.drawImage(ART.day, -left * WIDE * size, top, WIDE * size, HIGH * size);
  const [x, y, r, stays] = ring;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  for (const [wide, much, ink] of [
    [46, 0.1, '#ff9a3c'],
    [24, 0.2, '#ff9a3c'],
    [11, 0.4, '#ffb45c'],
    [4.5, 1, '#fff0cf'],
  ] as const) {
    ctx.globalAlpha = much * stays;
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1, wide * size);
    ctx.beginPath();
    ctx.arc((x - left * WIDE) * size, top + y * size, r * size, -Math.PI / 2, (gone[0] * 2 - 0.5) * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

export const circle: DrawShow = (ctx, f) => {
  const seen = circleView(f);
  const own = chip.here();
  if (own?.draw(f.w, f.h, seen)) layOn(ctx, own.canvas, f.w, f.h);
  else {
    still(ctx, f, seen);
    drawQuiet(ctx, f, hush, 0.8 * seen.calm[1]);
  }
  drawTime(ctx, f, circleTime(f), circleNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
