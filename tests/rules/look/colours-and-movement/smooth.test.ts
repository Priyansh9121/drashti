import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) =>
  readFileSync(join(import.meta.dirname, '../../../../src/renderer/src/ui', file), 'utf8');
const css = read('movement/smooth.css').replace(/\/\*[\s\S]*?\*\//gu, '');

/** Each rule in the file's one media block: its selector on one line, and what it says. */
const rules = [...css.slice(css.indexOf('@media')).matchAll(/(html[^{}]+)\{([^{}]*)\}/gu)].map((m) => ({
  selector: (m[1] ?? '').trim().replace(/\s+/gu, ' '),
  body: (m[2] ?? '').trim().replace(/\s+/gu, ' '),
}));

describe('alpha.31, smooth in everything: what every control shares', () => {
  it('moves for a real pointer alone, never in Off, reduced motion or a contrast theme, nor on a page the hall sees', () => {
    expect(css).toContain('@media (prefers-reduced-motion: no-preference) and (forced-colors: none)');
    expect(css.match(/@media/gu)).toHaveLength(1);
    expect(rules.length).toBeGreaterThan(5);
    for (const { selector, body } of rules) {
      expect(selector).toMatch(
        /^html\[data-console-motion30='on'\] body:is\(\.operator, \.editor, \[data-console-private30\]\)(?::not\(\[data-by-key\]\))? /u,
      );
      // Whatever moves asks that no key was pressed last; a key's own press only takes the press's time for its colours.
      if (!selector.includes(':not([data-by-key])'))
        expect(body).toBe('transition-duration: var(--a30-press);');
    }
  });

  it('moves scale, rotate, translate and opacity alone (and the colour of a line), on the one curve, in 200 ms at most but for a press let go (the sample’s 240)', () => {
    for (const { selector, body } of rules) {
      for (const [, list] of body.matchAll(/transition: ([^;]+)/gu))
        for (const part of (list ?? '').split(/,(?![^(]*\))/u))
          expect(['rotate', 'scale', 'translate', 'opacity', 'background-color'], selector).toContain(
            part.trim().split(' ')[0],
          );
      if (body.includes('transition:')) expect(body, selector).toContain('var(--a30-out)');
      for (const [, ms] of body.matchAll(/(\d+)ms/gu)) expect(Number(ms), selector).toBeLessThanOrEqual(200);
      expect(body, selector).not.toMatch(/(?:width|height|top|left|margin|filter|box-shadow)\s*:/u);
    }
  });

  it('a toggle’s knob starts from the width its press gave it: the sample’s, one number in both places', () => {
    const pressed = Number(/--a31-knob-pressed: ([\d.]+);/u.exec(css)?.[1]);
    expect(pressed).toBeCloseTo(28 / 24, 3);
    expect(read('buttons/use-console-toggle.ts')).toContain(`const KNOB_PRESSED31 = ${String(pressed)};`);
  });

  it('no control in the window changes its chevron for another picture as it folds', () => {
    for (const file of [
      '../playlists/panel/PlaylistPanel.tsx',
      '../playlists/panel/OpenPlaylist.tsx',
      '../chat/ChatSection.tsx',
      '../shastra/ShastraPanel.tsx',
      '../wallpapers/WallpaperRow.tsx',
      'panels/Panel.tsx',
    ]) {
      expect(read(file), file).toContain('<TurningChevron ');
      expect(read(file), file).not.toMatch(/\bChevron(?:Down|Right|Up)\b/u);
    }
  });
});
