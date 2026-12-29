import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { clear, LABEL_FOOT, labelled, mix, quietLabel, resting, settle, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import dusk from '../rendered-pictures/diyas/dusk.webp';
import lit from '../rendered-pictures/diyas/lit.webp';
import map from '../rendered-pictures/diyas/map.webp';
import rest from '../rendered-pictures/diyas/rest.webp';
import { Kund, type KundSeen } from './diyas-gl';
import { ROUND } from './diyas-shaders';

/*
 * The thousand diyas (alpha.31; its picture new in alpha.32): terraces of old stone go round still water at dusk, a clay
 * lamp on every hand's breadth of them. While the time falls they are lit, one flame from the next, from the water to the
 * last step, and the night comes down as their light takes over. In the last ten seconds, when all of them burn, a swell of
 * light goes up the steps with every number and gathers in it; at zero every flame rises at once and holds, and a spark of
 * each goes up and stays in the sky.
 */
const chip = oneChip('diyas', () => new Kund());
const ART = art('diyas', { dusk, lit, map, rest }, chip, ['rest']);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [1920, 1080];
const SHAPE = WIDE / HIGH;
/** The tops of the trees behind the last step: the time stands over them. */
const TREES = 372;
/** All of them burn by then: the last ten seconds are the swell's; and so long a flame takes to grow, ms. */
const LAST = 10_000;
const GROW = 700;
/** How many burn as the time begins; and where the lighting would take less than this, all do, ms. */
const BEGUN = 0.013;
const SOONEST = 2500;

/** What lies behind words that come. */
const hush = '#080714';
/** The top of the resting picture's sky. */
const NIGHT = '#0e2446';

/** What of the kund changes with the time. */
export function kundView(f: ShowFrame): Omit<KundSeen, 'from' | 'time'> {
  const past = resting(f.past ?? 0);
  const done = f.past !== null;
  const total = f.left !== null && f.share > 0 ? f.left / f.share : 0;
  const lighting = total - LAST - GROW;
  // One lights the next, evenly, so that half the time is half the lamps. A clock and a count up have all of them.
  const span = lighting / (1 - BEGUN);
  const on = f.left !== null && !done && lighting > SOONEST;
  const near = f.left === null ? 0 : 1 - unit(f.left / LAST);
  const last = f.left !== null && f.left <= LAST && !done;
  const since = last && f.since < 1000 ? f.since : 1000;
  const come = smooth(unit((since - 330) / 330)) * (1 - smooth(unit((since - 640) / 360)));
  const seconds = (f.t - (f.past ?? 0) + past) / 1000;
  const over = done ? smooth(unit(past / 500)) : 0;
  return {
    age: ((seconds % ROUND) + ROUND) % ROUND,
    burn: on ? Math.min(2, BEGUN + (total - (f.left ?? 0)) / span) : 2,
    span: on ? span : 1e6,
    rise: done ? smooth(settle(past / 1500)) : 0,
    past: f.left === null ? 0 : past,
    swell: [-0.42 + since / 520, last ? mix(0.4, 1, near) : 0, mix(0.34, 0.72, near), come * near],
    near: near * (1 - over),
    motes: smooth(unit(near * 4)) * (1 - over),
    dark: mix(0.42, 0.55, near) * (f.text === '' ? 1 - over : 1),
  };
}

/**
 * The part of the picture that is seen: all of it on a 16:9 screen; on a wide one the sky and the upper steps, on a narrow
 * one its middle. Its sky goes on above it, there and over a label.
 */
export function kundFrom(w: number, h: number, named = false): KundSeen['from'] {
  const across = Math.min(1, Math.max(0.8, w / (h * SHAPE)));
  const up = (across * SHAPE * h) / w;
  return [(1 - across) / 2, 0.86 * Math.max(0, 1 - up) + (named ? 0.13 * Math.min(1, up) : 0), across, up];
}

/** Between the screen's edge, or a label, and the trees: a digit is four fifths as tall as its place. */
const inSky = (f: ShowFrame, most: number, wide: number): Box => {
  const [, foot, , up] = kundFrom(f.w, f.h, labelled(f));
  const trees = f.h - ((1 - TREES / HIGH - foot) / up) * f.h;
  const top = f.h * (labelled(f) ? LABEL_FOOT : 0.055);
  const h = Math.min(most * (trees - top), wide * f.w);
  return { x: f.w * 0.07, y: (top + trees - h) / 2, w: f.w * 0.86, h };
};
/** The time stands in the sky over the kund. */
export const diyasTime = (f: ShowFrame): Box => inSky(f, 0.95, 0.38);
/** Each of the last numbers stands there too, larger. */
export const diyasNumber = (f: ShowFrame): Box => inSky(f, 1.16, 0.6);

export const diyas: DrawShow = (ctx, f) => {
  const from = kundFrom(f.w, f.h, labelled(f));
  const [left, foot, across, up] = from;
  const place = diyasNumber(f);
  const tall = (place.h / f.h) * up;
  const time = [
    0.5,
    foot + (1 - (place.y + place.h / 2) / f.h) * up,
    Math.min(0.62 * tall, 0.28 * across),
    0.62 * tall,
  ] as const;
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...kundView(f), from, time })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest all of them burn, and above it the night goes on with no seam.
    ctx.fillStyle = NIGHT;
    ctx.fillRect(0, 0, f.w, f.h);
    const [w, h] = [f.w / across, f.h / up];
    const top = f.h - (1 - foot) * h;
    ctx.drawImage(ART.rest, -left * w, top, w, h);
    if (top > 1) {
      const sky = ctx.createLinearGradient(0, top, 0, top + 0.15 * h);
      sky.addColorStop(0, NIGHT);
      sky.addColorStop(1, clear(NIGHT, 0));
      ctx.fillStyle = sky;
      ctx.fillRect(0, Math.floor(top), f.w, 0.15 * h);
    }
  }
  quietLabel(ctx, f, 0.3);
  if (f.message) drawQuiet(ctx, f, hush, 0.92 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, diyasTime(f), diyasNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};
