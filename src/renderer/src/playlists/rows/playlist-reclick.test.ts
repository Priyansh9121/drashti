import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PresentationDoc } from '../../../../shared/library/library';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { useDocs, wantDocs } from '../panel/docs-store';
import { clickPlaylist, usePlaylists } from '../panel/playlist-store';

/*
 * review3's N1 on F2 (alpha.27): a plain click on the playlist already open (its folder playlist's "back to the top
 * folder") opened it again. Its items were emptied while they were read again, so the open playlist let go of every
 * presentation's slides and read them all again: tens of milliseconds of the main process, with "Reading its slides…"
 * meanwhile. Now that click only goes back to the top folder, and tells Main it is open, as opening it did. The open
 * playlist's hold on its docs is OpenPlaylist's useWantDocs, modelled here in React's order (the old hold let go, then
 * the new one taken). The main process is stood in for by a fake. Placeholder ids.
 */

type PresentationItem = Extract<PlaylistItemInfo, { kind: 'presentation' }>;

const deck = (id: string): PresentationDoc => ({
  id,
  name: `Placeholder ${id}`,
  width: 1920,
  height: 1080,
  groups: [],
  arrangements: [],
  selectedArrangementId: null,
  transition: null,
  loop: false,
  kirtan: null,
  source: null,
});
const item = (id: string, presentationId: string): PresentationItem => ({
  id,
  kind: 'presentation',
  label: `Placeholder ${presentationId}`,
  presentationId,
  presentationName: `Placeholder ${presentationId}`,
  order: { mode: 'presentation' },
  arrangementName: null,
  timers: [],
});

const LISTS: Record<string, PresentationItem[]> = {
  P: [item('i1', 'A'), item('i2', 'B')],
  Q: [item('i3', 'C')],
};
let itemReads: string[] = [];
/** What Main was told is open (its "this week's" mark: output nodes copy that playlist's media ahead). */
let opened: (string | null)[] = [];
let docReads: string[] = [];
let unreadable = new Set<string>();
const fake = {
  playlists: {
    items: (id: string) => {
      itemReads.push(id);
      return unreadable.has(id)
        ? Promise.reject(new Error('unread'))
        : Promise.resolve(structuredClone(LISTS[id] ?? []));
    },
    opened: (id: string | null) => {
      opened.push(id);
      return Promise.resolve();
    },
    onChanged: () => () => undefined,
  },
  library: {
    onChanged: () => () => undefined,
    getPresentation: (id: string) => {
      docReads.push(id);
      return Promise.resolve(deck(id));
    },
  },
};

/** OpenPlaylist's useWantDocs: its presentations held while it shows them, the old let go first as React does. */
let key = '';
let release: (() => void) | null = null;
let emptied = 0;
function hold(): void {
  const { items } = usePlaylists.getState();
  if (usePlaylists.getState().openId !== null && items.length === 0) emptied += 1;
  const next = [...new Set(items.flatMap((i) => (i.kind === 'presentation' ? [i.presentationId] : [])))]
    .sort()
    .join(' ');
  if (next === key) return;
  key = next;
  release?.();
  release = next === '' ? null : wantDocs(next.split(' '));
}
let unsubscribe: (() => void) | null = null;

/** Every read asked for answered (each is its own IPC answer). */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(async () => {
  (globalThis as { window?: unknown }).window = { drashti: fake };
  unreadable = new Set();
  usePlaylists.setState({
    openId: null,
    selectedNodeId: null,
    items: [],
    folder: '',
    marked: [],
    anchorId: null,
    unread: { playlists: false, itemsOf: null },
  });
  useDocs.setState({ docs: {} });
  unsubscribe = usePlaylists.subscribe(hold);
  await clickPlaylist('P');
  await settle();
  itemReads = [];
  docReads = [];
  opened = [];
  emptied = 0;
});

afterEach(async () => {
  unsubscribe?.();
  release?.();
  release = null;
  key = '';
  await settle();
});

describe('a click on a playlist in the tree (review3’s N1 on F2)', () => {
  it('on the one already open goes back to its top folder and reads nothing again', async () => {
    expect(Object.keys(useDocs.getState().docs).sort()).toEqual(['A', 'B']);
    usePlaylists.setState({
      folder: 'placeholder-folder',
      marked: ['i2'],
      anchorId: 'i2',
      selectedNodeId: 'Q',
    });
    const { items } = usePlaylists.getState();
    const { docs } = useDocs.getState();
    await clickPlaylist('P');
    await settle();
    expect({ itemReads, docReads, emptied }).toEqual({ itemReads: [], docReads: [], emptied: 0 });
    expect(opened, 'Main still told it is open, so it stays this week’s (netrelay3’s N1)').toEqual(['P']);
    expect(usePlaylists.getState().items, 'its items the very same').toBe(items);
    expect(useDocs.getState().docs, 'its slides kept, the very same').toBe(docs);
    expect(usePlaylists.getState()).toMatchObject({
      openId: 'P',
      selectedNodeId: 'P',
      folder: '',
      marked: [],
      anchorId: null,
    });
  });

  it('on another opens it, as before', async () => {
    await clickPlaylist('Q');
    await settle();
    expect(itemReads).toEqual(['Q']);
    expect(opened).toEqual(['Q']);
    expect(docReads).toEqual(['C']);
    expect(usePlaylists.getState()).toMatchObject({ openId: 'Q', selectedNodeId: 'Q', folder: '' });
    expect(Object.keys(useDocs.getState().docs)).toEqual(['C']);
  });

  it('on the one open whose items could not be read tries again', async () => {
    unreadable = new Set(['P']);
    await clickPlaylist('Q');
    await clickPlaylist('P');
    await settle();
    expect(usePlaylists.getState().unread.itemsOf).toBe('P');
    unreadable = new Set();
    itemReads = [];
    await clickPlaylist('P');
    await settle();
    expect(itemReads).toEqual(['P']);
    expect(usePlaylists.getState().items.map((i) => i.id)).toEqual(['i1', 'i2']);
    expect(usePlaylists.getState().unread.itemsOf).toBeNull();
  });
});
