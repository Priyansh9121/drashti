import { light, mix, picture, smooth, unit } from '../kit';
import { shadeInto, tint } from '../others/matter';

/*
 * The flame of an oil lamp (alpha.31), for the rangoli and the thousand diyas: a still wick's, narrow at its foot, full
 * just above it and drawn out to a point; white at its heart, gold about it, orange where it ends. One slow sway of it is
 * worked out once, in so many small steps that none is seen, and every lamp goes through it in its own time.
 */

const MANY = 48;
const [WIDE, TALL] = [48, 112];
/** How wide a flame's picture is to its height. */
const FLAME_WIDE = WIDE / TALL;

const HEAT = [
  [214, 62, 6],
  [255, 138, 26],
  [255, 206, 92],
  [255, 249, 226],
] as const;

/** All of them side by side; after the last comes the first again. */
export const flames = (): HTMLCanvasElement =>
  picture('flames', WIDE * MANY, TALL, (ctx) => {
    shadeInto(ctx, (x, y, out) => {
      const k = Math.floor(x / WIDE);
      const at = (k / MANY) * 2 * Math.PI;
      const top = 0.92 + 0.07 * Math.sin(2 * at + 1);
      const up = (1 - (y + 0.5) / TALL) / top;
      if (up >= 1) return;
      const full = WIDE * (0.37 + 0.04 * Math.sin(at + 2)) * 2.05 * up ** 0.62 * (1 - up) ** 0.92;
      const lean = WIDE * (0.095 * Math.sin(at) + 0.045 * Math.sin(3 * at + 1)) * up ** 2;
      const deep = 1 - Math.abs((x % WIDE) + 0.5 - WIDE / 2 - lean) / Math.max(0.01, full);
      if (deep <= 0) return;
      // Cooler at the wick, and towards its point.
      const heat = 2.999 * unit(deep * 1.5 * (1 - 0.45 * up) * mix(0.35, 1, unit(up * 6)) + 0.08);
      const [from, to] = [HEAT[Math.floor(heat)] ?? HEAT[0], HEAT[Math.floor(heat) + 1] ?? HEAT[3]];
      tint(out, mix(from[0], to[0], heat % 1), mix(from[1], to[1], heat % 1), mix(from[2], to[2], heat % 1));
      out[3] = 255 * smooth(unit(deep * 2.6)) * unit(up * 9);
    });
  });

/**
 * One of the flames, its foot at `x`, `y`; `broad`: so many times as wide as it is by itself. `all`: their picture, where
 * hundreds are drawn at once.
 */
export function flameOf(
  ctx: CanvasRenderingContext2D,
  which: number,
  x: number,
  y: number,
  tall: number,
  broad = 1,
  all = flames(),
): void {
  const wide = tall * FLAME_WIDE * broad;
  ctx.drawImage(all, (which % MANY) * WIDE, 0, WIDE, TALL, x - wide / 2, y - tall, wide, tall);
}

/** Which of them the lamp `n` shows at the time `t`: on and on, now a little faster, now slower. */
export const flameAt = (n: number, t: number): number =>
  Math.floor(MANY * ((t / (1900 + 130 * (n % 7)) + n * 0.37 + 0.12 * Math.sin(t / 610 + n * 1.9) + 1) % 1));

/** A living flame, `n` its lamp's own number, `t` its time. */
export function flame(
  ctx: CanvasRenderingContext2D,
  n: number,
  x: number,
  y: number,
  tall: number,
  t: number,
  broad = 1,
  all = flames(),
): void {
  const high = tall * (1 + 0.07 * Math.sin(t / 97 + n * 5) * Math.sin(t / 233 + n));
  flameOf(ctx, flameAt(n, t), x, y, high, broad, all);
}

/** The light about a flame, `r` to its edge. */
export const flameLight = (): HTMLCanvasElement => light('#ff9630');
