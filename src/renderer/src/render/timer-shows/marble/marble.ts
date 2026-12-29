import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { chance, mix, quietLabel, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import fresh from '../rendered-pictures/marble/fresh.webp';
import map from '../rendered-pictures/marble/map.webp';
import site from '../rendered-pictures/marble/site.webp';
import whole from '../rendered-pictures/marble/whole.webp';
import { type Coming, Marble, type MarbleSeen } from './marble-gl';
import { MOST, ROUND } from './marble-shaders';
import { STONES } from './stones';

/*
 * Marble gateway (alpha.32; the owner's list of 25 Dec: "Marble carving growing stone by stone"): before a morning's sky a
 * carved gateway is built round the time, stone by stone, each carved as it comes; how much of it stands is how much time is
 * gone. With each of the last ten numbers comes a stone of the arch; at zero its keystone closes it, and then the sun comes.
 */
const chip = oneChip('marble', () => new Marble());
const ART = art('marble', { whole, fresh, site, map }, chip, ['whole']);

/** The picture, in the points everything here is told in, and its width for its height. */
const [WIDE, HIGH] = [2560, 1440];
const SHAPE = WIDE / HIGH;
/** The arch's last ten stones come one with each of the last ten numbers, and the keystone after zero. */
const ALL = STONES.length;
const ARCH = 10;
const WALLS = ALL - ARCH - 1;
/** All but those stand by this long before zero, ms, and from one of them to the next it is at least so long. */
const BUILT = 10_900;
const SOONEST = 320;
/** How long a stone is on its way, and is carved, ms; those of the last ten seconds sooner. */
const [FLY, CARVE] = [2300, 1300];
const [LAST_FLY, LAST_CARVE] = [1500, 560];
/** A count up has another stone this often, ms. */
const EVERY = 3000;
/** When the keystone comes down after zero, ms. */
const KEYSTONE = 850;

/** What lies behind words that come. */
const hush = '#0b0714';

/** When stone `n` comes down, in milliseconds before zero, in a countdown of `total`. */
export function comesAt(n: number, total: number): number {
  if (n === ALL) return -KEYSTONE;
  if (n > WALLS) return (ALL - 1 - n) * 1000 + 400;
  return BUILT + (WALLS - n) * Math.max(SOONEST, (total - BUILT - 1200) / WALLS);
}

/** A stone on its way, or being carved, `to` milliseconds before it comes down; null for one that stands or is not seen yet. */
function coming(n: number, to: number): Coming | null {
  const last = n > WALLS;
  const [fly, carve] = last ? [LAST_FLY, LAST_CARVE] : [FLY, CARVE];
  const box = STONES[n - 1];
  if (!box || to >= fly || to <= -Math.max(carve, 1600)) return null;
  const p = unit(1 - to / fly);
  const left = 1 - p;
  // From above, and from its own side of the gateway; close to its place it only goes in.
  const aside = Math.sign(box[0] - WIDE / 2) * mix(30, 190, chance(n, 5));
  const above = Math.min(620, box[1] + box[3] + 140);
  return {
    n,
    box,
    way: [aside * left ** 2, -above * left ** 2.2, to > 0 ? 1.15 * smooth(left) : 0, smooth(unit(p / 0.22))],
    carved: smooth(unit(-to / carve)),
    age: Math.max(0, -to / 1000),
  };
}

/** What is seen at a moment. */
export function marbleView(f: ShowFrame): Omit<MarbleSeen, 'from' | 'time'> {
  const past = resting(f.past ?? 0);
  const total = f.left !== null && f.share > 0 ? f.left / f.share : 0;
  const left = f.past === null ? f.left : -past;
  // A count up builds as it goes; a clock, which has no end, stands under a finished one.
  const togo = (n: number): number =>
    left !== null ? left - comesAt(n, total) : f.counted === null ? -Infinity : n * EVERY - f.counted;
  const stones = STONES.map((_, i) => togo(i + 1));
  const count = stones.filter((to) => to <= 0).length;
  const flare = f.past === null ? 0 : smooth(unit((past - KEYSTONE) / 260));
  const grown = count / ALL;
  const petals =
    f.left === null || f.past === null ? 0.035 : mix(0.035, 0.42, smooth(unit((past - KEYSTONE) / 700)));
  const seconds = (f.t - (f.past ?? 0) + past) / 1000;
  return {
    age: ((seconds % ROUND) + ROUND) % ROUND,
    count,
    grown: smooth(grown),
    flare: flare * mix(1, 0.62, smooth(unit((past - KEYSTONE - 600) / 900))),
    ring: Math.max(0, past - KEYSTONE) * 1.9,
    petals,
    dawn: mix(0.2, 0.8, grown) + 0.2 * flare,
    coming: stones.flatMap((to, i) => coming(i + 1, to) ?? []).slice(-MOST),
  };
}

/**
 * The part of the picture that is seen: all of it on a 16:9 screen; a wide one's top and foot are cut; on a narrow one the
 * sides are, but never the pillars: there the sky goes on above it.
 */
export function marbleFrom(w: number, h: number): MarbleSeen['from'] {
  const across = Math.min(1, Math.max(0.62, w / (h * SHAPE)));
  const up = (across * SHAPE * h) / w;
  return [0.4965 * (1 - across), Math.max(0, 1 - up) * 0.34, across, up];
}

/** A place of the picture, on the screen. */
const placed = (f: ShowFrame, [x, y, w, h]: readonly [number, number, number, number]): Box => {
  const [left, foot, across, up] = marbleFrom(f.w, f.h);
  const [sx, sy] = [f.w / (across * WIDE), f.h / (up * HIGH)];
  return { x: (x - left * WIDE) * sx, y: f.h - (HIGH - y - foot * HIGH) * sy, w: w * sx, h: h * sy };
};

export const marble: DrawShow = (ctx, f) => {
  const from = marbleFrom(f.w, f.h);
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...marbleView(f), from, time: [1275, 860, 430, 250] }))
    layOn(ctx, own.canvas, f.w, f.h);
  else {
    // At rest it stands finished, and above it the sky.
    ctx.fillStyle = '#001c41';
    ctx.fillRect(0, 0, f.w, f.h);
    const at = placed(f, [0, 0, WIDE, HIGH]);
    ctx.drawImage(ART.whole, at.x, at.y, at.w, at.h);
  }
  // Words above it are read on white marble.
  quietLabel(ctx, f, 0.85);
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, marbleTime(f), marbleNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};

/** The time stands in the opening, under the arch. */
export const marbleTime = (f: ShowFrame): Box => placed(f, [865, 690, 820, 330]);

/** Each of the last numbers stands there too, large. */
export const marbleNumber = (f: ShowFrame): Box => placed(f, [955, 625, 640, 440]);
