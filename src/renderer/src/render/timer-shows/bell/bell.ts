import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { mix, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import brass from '../rendered-pictures/bell/bell.webp';
import flame from '../rendered-pictures/bell/flame.webp';
import more from '../rendered-pictures/bell/more.webp';
import room from '../rendered-pictures/bell/room.webp';
import { layOn, oneChip } from '../one-chip';
import { Bell, type BellSeen } from './bell-gl';
import { ROUND } from './bell-shaders';

/*
 * Bell and diya (alpha.32; the owner's list of 25 Dec: "Brass bell and a diya's flame, close up"): a mandir's bell on its
 * chain, lit by one flame. The time stands in the dark beside them. In the last ten seconds the bell swings, through its
 * middle with every number; at zero it swings wide, and all the lamps behind wake, from the middle outwards.
 */
const chip = oneChip('bell', () => new Bell());
const ART = art('bell', { room, more, flame, brass }, chip);

const LAST = 10_000;
/** The time past zero as `resting` counts it, at its end: by then the bell hangs still. */
const END = resting(Infinity);
/** The picture's width for its height, as the render has it. */
const WIDE = 16 / 9;
const DEGREE = Math.PI / 180;

/** What lies behind words that come. */
const hush = '#0a0502';

/** What is seen at a moment, and how near we are (1: the whole picture). */
export function bellView(f: ShowFrame): Omit<BellSeen, 'from'> & { near: number } {
  const past = resting(f.past ?? 0);
  const after = f.past !== null;
  const age = (f.t / 1000) % ROUND;
  const last = f.left === null ? 0 : smooth(unit((LAST + 700 - f.left) / 2600));
  // Hardly moving until then; it goes through its middle as each number comes, once to each side.
  const wide = after
    ? mix(3.4, 7.2, smooth(unit(past / 600))) * (1 - smooth(unit((past - 600) / (END - 600))))
    : 3.4 * last;
  const beat = Math.sin((Math.PI * (after ? -past : (f.left ?? 0))) / 1000);
  const rest = 0.35 * Math.sin((2 * Math.PI * age) / 6);
  const near = f.left === null ? 0 : smooth(unit((LAST + 700 - f.left) / 9000));
  return {
    near: mix(1, 1.05, near * (after ? 1 - smooth(unit(past / 2600)) : 1)),
    age,
    swing: (wide * beat + rest) * DEGREE,
    lamps: after ? smooth(unit(past / 2400)) : 0,
  };
}

/** The part of the picture that is seen: all of it on a 16:9 screen; on any other, the flame, the bell and the dark beside them. */
export function bellFrom(w: number, h: number, near: number): BellSeen['from'] {
  const high = Math.max(h, w / WIDE) * near;
  const [across, up] = [w / (high * WIDE), h / high];
  const within = (at: number, size: number) => Math.min(Math.max(at, 0), 1 - size);
  return [
    within(Math.min(0.62 * (1 - across), 0.53 - 0.47 * across), across),
    within((1 - up) * 0.45, up),
    across,
    up,
  ];
}

export const bell: DrawShow = (ctx, f) => {
  const view = bellView(f);
  const from = bellFrom(f.w, f.h, view.near);
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...view, from })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same moment, at rest: each layer in its place in the picture of 2560 by 1440.
    const [x, y, w, h] = from;
    const [sx, sy] = [f.w / (w * 2560), f.h / (h * 1440)];
    const lay = (picture: ImageBitmap, left: number, top: number, wide: number, high: number) => {
      ctx.drawImage(picture, (left - x * 2560) * sx, (top - (1 - y - h) * 1440) * sy, wide * sx, high * sy);
    };
    lay(ART.room, 0, 0, 2560, 1440);
    ctx.globalAlpha = view.lamps;
    if (view.lamps > 0) lay(ART.more, 0, 0, 2560, 1440);
    ctx.globalAlpha = 1;
    lay(ART.brass, 1300, 0, 1000, 1100);
    ctx.globalCompositeOperation = 'screen';
    lay(ART.flame, 927, 600, 600, 640);
    ctx.globalCompositeOperation = 'source-over';
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, bellTime(f), bellNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};

/** The time stands in the dark, beside the bell and over the far lamps; under a label's lowest line, where one stands. */
export const bellTime = (f: ShowFrame): Box => ({
  x: f.w * 0.045,
  y: f.h * 0.27,
  w: f.w * 0.42,
  h: f.h * 0.24,
});

/** Each of the last numbers stands there too, large. */
export const bellNumber = (f: ShowFrame): Box => ({
  x: f.w * 0.045,
  y: f.h * 0.15,
  w: f.w * 0.4,
  h: f.h * 0.42,
});
