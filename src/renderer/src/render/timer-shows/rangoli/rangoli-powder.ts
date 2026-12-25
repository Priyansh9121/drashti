import { chance, mix, picture, sheet, smooth, unit } from '../kit';
import { grainOf, rough, shadeInto, tint } from '../others/matter';
import { inParts } from '../store';

/*
 * What the rangoli is made of (alpha.31): coloured powder strewn by hand on dark polished stone, worked out grain by
 * grain, once. Powder lies in ridges where a line was drawn and thinner in the fields, is lit from the upper left, lets
 * the stone through here and there, and never ends in a clean edge.
 */

let dust: Float32Array | null = null;
/** Chance for each grain, looked up: the same again after 256 of them. */
function specks(): (x: number, y: number, salt: number) => number {
  const all = (dust ??= Float32Array.from({ length: 65_536 }, (_, i) => chance(i, 93)));
  return (x, y, salt) => all[(((y + salt * 71) & 255) << 8) | ((x + salt * 113) & 255)] ?? 0;
}

let hand: ((x: number, y: number) => number) | null = null;
/** How large a grain is on a canvas `h` high, in its pixels. */
export const grainFor = (h: number): number => h / 1000;

/**
 * Powder in the colours that `paint` lays down, as thick as it lays white over black when it is asked for the heights.
 * `name` says all that it is made from.
 */
export function strew(
  name: string,
  w: number,
  h: number,
  grain: number,
  paint: (ctx: CanvasRenderingContext2D, heights: boolean) => void,
): HTMLCanvasElement {
  const [made, ctx] = sheet(w, h);
  made.id = name;
  if (!ctx) return made;
  const { width, height } = made;
  const read = (heights: boolean): Uint8ClampedArray => {
    const [, on] = sheet(width, height);
    if (!on) return new Uint8ClampedArray(width * height * 4);
    paint(on, heights);
    return on.getImageData(0, 0, width, height).data;
  };
  const colours = inParts(`${name} colours`, () => read(false));
  const heights = inParts(`${name} heights`, () => read(true));
  // How high it lies, a little rounded: along the rows, then down.
  const round = Math.max(1, Math.round(grain * 1.2));
  const cell = Math.max(1, Math.round(grain));
  const across = inParts(
    `${name} across`,
    () => new Float32Array(width * height),
    height,
    (on, y) => {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let i = -round; i <= round; i++)
          sum += heights[(row + Math.min(width - 1, Math.max(0, x + i))) * 4] ?? 0;
        on[row + x] = sum;
      }
      return null;
    },
  );
  const full = 255 * (2 * round + 1) ** 2;
  const high = inParts(
    `${name} high`,
    () => new Float32Array(width * height),
    height,
    (on, y) => {
      for (let i = -round; i <= round; i++) {
        const from = Math.min(height - 1, Math.max(0, y + i)) * width;
        for (let x = 0; x < width; x++)
          on[y * width + x] = (on[y * width + x] ?? 0) + (across[from + x] ?? 0) / full;
      }
      return null;
    },
  );
  const speck = specks();
  // The hand wavers a little, and strews a little more here than there.
  const waver = (hand ??= grainOf(44, 4));
  const behind = 2 * round;
  const at = (x: number, y: number): number =>
    Math.min(height - 1, Math.max(0, Math.round(y))) * width +
    Math.min(width - 1, Math.max(0, Math.round(x)));
  shadeInto(ctx, (x, y, out) => {
    const [gx, gy] = [Math.floor(x / cell), Math.floor(y / cell)];
    const [a, b, c] = [speck(gx, gy, 1), speck(gx, gy, 2), speck(gx, gy, 3)];
    // Each grain comes from close by, a few from farther: a soft edge that is never straight, and single ones beside it.
    const far = grain * (1.7 + 12 * c ** 22);
    const [ox, oy] = [waver(gx + 90, gy) - 0.5, waver(gx, gy + 140) - 0.5];
    const from = at(x + (a - 0.5) * far + ox * 5 * grain, y + (b - 0.5) * far + oy * 5 * grain) * 4;
    const there = (colours[from + 3] ?? 0) / 255;
    if (there < 0.04) return;
    const own = high[at(x, y)] ?? 0;
    const slope =
      0.55 * ((high[at(x + 1, y)] ?? own) - (high[at(x - 1, y)] ?? own)) +
      0.75 * ((high[at(x, y + 1)] ?? own) - (high[at(x, y - 1)] ?? own));
    const shaded = Math.max(0, (high[at(x - behind, y - behind)] ?? own) - own);
    const more = waver(gx + 40, gy + 70) - 0.5;
    const lit =
      0.86 +
      0.12 * own +
      Math.max(-0.34, Math.min(0.3, slope * 1.5 * round)) +
      (b - 0.5) * 0.2 +
      more * 0.2 -
      0.42 * shaded;
    // Here and there a grain that glitters, and one that is missing.
    const shine = a > 0.985 ? 40 : 0;
    tint(
      out,
      (colours[from] ?? 0) * lit + shine,
      (colours[from + 1] ?? 0) * lit + shine,
      (colours[from + 2] ?? 0) * lit + shine,
    );
    out[3] = 255 * there * (own < 0.7 && c < 0.02 ? 0.35 : 1);
  });
  return made;
}

/** The floor's own place in the picture, as the rangoli lies on it (rangoli.ts). */
export interface Floor {
  w: number;
  h: number;
  /** Its middle, how large 1 of the design is across, and how much less deep it is seen. */
  cx: number;
  cy: number;
  size: number;
  slant: number;
  /** How the eye sees what is nearer larger: how far it is, and how low it looks. */
  away: number;
  low: number;
}

/** Dark granite, ground and polished: fine flecks, a soft light lying over it from the upper left, open at every side. */
export const stone = (p: Floor): HTMLCanvasElement =>
  picture(`rangoli stone ${[p.w, p.h, p.cy, p.size, p.slant].join()}`, p.w, p.h, (ctx, w, h) => {
    const speck = specks();
    const { cx, cy, size, slant, away, low } = p;
    shadeInto(ctx, (x, y, out) => {
      // Where on the floor this is.
      const down = (y - cy) / (size * slant * away);
      const z = (-down * away) / (1 + down * low);
      const u = ((x - cx) / size) * (1 + (z * low) / away);
      const cloud = rough(u * 2.6 + 40, z * 2.6 + 40, 3) - 0.5;
      const [fx, fy] = [Math.floor(u * 330) + 4000, Math.floor(z * 330) + 4000];
      const [a, b] = [speck(fx, fy, 7), speck(fx >> 1, fy >> 1, 8)];
      const fleck = a > 0.93 ? 364 * (a - 0.93) : a < 0.16 ? -5 : 0;
      const large = b > 0.972 ? 15 : 0;
      // The light from a high window: a broad sheen on the polish, and less of it towards the lower right.
      const sheen = Math.exp(-(((x / w - 0.3) / 0.3) ** 2) - ((y / h - 0.16) / 0.34) ** 2);
      const fall = 1.18 - 0.42 * (0.5 * (x / w) + 0.6 * (y / h));
      const v = (25 + 20 * cloud + fleck + large) * fall + 25 * sheen;
      tint(out, v * 1.02 + 9 * sheen, v + 4 * sheen, v * 1.1);
      const open = (at: number, near: number): number => smooth(unit(Math.min(at, 1 - at) / near));
      out[3] = 255 * open(x / w, 0.085) * mix(0.25, 1, open(y / h, 0.075));
    });
  });
