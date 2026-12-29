import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import hangs from '../rendered-pictures/rain/drop.webp';
import map from '../rendered-pictures/rain/map.webp';
import grey from '../rendered-pictures/rain/rain.webp';
import sun from '../rendered-pictures/rain/sun.webp';
import { layOn, oneChip } from '../one-chip';
import { Rain, type RainSeen } from './rain-gl';
import { RUNS, STRIKES, TIP } from './rain-places';
import { BEADS, ROUND, ROUNDS, struck } from './rain-shaders';

/*
 * Rain on leaves (alpha.32; the owner's list of 25 Dec): large leaves close by, in the rain. Drops strike them and they
 * tremble, water runs down their veins to the point, and from there it falls; in the last ten seconds one drop falls with
 * each number. At zero the rain is over, and the sun shines through the leaves.
 */
const chip = oneChip('rain', () => new Rain());
const ART = art('rain', { grey, sun, map, hangs }, chip);

const LAST = 10_000;
/** The picture's width for its height, as the render has it. */
const WIDE = 16 / 9;

/** What lies behind words that come. */
const hush = '#020a03';

/** How long after one drop has fallen from the point the next one does, in seconds, until the last ten: then with each number. */
const EVERY = 3;
/** Seconds since a drop fell from the point, and how long it is from one to the next. */
function fallen(f: ShowFrame): readonly [since: number, every: number] {
  if (f.past !== null || f.left === null) return [((f.past ?? f.t) / 1000) % EVERY, EVERY];
  const left = f.left / 1000;
  const every = left > LAST / 1000 + 2 ? EVERY : 1;
  return [Math.ceil(left / every) * every - left, every];
}

/** A leaf that was struck gives way, softly for its size, and springs back, less each time. */
const springs = (since: number): number =>
  Math.exp(-4.2 * since) * Math.sin(since * 15) * smooth(unit(since / 0.14));

/** Where water that runs is, a part of its way from 0 to 1: held up now and then, as a drop is. */
function along(run: readonly (readonly [number, number])[], part: number): readonly [number, number] {
  const at = Math.min(part, 0.9999) * (run.length - 1);
  const i = Math.floor(at);
  const [a, b] = [run[i] ?? TIP, run[i + 1] ?? TIP];
  return [mix(a[0], b[0], at - i), mix(a[1], b[1], at - i)];
}

/** What is seen at a moment, and how near we are (1: the whole picture). */
export function rainView(f: ShowFrame): Omit<RainSeen, 'from'> & { near: number } {
  const past = resting(f.past ?? 0);
  const after = f.past === null ? 0 : 1;
  const age = (f.t / 1000) % ROUND;
  const near = f.left === null ? 0 : smooth(unit((LAST + 700 - f.left) / 9000));
  const rains = 1 - after * smooth(unit(past / 900));
  const give: [number, number] = [
    0.0022 * Math.sin((age * Math.PI) / 3),
    0.0015 * Math.sin((age * Math.PI) / 4),
  ];
  const rounds: RainSeen['rounds'][number][] = [];
  for (const [i, [x, y, ax, ay, bx, by, leaf]] of STRIKES.entries()) {
    const [times, begins] = struck(i);
    const every = ROUND / times;
    const since = ((age / every + begins) % 1) * every;
    give[leaf === 0 ? 0 : 1] += springs(since) * 0.0052 * rains;
    if (leaf === 0 && since < 0.42 && rounds.length < ROUNDS)
      rounds.push({
        at: [x, y, 0.02 + since * 0.62, (1 - since / 0.42) ** 1.5 * unit(since / 0.03) * rains],
        lies: [ax, ay, bx, by],
      });
  }
  const beads = Array.from({ length: BEADS }, (_, i): RainSeen['beads'][number] => {
    const run = RUNS[i % RUNS.length] ?? [];
    // Each comes three times in a round, or four.
    const part = ((age * (3 + (i % 2))) / ROUND + i * 0.377) % 1;
    const goes = unit((part - 0.12) / 0.86);
    const [x, y] = along(run, unit(goes + 0.035 * Math.sin(goes * 6 * Math.PI) * (1 - goes)));
    return [x, y, mix(0.0085, 0.0135, unit(part * 3)), unit(part / 0.08) * unit((1 - part) / 0.03)];
  });
  const [since, every] = fallen(f);
  // It falls in a moment, and then the next one gathers.
  const falls = since < 0.36;
  const grown = falls ? 1 : smooth(unit((since - 0.4) / (every - 0.5)));
  const top = TIP[1] - give[0];
  const drop: RainSeen['drop'] = falls
    ? [
        TIP[0],
        top - 0.1 * since - 2.5 * since ** 2,
        mix(1, 0.92, unit(since / 0.12)),
        mix(1, 0.84, unit(since / 0.12)),
      ]
    : [TIP[0], top, since < 0.4 ? 0 : mix(0.3, 1, grown), mix(0.62, 1, grown)];
  return {
    near: mix(1, 1.07, near * (1 - after * smooth(unit(past / 2600)))),
    age,
    rains,
    sun: after * smooth(unit((past - 300) / 2300)),
    give,
    beads,
    rounds,
    drop,
  };
}

/** The part of the picture that is seen: all of it on a 16:9 screen; on any other, the point of the leaf and the dark beside it. */
export function rainFrom(w: number, h: number, near: number): RainSeen['from'] {
  const high = Math.max(h, w / WIDE) * near;
  const [across, up] = [w / (high * WIDE), h / high];
  const within = (at: number, size: number) => Math.min(Math.max(at, 0), 1 - size);
  return [within((1 - across) * 0.36, across), within((1 - up) * 0.3, up), across, up];
}

export const rain: DrawShow = (ctx, f) => {
  const view = rainView(f);
  const from = rainFrom(f.w, f.h, view.near);
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...view, from })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same moment, at rest.
    const [x, y, w, h] = from;
    for (const [picture, much] of [
      [ART.grey, 1],
      [ART.sun, view.sun],
    ] as const) {
      if (much === 0) continue;
      ctx.globalAlpha = much;
      const [pw, ph] = [picture.width, picture.height];
      ctx.drawImage(picture, x * pw, (1 - y - h) * ph, w * pw, h * ph, 0, 0, f.w, f.h);
    }
    ctx.globalAlpha = 1;
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, rainTime(f), rainNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};

/** The time stands in the dark of the forest, beside the leaf. */
export const rainTime = (f: ShowFrame): Box => ({
  x: f.w * 0.035,
  y: f.h * 0.36,
  w: f.w * 0.38,
  h: f.h * (labelled(f) ? 0.19 : 0.22),
});

/** Each of the last numbers stands there too, large. */
export const rainNumber = (f: ShowFrame): Box => ({
  x: f.w * 0.035,
  y: f.h * 0.3,
  w: f.w * 0.36,
  h: f.h * 0.42,
});
