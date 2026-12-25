import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { familiesIn, STUDIO_FAMILIES } from '../../../../src/shared/words/font-families';

/*
 * R03 (alpha.27, U3): the operator window's own words' font list, styles/app.css --font-sans, holds the bundled Noto
 * and none of the studio's fonts, so what measures its own words may ignore an arrival of the studio's faces alone
 * (render/letters/font-arrivals.ts, exceptStudioFaces). Read here from the source, as
 * motion.test.ts and contrast.test.ts read app.css: a renderer's tests have no Node. The renderer's own font lists are
 * checked in render/letters/font-arrivals.test.ts. The list is read with the renderer's own familiesIn and the studio's families
 * are its STUDIO_FAMILIES (shared/words/font-families.ts), so this reads it as the window does (r03-refits N2).
 */

const CSS = readFileSync(
  join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'styles', 'app.css'),
  'utf8',
);

describe('the operator window’s own words’ fonts (--font-sans)', () => {
  it('hold the bundled Noto Sans and none of the studio’s fonts', () => {
    const list = /--font-sans:\s*([^;]+);/u.exec(CSS)?.[1];
    expect(list, '--font-sans in styles/app.css').toBeDefined();
    const families = familiesIn([list ?? '']);
    expect(families.has('noto sans'), list).toBe(true);
    // The studio's families: the fonts render/letters/studio-fonts.ts loads in each window once it has drawn.
    expect(STUDIO_FAMILIES.size).toBeGreaterThan(0);
    for (const family of families) expect(STUDIO_FAMILIES.has(family), family).toBe(false);
  });
});
