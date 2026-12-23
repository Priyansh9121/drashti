import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * What the operator window draws and nobody is to see stays unseen in a contrast theme too (forced colours: alpha.31's
 * access check). The LIVE warm-up is unseen as black on LIVE's black, but such a theme paints every ground its own
 * colour, while a filter and a part that keeps its own colours stay black: black shapes lay over a white LIVE at a
 * start. So LIVE's box keeps its colours while it warms up, and all that is drawn in it inherits that. The lights are
 * not drawn there at all. Source only: the stills of a start are in the crew's report.
 */
const RENDERER = join(import.meta.dirname, '../renderer/src');
const read = (path: string) => readFileSync(join(RENDERER, path), 'utf8');
const live = read('operator/LivePreview.tsx');

describe('the LIVE warm-up in a contrast theme', () => {
  /** LIVE's box: from the start of its own tag to its end tag, at the same indent. */
  const box = /\n( *)<div\n(?:(?!\n\1<).)*?data-testid="live-preview".*?\n\1<\/div>/su.exec(live)?.[0] ?? '';

  it('keeps LIVE’s black under it for as long as it is drawn, and only so long', () => {
    expect(box).toMatch(/'[^']*\bbg-black\b[^']*'/u);
    expect(box).toMatch(/\n *warming && '[^']*\bforced-colors:forced-color-adjust-none\b[^']*',/u);
  });

  it('draws all of it on that ground: in LIVE’s box, or over it in black covers that keep their colour', () => {
    expect(box).toContain('<PanelWarmUp />');
    expect(box).toMatch(/\{picture\}/u);
    expect(live).toMatch(/const picture = \((?:(?!\n {2}\);).)*<WarmUp\b/su);
    // The two tiles that hang on the page itself (createPortal to document.body).
    const tiles = read('ui/structure-warm-up.tsx').split('data-chip-warm-up=""').slice(1, 3);
    expect(tiles).toHaveLength(2);
    for (const tile of tiles) {
      expect(tile).toMatch(/^\s*data-warm-native-/u);
      expect(tile.slice(0, tile.indexOf('}}'))).toContain("forcedColorAdjust: 'none'");
      expect(tile.match(/background: '#000',\s*opacity: 0\.999/gu)).toHaveLength(2);
    }
  });

  it('gives nothing in it back to the theme', () => {
    for (const path of [
      'operator/PanelWarmUp.tsx',
      'render/WarmUp.tsx',
      'render/LiveAppearanceWarmUp.tsx',
      'ui/structure-warm-up.tsx',
      'ui/small-answers-warm-up.tsx',
    ])
      expect(read(path), path).not.toMatch(/forced-color-adjust-auto|forcedColorAdjust: '(?!none')/u);
  });
});

it('takes the lights of the window and of an edge away in a contrast theme, not only their colours', () => {
  const css = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//gu, '');
  expect(css('styles/light31.css')).toMatch(
    /@media \(forced-colors: active\)[^{]*\{\s*\.light31 \{\s*display: none;/u,
  );
  expect(css('motion/edge-light31.css')).toMatch(
    /@media \(forced-colors: active\) \{\s*\[data-answer-layer31='edge-light'\] \{\s*display: none;/u,
  );
});
