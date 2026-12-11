import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodePng } from '../../../tests/e2e/png-decode';

/*
 * The operator window's art (alpha.28, P13; the owner, 10 Dec 2026: "we use blender to create the best UI AS WELL"):
 * a diya drawn in Blender (tools/ui-art/), one picture per place and theme, at 1x and 2x, for ui29 to wire in
 * (reports/ui29/P13-art-slots.md). Each is a PNG with transparency, small, the lamp whole inside its box, with no red
 * (red means "on the screens now" in Drashti) and, where the lamp is lit, a saffron flame.
 */

const ART = join(__dirname, '../../renderer/src/assets/art');

interface Slot {
  name: string;
  width: number;
  height: number;
  themes: readonly ('light' | 'dark')[];
  lit: boolean;
}

const BOTH = ['light', 'dark'] as const;
const SLOTS: readonly Slot[] = [
  { name: 'emblem-topbar', width: 24, height: 24, themes: BOTH, lit: true },
  { name: 'emblem-welcome', width: 72, height: 72, themes: BOTH, lit: true },
  { name: 'emblem-opening', width: 110, height: 110, themes: ['dark'], lit: true },
  { name: 'empty', width: 64, height: 64, themes: BOTH, lit: false },
  { name: 'empty-compact', width: 44, height: 44, themes: BOTH, lit: false },
  { name: 'empty-start', width: 72, height: 72, themes: BOTH, lit: false },
  { name: 'about', width: 480, height: 270, themes: BOTH, lit: true },
];
const files = SLOTS.flatMap((slot) =>
  slot.themes.flatMap((theme) =>
    ([1, 2] as const).map((scale) => ({
      slot,
      theme,
      scale,
      file: `${slot.name}-${theme}@${String(scale)}x.png`,
    })),
  ),
);

/** Hue (degrees), saturation and value of a pixel, each 0 to 1 but the hue. */
function hsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max === 0 ? 0 : d / max, v: max / 255 };
}

describe('the operator window’s art (P13)', () => {
  it('has every place’s picture, in each theme, at 1x and 2x, and nothing else', () => {
    expect(
      readdirSync(ART)
        .filter((f) => f.endsWith('.png'))
        .sort(),
    ).toEqual(files.map((f) => f.file).sort());
  });

  it('each is a small PNG with transparency, exactly its box’s size, the lamp whole inside it', () => {
    for (const { slot, scale, file } of files) {
      const path = join(ART, file);
      expect(statSync(path).size, file).toBeLessThan(40 * 1024);
      const png = readFileSync(path);
      // Colour type 6: red, green, blue and alpha.
      expect(png[25], file).toBe(6);
      const { width, height, rgba } = decodePng(png);
      expect([width, height], file).toEqual([slot.width * scale, slot.height * scale]);
      const alpha = (x: number, y: number) => rgba[(y * width + x) * 4 + 3] ?? 0;
      // Clear at its corners and all along its edge: nothing cut off.
      let edge = 0;
      for (let x = 0; x < width; x++) edge = Math.max(edge, alpha(x, 0), alpha(x, height - 1));
      for (let y = 0; y < height; y++) edge = Math.max(edge, alpha(0, y), alpha(width - 1, y));
      expect(edge, `${file} edge`).toBeLessThanOrEqual(8);
      // Something is drawn: at least a tenth of the box (the about picture a twentieth).
      let drawn = 0;
      for (let i = 3; i < rgba.length; i += 4) if ((rgba[i] ?? 0) > 128) drawn++;
      expect(drawn / (width * height), `${file} drawn`).toBeGreaterThan(slot.name === 'about' ? 0.05 : 0.1);
    }
  });

  /*
   * The bowl in throne gold (alpha.28 P13c; the owner, 10 Dec 2026: "Yes, gold bowl (Recommended)"): the gold measured
   * from the throne in his opening photo, #927654 with its highlight #b39565 in light, and #b39565 in dark. Each surface
   * is its colour times a shading factor in linear light (tools/ui-art), so its chromaticity there, r and g of r + g + b,
   * is the colour's own on every pixel, lit side or shade: the median over the lamp's body (not its flame, leaves, oil or
   * glow) is the gold's.
   */
  it('draws the bowl in throne gold, light and dark', () => {
    const gold = { light: [0.516, 0.325], dark: [0.511, 0.341] } as const;
    const lin = (c: number) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
    for (const { theme, file } of files) {
      const { rgba } = decodePng(readFileSync(join(ART, file)));
      const rs: number[] = [];
      const gs: number[] = [];
      for (let i = 0; i < rgba.length; i += 4) {
        if ((rgba[i + 3] ?? 0) < 250) continue;
        const [r, g, b] = [rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0];
        const { h, s, v } = hsv(r, g, b);
        // The flame, the leaves, and the oil and wick in the dark of the bowl are not its body.
        if ((h >= 22 && h <= 48 && s > 0.55 && v > 0.8) || (h > 60 && h < 200) || v <= 0.3) continue;
        const sum = lin(r) + lin(g) + lin(b);
        rs.push(lin(r) / sum);
        gs.push(lin(g) / sum);
      }
      const [r, g] = gold[theme];
      expect(Math.abs(median(rs) - r), `${file} r`).toBeLessThan(0.02);
      expect(Math.abs(median(gs) - g), `${file} g`).toBeLessThan(0.02);
    }
  });

  it('has no red, and a saffron flame where the lamp is lit (none where it is not)', () => {
    for (const { slot, file } of files) {
      const { rgba } = decodePng(readFileSync(join(ART, file)));
      let solid = 0;
      let red = 0;
      let flame = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if ((rgba[i + 3] ?? 0) < 160) continue;
        solid++;
        const { h, s, v } = hsv(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0);
        if ((h < 12 || h > 330) && s > 0.45 && v > 0.35) red++;
        if (h >= 22 && h <= 48 && s > 0.55 && v > 0.8) flame++;
      }
      expect(red / solid, `${file} red`).toBeLessThan(0.005);
      if (slot.lit) expect(flame / solid, `${file} flame`).toBeGreaterThan(0.03);
      else expect(flame / solid, `${file} flame`).toBeLessThan(0.01);
    }
  });
});
