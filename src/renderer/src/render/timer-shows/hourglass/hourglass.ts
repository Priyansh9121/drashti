import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { mix, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import { layOn, oneChip } from '../one-chip';
import post from '../rendered-pictures/hourglass/post.webp';
import room from '../rendered-pictures/hourglass/room.webp';
import run from '../rendered-pictures/hourglass/run.webp';
import sand from '../rendered-pictures/hourglass/sand.webp';
import { type Heap, Hourglass, type HourglassSeen } from './hourglass-gl';
import { PART, ROUND } from './hourglass-shaders';

/*
 * Golden hourglass (alpha.32; the owner's list of 25 Dec: "Golden sand in an hourglass"): glass, brass and walnut against an
 * evening sky, where the time stands. The sand runs down with the time that is left, so that how much is above is how much
 * there is. In the last ten seconds a light goes down it with every number; at zero the last grain falls, slowly, and the low
 * sun comes through once more.
 */
const chip = oneChip('hourglass', () => new Hourglass());
const ART = art('hourglass', { room, sand, run, post }, chip);

const LAST = 10_000;
/** The picture's width for its height, as the render has it. */
const WIDE = 16 / 9;
/** Where the neck is in the picture: the sand above has gone down to there at zero. */
const NECK = 719.3;

/** What lies behind words that come. */
const hush = '#120703';

/** The lower heap at thirteen shares of the time gone, as the render has it (levels.json beside its film). */
const HEAPS: readonly Heap[] = [
  [1002.6, 1104, 170.5, 26.8],
  [976.7, 1088.6, 188.1, 28.6],
  [955.8, 1075.5, 201.1, 29.7],
  [938.3, 1063.7, 210.7, 30.3],
  [923.2, 1052.9, 217.7, 30.5],
  [909.8, 1042.5, 222.8, 30.5],
  [897.7, 1032.6, 226.5, 30.3],
  [886.5, 1022.9, 229, 29.8],
  [876, 1013.3, 230.6, 29.3],
  [866.2, 1003.9, 231.2, 28.6],
  [856.8, 994.4, 231, 27.9],
  [847.8, 984.8, 230.2, 27],
  [839.1, 975.2, 228.7, 26.2],
];
/** The rim above, by the third root of the share that is left: its middle, half its width, its depth. */
const TOPS: readonly (readonly [number, number, number])[] = [
  [719.3, 11.7, 0.3],
  [687.4, 24.5, 0.5],
  [652.9, 63.2, 0.4],
  [625.8, 100.4, -0.2],
  [599.8, 134.4, -1.5],
  [573.1, 164.7, -3.4],
  [544.6, 190.4, -5.7],
  [513.5, 210.9, -8.4],
  [478.2, 226, -11.7],
  [437.2, 232.6, -15.2],
  [385.3, 220.1, -18.3],
];

/** The row of a table at `at`, 0 to 1 along it, between its two neighbours. */
function along<T extends readonly number[]>(rows: readonly T[], at: number): T {
  const place = unit(at) * (rows.length - 1);
  const before = Math.min(Math.floor(place), rows.length - 2);
  const one = rows[before] ?? [];
  const next = rows[before + 1] ?? one;
  return one.map((value, i) => mix(value, next[i] ?? value, place - before)) as unknown as T;
}

/** What is seen at a moment, and how near we are (1: the whole picture). */
export function hourglassView(f: ShowFrame): Omit<HourglassSeen, 'from' | 'time'> & { near: number } {
  const past = resting(f.past ?? 0);
  const after = f.past !== null;
  // A clock has no end: half of its sand is above, and goes on running.
  const share = after ? 0 : f.left === null ? 0.5 : unit(f.share);
  const place = (1 - share) * 6;
  const level = Math.min(Math.floor(place), 5);
  const near = f.left === null ? 0 : smooth(unit((LAST + 700 - f.left) / 9000));
  // Paused, the sand stands in the air: it runs with the time, not with the clock on the wall.
  const seconds = (after ? past : f.left === null ? (f.counted ?? f.t) : -f.left) / 1000;
  const round = (at: number) => ((at % ROUND) + ROUND) % ROUND;
  const second = f.left === null || after || f.left > LAST ? null : 1 - (f.left % 1000) / 1000;
  const falls = unit((past - 520) / 760);
  return {
    near: mix(1, 1.05, near * (after ? 1 - smooth(unit(past / 2400)) : 1)),
    age: round(f.t / 1000),
    run: round(seconds),
    light: second === null ? -900 : mix(150, 1400, smooth(unit(second / 0.9))),
    out: after ? past / 1000 : -1,
    last: falls > 0 && falls < 1 ? mix(716, 846, falls * falls) : 0,
    flare: after ? smooth(unit((past - 1240) / 420)) * (1 - 0.62 * smooth(unit((past - 1660) / 840))) : 0,
    heaps: [along(HEAPS, 1 - share), along(HEAPS, level / 6), along(HEAPS, (level + 1) / 6)],
    top: share > 0 ? along(TOPS, Math.cbrt(share)) : [NECK, 0, 0],
    level,
    part: place - level,
  };
}

/** The part of the picture that is seen: all of it on a 16:9 screen; on any other, the glass and the sky beside it. */
export function hourglassFrom(w: number, h: number, near: number): HourglassSeen['from'] {
  const high = Math.max(h, w / WIDE) * near;
  const [across, up] = [w / (high * WIDE), h / high];
  const within = (at: number, size: number) => Math.min(Math.max(at, 0), 1 - size);
  return [
    within(Math.min(0.66 * (1 - across), 0.585 - 0.515 * across), across),
    within((1 - up) * 0.45, up),
    across,
    up,
  ];
}

export const hourglass: DrawShow = (ctx, f) => {
  const { near, ...view } = hourglassView(f);
  const from = hourglassFrom(f.w, f.h, near);
  const { x: before, w: wide } = hourglassTime(f);
  const time = (from[0] + ((before + wide / 2) / f.w) * from[2]) * 2560;
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...view, from, time })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same moment, at rest: the glass, and in it the sand of the nearest level that was rendered.
    const [x, y, w, h] = from;
    const [sx, sy] = [f.w / (w * 2560), f.h / (h * 1440)];
    const place = (left: number, top: number, wide: number, high: number) =>
      [(left - x * 2560) * sx, (top - (1 - y - h) * 1440) * sy, wide * sx, high * sy] as const;
    ctx.drawImage(ART.room, ...place(0, 0, 2560, 1440));
    const nearest = Math.round(view.level + view.part);
    const lower = [(nearest % 4) * PART.w, Math.floor(nearest / 4) * PART.h] as const;
    ctx.drawImage(ART.sand, ...lower, PART.w, PART.h, ...place(PART.left, PART.below, PART.w, PART.h));
    const cut = Math.max(0, view.top[0] + view.top[2] - PART.above);
    const rest = PART.h - cut;
    if (view.top[1] > 0)
      ctx.drawImage(
        ART.sand,
        3 * PART.w,
        PART.h + cut,
        PART.w,
        rest,
        ...place(PART.left, PART.above + cut, PART.w, rest),
      );
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, hourglassTime(f), hourglassNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};

/** The time stands in the evening sky, beside the glass; under a label's lowest line, where one stands. */
export const hourglassTime = (f: ShowFrame): Box => ({
  x: f.w * 0.045,
  y: f.h * 0.27,
  w: f.w * 0.46,
  h: f.h * 0.25,
});

/** Each of the last numbers stands there too, large. */
export const hourglassNumber = (f: ShowFrame): Box => ({
  x: f.w * 0.045,
  y: f.h * 0.15,
  w: f.w * 0.42,
  h: f.h * 0.44,
});
