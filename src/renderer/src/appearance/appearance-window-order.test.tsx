import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import {
  familyOf,
  FOLLOW,
  OWN_FAMILY,
  type Appearance,
  type AppearanceView,
  type OwnAppearance,
} from '../../../shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../shared/appearance/colours/approved-appearance';
import { COLOUR_GROUPS } from '../../../shared/appearance/colours/colour-count.fixture';
import { deriveAppearance } from '../../../shared/appearance/colours/derive';
import { inWindowOrder } from '../../../shared/appearance/arrangements/window-order';
import { AppearanceDialog } from './AppearanceDialog';
import type * as AppearanceStoreModule from './appearance-store';
import type * as DialogModule from '../ui/dialogs/Dialog';

/*
 * The Appearance window draws the colour sets in inWindowOrder's order (window-order.ts), the order View › Appearance
 * lists them in (src/main/menu/appearance-menu-order.test.ts builds that menu from the same list): so the menu's order is
 * the window's, for the approved colours with one of one's own. Nothing is starred (the menu has no stars).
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

const OWN: OwnAppearance = { id: 'own-abc123', name: 'Evening test', base: 'dark', accent: '#5aa2ff' };

it('the Appearance window draws the colours in the order View › Appearance lists them', () => {
  const list: readonly Appearance[] = [...APPROVED_APPEARANCES_30, deriveAppearance(OWN)];
  state.view = {
    choice: 's31',
    shown: 's31',
    list,
    own: [OWN],
    motion: 'off',
    layout: 'saral',
    arrangement: 'console',
    moving: false,
    favourites: [],
  };
  const html = renderToStaticMarkup(createElement(AppearanceDialog));
  const ids = [
    ...html.matchAll(/<button\b[^>]*data-testid="appearance-choice"[^>]*data-choice="([a-z0-9-]+)"/gu),
  ].map((match) => match[1]);
  const families = [...html.matchAll(/data-testid="appearance-family" data-family="([^"]+)"/gu)].map(
    (match) => match[1],
  );
  const order = inWindowOrder(list);
  expect(ids).toEqual([FOLLOW, ...order.map((a) => a.id)]);
  expect(new Set(ids).size).toBe(list.length + 1);
  expect(families).toEqual([...new Set(order.map(familyOf))]);
  expect(families).toEqual([...COLOUR_GROUPS, OWN_FAMILY]);
});
