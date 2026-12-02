import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOWER_THIRD_FONT_CHOICES } from '../shared/lower-third-fonts';

/*
 * R03 (alpha.27, U3): the operator window's own words' font list, styles/app.css --font-sans, holds the bundled Noto
 * and none of the studio's fonts, so its status bar may ignore an arrival of the studio's faces alone
 * (operator/status-priority.ts, render/font-arrivals.ts exceptStudioFaces). Read here from the source, as
 * motion.test.ts and contrast.test.ts read app.css: a renderer's tests have no Node. The renderer's own font lists are
 * checked in render/font-arrivals.test.ts.
 */

const CSS = readFileSync(join(__dirname, '..', 'renderer', 'src', 'styles', 'app.css'), 'utf8');

/** A family as a font-family list names it and a loaded face does: unquoted, in lower case (render/fonts.ts). */
const familyKey = (name: string): string =>
  name
    .trim()
    .replace(/^["']|["']$/gu, '')
    .trim()
    .toLowerCase();

/** The studio's families (render/fonts.ts STUDIO_FAMILIES): the fonts studio-fonts.ts loads once a window has drawn. */
const STUDIO = new Set(
  LOWER_THIRD_FONT_CHOICES.filter((choice) => choice.bundled === 'studio').flatMap((choice) =>
    choice.families.map(familyKey),
  ),
);

describe('the operator window’s own words’ fonts (--font-sans)', () => {
  it('hold the bundled Noto Sans and none of the studio’s fonts', () => {
    const list = /--font-sans:\s*([^;]+);/u.exec(CSS)?.[1];
    expect(list, '--font-sans in styles/app.css').toBeDefined();
    const families = new Set(
      (list ?? '')
        .split(',')
        .map(familyKey)
        .filter((family) => family !== ''),
    );
    expect(families.has('noto sans'), list).toBe(true);
    expect(STUDIO.size).toBeGreaterThan(0);
    for (const family of families) expect(STUDIO.has(family), family).toBe(false);
  });
});
