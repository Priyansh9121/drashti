import { light, mix, picture, smooth, unit } from './kit';
import { shadeInto, tint } from './matter';

/*
 * The flame of an oil lamp (alpha.31), for the rangoli and the thousand diyas: a still wick's, narrow at its foot, full
 * just above it and drawn out to a point; white at its heart, gold about it, orange where it ends. A few of them are worked
 * out once, each leaning its own way, and every lamp goes from one to the next in its own time.
 */

const MANY = 8;
const [WIDE, TALL] = [48, 112];
/** How wide a flame's picture is to its height. */
export const FLAME_WIDE = WIDE / TALL;

const HEAT = [
  [214, 62, 6],
  [255, 138, 26],
  [255, 206, 92],
  [255, 249, 226],
] as const;

/** All of them side by side. */
const flames = (): HTMLCanvasElement =>
  picture('flames', WIDE * MANY, TALL, (ctx) => {
    shadeInto(ctx, (x, y, out) => {
      const k = Math.floor(x / WIDE);
      const top = 0.86 + 0.13 * Math.abs(Math.sin(k * 2.4 + 1));
      const up = (1 - (y + 0.5) / TALL) / top;
      if (up >= 1) return;
      const full = WIDE * (0.37 + 0.04 * Math.sin(k * 1.7)) * 2.05 * up ** 0.62 * (1 - up) ** 0.92;
      const lean = WIDE * 0.13 * Math.sin(k * 2.9 + 0.4) * up ** 2;
      const deep = 1 - Math.abs((x % WIDE) + 0.5 - WIDE / 2 - lean) / Math.max(0.01, full);
      if (deep <= 0) return;
      // Cooler at the wick, and towards its point.
      const heat = 2.999 * unit(deep * 1.5 * (1 - 0.45 * up) * mix(0.35, 1, unit(up * 6)) + 0.08);
      const [from, to] = [HEAT[Math.floor(heat)] ?? HEAT[0], HEAT[Math.floor(heat) + 1] ?? HEAT[3]];
      tint(out, mix(from[0], to[0], heat % 1), mix(from[1], to[1], heat % 1), mix(from[2], to[2], heat % 1));
      out[3] = 255 * smooth(unit(deep * 2.6)) * unit(up * 9);
    });
  });

/** One of the flames, its foot at `x`, `y`. */
export function flameOf(
  ctx: CanvasRenderingContext2D,
  which: number,
  x: number,
  y: number,
  tall: number,
): void {
  const wide = tall * FLAME_WIDE;
  ctx.drawImage(flames(), (which % MANY) * WIDE, 0, WIDE, TALL, x - wide / 2, y - tall, wide, tall);
}

/** A living flame, `n` its lamp's own number: `strong` as its light is, `t` its time. */
export function flame(
  ctx: CanvasRenderingContext2D,
  n: number,
  x: number,
  y: number,
  tall: number,
  t: number,
  strong = 1,
): void {
  const time = t / (210 + 13 * (n % 7)) + n * 2.7;
  const [now, next] = [Math.floor(time), smooth(time % 1)];
  const high = tall * (1 + 0.07 * Math.sin(t / 97 + n * 5) * Math.sin(t / 233 + n));
  const was = ctx.globalAlpha;
  ctx.globalAlpha = was * strong * (1 - next);
  flameOf(ctx, now * 3 + n, x, y, high);
  ctx.globalAlpha = was * strong * next;
  flameOf(ctx, now * 3 + 3 + n, x, y, high);
  ctx.globalAlpha = was;
}

/** The light about a flame, `r` to its edge. */
export const flameLight = (): HTMLCanvasElement => light('#ff9630');
