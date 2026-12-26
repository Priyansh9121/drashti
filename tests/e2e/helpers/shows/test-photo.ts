import type { Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { chance } from './seeded';

const CELLS = 256;
const ease = (t: number) => t * t * (3 - 2 * t);
/** Shaded stones on carved ground: as much in it from pixel to pixel, and from side to side, as in a photo of people. */
function photoPixels(width: number, height: number): Buffer {
  const next = chance(31);
  const lattice = Float32Array.from({ length: CELLS * CELLS }, next);
  const cell = (x: number, y: number) => lattice[(y % CELLS) * CELLS + (x % CELLS)] ?? 0;
  /** Between chance at the whole numbers, 0 to 1. */
  const soft = (x: number, y: number) => {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    const fx = ease(x - cx);
    const over = cell(cx, cy) * (1 - fx) + cell(cx + 1, cy) * fx;
    const under = cell(cx, cy + 1) * (1 - fx) + cell(cx + 1, cy + 1) * fx;
    return over + (under - over) * ease(y - cy);
  };
  const rgba = Buffer.alloc(width * height * 4, 255);
  /** `warm` from blue (0) to gold (1), with a camera's grain. */
  const put = (x: number, y: number, light: number, warm: number) => {
    const at = (y * width + x) * 4;
    const seen = light + (cell(x * 7 + y, y * 3 + x * 5) - 0.5) * 20;
    rgba[at] = Math.max(0, Math.min(255, seen * (0.7 + 0.6 * warm)));
    rgba[at + 1] = Math.max(0, Math.min(255, seen * (0.8 + 0.2 * warm)));
    rgba[at + 2] = Math.max(0, Math.min(255, seen * (1.4 - 1.1 * warm)));
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = (x / height) * 4;
      const v = (y / height) * 4;
      let hills = 0;
      for (let i = 1; i <= 6; i++) hills += soft(u * 2 ** i + 17 * i, v * 2 ** i + 31 * i) / 2 ** i;
      const carved = Math.sin((u + v * 0.4 + hills * 4) * 22) > 0.45 ? 0.45 : 1;
      put(x, y, (330 * hills - 20) * carved, soft(u * 0.7 + 90, v * 0.7));
    }
  for (let i = 0; i < 260; i++) {
    const r = height * (0.008 + 0.07 * next() ** 3);
    const [cx, cy, warm, bright] = [next() * width, next() * height, next(), 110 + 190 * next()];
    for (let y = Math.max(0, Math.ceil(cy - r)); y < Math.min(height, cy + r); y++)
      for (let x = Math.max(0, Math.ceil(cx - r)); x < Math.min(width, cx + r); x++) {
        const dx = (x - cx) / r;
        const dy = (y - cy) / r;
        const inside = 1 - dx * dx - dy * dy;
        if (inside > 0)
          put(x, y, bright * (0.06 + Math.max(0, Math.sqrt(inside) * 0.8 - dx * 0.35 - dy * 0.45)), warm);
      }
  }
  return rgba;
}

/** A picture as rich as a photo and of nobody, the same to the pixel on every computer: a PNG, or a JPEG by its name. */
export async function makeTestPhoto(page: Page, file: string, width = 1200, height = 800): Promise<string> {
  const base64 = await page.evaluate(
    ({ pixels, width, height, type }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d context');
      const bytes = Uint8ClampedArray.from(atob(pixels), (one) => one.charCodeAt(0));
      ctx.putImageData(new ImageData(bytes, width, height), 0, 0);
      return canvas.toDataURL(type, 0.9).split(',')[1] ?? '';
    },
    {
      pixels: photoPixels(width, height).toString('base64'),
      width,
      height,
      type: /\.jpe?g$/iu.test(file) ? 'image/jpeg' : 'image/png',
    },
  );
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}
