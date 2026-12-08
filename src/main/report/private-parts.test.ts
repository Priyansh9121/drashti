import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CapturedPicture } from '../../shared/pdf-copy';
import { REPORT_PRIVATE_ATTR } from '../../shared/report-private';
import {
  blankPrivateParts,
  blankPrivatePartsInBlocks,
  JPEG_BLOCK,
  PRIVATE_PARTS_SCRIPT,
  type PrivateParts,
  readPrivateParts,
  takePrivately,
} from './private-parts';

/*
 * Report a Problem's picture of the operator window never shows the chat's words or names (alpha.23, QA23-CHAT-1
 * Safety): what the page marks with REPORT_PRIVATE_ATTR is blanked in the pixels before the report holds them.
 */

/** A picture of one colour: every pixel [10, 200, 30, 255]. */
const picture = (width: number, height: number): CapturedPicture => {
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([10, 200, 30, 255], i);
  return { width, height, pixels, order: 'bgra' };
};

const at = (p: CapturedPicture, x: number, y: number) => [
  ...p.pixels.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 4),
];
const ORIGINAL = [10, 200, 30, 255];

/** How many pixels are no longer the original colour. */
const changed = (p: CapturedPicture) => {
  let n = 0;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (at(p, x, y)[1] !== 200) n++;
  return n;
};

describe('the parts of a window kept out of Report a Problem’s picture', () => {
  it('blanks each marked box, with a margin, and nothing else', () => {
    const p = picture(100, 80);
    const parts: PrivateParts = { width: 100, height: 80, rects: [[20, 10, 30, 20]] };
    const out = blankPrivateParts(p, [parts]);
    // Inside, and just outside (the margin), blanked; further out, as it was.
    expect(at(out, 20, 10)).not.toEqual(ORIGINAL);
    expect(at(out, 49, 29)).not.toEqual(ORIGINAL);
    expect(at(out, 18, 8)).not.toEqual(ORIGINAL);
    expect(at(out, 10, 10)).toEqual(ORIGINAL);
    expect(at(out, 60, 50)).toEqual(ORIGINAL);
    // Opaque, so nothing shows through.
    expect(at(out, 25, 15)[3]).toBe(255);
    // The picture given is left as it was (the caller's copy).
    expect(changed(p)).toBe(0);
  });

  it('maps the page’s boxes onto the picture’s pixels (a Retina window’s picture is twice the page)', () => {
    const p = picture(200, 160);
    const out = blankPrivateParts(p, [{ width: 100, height: 80, rects: [[20, 10, 30, 20]] }]);
    expect(at(out, 40, 20)).not.toEqual(ORIGINAL);
    expect(at(out, 99, 59)).not.toEqual(ORIGINAL);
    expect(at(out, 30, 20)).toEqual(ORIGINAL);
    expect(at(out, 110, 70)).toEqual(ORIGINAL);
  });

  it('blanks the boxes read before and after the picture was taken (the section moved meanwhile)', () => {
    const out = blankPrivateParts(picture(100, 80), [
      { width: 100, height: 80, rects: [[0, 0, 10, 10]] },
      { width: 100, height: 80, rects: [[60, 40, 10, 10]] },
    ]);
    expect(at(out, 5, 5)).not.toEqual(ORIGINAL);
    expect(at(out, 65, 45)).not.toEqual(ORIGINAL);
    expect(at(out, 35, 25)).toEqual(ORIGINAL);
  });

  it('keeps a box partly off the window within the picture, and ignores empty ones', () => {
    const out = blankPrivateParts(picture(50, 40), [
      {
        width: 50,
        height: 40,
        rects: [
          [-30, -30, 40, 40],
          [45, 35, 100, 100],
          [20, 20, 0, 0],
        ],
      },
    ]);
    expect(at(out, 0, 0)).not.toEqual(ORIGINAL);
    expect(at(out, 49, 39)).not.toEqual(ORIGINAL);
    expect(at(out, 20, 20)).toEqual(ORIGINAL);
  });

  /** Each JPEG block of the picture is blanked whole or not at all. */
  const wholeBlocks = (p: CapturedPicture) => {
    for (let by = 0; by < p.height; by += JPEG_BLOCK)
      for (let bx = 0; bx < p.width; bx += JPEG_BLOCK) {
        const kinds = new Set<boolean>();
        for (let y = by; y < Math.min(p.height, by + JPEG_BLOCK); y++)
          for (let x = bx; x < Math.min(p.width, bx + JPEG_BLOCK); x++) kinds.add(at(p, x, y)[1] === 200);
        if (kinds.size !== 1) return `block at ${String(bx)},${String(by)} is part blanked`;
      }
    return 'whole';
  };

  // The small copy beside the tick is a JPEG at quality 70 (rc1 run 48043492249, wifi-qr.spec.ts:361 read 14 off grey
  // inside the Wi-Fi card against 12): its blocks straddling a blanked box's edge ring into the box. Blanked out to
  // whole 16-pixel blocks (a 4:2:0 JPEG's largest), a box's blocks are flat grey and come back exactly grey.
  it('blanks each box in the small copy out to whole JPEG blocks, and nothing past them', () => {
    expect(JPEG_BLOCK).toBe(16);
    const p = picture(64, 48);
    const out = blankPrivatePartsInBlocks(p, [{ width: 64, height: 48, rects: [[20, 5, 10, 10]] }]);
    // With its margin the box is x 18–31, y 3–16: out to the blocks x 16–31, y 0–31.
    expect(at(out, 16, 0)).toEqual([128, 128, 128, 255]);
    expect(at(out, 31, 31)).toEqual([128, 128, 128, 255]);
    expect(at(out, 15, 10)).toEqual(ORIGINAL);
    expect(at(out, 32, 10)).toEqual(ORIGINAL);
    expect(at(out, 20, 32)).toEqual(ORIGINAL);
    expect(changed(out)).toBe(16 * 32);
    expect(wholeBlocks(out)).toBe('whole');
    expect(changed(p)).toBe(0);
  });

  it('maps the page’s boxes onto the small copy’s pixels, and keeps the blocks within it', () => {
    // A window of 1000 × 625 points as a 320-pixel copy: the box 400–600 × 100–400 is 128–192 × 32–128 there.
    const out = blankPrivatePartsInBlocks(picture(320, 200), [
      { width: 1000, height: 625, rects: [[400, 100, 200, 300]] },
    ]);
    expect(at(out, 112, 16)).toEqual([128, 128, 128, 255]);
    expect(at(out, 207, 143)).toEqual([128, 128, 128, 255]);
    expect(at(out, 111, 50)).toEqual(ORIGINAL);
    expect(at(out, 208, 50)).toEqual(ORIGINAL);
    expect(at(out, 150, 15)).toEqual(ORIGINAL);
    expect(at(out, 150, 144)).toEqual(ORIGINAL);
    expect(wholeBlocks(out)).toBe('whole');
    // A box at the copy's edge: its blocks end where the copy does.
    const edge = blankPrivatePartsInBlocks(picture(40, 20), [
      { width: 40, height: 20, rects: [[30, 10, 20, 20]] },
    ]);
    expect(at(edge, 39, 19)).toEqual([128, 128, 128, 255]);
    expect(at(edge, 16, 0)).toEqual([128, 128, 128, 255]);
    expect(at(edge, 15, 5)).toEqual(ORIGINAL);
    expect(changed(edge)).toBe(24 * 20);
  });

  it('the operator window’s small copy is encoded from pixels blanked out to whole blocks', () => {
    const source = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const start = source.indexOf('const captureOperator = async');
    const capture = source.slice(start, source.indexOf('const notLetIn', start));
    expect(start).toBeGreaterThan(-1);
    expect(capture).toContain('blankPrivatePartsInBlocks(');
    expect(capture).toContain('.toJPEG(70)');
    expect(capture).not.toMatch(/resize\([^)]*\)\.toJPEG/);
  });

  it('reads only what the page script answers in its own form', () => {
    expect(readPrivateParts({ width: 100, height: 80, rects: [[1, 2, 3, 4]] })).toEqual({
      width: 100,
      height: 80,
      rects: [[1, 2, 3, 4]],
    });
    expect(readPrivateParts({ width: 100, height: 80, rects: [] })).toEqual({
      width: 100,
      height: 80,
      rects: [],
    });
    for (const bad of [
      null,
      'x',
      { width: 0, height: 80, rects: [] },
      { width: 100, height: Number.NaN, rects: [] },
      { width: 100, height: 80 },
      { width: 100, height: 80, rects: [[1, 2, 3]] },
      { width: 100, height: 80, rects: [[1, 2, 3, Number.POSITIVE_INFINITY]] },
      { width: 100, height: 80, rects: Array.from({ length: 5001 }, () => [0, 0, 1, 1]) },
    ])
      expect(readPrivateParts(bad), JSON.stringify(bad)).toBeNull();
  });

  it('the page script looks for the shared attribute and answers the viewport and boxes', () => {
    expect(PRIVATE_PARTS_SCRIPT).toContain(`[${REPORT_PRIVATE_ATTR}]`);
    expect(PRIVATE_PARTS_SCRIPT).toContain('getBoundingClientRect');
    expect(PRIVATE_PARTS_SCRIPT).toContain('innerWidth');
  });

  it('takes the picture between two reads of the marked parts, and gives no picture when either read fails', async () => {
    const steps: string[] = [];
    const parts = { width: 10, height: 10, rects: [[1, 1, 2, 2]] };
    const got = await takePrivately(
      () => {
        steps.push('read');
        return Promise.resolve(parts);
      },
      () => {
        steps.push('take');
        return Promise.resolve('the picture');
      },
    );
    expect(steps).toEqual(['read', 'take', 'read']);
    expect(got).toEqual({ taken: 'the picture', parts: [parts, parts] });

    let reads = 0;
    const failsAfter = await takePrivately(
      () => Promise.resolve(++reads === 1 ? parts : 'not parts'),
      () => Promise.resolve('the picture'),
    );
    expect(failsAfter).toBeNull();
    const throwsBefore = await takePrivately(
      () => Promise.reject(new Error('the page is gone')),
      () => Promise.resolve('the picture'),
    );
    expect(throwsBefore).toBeNull();
    const noPicture = await takePrivately(
      () => Promise.resolve(parts),
      () => Promise.resolve(null),
    );
    expect(noPicture).toBeNull();
  });
});
