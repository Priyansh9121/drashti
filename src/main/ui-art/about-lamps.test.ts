import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ffmpegHere, testFfmpeg } from '../testing/processes/ffmpeg-here';

/*
 * About's three lamps (alpha.31), rendered in Blender (tools/ui-art/build_about_lamps.py): for a dark look and a light
 * one the lamps not lit yet, and the same three lit, side by side. What was asked of the drawn ones is asked of these
 * (ui-art.test.ts; their files and sizes: tests/rules/code/art-files.test.ts): transparency, nothing cut off, the bowls in the
 * owner's throne gold, no red, a saffron flame where a lamp is lit and none where it is not. And no green (their mango
 * leaves went, 25 Dec 2026).
 */
const ART = join(__dirname, '../../renderer/src/assets/art');
const ffmpeg = testFfmpeg({ linux: true });
const HIGH = 675;
/** Above every bowl's rim: only a flame stands here (the petals below are as bright). */
const RIMS = 220;
const files = (['dark', 'light'] as const).flatMap((theme) => [
  { file: `about-${theme}.webp`, wide: 1200, lit: false },
  { file: `about-lit-${theme}.webp`, wide: 1320, lit: true },
]);

/** The picture's red, green, blue and alpha, pixel by pixel. */
function pixels(file: string): Buffer {
  const read = ['-v', 'error', '-i', join(ART, file), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'];
  return execFileSync(ffmpeg, read, { maxBuffer: 8 * 1024 * 1024 });
}

/** Hue in degrees, saturation and value from 0 to 1. */
function hsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  const h = d === 0 ? 0 : v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return { h: (h * 60 + 360) % 360, s: v === 0 ? 0 : d / v, v: v / 255 };
}

describe.skipIf(!ffmpegHere(ffmpeg))('About’s lamps, as they look', () => {
  it.each(files)('$file: its size, clear at every edge, no red and no green, a flame if it is lit', (one) => {
    const { file, wide, lit } = one;
    const rgba = pixels(file);
    expect(rgba.length, 'its size').toBe(wide * HIGH * 4);
    const alpha = (x: number, y: number) => rgba[(y * wide + x) * 4 + 3] ?? 0;
    let edge = 0;
    for (let x = 0; x < wide; x++) edge = Math.max(edge, alpha(x, 0), alpha(x, HIGH - 1));
    for (let y = 0; y < HIGH; y++) edge = Math.max(edge, alpha(0, y), alpha(wide - 1, y));
    expect(edge, 'at its edge').toBeLessThanOrEqual(8);
    const found = { solid: 0, red: 0, green: 0, above: 0, flame: 0 };
    for (let i = 0; i < rgba.length; i += 4) {
      if ((rgba[i + 3] ?? 0) < 160) continue;
      found.solid++;
      const { h, s, v } = hsv(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0);
      if ((h < 12 || h > 330) && s > 0.45 && v > 0.35) found.red++;
      if (h > 60 && h < 200 && s > 0.2 && v > 0.2) found.green++;
      if (i / 4 / wide >= RIMS) continue;
      found.above++;
      if (h >= 22 && h <= 48 && s > 0.55 && v > 0.8) found.flame++;
    }
    expect(found.solid / (wide * HIGH), 'drawn').toBeGreaterThan(0.05);
    expect(found.red / found.solid, 'red').toBeLessThan(0.005);
    expect(found.green / found.solid, 'green').toBeLessThan(0.005);
    if (lit) expect(found.flame / found.solid, 'flame').toBeGreaterThan(0.01);
    else expect(found.above, 'above the unlit bowls').toBe(0);
  });

  // The owner, 10 Dec 2026: "Yes, gold bowl (Recommended)". The gold and the measure of it are ui-art.test.ts's; a
  // lit lamp's bowl has its flame's glow on it, so the unlit ones are measured.
  it.each([
    ['about-light.webp', 0.516, 0.325],
    ['about-dark.webp', 0.511, 0.341],
  ])('%s: its bowls are the throne gold', (file, red, green) => {
    const linear = (c: number) => (c <= 10 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
    const rgba = pixels(file);
    const reds: number[] = [];
    const greens: number[] = [];
    for (let i = 0; i < rgba.length; i += 4) {
      if ((rgba[i + 3] ?? 0) < 250) continue;
      const [r, g, b] = [rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0];
      const { h, s, v } = hsv(r, g, b);
      // The petals and the dark inside a bowl are not its body.
      if ((h >= 22 && h <= 48 && s > 0.55 && v > 0.8) || (h > 60 && h < 200) || v <= 0.3) continue;
      const sum = linear(r) + linear(g) + linear(b);
      reds.push(linear(r) / sum);
      greens.push(linear(g) / sum);
    }
    const median = (all: number[]) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
    expect(Math.abs(median(reds) - red), 'red').toBeLessThan(0.02);
    expect(Math.abs(median(greens) - green), 'green').toBeLessThan(0.02);
  });
});
