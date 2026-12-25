import type { Page } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  makeTestDeck,
  placeholderDeckMedia,
  type TestDeckSlide,
} from '../../../src/main/import/testing/make-deck';
import { drawPicture } from '../helpers/shows/placeholder-slides';

/*
 * PowerPoint files as a mandir's volunteer has them (alpha.31, the slide editor): a heading and a few points on each
 * slide, every third one with a picture beside its words, white and dark grounds in turn. Made up: placeholder words,
 * drawn pictures. No animation, so every slide opens for editing at once.
 */

const INCH = 914_400;
/** The wrong letter a volunteer mends: "Welcom". */
export const TYPO = 'Welcom everybody to the placeholder hall';

export function volunteerSlides(count: number): TestDeckSlide[] {
  return Array.from({ length: count }, (_, i) => {
    const dark = i % 2 === 1;
    const ink = dark ? 'FFFFFF' : '1F2937';
    const picture = i % 3 === 2;
    const n = String(i + 1);
    return {
      key: `slide-${n}`,
      bg: dark ? '1B2A4A' : 'FFFFFF',
      transition: { kind: '', dur: 0 },
      notes: `Placeholder notes ${n}`,
      shapes: [
        {
          id: 2,
          type: 'text' as const,
          name: `Title ${n}`,
          x: 0.7 * INCH,
          y: 0.5 * INCH,
          w: 11.9 * INCH,
          h: 1.2 * INCH,
          paras: [{ text: i === 0 ? TYPO : `Placeholder heading ${n}`, size: 44, bold: true, color: ink }],
        },
        {
          id: 3,
          type: 'text' as const,
          name: `Points ${n}`,
          x: 0.7 * INCH,
          y: 2.1 * INCH,
          w: (picture ? 6 : 11.9) * INCH,
          h: 4.2 * INCH,
          paras: ['First', 'Second', 'Third'].map((nth) => ({
            text: `${nth} placeholder point of slide ${n}`,
            size: 28,
            color: ink,
            bullet: true,
          })),
        },
        ...(picture
          ? [
              {
                id: 4,
                type: 'pic' as const,
                name: `Picture ${n}`,
                media: 'pic1' as const,
                x: 7.2 * INCH,
                y: 2.1 * INCH,
                w: 5.4 * INCH,
                h: 3.6 * INCH,
              },
            ]
          : []),
      ],
      effects: [],
    };
  });
}

/** A picture as a phone takes one, near enough: a sky, a sun, a house and the ground, drawn in the page. */
export const drawScene = (page: Page, file: string) =>
  drawPicture(
    page,
    file,
    [
      { x: 0, y: 0, width: 1, height: 0.62, rgb: '118,170,214' },
      { x: 0.7, y: 0.12, width: 0.14, height: 0.2, rgb: '250,214,120' },
      { x: 0, y: 0.62, width: 1, height: 0.38, rgb: '176,122,74' },
      { x: 0.18, y: 0.34, width: 0.3, height: 0.36, rgb: '232,226,214' },
      { x: 0.28, y: 0.2, width: 0.1, height: 0.16, rgb: '214,120,52' },
    ],
    { width: 1200, height: 800 },
  );

/** The deck as a file, and a picture beside it to put in. */
export async function volunteerDeck(
  page: Page,
  name: string,
  count: number,
): Promise<{ file: string; picture: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-editor31-'));
  const picture = await drawScene(page, join(dir, 'Placeholder hall.png'));
  const file = join(dir, `${name}.pptx`);
  writeFileSync(
    file,
    makeTestDeck(volunteerSlides(count), { ...placeholderDeckMedia(), pic1: readFileSync(picture) }),
  );
  return { file, picture };
}
