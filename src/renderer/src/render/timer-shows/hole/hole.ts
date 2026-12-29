import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import still from '../rendered-pictures/hole/still.webp';
import { layOn, oneChip } from '../one-chip';
import { Hole, type HoleSeen, ROUND } from './hole-gl';
import { HOLE_AT, TALL } from './hole-shaders';

/*
 * Black hole (alpha.32; the owner, 27 Dec: "exactly like that", of a Blender film): seen almost level with its disc of torn,
 * glowing gas, whose far side the light bends up over the dark and down under it. The time stands in the dark sky beside it.
 * In the last ten seconds we come near, and each number stands in the dark itself; at zero a wave of light runs out through
 * the gas, and we are far away again.
 */
const chip = oneChip('hole', () => new Hole());
const ART = art('hole', { still }, chip);

const LAST = 10_000;

/** What lies behind words that come. */
const hush = '#070302';

/** Where the hole stands, from the left and from below: whole, and near. */
const WHOLE = [0.713, 0.335] as const;
const CLOSE = [0.5, 0.36] as const;
const NEAREST = 1.62;

/** How the hole is seen: the moment, how near it is (1 as a whole), and where it stands, from the left and from below. */
interface HoleView extends Omit<HoleSeen, 'from'> {
  near: number;
  place: readonly [x: number, y: number];
}

/** What is seen at a moment: the whole, or near for the last ten numbers, and the whole again once zero is past. */
export function holeView(f: ShowFrame): HoleView {
  const past = resting(f.past ?? 0);
  const back = f.past === null ? 0 : smooth(unit(past / 1300));
  const near = f.left === null ? 0 : smooth(unit((LAST + 700 - f.left) / 1500)) * (1 - back);
  const wave = f.past === null ? 0 : unit(past / 1900);
  return {
    near: mix(1, NEAREST, near),
    place: [mix(WHOLE[0], CLOSE[0], near), mix(WHOLE[1], CLOSE[1], near)],
    age: (f.t / 1000) % ROUND,
    wave: [mix(2, 13, wave), Math.sin(Math.PI * wave) * 1.6],
  };
}

/** The part of the picture that is seen, in parts of it: a screen's height or a 16:9 screen's width of it, more when near. */
export function holeFrom(w: number, h: number, wide: number, { near, place }: HoleView): HoleSeen['from'] {
  const high = Math.max(h, (w * 9) / 16) * near * TALL;
  const [across, up] = [w / (high * wide), h / high];
  return [HOLE_AT[0] - place[0] * across, HOLE_AT[1] - place[1] * up, across, up];
}

export const hole: DrawShow = (ctx, f) => {
  const view = holeView(f);
  const { still } = ART;
  const from = holeFrom(f.w, f.h, still.width / still.height, view);
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...view, from })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same moment, at rest.
    const [x, y, w, h] = from;
    ctx.drawImage(
      still,
      x * still.width,
      (1 - y - h) * still.height,
      w * still.width,
      h * still.height,
      0,
      0,
      f.w,
      f.h,
    );
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, holeTime(f), holeNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};

/** The time stands in the dark sky, beside the hole. */
export const holeTime = (f: ShowFrame): Box => ({
  x: f.w * 0.04,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.27 : 0.17),
  w: f.w * 0.42,
  h: f.h * (labelled(f) ? 0.18 : 0.21),
});

/** Each of the last numbers stands in the dark of the hole, over the gas that goes before it. */
export const holeNumber = (f: ShowFrame): Box => ({
  x: f.w * 0.3,
  y: f.h * 0.255,
  w: f.w * 0.4,
  h: f.h * 0.27,
});
