import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlaylistNode } from '../../../../../shared/playlists/playlists';
import type * as Fold from './left-fold';
import type * as LibraryStore from '../../../library/list/library-store';
import type * as FlowStore from '../../../sabha-flow/flow-store';
import type * as PlaylistStore from '../../../playlists/panel/playlist-store';

/*
 * The playlists' column folded to its rail (alpha.31): remembered, open for what needs the list and given back after, and
 * never folded by itself where a press on a slide could be what ended it.
 */
let kept: Map<string, string>;
let fold: typeof Fold;
let library: typeof LibraryStore;
let flow: typeof FlowStore;
let playlists: typeof PlaylistStore;
let stop: () => void;

async function start(): Promise<void> {
  vi.resetModules();
  [fold, library, flow, playlists] = await Promise.all([
    import('./left-fold'),
    import('../../../library/list/library-store'),
    import('../../../sabha-flow/flow-store'),
    import('../../../playlists/panel/playlist-store'),
  ]);
  stop = fold.connectLeftFold();
}
const folded = () => {
  const { folded: by, lent } = fold.useLeftFold.getState();
  return by && !lent;
};
const node = { id: 'a', name: 'Placeholder', parentId: null } as PlaylistNode;

beforeEach(async () => {
  kept = new Map();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage }),
  );
  await start();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the playlists’ column folded to its rail', () => {
  it('is open at a first start, folds and opens by its key, and is as it was left at the next start', async () => {
    expect(folded()).toBe(false);
    fold.toggleLeftColumn();
    expect(folded()).toBe(true);
    stop();
    await start();
    expect(folded()).toBe(true);
    fold.toggleLeftColumn();
    expect(folded()).toBe(false);
    stop();
    await start();
    expect(folded()).toBe(false);
  });

  it('opens for the Library and for Sabha flow, from one to the other too, and folds again as they close', () => {
    fold.toggleLeftColumn();
    library.openLibrary();
    expect(folded()).toBe(false);
    flow.setFlowPanelOpen(true);
    expect(folded()).toBe(false);
    flow.setFlowPanelOpen(false);
    expect(folded()).toBe(true);
  });

  it('is open at a start with Sabha flow open, and folds as that closes', async () => {
    fold.toggleLeftColumn();
    flow.setFlowPanelOpen(true);
    stop();
    await start();
    expect(folded()).toBe(false);
    flow.setFlowPanelOpen(false);
    expect(folded()).toBe(true);
  });

  it('folded by hand with the Library open, closes it: nothing is left open that is not seen', () => {
    library.openLibrary();
    fold.toggleLeftColumn();
    expect(folded()).toBe(true);
    expect(library.useLibraryTab.getState().open).toBe(false);
    fold.toggleLeftColumn();
    expect(folded()).toBe(false);
  });

  it('opens for a name being typed in the list, and is not folded again by what ends it: that may be a press on a slide', () => {
    fold.toggleLeftColumn();
    playlists.usePlaylists.setState({ tree: [node], renaming: 'a', renameIn: 'tree' });
    expect(folded()).toBe(false);
    playlists.usePlaylists.setState({ renaming: null });
    expect(folded()).toBe(false);
    fold.toggleLeftColumn();
    expect(folded()).toBe(true);
  });

  it('stays folded for a heading named in the middle, and opens for what the list has to say', () => {
    fold.toggleLeftColumn();
    playlists.usePlaylists.setState({ tree: [node], renaming: 'a heading of the open playlist' });
    expect(folded()).toBe(true);
    playlists.usePlaylists.setState({ renaming: null, problem: 'Placeholder problem' });
    expect(folded()).toBe(false);
    fold.toggleLeftColumn();
    expect(folded()).toBe(true);
    expect(playlists.usePlaylists.getState().problem).toBeNull();
  });

  it('opens for a drag held over the rail, not for one that passes, and folds once it is over', () => {
    vi.useFakeTimers();
    fold.toggleLeftColumn();
    fold.openForDrag()();
    vi.advanceTimersByTime(1000);
    expect(folded(), 'passed over').toBe(true);
    fold.openForDrag();
    vi.advanceTimersByTime(449);
    expect(folded()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(folded(), 'held').toBe(false);
    window.dispatchEvent(Object.assign(new Event('dragleave'), { relatedTarget: {} }));
    vi.advanceTimersByTime(10);
    expect(folded(), 'from one part of the window to another').toBe(false);
    window.dispatchEvent(new Event('dragend'));
    vi.advanceTimersByTime(10);
    expect(folded(), 'let go').toBe(true);
  });
});
