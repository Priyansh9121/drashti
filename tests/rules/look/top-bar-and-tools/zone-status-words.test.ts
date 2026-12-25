import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { combinationAppearance } from '../../../../src/shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { setGrounds, setZonesOf } from '../../../../src/shared/appearance/colours/set-words';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * A warning's, a danger's and a success's words (text-warning-fg, -danger-fg, -success-fg) outside the left column, in
 * a colour set (styles/app.css). A set makes each the left zone's words, for its wash (the left zone's surface) and the
 * left zone itself; drawn straight on another zone they fell under 4.5:1 there (White's #14171c on its #000000 LIVE
 * column, 1.16:1: operator-ui:175, fonts-missing:53, missing-background-file:57, skips:124, simple-sabha:55). Now in
 * every other zone each is the zone's own words, on a title strip the band's, and on one of the window's washes the
 * window's. Here: the rules say so, and each reads at 4.5:1 or more where it is drawn, in every set of all twenty
 * catalogues. tests/e2e/keys-and-words/zone-status-words.spec.ts reads them as the window draws them.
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

function sets() {
  const dir = join(__dirname, '..', '..', '..', '..', 'src', 'shared', 'appearance', 'catalogues');
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .flatMap((name) =>
      parseDraftCatalogue(JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown).combinations.map(
        (entry) => ({ name, entry }),
      ),
    );
}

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

  it('read at 4.5:1 or more where each is drawn, in every set of all twenty catalogues', () => {
    const under: string[] = [];
    let count = 0;
    for (const { name, entry } of sets()) {
      count++;
      const a = combinationAppearance(entry);
      const token = (role: string) => entry.tokens[role] ?? '';
      const check = (where: string, words: string, ground: string) => {
        const ratio = contrastRatio(words, ground);
        if (ratio < 4.5)
          under.push(`${name}/${entry.name}: ${where}: ${words} on ${ground} ${ratio.toFixed(2)}:1`);
      };
      for (const zone of setZonesOf(entry.tokens)) {
        if (zone === 'left') continue;
        // Straight on the zone: its own words, on every ground it draws words on.
        for (const ground of setGrounds(entry.tokens, entry.base, zone))
          check(`${zone}'s words`, token(`--zone-${zone}-text`), ground);
        // On its title strip: the band's own words.
        check(`${zone}'s band words`, token(`--zone-${zone}-on-band`), token(`--zone-${zone}-band`));
      }
      // On the window's washes, in any zone: the window's words for each.
      for (const kind of KINDS)
        check(`${kind} on its wash`, a.colours[`${kind}-fg`], a.colours[`${kind}-bg`]);
    }
    expect(under).toEqual([]);
    expect(count).toBe(2000);
  });
});
