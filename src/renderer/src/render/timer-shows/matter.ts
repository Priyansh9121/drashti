import { chance, light, mix, smooth, tone, unit } from './kit';

/*
 * What the volcano and the rocket are made of (alpha.31): rock, smoke and lava worked out pixel by pixel, once, and kept
 * as pictures. A frame only draws the pictures.
 */

/** An empty picture. Kept in plain memory, where one is laid on another quickest when there is no graphics chip. */
export function sheet(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  c.getContext('2d', { willReadFrequently: true });
  return c;
}

/** A canvas filled pixel by pixel: `shade` writes red, green, blue and how solid it is, all 0 to 255. */
export function byPixel(
  w: number,
  h: number,
  shade: (x: number, y: number, out: number[]) => void,
): HTMLCanvasElement {
  const c = sheet(w, h);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const image = ctx.createImageData(c.width, c.height);
  const { data } = image;
  const out = [0, 0, 0, 0];
  for (let y = 0, at = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++, at += 4) {
      out[3] = 0;
      shade(x, y, out);
      for (let i = 0; i < 4; i++) data[at + i] = out[i] ?? 0;
    }
  ctx.putImageData(image, 0, 0);
  return c;
}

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

const made = new Map<string, HTMLCanvasElement[]>();
/** A spark in a colour, 16 px across: hundreds of them cost little. */
export function spark(hex: string): HTMLCanvasElement {
  const have = made.get(hex)?.[0];
  if (have) return have;
  const c = sheet(16, 16);
  c.getContext('2d')?.drawImage(light(hex), 0, 0, 16, 16);
  made.set(hex, [c]);
  return c;
}
/** Molten rock, 256 px across, that joins itself on every side. */
export function lava(): HTMLCanvasElement {
  const have = made.get('lava')?.[0];
  if (have) return have;
  const c = byPixel(256, 256, (x, y, out) => {
    const u = x / 64;
    const v = y / 64;
    const bend = rough(u + 9, v + 3, 3, 4);
    const n = rough(u + 1.6 * bend, v + 1.2 * bend, 4, 4);
    heatTo(out, 0.24 + 0.85 * crest(n) ** 3.2);
    out[3] = 255;
  });
  made.set('lava', [c]);
  return c;
}

/** How many puffs of each smoke there are. */
export const PUFFS = 4;
/** Round billows of smoke, each its own, lit in one colour from above (`up` -1) or below (1), dark on the other side. */
export function puffs(lit: string, dark: string, up: number): HTMLCanvasElement[] {
  const key = `${lit}${dark}${String(up)}`;
  const have = made.get(key);
  if (have) return have;
  const size = 128;
  const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [bright, body, deep] = [tone(lit, 0.25), dark, tone(dark, -0.45)].map(rgb);
  const all = Array.from({ length: PUFFS }, (_, k) => {
    const tall = new Float32Array((size + 1) * (size + 1));
    for (let y = 0; y <= size; y++)
      for (let x = 0; x <= size; x++) {
        const px = (2 * x) / size - 1;
        const py = (2 * y) / size - 1;
        const bend = rough(px * 1.5 + 20 * k, py * 1.5 + 70, 3);
        const n = rough(px * 1.7 + bend + 20 * k + 9, py * 1.7 + bend + 40, 3);
        tall[y * (size + 1) + x] = 0.94 - Math.hypot(px, py) * 1.22 + (n - 0.5) * 1.5;
      }
    return byPixel(size, size, (x, y, out) => {
      const at = y * (size + 1) + x;
      const d = tall[at] ?? 0;
      if (d <= 0) return;
      const nx = (d - (tall[at + 1] ?? 0)) * 20;
      const ny = (d - (tall[at + size + 1] ?? 0)) * 20;
      const facing = (0.55 * nx * -0.6 + ny * up) / Math.sqrt(1 + nx * nx + ny * ny);
      const p = unit(0.42 + 0.75 * facing + ((2 * y) / size - 1) * 0.3 * up);
      const [from, to, q] = p < 0.5 ? [deep, body, p * 2] : [body, bright, p * 2 - 1];
      for (let i = 0; i < 3; i++) out[i] = mix(from?.[i] ?? 0, to?.[i] ?? 0, q);
      out[3] = 255 * smooth(unit(d * 1.5)) * 0.9;
    });
  });
  if (made.size > 24) made.clear();
  made.set(key, all);
  return all;
}
