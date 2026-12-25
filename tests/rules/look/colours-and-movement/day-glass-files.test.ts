import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CELLS, SHEET } from '../../../../src/renderer/src/ui/switches/day-sheet';

/* The sun switch's glass (alpha.31): one still picture at two sizes, drawn by tools/ui-art/day-glass.mjs. */
const RENDERER = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
const FOLDER = join(RENDERER, 'assets', 'day');
/** Pixels to a hundredth of the pill's height, at two to one: it is 32 px high in the top bar, 104 in Appearance. */
const SIZES = { 'glass.webp': 0.64, 'glass-large.webp': 2.08 };

/** Width and height of a WebP packed without loss: a thin line of gold keeps its colour only there. */
function sizeOf(file: string): [number, number] {
  const head = readFileSync(join(FOLDER, file)).subarray(0, 30);
  expect(head.toString('latin1', 8, 16), file).toBe('WEBPVP8L');
  const bits = head.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

describe('the picture the sun switch’s glass lies on', () => {
  it('is those two files, each as large as its sheet, and small to bring', () => {
    expect(readdirSync(FOLDER).sort()).toEqual(Object.keys(SIZES).sort());
    for (const [file, scale] of Object.entries(SIZES)) {
      expect(sizeOf(file), file).toEqual(SHEET.map((side) => side * scale));
      expect(readFileSync(join(FOLDER, file)).length, file).toBeLessThan(352 * 1024);
    }
  });

  it('has every part on whole pixels, inside the sheet and clear of the others', () => {
    const cells = Object.entries(CELLS);
    for (const [part, [x, y, wide, high]] of cells) {
      for (const scale of Object.values(SIZES))
        for (const side of [x, y])
          expect(Math.abs(side * scale - Math.round(side * scale)), part).toBeLessThan(1e-6);
      expect(x + wide <= SHEET[0] && y + high <= SHEET[1], part).toBe(true);
      for (const [other, [left, top, w, h]] of cells)
        if (other !== part)
          expect(
            x >= left + w || left >= x + wide || y >= top + h || top >= y + high,
            `${part}, ${other}`,
          ).toBe(true);
    }
  });

  it('leaves the window nothing to draw with a gradient, a blur or a filter', () => {
    const drawing = readFileSync(join(RENDERER, 'ui', 'switches', 'DayGlass.tsx'), 'utf8');
    expect(drawing).not.toMatch(/Gradient|<filter|<stop\b|blur\(/u);
  });
});
