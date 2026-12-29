import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, quietLabel, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import a from '../rendered-pictures/feather/a.webp';
import b from '../rendered-pictures/feather/b.webp';
import c from '../rendered-pictures/feather/c.webp';
import d from '../rendered-pictures/feather/d.webp';
import ground from '../rendered-pictures/feather/ground.webp';
import map from '../rendered-pictures/feather/map.webp';
import { Feather, type FeatherSeen } from './feather-gl';
import { HELD, ROUND } from './feather-shaders';

/*
 * Peacock feather (alpha.32; the owner's list of 25 Dec: "Peacock feather in the light"): one feather, very near, sways before
 * the dark, and the light goes slowly round it: from low at its left, where half of it is still night, to high above. With each
 * of the last ten numbers a light runs out along its barbs, higher every time; at zero the whole eye opens in its colours.
 */
const chip = oneChip('feather', () => new Feather());
const ART = art('feather', { a, b, c, d, ground, map }, chip, ['c', 'ground']);

/** The picture, in the points everything here is told in; a little of it, at its edges, is kept for the feather's sway. */
const [WIDE, HIGH] = [1920, 1080];
const [ASIDE, SEEN] = [34, 1852];
const UNDER = [125, 19] as const;
/** Without an end, the light goes there and back in this long, ms. */
const THERE_AND_BACK = 480_000;
/** A number's light runs for so long; zero's opens in the first, and goes down from the second on, ms. */
const RUN = 940;
const [OPENS, SINKS] = [1050, 1500];
/** From when to when, before zero, the light goes down for the last ten numbers, ms. */
const DOWN = [14_500, 10_300] as const;
/** What none of the lights has reached. */
const NOWHERE = -1;

/** What lies behind words that come. */
const hush = '#02090c';

/** Up to which height on the shaft, and in as far as which ring, the feather is awake once number `n` has shone. */
const HEIGHTS = [0.5, 0.58, 0.65, 0.715, 0.78, 0.85];
const height = (n: number): number => (n > 10 ? 0.2 : (HEIGHTS[10 - n] ?? 1.2));
const ring = (n: number): number => (n > 3 ? 1.1 : n === 3 ? 0.335 : n === 2 ? 0.205 : -0.1);

/** What is seen at a moment. */
export function featherView(f: ShowFrame): Omit<FeatherSeen, 'from'> {
  const past = resting(f.past ?? 0);
  const total = f.left !== null && f.share > 0 ? f.left / f.share : 0;
  // It sways on after zero too.
  const age = (f.t / 1000) % ROUND;
  const at = (age / ROUND) * 2 * Math.PI;
  const turned = 0.72 * Math.sin(5 * at) + 0.28 * Math.sin(8 * at + 1.9);
  const still = { age, turned, wake: [0.2, 0.2, 1.1, 1.1], run: [NOWHERE, 0, NOWHERE, 0] } as const;
  if (f.left === null)
    return { ...still, light: 1.1 - 0.9 * Math.cos(((f.counted ?? f.t) / THERE_AND_BACK) * 2 * Math.PI) };
  // Behind words that come it goes down sooner, and further.
  if (f.past !== null)
    return {
      ...still,
      light: 3,
      wake: [height(1), height(1), ring(1), ring(1)],
      run: [
        NOWHERE,
        0,
        mix(-0.12, 1.2, smooth(unit(past / OPENS)) ** 0.8),
        f.message ? 1.9 * smooth(unit((past - 500) / 1300)) : smooth(unit((past - SINKS) / 1000)),
      ],
    };
  // Shortly before the last ten seconds the light is above it, and then goes down.
  const round = total > DOWN[0] ? unit((f.left - DOWN[0]) / (total - DOWN[0])) : 0;
  const light = mix(2, 0.12, round) + smooth(unit((DOWN[0] - f.left) / (DOWN[0] - DOWN[1])));
  const n = f.left <= 10_000 ? Math.ceil(f.left / 1000) : null;
  if (n === null) return { ...still, light };
  const gone = 1000 * n - f.left;
  const p = unit(gone / RUN);
  return {
    ...still,
    light,
    wake: [height(n + 1), height(n), ring(n + 1), ring(n)],
    run: [
      mix(-0.35, 1.35, 1 - (1 - p) ** 1.3),
      smooth(unit(p / 0.15)) * smooth(unit((1 - p) / 0.3)),
      NOWHERE,
      0,
    ],
  };
}

/** Whether the time stands above the feather, as on a screen that is held upright, and not beside it. */
const above = (f: ShowFrame): boolean => f.w < f.h * 1.2;

/** The part of the picture that is seen: its foot always; the taller the screen, the more dark there is above it. */
export function featherFrom(w: number, h: number): FeatherSeen['from'] {
  const shape = w / h;
  const across =
    shape >= WIDE / HIGH
      ? (SEEN * HIGH * shape) / WIDE
      : shape < 1
        ? mix(1010, 1700, unit((shape - 0.5625) / 0.4375))
        : mix(1700, SEEN, unit((shape - 1) / 0.6));
  const high = across / shape;
  // Upright, its foot is lower, and the time has more room.
  return [ASIDE, HIGH - mix(UNDER[0], UNDER[1], unit((shape - 1) / 0.5)) - high, across, high];
}

/** A place of the picture, on the screen. */
function placed(f: ShowFrame, x: number, y: number, w: number, h: number): Box {
  const [left, top, across] = featherFrom(f.w, f.h);
  const by = f.w / across;
  return { x: (x - left) * by, y: (y - top) * by, w: w * by, h: h * by };
}

/** Where the dark is that the time stands in: beside the feather, or above it. */
function dark(f: ShowFrame): Box {
  if (above(f)) {
    const top = labelled(f) ? 0.27 : 0.07;
    const foot = placed(f, 0, 0, 0, 0).y;
    return { x: f.w * 0.07, y: f.h * top, w: f.w * 0.86, h: Math.max(f.h * 0.09, foot - f.h * top) };
  }
  const { x } = placed(f, 1070, 0, 0, 0);
  const free = f.w * 0.97 - x;
  const w = Math.min(free, f.h * 0.86);
  // On a very wide screen it stands nearer to the middle.
  return { x: x + (free - w) * 0.36, y: f.h * 0.3, w, h: f.h * 0.44 };
}

export const feather: DrawShow = (ctx, f) => {
  const from = featherFrom(f.w, f.h);
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...featherView(f), from })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest it stands in the light from above.
    const [part, tall] = [(HELD / WIDE) * ART.ground.width, ART.ground.height];
    const left = placed(f, 0, 0, HELD, HIGH);
    ctx.drawImage(ART.ground, 0, 0, part, 1, left.x, 0, left.w, Math.max(0, left.y) + 1);
    ctx.drawImage(
      ART.ground,
      part,
      0,
      ART.ground.width - part,
      tall,
      left.x + left.w - 1,
      0,
      Math.max(1, f.w - left.x - left.w + 1),
      f.h,
    );
    ctx.drawImage(ART.c, left.x, left.y, left.w, left.h);
  }
  // Words above it cross the tips of its barbs only on a screen about as wide as the picture.
  quietLabel(ctx, f, 0.6 * unit((f.w / f.h - 1.55) / 0.15) * unit((2.25 - f.w / f.h) / 0.3));
  if (f.message) drawQuiet(ctx, f, hush, 0.92 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, featherTime(f), featherNumber(f), { hush, quiet: 0, from: 1.1, to: 0.75 });
};

/** The time stands in the dark beside the feather. */
export function featherTime(f: ShowFrame): Box {
  const { x, y, w, h } = dark(f);
  return { x, y: y + h * 0.1, w, h: h * 0.8 };
}

/** Each of the last numbers stands there too, large. */
export const featherNumber = (f: ShowFrame): Box => dark(f);
