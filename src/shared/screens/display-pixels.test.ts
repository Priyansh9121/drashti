import { describe, expect, it } from 'vitest';
import { pixelsOf } from './display-pixels';

const SIZES = [
  [1366, 768],
  [1280, 800],
  [1440, 900],
  [1600, 900],
  [1680, 1050],
  [1920, 1080],
  [1920, 1200],
  [2256, 1504],
  [2560, 1440],
  [2560, 1600],
  [2560, 1100],
  [1920, 1300],
  [2560, 1700],
  [2880, 1620],
  [2880, 1800],
  [3840, 2160],
] as const;
/** Points as Chromium has them for a display so many pixels long, `from` pixels on: each edge by itself, outwards. */
const points = (from: number, long: number, scale: number) =>
  Math.ceil((from + long) / scale) - Math.floor(from / scale);

describe('a display’s pixels', () => {
  it.each([1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3])(
    'on Windows at scale %f: the very size it has, wherever it stands',
    (scale) => {
      for (const from of [0, 1366, 1920])
        for (const [width, height] of SIZES)
          expect([
            pixelsOf(points(from, width, scale), scale, true),
            pixelsOf(points(0, height, scale), scale, true),
          ]).toEqual([width, height]);
    },
  );

  it('elsewhere its points times its scale, as ever', () => {
    expect(pixelsOf(1055, 1, false)).toBe(1055);
    expect(pixelsOf(1055, 2, false)).toBe(2110);
  });
});
