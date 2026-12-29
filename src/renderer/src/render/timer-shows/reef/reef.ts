import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { LABEL_FOOT, labelled, mix, quietLabel, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import fish from '../rendered-pictures/reef/fish.webp';
import light from '../rendered-pictures/reef/light.webp';
import map from '../rendered-pictures/reef/map.webp';
import shade from '../rendered-pictures/reef/shade.webp';
import water from '../rendered-pictures/reef/water.webp';
import { Reef, type ReefSeen } from './reef-gl';
import { type Ring, ROUND, shoalNow } from './shoal';

/*
 * Coral reef (alpha.32; the owner's list of 25 Dec): a reef under clear water that wakes as the time goes: the sun climbs,
 * a net of light runs over sand and corals, and more and more fish come. With each of the last ten numbers a shoal joins
 * the ring that swims round it; at zero the ring opens toward the light that comes down.
 */
const chip = oneChip('reef', () => new Reef());
const ART = art('reef', { shade, light, map, water, fish }, chip, ['shade', 'light']);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;
/** The middle of the numbers. */
const [X, Y] = [960, 500];

/** What lies behind words that come. */
const hush = '#021228';

/** What of the reef changes with the time, but for its fish. */
export function reefView(f: ShowFrame): Pick<ReefSeen, 'age' | 'sun' | 'light' | 'bubbles' | 'dark'> {
  const past = resting(f.past ?? 0);
  const seconds = (f.t - (f.past ?? 0) + past) / 1000;
  const over = f.past === null ? 0 : smooth(unit(past / 1700));
  // A clock and a count up have a bright day.
  const gone = f.left === null ? 0.8 : f.past === null ? 1 - f.share : 1;
  return {
    age: ((seconds % ROUND) + ROUND) % ROUND,
    sun: mix(0.42, 1, smooth(gone)) + 0.3 * over,
    light: over,
    bubbles: f.past === null ? 0 : smooth(unit(past / 1500)),
    dark: mix(0.46, 0.54, over),
  };
}

/** The part of the picture that is seen: all of it on a 16:9 screen, and the open water in the middle on any other. */
export function reefFrom(w: number, h: number): ReefSeen['from'] {
  const [across, up] = [Math.min(1, w / (h * SHAPE)), Math.min(1, (h * SHAPE) / w)];
  return [0.5 - across / 2, (1 - up) * 0.56, across, up];
}

/** How far down a label reaches, in points of the picture; 0 where none stands. */
const labelFoot = (f: ShowFrame): number => {
  const [, foot, , up] = reefFrom(f.w, f.h);
  return labelled(f) ? (1 - foot - up + LABEL_FOOT * 0.9 * up) * HIGH : 0;
};

/** The ring that the fish swim round the last numbers, as large as the screen has room for. */
export function reefRing(f: ShowFrame): Ring {
  const [, , across, up] = reefFrom(f.w, f.h);
  return {
    x: X,
    y: Y,
    across: Math.min(520, 960 * across * 0.8),
    up: Math.min(330, 540 * up * 0.8),
    tall: unit((0.72 - across) / 0.36),
    label: labelFoot(f),
    aside: 960 * across * 0.5,
  };
}

/** So wide a place in the picture's middle, on the screen; on a narrow one it is as wide as that allows. */
const placed = (f: ShowFrame, y: number, wide: number, high: number, most: number): Box => {
  const [, foot, , up] = reefFrom(f.w, f.h);
  const size = f.h / (up * HIGH);
  const w = Math.min(wide * size, f.w * most);
  return { x: (f.w - w) / 2, y: f.h - (HIGH - y - foot * HIGH) * size, w, h: high * size };
};
/** The time stands in the open blue. */
export const reefTime = (f: ShowFrame): Box => placed(f, 375, 780, 250, 0.86);
/** Each of the last numbers stands there too, large, in the ring. */
export const reefNumber = (f: ShowFrame): Box => placed(f, 335, 600, 330, 0.54);

export const reef: DrawShow = (ctx, f) => {
  const from = reefFrom(f.w, f.h);
  const own = chip.here();
  if (own) shoalNow(f, reefRing(f), own.fish);
  if (own?.draw(f.w, f.h, { ...reefView(f), from, label: labelFoot(f), time: [X, Y, 500, 235] }))
    layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest: the reef, half in the sun.
    const [x, foot, w, h] = from;
    for (const [picture, much] of [
      [ART.shade, 1],
      [ART.light, 0.42],
    ] as const) {
      ctx.globalAlpha = much;
      const [pw, ph] = [picture.width, picture.height];
      ctx.drawImage(picture, x * pw, (1 - foot - h) * ph, w * pw, h * ph, 0, 0, f.w, f.h);
    }
    ctx.globalAlpha = 1;
  }
  quietLabel(ctx, f, own ? 0.3 : 0.7);
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, reefTime(f), reefNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
