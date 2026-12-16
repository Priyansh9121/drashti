import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Appearance } from '../shared/appearance/appearances';
import { BUILT_IN } from '../shared/appearance/appearances';
import { combinationAppearance } from '../shared/appearance/combination-appearance';
import { parseDraftCatalogue } from '../shared/appearance/draft-combination-schema';
import { contrastRatio } from '../shared/contrast';

/*
 * The captions warning's Live Captions… (captions/CaptionsWarning.tsx), among the status cards in LIVE's column since
 * alpha.29. As a secondary button on the warning's wash it drew a colour set's window words (the wash's, styles/app.css)
 * on its zone's raised fill: White's #14171c on its LIVE's #000000, 1.16:1 (captions.spec.ts :168, :226 and :366 on
 * GitHub's Windows and Macs). Now it is a warning's button: the warning's wash, edge and words, as the card's own words
 * are. Here: the button says so; the warning variant is drawn from the warning's colours alone; the button carries the
 * wash's class, so outside the left column its words are the window's warning words, the card's; and those read at 4.5:1
 * or more on the wash in every built-in look and every set of all twenty catalogues. Its edge, pointed at, is those
 * words too. tests/e2e/ui29-captions-warning-open.spec.ts reads it as the window draws it, in White and Black.
 * Read here, as status-warning-wash.test.ts reads StatusBar.tsx: a renderer test reads no files, and no .css at all.
 */
const renderer = (file: string) => readFileSync(join(__dirname, '..', 'renderer', 'src', file), 'utf8');
const flat = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/\s+/gu, ' ')
    .replace(/\( /gu, '(')
    .replace(/ \)/gu, ')')
    .trim();

function appearances(): { name: string; a: Appearance }[] {
  const dir = join(__dirname, '..', 'shared', 'appearance', 'catalogues');
  const sets = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .flatMap((name) =>
      parseDraftCatalogue(JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown).combinations.map(
        (entry) => ({ name: `${name}/${entry.name}`, a: combinationAppearance(entry) }),
      ),
    );
  return [...BUILT_IN.map((a) => ({ name: a.id, a })), ...sets];
}

describe("the captions warning's Live Captions…", () => {
  it('is a warning’s button on the warning’s wash, drawn from the warning’s colours alone', () => {
    const source = renderer('captions/CaptionsWarning.tsx');
    expect(source).toMatch(
      /className="flex min-w-0 items-center gap-1\.5 rounded-sm bg-warning-bg px-1\.5 py-0\.5 text-warning-fg"[\s\S]*?<Button\s+variant="warning"\s+size="sm"\s+className="h-5 shrink-0"\s+data-testid="captions-warning-open"/u,
    );
    expect(renderer('ui/Button.tsx')).toContain(
      "warning: 'bg-warning-bg text-warning-fg border-warning hover:border-warning-fg',",
    );
    // Outside the left column a wash's own words are the window's warning words: the button's class names it a wash.
    expect(flat(renderer('styles/app.css'))).toContain(
      ":is([data-zone='middle'], [data-zone='right'], [data-zone='bar'], [data-zone='top'], [data-zone='desk'], [data-zone='side']) :is([class*='bg-warning-bg'], [class*='bg-danger-bg'], [class*='bg-success-bg'], [class*='bg-next-wash']) { --color-warning-fg: var(--window-warning-fg);",
    );
  });

  it('reads at 4.5:1 or more on the wash in every look and every set', () => {
    const under: string[] = [];
    const all = appearances();
    for (const { name, a } of all) {
      const ratio = contrastRatio(a.colours['warning-fg'], a.colours['warning-bg']);
      if (ratio < 4.5)
        under.push(`${name}: ${a.colours['warning-fg']} on ${a.colours['warning-bg']} ${ratio.toFixed(2)}:1`);
    }
    expect(under).toEqual([]);
    expect(all.length).toBe(BUILT_IN.length + 2000);
  });
});
