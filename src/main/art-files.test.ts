import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ART_SHIFT } from '../shared/art-places';
import { decodePng } from '../../tests/e2e/png-decode';

/*
 * Drashti's own art (alpha.28, ui29 P13; src/renderer/src/ui/Art.tsx): every slot it names has its files, at 1x and 2x, light and dark (the
 * opening's dark only), small enough to load at once, and nothing else is in the folder. About's lamps are four WebP
 * pictures since alpha.31, each for every sharpness; how they look: main/ui-art/about-lamps.test.ts.
 */
const FOLDER = join(__dirname, '..', 'renderer', 'src', 'assets', 'art');
const SLOTS = ['emblem-topbar', 'emblem-welcome', 'emblem-opening', 'empty', 'empty-compact', 'empty-start'];
const LAMPS = ['dark', 'light', 'lit-dark', 'lit-light'].map((name) => `about-${name}.webp`);
const DARK_ONLY = ['emblem-opening'];

describe('Drashti’s art files', () => {
  const wanted = SLOTS.flatMap((slot) =>
    (DARK_ONLY.includes(slot) ? ['dark'] : ['light', 'dark']).flatMap((theme) =>
      [1, 2].map((scale) => `${slot}-${theme}@${String(scale)}x.png`),
    ),
  );

  it('has every slot at 1x and 2x, in its themes', () => {
    for (const name of wanted) expect(existsSync(join(FOLDER, name)), name).toBe(true);
  });

  it('holds those files, About’s four and no others, each under 40 KB (About’s under 60)', () => {
    expect(readdirSync(FOLDER).sort()).toEqual([...wanted, ...LAMPS].sort());
    for (const name of wanted) expect(statSync(join(FOLDER, name)).size, name).toBeLessThan(40 * 1024);
    for (const name of LAMPS) expect(statSync(join(FOLDER, name)).size, name).toBeLessThan(60 * 1024);
  });

  /*
   * The bowl in throne gold (P13c; the owner, 10 Dec 2026: "Yes, gold bowl (Recommended)"): #927654 in light, #b39565
   * in dark, measured from the throne in his opening photo. Blender shades each surface by scaling its colour in linear
   * light (tools/ui-art on s60-a28-uiart), so the bowl's chromaticity (r and g of r + g + b) is its colour's on every
   * pixel: the median over the lamp's body, leaving out its saffron flame, its leaves, and the dark oil and wick.
   */
  it('draws the bowl in throne gold', () => {
    const gold = { light: [0.516, 0.325], dark: [0.511, 0.341] };
    const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
    const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
    for (const name of wanted) {
      const { rgba } = decodePng(readFileSync(join(FOLDER, name)));
      const rs: number[] = [];
      const gs: number[] = [];
      for (let i = 0; i < rgba.length; i += 4) {
        const [r = 0, g = 0, b = 0, a = 0] = rgba.subarray(i, i + 4);
        const max = Math.max(r, g, b);
        const d = max - Math.min(r, g, b);
        const hue =
          d === 0 ? 0 : max === r ? (((g - b) / d + 6) % 6) * 60 : max === g ? ((b - r) / d + 2) * 60 : 0;
        const flame = hue >= 22 && hue <= 48 && d / max > 0.55 && max > 204;
        if (a < 250 || max <= 76 || flame || (hue > 60 && hue < 200)) continue;
        const sum = lin(r) + lin(g) + lin(b);
        rs.push(lin(r) / sum);
        gs.push(lin(g) / sum);
      }
      const [r = 0, g = 0] = name.includes('-dark@') ? gold.dark : gold.light;
      expect(Math.abs(median(rs) - r), `${name} r`).toBeLessThan(0.02);
      expect(Math.abs(median(gs) - g), `${name} g`).toBeLessThan(0.02);
    }
  });

  /*
   * The unlit lamp's pictures stand where its drawing stood (alpha.28 P13): its places pull the lamp up by the room over
   * its wick (ui-centre11's -mt), so a picture with its drawing centred in its box is drawn down it by ART_SHIFT, a
   * transform: its foot is where the drawing's foot was, within a pixel, and the words below keep their distance. The
   * drawing (ui/Mark.tsx UnlitLamp): viewBox 240 470 544 410 fitted in its square, the bowl's foot at 852 plus half its
   * 22 stroke.
   */
  it('draws each unlit picture down its box so its foot is where the drawing’s was', () => {
    const sizes = { empty: 64, 'empty-compact': 44, 'empty-start': 72 } as const;
    for (const [slot, size] of Object.entries(sizes) as [keyof typeof sizes, number][]) {
      const scale = size / 544;
      const foot = (852 + 11 - 470) * scale + (size - 410 * scale) / 2;
      for (const theme of ['light', 'dark']) {
        const name = `${slot}-${theme}@1x.png`;
        const { width, rgba } = decodePng(readFileSync(join(FOLDER, name)));
        let bottom = 0;
        for (let i = 3; i < rgba.length; i += 4)
          if ((rgba[i] ?? 0) > 128) bottom = Math.floor((i - 3) / 4 / width) + 1;
        expect(Math.abs(bottom + ART_SHIFT[slot] - foot), name).toBeLessThanOrEqual(1);
      }
    }
  });
});
