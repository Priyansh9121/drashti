import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as LibraryStore from '../../../library/list/library-store';
import type * as Drag from '../../../playlists/rows/drag';
import type * as PlaylistStore from '../../../playlists/panel/playlist-store';
import type * as FlowStore from '../../../sabha-flow/flow-store';
import { ArrangementListColumn } from './ArrangementLeftColumn';

/*
 * A playlist's row in the list takes a drop from the Library's sheet (alpha.28's left column, Session 44): while a drag
 * from the Library is under way its sheet stands aside, and the playlists under it must not be inert, or the drop never
 * reaches a playlist's row (SC-RUN1 playlists.spec.ts:65, sc-opmo's playlist-drag.spec.ts:149). Shut or open with no
 * drag, the sheet covers them as before; the Sabha flow's space always does.
 */

// The stores are read through their hooks, as the parity test reads usePlaylists: a server render takes a zustand
// store's first state (useSyncExternalStore's server snapshot), so a setState never reaches it.
const fixture = vi.hoisted(() => ({
  playlists: { openId: null as string | null },
  library: { open: false, tab: 'presentations' },
  drag: { on: false, aside: false },
  flow: { open: false, asked: false },
}));
vi.mock('../../../playlists/panel/PlaylistPanel', () => ({ PlaylistPanel: () => null }));
vi.mock('../../../playlists/panel/PlaylistQueue', () => ({ PlaylistQueue: () => null }));
vi.mock('../../../playlists/panel/PlaylistFolders', () => ({
  PlaylistFolders: () => null,
  usePlaylistFolders: () => false,
}));
vi.mock('../../../playlists/panel/playlist-store', async (load) => ({
  ...(await load<typeof PlaylistStore>()),
  usePlaylists: (select: (state: typeof fixture.playlists) => unknown) => select(fixture.playlists),
}));
// Each keeps its store's own methods (flow-store subscribes to the library's at its start).
vi.mock('../../../library/list/library-store', async (load) => {
  const actual = await load<typeof LibraryStore>();
  return {
    ...actual,
    useLibraryTab: Object.assign(
      (select: (state: typeof fixture.library) => unknown) => select(fixture.library),
      actual.useLibraryTab,
    ),
  };
});
vi.mock('../../../playlists/rows/drag', async (load) => {
  const actual = await load<typeof Drag>();
  return {
    ...actual,
    useDragging: Object.assign(
      (select: (state: typeof fixture.drag) => unknown) => select(fixture.drag),
      actual.useDragging,
    ),
  };
});
vi.mock('../../../sabha-flow/flow-store', async (load) => {
  const actual = await load<typeof FlowStore>();
  return {
    ...actual,
    useFlowPanel: Object.assign(
      (select: (state: typeof fixture.flow) => unknown) => select(fixture.flow),
      actual.useFlowPanel,
    ),
  };
});
vi.mock('../LibrarySheet', () => ({ LibrarySheet: () => null, SpaceButtons: () => null }));
vi.mock('../../../sabha-flow/SabhaFlowPanel', () => ({ SabhaFlowPanel: () => null }));

function draw(state: { libraryOpen: boolean; aside: boolean; flowOpen: boolean }): string {
  const storage = { getItem: () => null, setItem: () => undefined };
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }),
  );
  vi.stubGlobal('document', { readyState: 'loading' });
  fixture.library.open = state.libraryOpen;
  fixture.drag.on = state.aside;
  fixture.drag.aside = state.aside;
  fixture.flow.open = state.flowOpen;
  return renderToStaticMarkup(createElement(ArrangementListColumn, { platform: 'darwin', foot: null }));
}

/** Whether the playlists' body under the sheet is inert (LeftColumn's covered wrapper). */
const inert = (html: string) =>
  /<section aria-label="Playlists"[^>]*>(?:(?!<\/section>).)*\binert=""/su.test(html);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the arranged list column under the Library sheet', () => {
  it('lets a playlist row take a drop while the sheet stands aside for a drag from it', () => {
    expect(inert(draw({ libraryOpen: true, aside: true, flowOpen: false }))).toBe(false);
  });

  it('keeps the playlists inert under the open sheet when no drag has moved it aside', () => {
    expect(inert(draw({ libraryOpen: true, aside: false, flowOpen: false }))).toBe(true);
  });

  it('keeps the playlists inert under the Sabha flow space, aside or not', () => {
    expect(inert(draw({ libraryOpen: false, aside: false, flowOpen: true }))).toBe(true);
    expect(inert(draw({ libraryOpen: true, aside: true, flowOpen: true }))).toBe(true);
  });

  it('leaves the playlists reachable with nothing over them', () => {
    expect(inert(draw({ libraryOpen: false, aside: false, flowOpen: false }))).toBe(false);
  });
});
