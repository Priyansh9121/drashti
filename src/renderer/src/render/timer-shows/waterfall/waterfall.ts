import { art } from '../art';
import type { Box, DrawShow, ShowFrame } from '../frame';
import { labelled, mix, resting, smooth, unit } from '../kit';
import { drawQuiet, drawTime } from '../others/carved';
import map from '../rendered-pictures/waterfall/map.webp';
import shade from '../rendered-pictures/waterfall/shade.webp';
import sun from '../rendered-pictures/waterfall/sun.webp';
import { layOn, oneChip } from '../one-chip';
import { Fall, type FallSeen } from './waterfall-gl';
import { ROUND } from './waterfall-shaders';

/*
 * Waterfall (alpha.32; the owner's list of 25 Dec: "Waterfall in a green forest"): it falls over a mossy shelf into a pool,
 * in cool shade, its spray drifting and the ferns swaying. The time stands on the dark wall of leaves beside it. In the
 * last ten seconds we come a little nearer, and at zero the sun breaks through the crowns, with a bow in the spray.
 */
const chip = oneChip('waterfall', () => new Fall());
const ART = art('waterfall', { shade, sun, map }, chip);

const LAST = 10_000;
/** The picture's width for its height, as the render has it. */
const WIDE = 16 / 9;

/** What lies behind words that come. */
const hush = '#03110a';

/** How near we are at a moment (1: the whole picture), and how much of the sun has come. */
export function fallView(f: ShowFrame): Omit<FallSeen, 'from'> & { near: number } {
  const past = resting(f.past ?? 0);
  const near = f.left === null ? 0 : smooth(unit((LAST + 700 - f.left) / 9000));
  return {
    near: mix(1, 1.09, near * (f.past === null ? 1 : 1 - smooth(unit(past / 2600)))),
    age: (f.t / 1000) % ROUND,
    sun: f.past === null ? 0 : smooth(unit(past / 2400)),
  };
}

/** The part of the picture that is seen: all of it on a 16:9 screen, and the fall right of the middle on any other. */
export function fallFrom(w: number, h: number, near: number): FallSeen['from'] {
  const high = Math.max(h, w / WIDE) * near;
  const [across, up] = [w / (high * WIDE), h / high];
  const within = (at: number, size: number) => Math.min(Math.max(at, 0), 1 - size);
  return [within(0.605 - mix(0.74, 0.605, across) * across, across), within((1 - up) * 0.4, up), across, up];
}

export const waterfall: DrawShow = (ctx, f) => {
  const view = fallView(f);
  const from = fallFrom(f.w, f.h, view.near);
  const own = chip.here();
  if (own?.draw(f.w, f.h, { ...view, from })) layOn(ctx, own.canvas, f.w, f.h);
  else {
    // The same moment, at rest.
    const [x, y, w, h] = from;
    const { shade, sun } = ART;
    for (const [picture, much] of [
      [shade, 1],
      [sun, view.sun],
    ] as const) {
      if (much === 0) continue;
      ctx.globalAlpha = much;
      const [pw, ph] = [picture.width, picture.height];
      ctx.drawImage(picture, x * pw, (1 - y - h) * ph, w * pw, h * ph, 0, 0, f.w, f.h);
    }
    ctx.globalAlpha = 1;
  }
  if (f.message) drawQuiet(ctx, f, hush, 0.9 * smooth(unit((f.past ?? 0) / 700)));
  drawTime(ctx, f, fallTime(f), fallNumber(f), { hush, quiet: 0, from: 1.12, to: 0.72 });
};

/** The time stands on the dark wall of leaves, beside the fall. */
export const fallTime = (f: ShowFrame): Box => ({
  x: f.w * 0.04,
  // Under a label's lowest line, where one stands.
  y: f.h * (labelled(f) ? 0.3 : 0.27),
  w: f.w * 0.42,
  h: f.h * (labelled(f) ? 0.19 : 0.23),
});

/** Each of the last numbers stands there too, large. */
export const fallNumber = (f: ShowFrame): Box => ({
  x: f.w * 0.04,
  y: f.h * 0.27,
  w: f.w * 0.42,
  h: f.h * 0.42,
});
