import { beforeEach, describe, expect, it } from 'vitest';
import type { GroupInfo, PresentationDoc, PresentationSummary } from '../../../shared/library';
import { isRepeatId, repeatPresentationId } from '../../../shared/repeat';
import { loadLibrary, selectPresentation, useLibrary, watchLibrary } from './library-store';

/*
 * The library read again (responsiveness, owner's item 7): every library change (every 2 s during an import) reads
 * the list and the open presentation afresh. What is the same keeps the window's own objects, so the open
 * presentation's rows (each a slide's picture) draw again only for a slide that changed. The main process is stood
 * in for by a fake that answers with new objects every time, as IPC does. Placeholder names only.
 */

let words: string[] = [];
let names: Record<string, string> = {};

const summary = (id: string): PresentationSummary => ({
  id,
  name: names[id] ?? id,
  libraryName: 'Default',
  slideCount: words.length,
  width: 1920,
  height: 1080,
  kirtanTracks: null,
  kirtan: null,
});
const docOf = (id: string): PresentationDoc => ({
  id,
  name: names[id] ?? id,
  width: 1920,
  height: 1080,
  groups: [
    {
      id: 'g1',
      name: 'Verse',
      color: null,
      slides: words.map((w, i) => ({
        id: `${id}-s${String(i)}`,
        index: i,
        label: '',
        notes: '',
        slide: { width: 1920, height: 1080, elements: [{ kind: 'text', text: w }] },
        cues: [],
        transition: null,
        autoAdvanceMs: null,
      })),
    },
  ] as unknown as GroupInfo[],
  arrangements: [],
  selectedArrangementId: null,
  transition: null,
  loop: false,
  kirtan: null,
  source: null,
});

let reads = 0;
let lists = 0;
let heard: ((what: string, ids?: readonly string[]) => void) | null = null;
const fake = {
  listPresentations: () => {
    lists += 1;
    return Promise.resolve(Object.keys(names).map(summary));
  },
  onChanged: (listener: (what: string, ids?: readonly string[]) => void) => {
    heard = listener;
    return () => undefined;
  },
  // A Repeat Slides id reads though it is never listed, as main's playableDoc builds it from its playlist.
  getPresentation: (id: string) => {
    reads += 1;
    return Promise.resolve(names[id] === undefined && !isRepeatId(id) ? null : docOf(id));
  },
};

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { drashti: { library: fake } };
  words = ['one', 'two', 'three'];
  names = { A: 'Placeholder Alpha', B: 'Placeholder Bravo' };
  reads = 0;
  useLibrary.setState({
    presentations: [],
    selectedId: null,
    doc: null,
    marked: [],
    anchorId: null,
    item: null,
    focusSlideId: null,
    nothingChosen: false,
    unreadId: null,
  });
});

const slidesOf = (doc: PresentationDoc | null) => doc?.groups[0]?.slides ?? [];

describe('the open presentation read again', () => {
  it('keeps the very same presentation when nothing changed', async () => {
    await selectPresentation('A');
    const first = useLibrary.getState().doc;
    expect(first?.id).toBe('A');
    await selectPresentation('A');
    expect(reads).toBe(2);
    expect(useLibrary.getState().doc).toBe(first);
  });

  it('keeps each unchanged slide and takes the one that changed', async () => {
    await selectPresentation('A');
    const first = useLibrary.getState().doc;
    words = ['one', 'TWO', 'three'];
    await selectPresentation('A');
    const again = useLibrary.getState().doc;
    expect(again).not.toBe(first);
    expect(again).toEqual(docOf('A'));
    expect(slidesOf(again)[0]).toBe(slidesOf(first)[0]);
    expect(slidesOf(again)[1]).not.toBe(slidesOf(first)[1]);
    expect(slidesOf(again)[2]).toBe(slidesOf(first)[2]);
  });

  it('takes another presentation as it comes, and says one that could not be read', async () => {
    await selectPresentation('A');
    await selectPresentation('B');
    expect(useLibrary.getState().doc).toEqual(docOf('B'));
    await selectPresentation('C');
    expect(useLibrary.getState()).toMatchObject({ selectedId: 'C', unreadId: 'C', doc: null });
    names = { ...names, C: 'Placeholder Charlie' };
    await selectPresentation('C');
    expect(useLibrary.getState()).toMatchObject({ selectedId: 'C', unreadId: null });
    expect(useLibrary.getState().doc).toEqual(docOf('C'));
  });
});

describe('the library list read again', () => {
  it('keeps each unchanged row, takes a renamed one, and is always a new list (the playlists follow it)', async () => {
    await loadLibrary();
    const first = useLibrary.getState().presentations;
    expect(first.map((p) => p.id)).toEqual(['A', 'B']);
    await loadLibrary();
    const same = useLibrary.getState().presentations;
    expect(same).not.toBe(first);
    expect(same[0]).toBe(first[0]);
    expect(same[1]).toBe(first[1]);
    names = { ...names, B: 'Placeholder Renamed' };
    await loadLibrary();
    const renamed = useLibrary.getState().presentations;
    expect(renamed[0]).toBe(first[0]);
    expect(renamed[1]?.name).toBe('Placeholder Renamed');
  });
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** A library change as main sends it (the list, then the open presentation, each its own IPC answer). */
const change = async (ids?: readonly string[]) => {
  heard?.('presentations', ids);
  await settle();
  await settle();
};

describe('the open presentation, read again as a library change names it (F1)', () => {
  it('reads the list on every change, and the open presentation only when the change names it or names none', async () => {
    watchLibrary();
    await selectPresentation('A');
    reads = 0;
    lists = 0;
    await change(['B']);
    expect(lists).toBe(1);
    expect(reads, 'another presentation written: the open one is not read').toBe(0);
    await change(['A']);
    expect(reads).toBe(1);
    await change();
    expect(reads, 'a change that names none: any may have changed').toBe(2);
    expect(lists).toBe(3);
  });

  it('tries again, on any change, an open presentation that could not be read, and the Repeat Slides steps shown', async () => {
    watchLibrary();
    await selectPresentation('C');
    expect(useLibrary.getState().unreadId).toBe('C');
    names = { ...names, C: 'Placeholder Charlie' };
    reads = 0;
    await change(['B']);
    expect(reads).toBe(1);
    expect(useLibrary.getState()).toMatchObject({ selectedId: 'C', unreadId: null });
    const repeat = repeatPresentationId('placeholder-playlist');
    await selectPresentation(repeat);
    expect(useLibrary.getState()).toMatchObject({ selectedId: repeat, unreadId: null });
    reads = 0;
    await change(['B']);
    expect(reads, 'its steps are other presentations’ slides').toBe(1);
    expect(useLibrary.getState(), 'kept, though never listed').toMatchObject({
      selectedId: repeat,
      unreadId: null,
    });
  });
});
