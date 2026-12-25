import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  familyOf,
  FOLLOW,
  OWN_FAMILY,
  type Appearance,
  type AppearanceView,
  type OwnAppearance,
} from '../../../shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../../shared/appearance/colours/approved-appearance';
import { ARRANGEMENT_IDS, type ArrangementId } from '../../../shared/appearance/arrangements/arrangements';
import { COLOUR_GROUPS } from '../../../shared/appearance/colours/colour-count.fixture';
import { combinationAppearance } from '../../../shared/appearance/combinations/combination-appearance.fixture';
import { deriveAppearance } from '../../../shared/appearance/colours/derive';
import { parseDraftCatalogue } from '../../../shared/appearance/combinations/draft-combination-schema';
import { inWindowOrder } from '../../../shared/appearance/arrangements/window-order';
import bigLive from '../../../shared/appearance/catalogues/big-live.json';
import broadcastBridge from '../../../shared/appearance/catalogues/broadcast-bridge.json';
import companionDesk from '../../../shared/appearance/catalogues/companion-desk.json';
import consoleCatalogue from '../../../shared/appearance/catalogues/console.json';
import crossDesk from '../../../shared/appearance/catalogues/cross-desk.json';
import cueList from '../../../shared/appearance/catalogues/cue-list.json';
import daylight from '../../../shared/appearance/catalogues/daylight.json';
import innerSpine from '../../../shared/appearance/catalogues/inner-spine.json';
import laptopDeck from '../../../shared/appearance/catalogues/laptop-deck.json';
import lyricsDesk from '../../../shared/appearance/catalogues/lyrics-desk.json';
import mediaWorkbench from '../../../shared/appearance/catalogues/media-workbench.json';
import mirror from '../../../shared/appearance/catalogues/mirror.json';
import night from '../../../shared/appearance/catalogues/night.json';
import pairedBays from '../../../shared/appearance/catalogues/paired-bays.json';
import readingDesk from '../../../shared/appearance/catalogues/reading-desk.json';
import roomToRead from '../../../shared/appearance/catalogues/room-to-read.json';
import slidesFirst from '../../../shared/appearance/catalogues/slides-first.json';
import stageCues from '../../../shared/appearance/catalogues/stage-cues.json';
import studio from '../../../shared/appearance/catalogues/studio.json';
import videoWatch from '../../../shared/appearance/catalogues/video-watch.json';
import { AppearanceDialog } from './AppearanceDialog';
import type * as AppearanceStoreModule from './appearance-store';
import type * as DialogModule from '../ui/dialogs/Dialog';

/*
 * The Appearance window draws the colour sets in inWindowOrder's order (window-order.ts), the order View › Appearance
 * lists them in (src/main/menu/appearance-menu-order.test.ts builds that menu from the same list): so the menu's order is
 * the window's, for every bundled catalogue and for the owner's own list, with one of one's own. Nothing is starred
 * (the menu has no stars).
 */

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

const CATALOGUES: Readonly<Record<ArrangementId, unknown>> = {
  'big-live': bigLive,
  'broadcast-bridge': broadcastBridge,
  'companion-desk': companionDesk,
  console: consoleCatalogue,
  'cross-desk': crossDesk,
  'cue-list': cueList,
  daylight,
  'inner-spine': innerSpine,
  'laptop-deck': laptopDeck,
  'lyrics-desk': lyricsDesk,
  'media-workbench': mediaWorkbench,
  mirror,
  night,
  'paired-bays': pairedBays,
  'reading-desk': readingDesk,
  'room-to-read': roomToRead,
  'slides-first': slidesFirst,
  'stage-cues': stageCues,
  studio,
  'video-watch': videoWatch,
};

const OWN: OwnAppearance = { id: 'own-abc123', name: 'Evening test', base: 'dark', accent: '#5aa2ff' };

/** The window drawn for this list, read back: its choices' ids and its families' headings, in its order. */
function drawn(list: readonly Appearance[], arrangement: ArrangementId) {
  state.view = {
    choice: 'black',
    shown: 'black',
    list,
    own: [OWN],
    motion: 'off',
    layout: 'rekha',
    arrangement,
    moving: false,
    favourites: [],
  };
  const html = renderToStaticMarkup(createElement(AppearanceDialog));
  return {
    ids: [
      ...html.matchAll(/<button\b[^>]*data-testid="appearance-choice"[^>]*data-choice="([a-z0-9-]+)"/gu),
    ].map((match) => match[1]),
    families: [...html.matchAll(/data-testid="appearance-family" data-family="([^"]+)"/gu)].map(
      (match) => match[1],
    ),
  };
}

function checkWindow(list: readonly Appearance[], arrangement: ArrangementId) {
  const { ids, families } = drawn(list, arrangement);
  const order = inWindowOrder(list);
  expect(ids).toEqual([FOLLOW, ...order.map((a) => a.id)]);
  expect(families).toEqual([...new Set(order.map(familyOf))]);
  expect(new Set(ids).size).toBe(list.length + 1);
  return families;
}

describe('the Appearance window draws the colour sets in the order View › Appearance lists them (alpha.29)', () => {
  it.each(ARRANGEMENT_IDS)('%s', (arrangement) => {
    const list = [
      ...parseDraftCatalogue(CATALOGUES[arrangement]).combinations.map(combinationAppearance),
      deriveAppearance(OWN),
    ];
    const families = checkWindow(list, arrangement);
    expect(families[0]).toBe('Default');
    expect(families.at(-1)).toBe(OWN_FAMILY);
  });

  it('the owner’s own list (alpha.31)', () => {
    const families = checkWindow([...APPROVED_APPEARANCES_30, deriveAppearance(OWN)], 'console');
    expect(families).toEqual([...COLOUR_GROUPS, OWN_FAMILY]);
  });

  it('covers the twenty bundled catalogues', () => {
    expect(new Set(Object.keys(CATALOGUES))).toEqual(new Set(ARRANGEMENT_IDS));
    expect(ARRANGEMENT_IDS).toHaveLength(20);
  });
});
