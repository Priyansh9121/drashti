import { beforeEach, describe, expect, it } from 'vitest';
import type {
  MediaSummary,
  NewItem,
  PlaylistItemInfo,
  PlaylistNode,
} from '../../../../shared/playlists/playlists';
import type { MediaUsage } from '../../../../shared/video-and-sound/media-removal';
import { useMedia, watchLibrary } from '../../library/list/library-store';
import { requestMediaRemoval } from '../../library/list/media-removal';
import { undoRemoval, useUndo } from '../../library/undo/undo';
import {
  addItems,
  moveItems,
  removeMarkedItems,
  renameNode,
  usePlaylists,
  watchPlaylists,
} from './playlist-store';

/*
 * One change, one reading of the lists (alpha.33; the owner, 29 Dec 2026, of a 2019 iMac: "deleting, importing evry
 * slow"). The main process tells the window of every change, then answers the one who asked for it: the window read and
 * drew the playlists and the open one's rows for both, and three times over once media was deleted. And rows taken out
 * leave the page as the main process has said so, before anything is read again. The main process is stood in for by a
 * fake that tells before it answers, with new objects each time, as IPC does. Placeholder names only.
 */

const COUNT = 300;
let rows: PlaylistItemInfo[] = [];
let away = new Map<string, number>();
let files: MediaSummary[] = [];
let filesAway: { file: MediaSummary; at: number }[] = [];
let name = '';
let reads = { tree: 0, items: 0, media: 0 };
/** What answers the reading of the rows, held until a test lets it go. */
let hold: Promise<void> | null = null;
let playlistsHear: () => void = () => undefined;
let libraryHears: (what: string) => void = () => undefined;

const row = (n: number): PlaylistItemInfo => ({
  id: `row-${String(n)}`,
  kind: 'media',
  label: `Placeholder ${String(n)}`,
  mediaId: `media-${String(n)}`,
  media: 'image',
  missing: false,
  unplayable: null,
  timers: [],
});
const file = (n: number) =>
  ({ id: `media-${String(n)}`, name: `Placeholder ${String(n)}`, kind: 'image' }) as MediaSummary;
const none = { names: [], count: 0 };
const nowhere: MediaUsage = { presentations: none, playlists: none, music: none, themes: none, live: false };

const changed = <T>(answer: T): Promise<T> => {
  playlistsHear();
  return Promise.resolve(answer);
};
const takeOut = (ids: readonly string[]) => {
  away = new Map(rows.flatMap((r, i) => (ids.includes(r.id) ? [[r.id, i] as const] : [])));
  rows = rows.filter((r) => !ids.includes(r.id));
};
const drashti = {
  playlists: {
    tree: () => {
      reads.tree += 1;
      return Promise.resolve([
        { id: 'P', name, parentId: null, isFolder: false, template: false, itemCount: rows.length },
      ] as unknown as PlaylistNode[]);
    },
    templates: () => Promise.resolve([]),
    items: async () => {
      reads.items += 1;
      const now = structuredClone(rows);
      await hold;
      return now;
    },
    opened: () => Promise.resolve(null),
    onChanged: (listener: () => void) => {
      playlistsHear = listener;
    },
    rename: (id: string, to: string) => {
      name = to;
      return changed({ ok: true, ids: [id] });
    },
    addItems: (_id: string, at: number | null, items: NewItem[]) => {
      const made = items.map((_, i) => row(1000 + i));
      rows.splice(at ?? rows.length, 0, ...made);
      return changed({ ok: true, ids: made.map((r) => r.id) });
    },
    moveItems: (_id: string, ids: string[], to: number | number[]) => {
      const moving = rows.filter((r) => ids.includes(r.id));
      rows = rows.filter((r) => !ids.includes(r.id));
      rows.splice(typeof to === 'number' ? to : (to[0] ?? 0), 0, ...moving);
      return changed({ ok: true, ids });
    },
    removeItems: (ids: string[]) => {
      takeOut(ids);
      return changed({ ok: true, ids });
    },
    restoreItems: (ids: string[]) => {
      for (const [id, at] of away) rows.splice(at, 0, row(Number(id.slice(4))));
      return changed({ ok: true, ids });
    },
  },
  library: {
    onChanged: (listener: (what: string) => void) => {
      libraryHears = listener;
    },
    listPresentations: () => Promise.resolve([]),
    getPresentation: () => Promise.resolve(null),
    listMedia: () => {
      reads.media += 1;
      return Promise.resolve(structuredClone(files));
    },
  },
  media: {
    usage: () => Promise.resolve(nowhere),
    remove: (ids: string[]) => {
      filesAway = files.flatMap((f, at) => (ids.includes(f.id) ? [{ file: f, at }] : []));
      files = files.filter((f) => !ids.includes(f.id));
      takeOut(rows.flatMap((r) => (r.kind === 'media' && ids.includes(r.mediaId) ? [r.id] : [])));
      libraryHears('presentations');
      return changed({ ok: true, ids });
    },
    restore: (ids: string[]) => {
      for (const { file, at } of filesAway) files.splice(at, 0, file);
      for (const [id, at] of away) rows.splice(at, 0, row(Number(id.slice(4))));
      libraryHears('presentations');
      return changed({ ok: true, ids });
    },
  },
};

const settle = async () => {
  for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
/** What a change had read, all it set going over. */
const readFor = async (change: () => Promise<unknown>) => {
  reads = { tree: 0, items: 0, media: 0 };
  await change();
  await settle();
  return reads;
};
const shown = () => usePlaylists.getState().items;
const mark = (...ids: string[]) => {
  usePlaylists.setState({ marked: ids, anchorId: ids[0] ?? null });
};

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti };
  watchPlaylists();
  watchLibrary();
  rows = Array.from({ length: COUNT }, (_, n) => row(n));
  files = Array.from({ length: COUNT }, (_, n) => file(n));
  name = 'Placeholder playlist';
  hold = null;
  useUndo.setState({ stack: [] });
  usePlaylists.setState({ openId: 'P', items: [], tree: [], templates: [], marked: [], anchorId: null });
  useMedia.setState({ media: structuredClone(files), loaded: true, marked: [], anchorId: null });
  playlistsHear();
  await settle();
});

const ONCE = { tree: 1, items: 1, media: 0 };

describe('the lists after a change', () => {
  it('are read once as rows are taken out, and once as Undo puts them back', async () => {
    mark('row-0', 'row-1');
    expect(await readFor(removeMarkedItems)).toEqual(ONCE);
    expect(shown().map((i) => i.id)).toEqual(rows.map((r) => r.id));
    expect(await readFor(undoRemoval)).toEqual(ONCE);
    expect(shown()).toHaveLength(COUNT);
    expect(usePlaylists.getState().marked).toEqual(['row-0', 'row-1']);
  });

  it('are read once as a row is added, moved, moved back, or the playlist renamed', async () => {
    expect(await readFor(() => addItems('P', 0, [{ kind: 'header', label: 'Placeholder' }]))).toEqual(ONCE);
    expect(shown()[0]?.id).toBe('row-1000');
    expect(await readFor(() => moveItems(['row-0'], 10))).toEqual(ONCE);
    expect(shown()[9]?.id).toBe('row-0');
    expect(await readFor(undoRemoval)).toEqual(ONCE);
    expect(shown()[1]?.id).toBe('row-0');
    expect(await readFor(() => renameNode('P', 'Placeholder renamed'))).toEqual(ONCE);
    expect(usePlaylists.getState().tree[0]?.name).toBe('Placeholder renamed');
  });

  it('are read once as media is deleted and brought back, its rows with it', async () => {
    useMedia.setState({ marked: ['media-3'], anchorId: 'media-3' });
    expect(await readFor(() => requestMediaRemoval())).toEqual({ ...ONCE, media: 1 });
    expect(useMedia.getState().media).toHaveLength(COUNT - 1);
    expect(shown()).toHaveLength(COUNT - 1);
    expect(await readFor(undoRemoval)).toEqual({ ...ONCE, media: 1 });
    expect(useMedia.getState().media).toHaveLength(COUNT);
    expect(shown()).toHaveLength(COUNT);
  });

  it('show rows taken out as gone before they are read again', async () => {
    let go: () => void = () => undefined;
    hold = new Promise((resolve) => (go = resolve));
    mark('row-5');
    const over = removeMarkedItems();
    await settle();
    expect(shown().some((i) => i.id === 'row-5')).toBe(false);
    go();
    await over;
    expect(shown()).toHaveLength(COUNT - 1);
  });

  it('keep every row that only stands elsewhere, and the very list when nothing changed', async () => {
    const before = new Map(shown().map((i) => [i.id, i]));
    mark('row-0');
    await removeMarkedItems();
    await undoRemoval();
    await settle();
    expect(shown().filter((i) => i.id !== 'row-0' && before.get(i.id) !== i)).toEqual([]);
    const { items, tree } = usePlaylists.getState();
    playlistsHear();
    await settle();
    expect(usePlaylists.getState().items).toBe(items);
    expect(usePlaylists.getState().tree).toBe(tree);
  });
});
