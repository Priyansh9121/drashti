import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A warning's, a danger's and a success's words (text-warning-fg, -danger-fg, -success-fg) outside the left column, in
 * one's own colour (styles/app.css). Each is made for its wash, the left zone's surface; in every other zone it is the zone's
 * own words, on a title strip the band's, and on one of the window's washes the window's. Here: the rules say so.
 * tests/e2e/keys-and-words/zone-status-words.spec.ts reads them as the window draws them.
 */
const source = (file: string) =>
  readFileSync(join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', file), 'utf8');
const flat = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\( /gu, '(')
    .replace(/ \)/gu, ')')
    .trim();
const OTHER_ZONES =
  "[data-zone='middle'], [data-zone='right'], [data-zone='bar'], [data-zone='top'], [data-zone='desk'], [data-zone='side']";
const KINDS = ['warning', 'danger', 'success'] as const;
const each = (value: (kind: (typeof KINDS)[number]) => string) =>
  KINDS.map((kind) => `--color-${kind}-fg: ${value(kind)};`).join(' ');

describe("a warning's, a danger's and a success's words outside the left column", () => {
  it("are each zone's own words there, the band's on a title strip, and the window's on its washes", () => {
    const app = flat(source('styles/app.css'));
    expect(app).toContain(
      `:root { --window-warning-fg: var(--color-warning-fg); --window-danger-fg: var(--color-danger-fg); --window-success-fg: var(--color-success-fg); }`,
    );
    expect(app).toContain(
      `:is(${OTHER_ZONES}) { ${each((k) => `var(--zone-words-now, var(--window-${k}-fg))`)} }`,
    );
    expect(app).toContain(
      `:is([data-zone='right'], [data-zone='bar'], [data-zone='top'], [data-zone='desk'], [data-zone='side']) [data-strip] { ${each((k) => `var(--zone-on-band-now, var(--window-${k}-fg))`)} }`,
    );
    expect(app).toContain(
      `[data-zone='middle'] [data-strip] { ${each((k) => `var(--zone-middle-on-band, var(--window-${k}-fg))`)} }`,
    );
    expect(app).toContain(
      `:is(${OTHER_ZONES}) :is([class*='bg-warning-bg'], [class*='bg-danger-bg'], [class*='bg-success-bg'], [class*='bg-next-wash']) { ${each((k) => `var(--window-${k}-fg)`)} }`,
    );
    // Each zone names its words (and the five but the middle their band's words), as the rules above read them.
    for (const zone of ['middle', 'right', 'bar', 'top', 'desk', 'side'])
      expect(app).toContain(
        `--zone-words-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-text`});`,
      );
    for (const zone of ['right', 'bar', 'top', 'desk', 'side'])
      expect(app).toContain(
        `--zone-on-band-now: var(${zone === 'desk' ? '--window-words' : `--zone-${zone}-on-band`});`,
      );
    // The washes drawn in a stylesheet of their own take the window's words for them too.
    expect(flat(source('wallpapers/wallpaper-row.css'))).toMatch(
      /\.arrangement-wallpaper-missing \{[^}]*background: var\(--color-warning-bg\); color: var\(--window-warning-fg, var\(--color-warning-fg\)\);/u,
    );
    expect(flat(source('operator/today/layout-today.css'))).toMatch(
      /\.today-step\[data-done\] \.today-step-n \{[^}]*background: var\(--color-success-bg\); color: var\(--window-success-fg, var\(--color-success-fg\)\);/u,
    );
    // The middle's placeholder row with a hint: its name in the warning's words on the whole wash, not 60% of it.
    const playlist = source('playlists/panel/OpenPlaylist.tsx');
    expect(playlist).toContain("'border-dashed border-warning/70! bg-warning-bg'");
    expect(playlist.includes('bg-warning-bg/60')).toBe(false);
  });
});
