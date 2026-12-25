import { APPROVED_APPEARANCES_30 } from '../../../shared/appearance/colours/approved-appearance';
import { familyOf } from '../../../shared/appearance/colours/appearances';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Appearance, AppearanceView } from '../../../shared/appearance/colours/appearances';
import { CORE_COMBINATIONS } from '../../../shared/appearance/combinations/combination-manifest';
import { combinationAppearance } from '../../../shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../shared/appearance/combinations/draft-combination-schema';
import mirror from '../../../shared/appearance/catalogues/mirror.json';
import { AppearancePreview } from './AppearancePreview';
import { AppearanceDialog, FollowPreview } from './AppearanceDialog';
import type * as AppearanceStoreModule from './appearance-store';
import type * as DialogModule from '../ui/dialogs/Dialog';
import { COLOUR_COUNT, COLOUR_GROUPS } from '../../../shared/appearance/colours/colour-count.fixture';

const state = vi.hoisted(() => ({ view: null as AppearanceView | null }));
vi.mock('./appearance-store', async (original) => ({
  ...(await original<typeof AppearanceStoreModule>()),
  useAppearance: (
    select: (value: { open: boolean; view: AppearanceView | null; problem: null }) => unknown,
  ) => select({ open: true, view: state.view, problem: null }),
  useArrangementSelection: () => ({ arrangement: 'mirror', chooseArrangement: () => Promise.resolve() }),
}));
vi.mock('../ui/dialogs/Dialog', async (original) => ({
  ...(await original<typeof DialogModule>()),
  Dialog: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
let appearances: readonly Appearance[];
beforeAll(() => {
  // Actual Mirror view data only. Main tests separately retain the all20 product gate; this is not a mount.
  appearances = parseDraftCatalogue(mirror).combinations.map(combinationAppearance);
});

describe('prepared provider dialog compatibility', () => {
  it('keeps all100 real choices reachable once, Default ten first and actual families after it', () => {
    const last = appearances.at(-1);
    if (!last) throw new Error('Mirror100 missing.');
    state.view = {
      choice: 'black',
      shown: 'black',
      list: appearances,
      own: [],
      motion: 'off',
      layout: 'rekha',
      arrangement: 'mirror',
      moving: false,
      favourites: ['black', last.id],
    };
    const html = renderToStaticMarkup(createElement(AppearanceDialog));
    const ids = [
      ...html.matchAll(/<button\b[^>]*data-testid="appearance-choice"[^>]*data-choice="([a-z0-9-]+)"/gu),
    ].map((match) => match[1]);
    expect(ids).toHaveLength(101);
    expect(new Set(ids).size).toBe(101);
    expect(ids.slice(1, 11)).toEqual(CORE_COMBINATIONS.map((item) => item.id));
    expect(new Set(ids.slice(1))).toEqual(new Set(appearances.map((item) => item.id)));
    const groups = [...html.matchAll(/data-testid="appearance-family" data-family="([^"]+)"/gu)].map(
      (match) => match[1],
    );
    expect(groups[0]).toBe('Default');
    expect(groups[1]).toBe('Favourites');
    expect(appearances[0]?.family).toBe('Core neutrals');
    expect(html).toContain('data-testid="appearance-favourite"');
    expect(html).toContain('data-testid="appearance-moving"');
  });

  it('draws Follow from this arrangement own Black and White, retaining the existing two-picture control', () => {
    const black = appearances.find((item) => item.id === 'black');
    const white = appearances.find((item) => item.id === 'white');
    if (!black || !white) throw new Error('Required own defaults missing.');
    const html = renderToStaticMarkup(createElement(FollowPreview, { defaults: [black, white] }));
    expect(html).toContain(black.zones.right.panel);
    expect(html).toContain(white.zones.right.panel);
    expect(html).toContain('grid-cols-2');
  });

  it('uses the actual LIVE-label words, card ground/frame and Next pair in a catalogue picture', () => {
    const entry = parseDraftCatalogue(mirror).combinations[0];
    if (!entry) throw new Error('Real core missing.');
    const html = renderToStaticMarkup(
      createElement(AppearancePreview, { appearance: combinationAppearance(entry), depth: true }),
    );
    const live = /<span\b([^>]+)>LIVE<\/span>/u.exec(html)?.[1];
    expect(live).toContain(`color:${entry.tokens['--zone-right-on-live-label']}`);
    const cards = [
      ...html.matchAll(/<span\b[^>]*class="block aspect-video border [^"]+"[^>]*style="([^"]+)"/gu),
    ];
    expect(cards[0]?.[1]).toContain(`background:${entry.tokens['--zone-middle-card']}`);
    expect(cards[1]?.[1]).toContain(`border-color:${entry.tokens['--frame-live-on-card']}`);
    const next = /data-part="next"[^>]*style="([^"]+)"/u.exec(html)?.[1];
    expect(next).toContain(`background:${entry.tokens['--zone-right-text']}`);
    expect(next).toContain(`color:${entry.tokens['--zone-right-surface']}`);
  });

  it('does not confuse an allowed actual family name with the Favourites feature', () => {
    state.view = {
      choice: 'black',
      shown: 'black',
      list: appearances.map((entry, index) => (index === 99 ? { ...entry, family: 'Favourites' } : entry)),
      own: [],
      motion: 'off',
      layout: 'rekha',
      arrangement: 'mirror',
      moving: false,
      favourites: [],
    };
    const html = renderToStaticMarkup(createElement(AppearanceDialog));
    const ids = [
      ...html.matchAll(/<button\b[^>]*data-testid="appearance-choice"[^>]*data-choice="([a-z0-9-]+)"/gu),
    ].map((match) => match[1]);
    expect(ids).toHaveLength(101);
    expect(new Set(ids).size).toBe(101);
  });
});

it('renders every actual approved palette exactly once in native family order', () => {
  const first = APPROVED_APPEARANCES_30[0];
  if (!first) throw new Error('Approved palette source is empty');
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
  const html = renderToStaticMarkup(createElement(AppearanceDialog));
  const families = [...new Set(APPROVED_APPEARANCES_30.map(familyOf))];
  const expected = families.flatMap((family) =>
    APPROVED_APPEARANCES_30.filter((appearance) => familyOf(appearance) === family).map(
      (appearance) => appearance.id,
    ),
  );
  expect([...html.matchAll(/\bdata-choice="([^"]+)"/gu)].map((match) => match[1])).toEqual([
    'follow',
    ...expected,
  ]);
  expect(families).toEqual(COLOUR_GROUPS);
  expect(expected).toHaveLength(COLOUR_COUNT);
  // A card's picture is 45 parts: only Follow's two are drawn as the sheet opens, the others as they come near.
  expect(html.match(/data-testid="appearance-preview"/gu)).toHaveLength(2);
  expect(html.match(/<[a-z]/gu)?.length).toBeLessThan(700);
});
