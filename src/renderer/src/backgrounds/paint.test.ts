import { describe, expect, it } from 'vitest';
import {
  BACKGROUND_KINDS,
  type BackgroundKind,
  coloursOf,
  FROM_A_PICTURE,
} from '../../../shared/made-backgrounds';
import { brightness, WORDS, wordsOn } from './colours';
import { type Ask, paint } from './paint';
import { sourceOf } from './pictures';

const ask = (kind: BackgroundKind, more: Partial<Ask> = {}): Ask => ({
  kind,
  colours: coloursOf(kind)[0] ?? 'blue',
  seed: 7,
  width: 480,
  height: 270,
  ...more,
});

/** The picture as `columns` by `rows` even patches, three numbers each: what is left of it from the last row. */
function fromAfar(asked: Ask, columns: number, rows: number): number[] {
  const { width, height } = asked;
  const pixels = paint(asked);
  const sums = new Array<number>(columns * rows * 3).fill(0);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const patch = Math.floor((y * rows) / height) * columns + Math.floor((x * columns) / width);
      for (let c = 0; c < 3; c++)
        sums[patch * 3 + c] = (sums[patch * 3 + c] ?? 0) + (pixels[(y * width + x) * 4 + c] ?? 0);
    }
  return sums.map((sum) => (sum * columns * rows) / (width * height));
}

const apart = (a: number[], b: number[]) =>
  a.reduce((sum, v, i) => sum + Math.abs(v - (b[i] ?? 0)), 0) / a.length;

describe('a painted background', () => {
  it('is the same picture for the same wish, and another for another number', () => {
    for (const kind of ['felt', 'water', 'painting'] as const) {
      const once = paint(ask(kind));
      expect(paint(ask(kind))).toEqual(once);
      expect(paint(ask(kind, { seed: 8 }))).not.toEqual(once);
    }
  });

  /** Each place of the middle, `part` of the picture each way. */
  function* middle({ width, height }: Ask, part: number): Generator<[at: number, x: number, y: number]> {
    const edge = (1 - part) / 2;
    for (let y = Math.ceil(height * edge); y < height * (1 - edge); y++)
      for (let x = Math.ceil(width * edge); x < width * (1 - edge); x++) yield [(y * width + x) * 4, x, y];
  }

  /** How much of the middle its words read on at 7:1, before their own shadow is counted: 0 to 1. */
  const reads = (asked: Ask, pixels: Uint8ClampedArray, part: number): number => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) =>
      Number.parseInt(WORDS[wordsOn(asked.colours)].slice(i, i + 2), 16),
    );
    const words = brightness(r, g, b) + 0.05;
    let read = 0;
    let places = 0;
    for (const [i] of middle(asked, part)) {
      const ground = brightness(pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0) + 0.05;
      places++;
      if (Math.max(words / ground, ground / words) >= 7) read++;
    }
    return read / places;
  };

  /** How much of it is green, olive to teal: a colour the owner keeps out. */
  const green = (pixels: Uint8ClampedArray): number => {
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const [r = 0, g = 0, b = 0] = pixels.subarray(i, i + 3);
      const most = Math.max(r, g, b);
      const colour = most - Math.min(r, g, b);
      if (most <= 36 || colour <= 14) continue;
      const hue = most === r ? (g - b) / colour : most === g ? 2 + (b - r) / colour : 4 + (r - g) / colour;
      if (hue > 0.78 && hue < 3.17) count++;
    }
    return (count * 4) / pixels.length;
  };

  it.each(BACKGROUND_KINDS)(
    '%s: words read at 7:1 all over its middle 60 %, in every colour, and none is green',
    (kind) => {
      for (const colours of coloursOf(kind)) {
        const asked = ask(kind, { colours, width: 640, height: 360 });
        const pixels = paint(asked);
        expect(reads(asked, pixels, 0.6), colours).toBe(1);
        expect(reads(asked, pixels, 2 / 3), colours).toBeGreaterThanOrEqual(0.95);
        expect(green(pixels), colours).toBeLessThan(0.01);
      }
    },
  );

  it.each(FROM_A_PICTURE)(
    '%s: words read as well on it made from a picture, all light in its middle',
    (kind) => {
      const side = 90;
      const photo = new Uint8ClampedArray(side * side * 4).map((_, i) => {
        const [x, y] = [(i >> 2) % side, Math.floor((i >> 2) / side)];
        return x > 10 && x < 80 && y > 10 && y < 80 ? 255 - (i % 4) * 9 : 60 + ((x * 7 + y) % 40);
      });
      const source = sourceOf(photo, side, side);
      for (const colours of coloursOf(kind)) {
        const asked = ask(kind, { colours, width: 640, height: 360, source });
        const pixels = paint(asked);
        expect(reads(asked, pixels, 0.6), colours).toBe(1);
        expect(reads(asked, pixels, 2 / 3), colours).toBeGreaterThanOrEqual(0.95);
      }
    },
  );

  it.each(['mosaic', 'letters'] as const)(
    '%s: its flowers, rings and ridges keep clear of the words',
    (kind) => {
      for (const seed of [7, 8, 9]) {
        const asked = ask(kind, { seed, width: 640, height: 360 });
        const pixels = paint(asked);
        const patches = new Map<string, number[]>();
        for (const [i, x, y] of middle(asked, 0.6)) {
          const key = `${String(x >> 5)} ${String(y >> 5)}`;
          const patch = patches.get(key) ?? [];
          patch.push(((pixels[i] ?? 0) + (pixels[i + 1] ?? 0) + (pixels[i + 2] ?? 0)) / 3);
          patches.set(key, patch);
        }
        const tones = [...patches.values()].map((p) => p.reduce((sum, v) => sum + v, 0) / p.length);
        expect(Math.max(...tones) - Math.min(...tones)).toBeLessThan(20);
      }
    },
  );

  it.each(BACKGROUND_KINDS)('%s: its tile shows the picture the hall gets', (kind) => {
    const tile = fromAfar(ask(kind), 24, 9);
    const hall = fromAfar(ask(kind, { width: 1920, height: 1080 }), 24, 9);
    expect(apart(tile, hall)).toBeLessThan(4);
  });

  it('is told from every other from afar, as the window opens', () => {
    const seen = BACKGROUND_KINDS.map((kind) => ({ kind, patches: fromAfar(ask(kind), 16, 9) }));
    for (const [i, a] of seen.entries())
      for (const b of seen.slice(i + 1))
        expect(apart(a.patches, b.patches), `${a.kind} and ${b.kind}`).toBeGreaterThan(6);
  });

  it.each(BACKGROUND_KINDS)('%s: another one is plainly another', (kind) => {
    expect(apart(fromAfar(ask(kind), 24, 9), fromAfar(ask(kind, { seed: 8 }), 24, 9))).toBeGreaterThan(4);
  });

  it('says how far it is, from nothing to all of it, never back', () => {
    const parts: number[] = [];
    paint(ask('felt'), (part) => parts.push(part));
    expect(parts.at(-1)).toBe(1);
    expect(parts).toEqual([...parts].sort((a, b) => a - b));
    expect(parts[0]).toBeGreaterThanOrEqual(0);
  });

  it('fits a wall twice as wide and a screen on its side', () => {
    for (const [width, height] of [
      [960, 270],
      [270, 480],
    ] as const)
      expect(paint(ask('blueprint', { width, height }))).toHaveLength(width * height * 4);
  });
});
