import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { chance, labelled, mix, quietLabel, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import dusk from '../rendered-pictures/valley/dusk.webp';
import lamps from '../rendered-pictures/valley/lamps.webp';
import lantern from '../rendered-pictures/valley/lantern.webp';
import map from '../rendered-pictures/valley/map.webp';
import night from '../rendered-pictures/valley/night.webp';
import shares from '../rendered-pictures/valley/shares.webp';
import { Valley, type ValleySeen } from './valley-gl';
import { LAMPS, LANTERN, ROUND } from './valley-shaders';

/*
 * Snow on a quiet valley (alpha.32; the owner's list of 25 Dec): from a hill between firs we look down on ten small houses
 * in the dusk, while thick snow falls. They light their lamps one after another over the whole time, and the night comes.
 * With each of the last ten numbers one of them shines out, the farthest first; at zero the lantern on our own fence is lit.
 */
const chip = oneChip('valley', () => new Valley());
const ART = art('valley', { dusk, night, lamps, lantern, shares, map }, chip, ['night', 'lamps', 'lantern']);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;
/** The houses as valley.py has them, from the farthest to the nearest, and where each stands in the picture. */
const ORDER = [9, 6, 8, 5, 7, 4, 3, 2, 1, 0] as const;
export const HOMES: readonly (readonly [x: number, y: number])[] = [
  [1235, 860],
  [1400, 830],
  [1115, 780],
  [1282, 775],
  [1480, 780],
  [1360, 740],
  [1158, 722],
  [632, 765],
  [605, 730],
  [1487, 728],
];
/** All of them are lit, but low, by this long before zero, ms; so much light they give until their number comes. */
const LIT = 11_000;
const LOW = 0.42;
/** A count up lights another one this often, and has its night after so long, ms. */
const EVERY = 30_000;

/** What lies behind words that come. */
const hush = '#050a16';

/** When the `n`th house (0 to 9) lights its lamps, in milliseconds before zero, in a countdown of `total`. */
export const litAt = (n: number, total: number): number =>
  LIT + (Math.max(0, total - LIT) * (ORDER.length - n - 0.5)) / ORDER.length;

/** What of the valley changes with the time. */
export function valleyView(f: ShowFrame): Omit<ValleySeen, 'from' | 'time'> {
  const past = resting(f.past ?? 0);
  const total = f.left !== null && f.share > 0 ? f.left / f.share : 0;
  const left = f.past === null ? f.left : -past;
  // After zero the snow comes down more slowly.
  const slow = 0.45 * past + 0.55 * 900 * (1 - Math.exp(-past / 900));
  const seconds = (f.t - (f.past ?? 0) + slow) / 1000;
  const age = ((seconds % ROUND) + ROUND) % ROUND;
  const homes = HOMES.map(() => 0);
  let call: [number, number, number] = [0, 0, 0];
  ORDER.forEach((home, n) => {
    const since =
      left !== null ? litAt(n, total) - left : f.counted === null ? Infinity : f.counted - n * EVERY;
    // In the last ten seconds, from the start of its number on.
    const own = left === null ? -1 : (10 - n) * 1000 - left;
    const rise = left === null ? 0 : smooth(unit(own / 420));
    const swell = rise * (1 - smooth(unit((own - 420) / 560)));
    const trembles =
      1 + 0.035 * Math.sin((age / ROUND) * 2 * Math.PI * (37 + 11 * home) + 9 * chance(home, 3));
    homes[home] =
      (LOW * smooth(unit(since / 1600)) + (left === null ? 0.3 : (1 - LOW) * rise) + 0.35 * swell) *
      (since <= 0 && own <= 0 ? 0 : trembles);
    const place = HOMES[home];
    if (swell > 0 && swell > call[2] && place) call = [place[0], place[1], swell];
  });
  const over = f.past === null ? (left === null ? 1 : 0) : smooth(unit(past / 1300));
  return {
    age,
    night:
      left !== null
        ? smooth(unit(1 - left / Math.max(1, total)))
        : f.counted === null
          ? 1
          : smooth(unit(f.counted / (EVERY * ORDER.length))),
    homes,
    lantern: over * (1 + 0.04 * Math.sin((age / ROUND) * 2 * Math.PI * 83)),
    call,
    soft: 1 + 0.35 * (left === null ? 0 : over),
  };
}

/** The part of the picture that is seen: all of it on a 16:9 screen; on a wide one its sky and foot are cut, on a narrow one its sides. */
export function valleyFrom(w: number, h: number): ValleySeen['from'] {
  const [across, up] = [Math.min(1, w / (h * SHAPE)), Math.min(1, (h * SHAPE) / w)];
  return [mix(0.6, 0.5, unit((across - 0.31) / 0.44)) - across / 2, (1 - up) * 0.34, across, up];
}

/** The time stands in the sky between the mountains; under a label it is lower. */
const placed = (f: ShowFrame, middle: number, wide: number, high: number): Box => {
  const w = Math.min(wide * f.h, f.w * 0.86);
  return { x: (f.w - w) / 2, y: (middle + (labelled(f) ? 0.1 : 0) - high / 2) * f.h, w, h: high * f.h };
};
export const valleyTime = (f: ShowFrame): Box => placed(f, 0.28, 0.76, 0.232);
/** Each of the last numbers stands there too, large. */
export const valleyNumber = (f: ShowFrame): Box => placed(f, 0.29, 0.7, 0.31);

export const valley: DrawShow = (ctx, f) => {
  const from = valleyFrom(f.w, f.h);
  const [x, foot, w, h] = from;
  const at = valleyTime(f);
  // The dark about it reaches up to the label, where there is one.
  const up = labelled(f) ? 0.07 : 0;
  const middle = (at.y + at.h / 2) / f.h - up;
  const time = [x + w / 2, foot + (1 - middle) * h, Math.min(0.3, 0.62 * w), 0.2 + up * h] as const;
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...valleyView(f), from, time })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest: the night, every lamp lit.
    const [sx, sy] = [f.w / (w * WIDE), f.h / (h * HIGH)];
    const [dx, dy] = [-x * WIDE * sx, -(1 - foot - h) * HIGH * sy];
    ctx.save();
    ctx.setTransform(sx, 0, 0, sy, dx, dy);
    ctx.drawImage(ART.night, 0, 0, WIDE, HIGH);
    ctx.globalCompositeOperation = 'lighten';
    ctx.drawImage(ART.lamps, ...LAMPS);
    ctx.drawImage(ART.lantern, ...LANTERN);
    ctx.restore();
    drawQuiet(ctx, f, hush, 0.35);
  }
  quietLabel(ctx, f, 0.3);
  if (f.message) drawQuiet(ctx, f, hush, 0.8 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, at, valleyNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
