import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * s60-video4k2: a background video's copy in the operator window's previews (LIVE, a Screens card) is held still while
 * it is a picture of 3840 × 2160 pixels or more that one of this computer's screens shows (render/still-copy.ts). The
 * copy knows it is such a preview by its Scene's cueStartFirst (render/BackgroundMedia.tsx passes it to VideoSlot as
 * `preview`), which only those two previews set (QA23-CUELIVE-1). This guard reads the source, as motion.test.ts and
 * look-depth.test.ts do (a renderer's tests have no Node): a screen, the stage's audience box or the stream's page that
 * set it would stand still on the audience.
 */

const renderer = join(__dirname, '..', 'renderer', 'src');
/** Every .tsx file under `dir`. */
function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return tsxFiles(path);
    return name.endsWith('.tsx') && !name.includes('.test.') ? [path] : [];
  });
}

describe("the still copy's preview flag (s60-video4k2)", () => {
  it("only the operator window's LIVE and Screens card Scenes set cueStartFirst", () => {
    const setters = tsxFiles(renderer)
      .filter((path) => !relative(renderer, path).startsWith('render'))
      .filter((path) => /^\s*cueStartFirst(\s*$|=)/mu.test(readFileSync(path, 'utf8')))
      .map((path) => relative(renderer, path).split('\\').join('/'))
      .sort();
    expect(setters).toEqual(['operator/LivePreview.tsx', 'screens/ScreenCards.tsx']);
  });
  it('the background passes it on as the copy being a preview, and nothing else asks a copy to stand still', () => {
    const background = readFileSync(join(renderer, 'render', 'BackgroundMedia.tsx'), 'utf8');
    expect(background).toMatch(/preview=\{cueStartFirst\}/u);
    const askers = tsxFiles(renderer)
      .filter((path) => /\bholdsStill\(/u.test(readFileSync(path, 'utf8')))
      .map((path) => relative(renderer, path).split('\\').join('/'));
    expect(askers).toEqual(['render/BackgroundMedia.tsx']);
  });
});
