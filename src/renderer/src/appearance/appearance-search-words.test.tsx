import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { familyOf, type AppearanceView } from '../../../shared/appearance/colours/appearances';
import { combinationAppearance } from '../../../shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../shared/appearance/combinations/draft-combination-schema';
import night from '../../../shared/appearance/catalogues/night.json';
import { AppearanceDialog } from './AppearanceDialog';
import type * as AppearanceStoreModule from './appearance-store';
import type * as DialogModule from '../ui/dialogs/Dialog';

/*
 * D092 (A29-OPEN-ITEMS-SWEEP; SC-DOCS-REPORT.md "Open issues"): the Appearance window's words as alpha.29's catalogues
 * and window have them.
 * - Its search's placeholder named Dusk, Jewels and Festivals, families of the appearances alpha.29 took away: it names
 *   families the arrangement's own catalogue lists.
 * - Nine of the twenty catalogues give some families as slugs ("deep-night", "mono-accent"), drawn as they are as
 *   headings in the window and in View › Appearance, where the others say "Deep night" and "Mono accent": every family
 *   is in words.
 * - Its Moving words still described a live appearance moving in the header and the band, with a slow light behind
 *   the columns; since alpha.29 every colour set is still (docs/manual/settings.md, "Moving appearances").
 * The search keeps its name, "Find an appearance", and "No appearance is called that.": the window is Appearance and
 * each choice an appearance (the manual's words, settings.md "Appearance"), and appearance-window.spec.ts and
 * appearance-professional.spec.ts find them by those words. The window's words are English only (the app has no
 * Gujarati window words; Gujarati is the show's content), so there is nothing in Gujarati to match.
 */

const state = vi.hoisted(() => ({ view: null as AppearanceView | null }));
vi.mock('./appearance-store', async (original) => ({
  ...(await original<typeof AppearanceStoreModule>()),
  useAppearance: (
    select: (value: { open: boolean; view: AppearanceView | null; problem: null }) => unknown,
  ) => select({ open: true, view: state.view, problem: null }),
  useArrangementSelection: () => ({ arrangement: 'night', chooseArrangement: () => Promise.resolve() }),
}));
vi.mock('../ui/dialogs/Dialog', async (original) => ({
  ...(await original<typeof DialogModule>()),
  Dialog: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));

/** Every arrangement's own catalogue, as the app presents it. */
const catalogues = import.meta.glob<unknown>('../../../shared/appearance/catalogues/*.json', {
  eager: true,
  import: 'default',
});

const decoded = (html: string) => html.replaceAll('&amp;', '&').replaceAll('&#x27;', "'");

describe('the Appearance window’s search and family words (D092)', () => {
  it('names every family of all twenty catalogues in words, as the window and the menu show it', () => {
    const files = Object.keys(catalogues);
    expect(files).toHaveLength(20);
    const slugs = files.flatMap((file) =>
      parseDraftCatalogue(catalogues[file])
        .combinations.map(combinationAppearance)
        .map((a) => familyOf(a))
        .filter((family) => !/^[A-Z]/u.test(family) || family.includes('-'))
        .map((family) => `${file.split('/').at(-1) ?? file}: ${family}`),
    );
    expect([...new Set(slugs)]).toEqual([]);
  });

  it('finds a colour set, its placeholder naming families this arrangement lists, never the old ones', () => {
    const list = parseDraftCatalogue(night).combinations.map(combinationAppearance);
    state.view = {
      choice: 'black',
      shown: 'black',
      list,
      own: [],
      motion: 'off',
      layout: 'saral',
      arrangement: 'night',
      moving: false,
      favourites: [],
    };
    const html = decoded(renderToStaticMarkup(createElement(AppearanceDialog)));
    const search = /<input[^>]*data-testid="appearance-search"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(search).toContain('aria-label="Find an appearance"');
    const placeholder = /placeholder="([^"]*)"/u.exec(search)?.[1] ?? '';
    expect(placeholder).toMatch(/^A name or a family: .+…$/u);
    for (const gone of ['Dusk', 'Jewels', 'Festivals']) expect(placeholder).not.toContain(gone);
    const headings = new Set(
      [...html.matchAll(/data-testid="appearance-family" data-family="([^"]+)"/gu)].map((m) => m[1]),
    );
    const named = placeholder
      .replace(/^A name or a family: /u, '')
      .replace(/…$/u, '')
      .split(', ');
    expect(named.length).toBeGreaterThanOrEqual(2);
    for (const family of named) {
      expect(headings, `${family}: a family the window lists`).toContain(family);
      expect(['Default', 'Favourites', 'Your own']).not.toContain(family);
    }
    const moving = (
      /data-testid="appearance-moving-words"[^>]*>([\s\S]*?)<\/p>/u.exec(html)?.[1] ?? ''
    ).replaceAll('<!-- -->', '');
    expect(moving).toContain('Black is still.');
    for (const gone of ['A live appearance', 'slow light', 'graphics chip'])
      expect(moving, 'the Moving words describe alpha.29, whose colour sets are still').not.toContain(gone);
  });
});
