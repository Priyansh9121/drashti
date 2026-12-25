import { beforeEach, describe, expect, it } from 'vitest';
import type { PresentationDoc, SlideInfo } from '../../../../shared/library/library';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { readDocAgain, useDocs } from '../panel/docs-store';
import { loadItems, usePlaylists } from '../panel/playlist-store';
import { type MiddleRow, playlistRows } from './rows';

/*
 * The open playlist read again (responsiveness, owner's item 7): every library change (every 2 s during an import)
 * reads the open playlist's items and each of its presentations afresh. What is the same keeps the window's own
 * objects, so its slides' rows draw again only where something changed; and as the playlist opens, its presentations
 * read one by one leave the rows already shown as they were. The main process is stood in for by a fake that answers
 * with new objects every time, as IPC does. Placeholder names only.
 */

type PresentationItem = Extract<PlaylistItemInfo, { kind: 'presentation' }>;

const info = (id: string, index: number, label: string): SlideInfo => ({
  id,
  index,
  label,
  notes: '',
  slide: { id, width: 1920, height: 1080, background: null, elements: [] },
  cues: [],
  transition: null,
  autoAdvanceMs: null,
  macroId: null,
});
const deck = (id: string, labels: string[]): PresentationDoc => ({
  id,
  name: `Placeholder ${id}`,
  width: 1920,
  height: 1080,
  groups: [
    { id: 'g', name: 'Verse', color: null, slides: labels.map((l, i) => info(`${id}-s${String(i)}`, i, l)) },
  ],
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

let labels: Record<string, string[]> = {};
let items: PresentationItem[] = [];
const fake = {
  playlists: { items: () => Promise.resolve(structuredClone(items)) },
  library: {
    getPresentation: (id: string) => {
      const l = labels[id];
      return Promise.resolve(l ? deck(id, l) : null);
    },
  },
};

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { drashti: fake };
  labels = { A: ['one', 'two'], B: ['three', 'four'] };
  items = [item('i1', 'A'), item('i2', 'B')];
  useDocs.setState({ docs: {} });
  usePlaylists.setState({ openId: 'P', items: [], marked: ['i2'], anchorId: null });
});

/** Each slide row's slide, as the rows give it to SlideRow. */
const shown = (): MiddleRow[] =>
  playlistRows(usePlaylists.getState().items, new Map(Object.entries(useDocs.getState().docs)), new Set());
const slidesOf = (rows: MiddleRow[]) => rows.flatMap((r) => (r.kind === 'slide' ? [r.at] : []));
const readAll = async () => {
  await loadItems();
  await readDocAgain('A');
  await readDocAgain('B');
};

describe('the open playlist read again', () => {
  it('keeps its items, what is chosen, its presentations and its rows’ slides when nothing changed', async () => {
    await readAll();
    const { items: had, marked } = usePlaylists.getState();
    const docs = useDocs.getState().docs;
    const first = slidesOf(shown());
    expect(first).toHaveLength(4);
    await readAll();
    expect(usePlaylists.getState().items).toBe(had);
    expect(usePlaylists.getState().marked).toBe(marked);
    expect(useDocs.getState().docs).toBe(docs);
    const again = slidesOf(shown());
    again.forEach((at, i) => {
      expect(at).toBe(first[i]);
    });
  });

  it('takes a changed presentation, and the other’s rows stay as they were', async () => {
    await readAll();
    const first = slidesOf(shown());
    labels = { ...labels, B: ['three', 'FOUR'] };
    await readAll();
    const again = slidesOf(shown());
    expect(again[0]).toBe(first[0]);
    expect(again[1]).toBe(first[1]);
    expect(again[3]).not.toBe(first[3]);
    expect(again[3]?.slide.label).toBe('FOUR');
    // The changed presentation's unchanged slide is the same too.
    expect(again[2]?.slide).toBe(first[2]?.slide);
  });

  it('leaves the rows shown as they were while the next presentation is read as it opens', async () => {
    await loadItems();
    await readDocAgain('A');
    const first = slidesOf(shown());
    expect(first).toHaveLength(2);
    await readDocAgain('B');
    const again = slidesOf(shown());
    expect(again).toHaveLength(4);
    expect(again[0]).toBe(first[0]);
    expect(again[1]).toBe(first[1]);
  });

  it('takes changed items and what is chosen as they come, and says a presentation that could not be read', async () => {
    await readAll();
    const had = usePlaylists.getState().items;
    items = [item('i3', 'A')];
    labels = { A: ['one', 'two'] };
    await readAll();
    expect(usePlaylists.getState().items).not.toBe(had);
    expect(usePlaylists.getState().items.map((i) => i.id)).toEqual(['i3']);
    expect(usePlaylists.getState().marked).toEqual([]);
    expect(useDocs.getState().docs['B']).toBeNull();
    const docs = useDocs.getState().docs;
    await readDocAgain('B');
    expect(useDocs.getState().docs).toBe(docs);
  });
});
