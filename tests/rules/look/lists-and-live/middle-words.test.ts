import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The middle's words. One's own colour gives each zone its own words, but the window's words are its left zone's, so the
 * middle drew the left's ordinary and secondary words on its own surface. There the middle's words are its own, on its own
 * strip (styles/app.css, playlists/panel/layout-middle.css); an approved colour gives none, and the window's are drawn.
 */

const source = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) => text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s+/gu, ' ');

describe('the middle’s words', () => {
  it('are the middle’s own in one’s own colour, and the window’s with none', () => {
    const app = flat(source('styles/app.css'));
    for (const said of [
      '--middle-words: var(--zone-middle-text, var(--color-fg));',
      '--middle-words-muted: var(--zone-middle-muted, var(--color-muted));',
      '--middle-words-faint: var(--zone-middle-muted, var(--color-faint));',
      '--middle-words-on-fill: var(--zone-middle-text, var(--color-muted));',
      '--middle-words-faint-on-fill: var(--zone-middle-text, var(--color-faint));',
      '--middle-words-on-band: var(--zone-middle-on-band, var(--color-fg));',
      '--middle-words-on-band-muted: var(--zone-middle-on-band, var(--color-muted));',
      '--middle-strip-image: linear-gradient(90deg, var(--zone-middle-band), var(--zone-middle-band));',
      '--window-strip-image: var(--strip-image);',
      '--window-words: var(--color-fg);',
      '--window-words-muted: var(--color-muted);',
      '--window-words-faint: var(--color-faint);',
    ])
      expect(app).toContain(said);
    // Said on the root, where the appearance writes its colours, never in a zone (a zone cannot name what it inherits).
    const root = /:root \{ --middle-words: [^}]*\}/u.exec(app)?.[0] ?? '';
    expect(root).toContain('--window-words-faint: var(--color-faint);');
    const middle = /\[data-zone='middle'\] \{[^}]*\}/u.exec(app)?.[0] ?? '';
    expect(middle).toContain('--color-fg: var(--middle-words);');
    expect(middle).toContain('--color-muted: var(--middle-words-muted);');
    expect(middle).toContain('--color-faint: var(--middle-words-faint);');
    expect(middle).toContain('--strip-image: var(--middle-strip-image, var(--window-strip-image));');
    expect(middle).toContain('color: var(--color-fg);');
  });

  it('take the window’s on its washes, the text on its rows’ fills and the band’s own on its strip', () => {
    const rows = flat(source('playlists/panel/layout-middle.css'));
    expect(rows).toContain(
      "[data-zone='middle'] :is([data-testid='slide-thumb'][data-next='true'], [data-testid='playlist-item'][data-last-seconds]) { --color-fg: var(--window-words); --color-muted: var(--window-words-muted); --color-faint: var(--window-words-faint); color: var(--color-fg); }",
    );
    expect(rows).toContain(
      "[data-zone='middle'] :is([data-testid='slide-thumb'], [data-testid='playlist-item']):is( :hover, :active, [aria-current='true'], [data-found], [data-live], .list-row-selected, .list-row-marked, .list-row-drop ):not([data-next='true'], [data-last-seconds]) { --color-muted: var(--middle-words-on-fill); --color-faint: var(--middle-words-faint-on-fill); }",
    );
    expect(rows).toContain(
      "[data-zone='middle'] [data-strip] { --color-muted: var(--middle-words-on-band-muted); color: var(--middle-words-on-band); }",
    );
    // The grounds measured below, as the window says them.
    expect(flat(source('ui/panels/Field.tsx'))).toContain('bg-panel-2 px-2 text-sm text-fg');
    expect(flat(source('ui/panels/Field.tsx'))).toContain('placeholder:text-faint');
    expect(flat(source('playlists/rows/SlideRow.tsx'))).toContain("'border-transparent bg-next-wash ");
    expect(flat(source('playlists/panel/OpenPlaylist.tsx'))).toContain(
      "endingItem === item.id && 'border-warning! bg-warning-bg!'",
    );
  });
});
