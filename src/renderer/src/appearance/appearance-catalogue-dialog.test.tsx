import { APPROVED_APPEARANCES_30 } from '../../../shared/appearance/colours/approved-appearance';
import { familyOf } from '../../../shared/appearance/colours/appearances';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { AppearanceView } from '../../../shared/appearance/colours/appearances';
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
  useArrangementSelection: () => ({ arrangement: 'console', chooseArrangement: () => Promise.resolve() }),
}));
vi.mock('../ui/dialogs/Dialog', async (original) => ({
  ...(await original<typeof DialogModule>()),
  Dialog: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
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

it('draws Follow as two pictures side by side, a dark one and a light one of the colours listed', () => {
  const dark = APPROVED_APPEARANCES_30.find((entry) => entry.base === 'dark');
  const light = APPROVED_APPEARANCES_30.find((entry) => entry.base === 'light');
  if (!dark || !light) throw new Error('No approved dark or light palette');
  const html = renderToStaticMarkup(createElement(FollowPreview, { defaults: [dark, light] }));
  expect(html).toContain(dark.zones.right.panel);
  expect(html).toContain(light.zones.right.panel);
  expect(html).toContain('grid-cols-2');
});
