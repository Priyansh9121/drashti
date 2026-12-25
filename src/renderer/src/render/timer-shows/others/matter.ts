import type { ShowFrame } from '../frame';
import { chance, clear, light, mix, picture, smooth, tone, unit } from '../kit';
import { forPictures, inParts, ours } from '../store';

/*
 * What the volcano and the rocket are made of (alpha.31): rock, smoke and lava worked out pixel by pixel, once, and kept
 * as pictures. A frame only draws the pictures.
 */

/** Fills one of the pictures (kit.ts) pixel by pixel: `shade` writes red, green, blue and how solid it is, all 0 to 255. */
export function shadeInto(
  ctx: CanvasRenderingContext2D,
  shade: (x: number, y: number, out: number[]) => void,
): void {
  const { id, width, height } = ctx.canvas;
  const out = [0, 0, 0, 0];
  const image = inParts(
    id,
    () => ctx.createImageData(width, height),
    height,
    ({ data }, y) => {
      for (let x = 0, at = y * width * 4; x < width; x++, at += 4) {
        out[3] = 0;
        shade(x, y, out);
        for (let i = 0; i < 4; i++) data[at + i] = out[i] ?? 0;
      }
    },
  );
  ctx.putImageData(image, 0, 0);
}

/** Writes a colour into what `shadeInto` hands over. */
export function tint(out: number[], r: number, g: number, b: number): void {
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

/**
 * How much of red, green and blue a material in the operator's colour, or its warning's, throws back: a picture's own
 * red, green and blue are taken by it. A dark one is made lighter, for it is to be read from the back of the hall.
 */
export function throwsBack(f: ShowFrame): [number, number, number] {
  const own = f.warn ?? f.color;
  if (own === null) return [1, 1, 1];
  const [r = 1, g = 1, b = 1] = [1, 3, 5].map((at) => parseInt(own.slice(at, at + 2), 16) / 255);
  const most = Math.max(r, g, b, 0.02);
  const up = Math.max(1, 0.85 / most);
  return [r * up, g * up, b * up];
}
/**
 * How far a light as bright as `v` in the picture (0 to 1) stays the lamp's own: a colour lies in the metal's shade and
 * its middle, and goes out of what shines.
 */
export const shines = (v: number): number => 0.1 + 0.66 * smooth(unit((v - 0.62) / 0.35));

const GRID = 256;
const grid = Float32Array.from({ length: GRID * GRID }, (_, i) => chance(i, 77));
/** Chance that runs smoothly over a plane, 0 to 1; the same again after `every` (a power of two). */
export function noise(x: number, y: number, every = GRID): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const m = every - 1;
  const row = (yi & m) * GRID;
  const next = ((yi + 1) & m) * GRID;
  const left = xi & m;
  const right = (xi + 1) & m;
  const a = grid[row + left] ?? 0;
  const c = grid[next + left] ?? 0;
  return mix(a + ((grid[row + right] ?? 0) - a) * u, c + ((grid[next + right] ?? 0) - c) * u, v);
}
/** The same in ever finer grain, about 0.5: clouds, stone. */
export function rough(x: number, y: number, times = 4, every = GRID): number {
  let sum = 0;
  let fine = 1;
  for (let i = 0; i < times; i++, fine *= 2)
    sum += noise(x * fine + i * 17, y * fine + i * 31, Math.min(GRID, every * fine)) / fine;
  return sum / (2 - 2 / fine);
}
/** Grain, 256 px across and again and again: looked up for each pixel, it costs nothing. */
export function grainOf(units: number, times: number): (x: number, y: number) => number {
  const tile = new Float32Array(65_536);
  for (let i = 0; i < tile.length; i++)
    tile[i] = rough(((i & 255) * units) / 256, ((i >> 8) * units) / 256, times, units);
  return (x, y) => tile[((y & 255) << 8) | (x & 255)] ?? 0;
}
/** Sharp crests with round valleys between them, 0 to 1. */
export const crest = (n: number): number => 1 - Math.abs(2 * n - 1);

const HEAT = [
  [34, 8, 4],
  [150, 38, 6],
  [240, 98, 14],
  [255, 178, 48],
  [255, 243, 200],
] as const;
/** The colour of molten rock, from crust (0) to white hot (1), into `out`. */
export function heatTo(out: number[], v: number): void {
  const at = unit(v) * 3.999;
  const from = HEAT[Math.floor(at)] ?? HEAT[0];
  const to = HEAT[Math.floor(at) + 1] ?? HEAT[4];
  for (let i = 0; i < 3; i++) out[i] = mix(from[i] ?? 0, to[i] ?? 0, at % 1);
}

/** A spark in a colour, 16 px across: hundreds of them cost little. */
export const spark = (hex: string): HTMLCanvasElement =>
  picture(`spark ${hex}`, 16, 16, (ctx) => {
    ctx.drawImage(light(hex), 0, 0, 16, 16);
  });
/** Molten rock, 256 px across, that joins itself on every side. */
export const lava = (): HTMLCanvasElement =>
  picture('lava', 256, 256, (ctx) => {
    shadeInto(ctx, (x, y, out) => {
      const u = x / 64;
      const v = y / 64;
      const bend = rough(u + 9, v + 3, 3, 4);
      const n = rough(u + 1.6 * bend, v + 1.2 * bend, 4, 4);
      heatTo(out, 0.24 + 0.85 * crest(n) ** 3.2);
      out[3] = 255;
    });
  });

/** How many puffs of each smoke there are, side by side in one picture, and how large each is. */
export const PUFFS = 4;
export const PUFF = 96;
/**
 * Round billows of smoke, each its own, lit in one colour from above (`up` -1) or below (1), dark on the other side;
 * torn like old smoke, or `heaped` like steam that has just come out.
 */
export const puffs = (lit: string, dark: string, up: number, heaped = false): HTMLCanvasElement =>
  picture(`puffs ${lit} ${dark} ${String(up)} ${String(heaped)}`, PUFF * PUFFS, PUFF, (ctx) => {
    const wide = PUFF * PUFFS;
    const tall = new Float32Array(wide * (PUFF + 1));
    for (let y = 0; y <= PUFF; y++)
      for (let x = 0; x < wide; x++) {
        const k = Math.floor(x / PUFF);
        const px = (2 * (x % PUFF)) / PUFF - 1;
        const py = (2 * y) / PUFF - 1;
        const away = Math.hypot(px, py);
        if (away > 1.3) continue;
        if (heaped) {
          const lump = Math.abs(2 * noise(px * 1.7 + 20 * k + 9, py * 1.7 + 40) - 1);
          const small = rough(px * 3.4 + 20 * k + 3, py * 3.4 + 90, 3) - 0.5;
          tall[y * wide + x] =
            0.95 * Math.sqrt(Math.max(0, 1 - away * away)) + 0.34 * lump + 0.42 * small - 0.4;
          continue;
        }
        const bend = rough(px * 1.5 + 20 * k, py * 1.5 + 70, 2);
        const n = rough(px * 1.7 + bend + 20 * k + 9, py * 1.7 + bend + 40, 3);
        tall[y * wide + x] = 0.94 - away * 1.22 + (n - 0.5) * 1.5;
      }
    const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [bright, body, deep] = [tone(lit, 0.25), dark, tone(dark, -0.45)].map(rgb);
    shadeInto(ctx, (x, y, out) => {
      const at = y * wide + x;
      const d = tall[at] ?? 0;
      if (d <= 0) return;
      const nx = (d - (tall[at + 1] ?? 0)) * 15;
      const ny = (d - (tall[at + wide] ?? 0)) * 15;
      const facing = (0.55 * nx * -0.6 + ny * up) / Math.sqrt(1 + nx * nx + ny * ny);
      const p = unit(0.42 + 0.75 * facing + ((2 * y) / PUFF - 1) * 0.3 * up);
      const [from, to, q] = p < 0.5 ? [deep, body, p * 2] : [body, bright, p * 2 - 1];
      for (let i = 0; i < 3; i++) out[i] = mix(from?.[i] ?? 0, to?.[i] ?? 0, q);
      out[3] =
        255 *
        smooth(unit(d * 1.5)) *
        0.9 *
        smooth(unit((1 - Math.max(Math.abs((2 * (x % PUFF)) / PUFF - 1), Math.abs((2 * y) / PUFF - 1))) * 8));
    });
  });

const drawnOn = new Map<string, HTMLCanvasElement>();
/** A canvas `w` by `h` that a frame draws anew: cleared, and its ink as it is at first. */
export function scratch(name: string, w: number, h: number): CanvasRenderingContext2D | null {
  let c = drawnOn.get(name);
  if (!c) {
    c = document.createElement('canvas');
    drawnOn.set(name, c);
  }
  ours(drawnOn, c);
  // Given its size again, a canvas is as new.
  c.width = forPictures() ? 1 : Math.max(1, Math.ceil(w));
  c.height = forPictures() ? 1 : Math.max(1, Math.ceil(h));
  return c.getContext('2d');
}

let cloth: CanvasPattern | null = null;
/**
 * Ink of running lava: `size` its grain, moved by `x`, `y`; within one grain, as it is the same again after it, and far
 * out (a clock that has stood for days) a graphics card has no digits left for parts of a pixel, and tears it in stripes.
 */
export function molten(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number,
  y: number,
): CanvasPattern | string {
  cloth ??= ctx.createPattern(lava(), 'repeat');
  cloth?.setTransform(new DOMMatrix([size / 256, 0, 0, size / 256, x % size, y % size]));
  return cloth ?? '#ff8a2a';
}

/** Fire in the shape of a picture: lava's own stuff rushing up in it, cooling in these colours from its foot. */
export function fireIn(
  shape: HTMLCanvasElement,
  t: number,
  cools: readonly string[],
): HTMLCanvasElement | null {
  const { width, height } = shape;
  const ctx = scratch('fire', width, height);
  if (!ctx) return null;
  ctx.fillStyle = molten(ctx, 100, t * 0.01, -t * 0.19);
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = molten(ctx, 64, -t * 0.013, -t * 0.27);
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 1;
  const ink = ctx.createLinearGradient(0, height, 0, 0);
  cools.forEach((colour, i) => {
    ink.addColorStop(i / (cools.length - 1), colour);
  });
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(shape, 0, 0);
  return ctx.canvas;
}

export interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
}
/** Stars over a sky `w` by `h`, each twinkling in its own time. */
export function shine(
  ctx: CanvasRenderingContext2D,
  stars: readonly Star[],
  w: number,
  h: number,
  t: number,
): void {
  ctx.fillStyle = '#dfe8ff';
  for (const [i, star] of stars.entries()) {
    ctx.globalAlpha = star.a * (0.75 + 0.25 * Math.sin(t / 700 + i * 2.4));
    ctx.beginPath();
    ctx.arc(star.x * w, star.y * h, (star.r * h) / 760, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Takes a scene to nothing at its sides, over so many px: never a hard edge, in a corner or over what is up. */
export function fadeSides(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  left: number,
  right = left,
): void {
  ctx.globalCompositeOperation = 'destination-out';
  for (const side of [left, right - w]) {
    const from = side > 0 ? 0 : w;
    const ink = ctx.createLinearGradient(from, 0, Math.abs(side), 0);
    for (let k = 0; k <= 4; k++) ink.addColorStop(k / 4, `rgba(0, 0, 0, ${String(1 - smooth(k / 4))})`);
    ctx.fillStyle = ink;
    ctx.fillRect(from === 0 ? 0 : w - right, 0, from === 0 ? left : right, h);
  }
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * All that is drawn so far goes softly to nothing at its edges, as the light of a lamp does, and leaves its corners open:
 * over `side` of the width at the left and the right, `top` of the height above and `foot` of it below.
 */
export function softEdges(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  [side, top, foot]: readonly [number, number, number] = [0.13, 0.1, 0.1],
): void {
  const key = [w / h, side, top, foot].map((v) => v.toFixed(2)).join();
  const mask = picture(`soft edges ${key}`, 480, (480 * h) / w, (c, a, b) => {
    // Across and then down: what is left is the one times the other.
    for (const [x, y, from, to] of [
      [a, 0, side, side],
      [0, b, top, foot],
    ] as const) {
      const g = c.createLinearGradient(0, 0, x, y);
      for (let i = 0; i <= 12; i++) {
        const ink = clear('#000000', smooth(i / 12));
        g.addColorStop((i / 12) * from, ink);
        g.addColorStop(1 - (i / 12) * to, ink);
      }
      c.fillStyle = g;
      c.fillRect(0, 0, a, b);
      c.globalCompositeOperation = 'destination-in';
    }
  });
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(mask, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}
