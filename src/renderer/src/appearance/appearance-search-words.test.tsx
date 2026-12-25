import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { AppearanceView } from '../../../shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../shared/appearance/colours/approved-appearance';
import { AppearanceDialog } from './AppearanceDialog';
import type * as AppearanceStoreModule from './appearance-store';
import type * as DialogModule from '../ui/dialogs/Dialog';

/*
 * D092 (A29-OPEN-ITEMS-SWEEP; SC-DOCS-REPORT.md "Open issues"): the Appearance window's words as its colours have them.
 * - Its search's placeholder named Dusk, Jewels and Festivals, families of the appearances alpha.29 took away: it names
 *   families the window lists.
 * - Its Moving words described a live appearance moving in the header and the band, with a slow light behind the columns:
 *   they say of the colour shown what it moves, or that it is still (docs/manual/settings.md, "Moving appearances").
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
  useArrangementSelection: () => ({ arrangement: 'console', chooseArrangement: () => Promise.resolve() }),
}));
vi.mock('../ui/dialogs/Dialog', async (original) => ({
  ...(await original<typeof DialogModule>()),
  Dialog: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));

const decoded = (html: string) => html.replaceAll('&amp;', '&').replaceAll('&#x27;', "'");

it('the Appearance window finds a colour, its placeholder naming families it lists, never the old ones (D092)', () => {
  const first = APPROVED_APPEARANCES_30.find((entry) => !entry.moving);
  if (!first) throw new Error('No approved colour is still');
  state.view = {
    choice: first.id,
    shown: first.id,
    list: APPROVED_APPEARANCES_30,
    own: [],
    motion: 'off',
    layout: 'saral',
    arrangement: 'console',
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
  expect(moving).toContain(`${first.name} is still.`);
  for (const gone of ['A live appearance', 'slow light', 'graphics chip']) expect(moving).not.toContain(gone);
});
