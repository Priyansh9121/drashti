import { beforeEach, describe, expect, it } from 'vitest';
import type { PresentationSummary, RemoveResult } from '../../../../shared/library/library';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import type { MediaUsage } from '../../../../shared/video-and-sound/media-removal';
import { useNotice } from '../../operator/actions';
import { useMode } from '../../operator/top-bar/mode-store';
import { useImports, confirmRemoval } from '../import/import-store';
import { undoRemoval, useUndo } from '../undo/undo';
import { loadLibrary, loadMedia, useLibrary, useMedia, watchLibrary } from './library-store';
import { requestMediaRemoval } from './media-removal';

/*
 * Presentations and media deleted before Main has answered (alpha.33; library/undo/at-once.ts). Main is stood in for by
 * two lists that answer when the test says, and tell of a change before they do. Placeholder names only.
 */

const NAMES = ['A', 'B', 'C', 'D'];
let songs: string[] = [];
let files: string[] = [];
let waiting: ((refusal?: string) => void)[] = [];
let hear: (what: string) => void = () => undefined;
const none = { names: [], count: 0 };
const nowhere: MediaUsage = { presentations: none, playlists: none, music: none, themes: none, live: false };

const asked = (ids: string[], then: () => void) =>
  new Promise<RemoveResult>((resolve) => {
    waiting.push((refusal) => {
      if (refusal === undefined) {
        then();
        hear('presentations');
      }
      resolve(refusal === undefined ? { ok: true, ids } : { ok: false, message: refusal });
    });
  });
const back = (ids: string[]) => (now: string[]) => NAMES.filter((n) => now.includes(n) || ids.includes(n));
const drashti = {
  library: {
    onChanged: (listener: typeof hear) => {
      hear = listener;
    },
    listPresentations: () =>
      Promise.resolve(songs.map((id) => ({ id, name: id }) as unknown as PresentationSummary)),
    listMedia: () => Promise.resolve(files.map((id) => ({ id, name: id, kind: 'image' }) as MediaSummary)),
    getPresentation: (id: string) => Promise.resolve({ id, name: id, groups: [] }),
    removePresentations: (ids: string[]) =>
      asked(ids, () => {
        songs = songs.filter((s) => !ids.includes(s));
      }),
    restorePresentations: (ids: string[]) =>
      asked(ids, () => {
        songs = back(ids)(songs);
      }),
  },
  media: {
    usage: () => Promise.resolve(nowhere),
    remove: (ids: string[]) =>
      asked(ids, () => {
        files = files.filter((s) => !ids.includes(s));
      }),
    restore: (ids: string[]) =>
      asked(ids, () => {
        files = back(ids)(files);
      }),
  },
  playlists: {
    tree: () => Promise.resolve([]),
    templates: () => Promise.resolve([]),
    items: () => Promise.resolve([]),
    opened: () => Promise.resolve(null),
    onChanged: () => undefined,
  },
};

const settle = async () => {
  for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const answer = async (refusal?: string) => {
  await settle();
  waiting.shift()?.(refusal);
  await settle();
};
const listed = () =>
  useLibrary
    .getState()
    .presentations.map((p) => p.id)
    .join('');
const media = () =>
  useMedia
    .getState()
    .media.map((m) => m.id)
    .join('');
const deleteSongs = (...ids: string[]) => {
  useImports.setState({ confirmRemove: { ids, names: ids, live: false } });
  void confirmRemoval();
};

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti };
  watchLibrary();
  useMode.setState({ mode: 'pro' });
  songs = [...NAMES];
  files = [...NAMES];
  waiting = [];
  useUndo.setState({ stack: [], line: false });
  useNotice.setState({ text: null });
  useLibrary.setState({ presentations: [], selectedId: null, marked: [], nothingChosen: false });
  useMedia.setState({ media: [], marked: [], anchorId: null });
  await loadLibrary();
  await loadMedia();
});

describe('presentations deleted', () => {
  it('leave the list at once; refused, they are back in their places, the same one open, and why is said', async () => {
    expect(useLibrary.getState().selectedId).toBe('A');
    deleteSongs('A', 'C');
    expect(listed()).toBe('BD');
    // Another change is told of meanwhile: nothing else is opened for one that is still there.
    hear('presentations');
    await settle();
    expect(listed()).toBe('BD');
    expect(useLibrary.getState().selectedId).toBe('A');
    await answer('Placeholder reason');
    expect(listed()).toBe('ABCD');
    expect(useLibrary.getState().selectedId).toBe('A');
    expect(useNotice.getState().text).toBe('Placeholder reason');
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('are back at once by Undo, before Main has answered', async () => {
    deleteSongs('B');
    const undone = undoRemoval('pro');
    expect(listed()).toBe('ABCD');
    await answer();
    expect(songs.join('')).toBe('ACD');
    expect(listed()).toBe('ABCD');
    await answer();
    expect(await undone).toBe(true);
    expect(songs.join('')).toBe('ABCD');
    expect(useLibrary.getState()).toMatchObject({ selectedId: 'B', marked: ['B'] });
  });
});

describe('media deleted', () => {
  it('leaves the list at once; refused, it is back in its place, chosen, and why is said', async () => {
    useMedia.setState({ marked: ['B', 'C'], anchorId: 'B' });
    void requestMediaRemoval();
    await settle();
    expect(media()).toBe('AD');
    await answer('Placeholder reason');
    expect(media()).toBe('ABCD');
    expect(useMedia.getState()).toMatchObject({ marked: ['B', 'C'], anchorId: 'B' });
    expect(useNotice.getState().text).toBe('Placeholder reason');
    expect(useUndo.getState().stack).toEqual([]);
  });

  it('is back at once by Undo, before Main has answered', async () => {
    void requestMediaRemoval('B');
    await settle();
    const undone = undoRemoval('pro');
    expect(media()).toBe('ABCD');
    await answer();
    expect(files.join('')).toBe('ACD');
    expect(media()).toBe('ABCD');
    await answer();
    expect(await undone).toBe(true);
    expect(files.join('')).toBe('ABCD');
  });
});
