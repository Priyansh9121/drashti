import type { Box, ShowFrame } from '../frame';
import { labelled, lastSecond, resting, smooth, underLabel, unit } from '../kit';

/*
 * The way of the flight to sunrise: what hour it is, where the eye is, and what of the land is before it, at each moment.
 * Lengths are 100 m. All the land is told from where we are at zero, so that the morning is the same for every timer.
 */

/** What there is of the flight at a moment. */
export interface Way {
  /** How far along the valley we are, 0 at zero; how high over its floor; how high over the sea of cloud. */
  along: number;
  up: number;
  over: number;
  /** The horizon, as a share of the height from the top; how far it leans. */
  horizon: number;
  lean: number;
  /** Whether the land is under us; how thick the cloud is that hides the change, and how far down in it we are. */
  land: boolean;
  grey: number;
  deep: number;
  /** How far the day has come, how strong the dawn is, how much of the sun is up, how strong the moon is. */
  day: number;
  glow: number;
  sun: number;
  moon: number;
  /** How low the sun's light has come on the hills; how near to us on the river as gold, and on the floor. */
  line: number;
  gold: number;
  flood: number;
  /** The lamps: how strong, and from how far on they are out. */
  lamps: number;
  out: number;
  /** How far the cranes have come to us, and gone to the sun; how far the deodars have come up under us. */
  cranes: number;
  gone: number;
  firs: number;
}

/** How fast it goes, lengths in a second. */
const PACE = 0.42;
/** A clock and a count up have no end: they fly on along the river before dawn. */
const ENDLESS = 0.76;
/** The share of the time that is gone as we are deepest in the cloud. */
export const INSIDE = 0.325;

const step = (v: number, a: number, b: number): number => smooth(unit((v - a) / (b - a)));
/** Between two distances, each part of the way as many times nearer as the last. */
const nearer = (a: number, b: number, p: number): number => a * (b / a) ** p;

export function wayAt(f: ShowFrame): Way {
  const past = f.past === null ? 0 : resting(f.past);
  const s = f.past !== null ? 1 : f.left === null ? ENDLESS : unit(1 - f.share);
  const last = lastSecond(f);
  const age = Number.isFinite(f.since) ? f.since : 1000;
  // One step with each of the last ten numbers.
  const burn = f.past !== null ? 1 : last === null ? 0 : (10 - last + smooth(unit(age / 520))) / 10;
  const dawn = step(s, 0.74, 1);
  const rise = f.past === null ? 0 : step(past, 0, 2400);
  const flood = f.past === null ? 0 : step(past, 150, 2500);
  const gone = f.past === null ? 0 : step(past, 200, 2500);
  return {
    along: (PACE * (f.left === null ? f.t : f.past === null ? -f.left : past)) / 1000,
    up: 15 - 3 * step(s, INSIDE, 0.62) - 4 * step(s, 0.55, 0.97),
    over: 4.6 - 1.7 * step(s, 0, 0.27) - 5.2 * step(s, 0.2, 0.35),
    // On a tall screen one would look too steeply down on the clouds.
    horizon:
      0.58 +
      0.12 * unit((f.h / f.w - 1) / 0.7) * (1 - step(s, 0.1, 0.4)) -
      0.08 * step(s, 0.1, 0.4) +
      0.02 * step(s, 0.6, 1) +
      (labelled(f) ? 0.06 : 0),
    lean: 0.007 * Math.sin(f.t / 8300) + 0.004 * Math.sin(f.t / 5100),
    land: s > INSIDE,
    grey: unit((s - 0.2) / 0.115) * (1 - unit((s - 0.335) / 0.115)),
    deep: 7 * s,
    day: 0.05 * step(s, 0.5, 0.8) + 0.4 * dawn + 0.55 * burn,
    glow: 0.52 * dawn + 0.48 * burn + 0.1 * rise,
    sun: rise,
    moon: 1 - step(s, 0.76, 0.95),
    line: 17 - 14.6 * burn - 6 * flood,
    gold: nearer(nearer(3000, 400, dawn), 26, burn) * (1 - 0.7 * flood),
    flood: nearer(1500, 5, flood),
    lamps: step(s, INSIDE, 0.4),
    out: f.past === null ? nearer(900, 130, unit((burn - 0.7) / 0.3)) : nearer(130, 3, step(past, 0, 2000)),
    cranes: step(s, 0.44, 0.56),
    gone,
    firs: step(s, 0.84, 0.985),
  };
}

/** How many of the screen's points one length is, one length away. */
export const nearOf = (w: number, h: number): number =>
  w > h ? Math.max((4 / 3) * h, 0.45 * w) : Math.max(0.5 * h, 0.75 * w);

/** Where the time stands: in the calm sky over the horizon. */
export function flightTime(f: ShowFrame, ctx: CanvasRenderingContext2D): Box {
  const w = Math.min(0.8 * f.w, 0.92 * f.h);
  const own = 0.37 * Math.min(f.h, 1.05 * f.w) * Math.min(1, f.numbers.h / (0.46 * f.h));
  const { y, h } = underLabel(ctx, f, { y: f.h * (labelled(f) ? 0.41 : 0.225), h: own }, 0.02);
  return { x: (f.w - w) / 2, w, y: y - h / 2, h };
}
/** Each of the last numbers stands there alone, larger. */
export function flightNumber(f: ShowFrame): Box {
  const h = 0.4 * Math.min(f.h, 1.25 * f.w);
  return { x: f.w * 0.3, w: f.w * 0.4, y: f.h * (labelled(f) ? 0.42 : 0.24) - h / 2, h };
}
