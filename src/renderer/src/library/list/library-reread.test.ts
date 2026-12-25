import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GroupInfo, PresentationDoc, PresentationSummary } from '../../../../shared/library/library';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import { isRepeatId, repeatPresentationId } from '../../../../shared/playlists/repeat';
import {
  loadLibrary,
  loadMedia,
  selectPresentation,
  shownMedia,
  useLibrary,
  useMedia,
  watchLibrary,
} from './library-store';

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
/** The Media list's reads (F6's pin), and whether the drop folder has taken its photo yet (main's dropped_at). */
let mediaLists = 0;
let dropped = false;
const photo = (): MediaSummary => ({
  id: 'placeholder-photo',
  name: 'Placeholder Photo.jpg',
  kind: 'image',
  missing: false,
  unplayable: null,
  format: 'JPEG picture',
  convertedTo: null,
  ...(dropped ? { fromDrop: true as const } : {}),
});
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
  listMedia: () => {
    mediaLists += 1;
    return Promise.resolve([photo()]);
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

/*
 * F6's pin (the lead's ruling on its §2): the drop folder's tick names no presentation, and an import's end names none
 * (`[]`). The Media list shows what the drop folder took (main's dropped_at, read by no presentation's doc), so it is
 * read again on every library change, `[]` included. A change that skipped `[]` would leave a file the drop folder
 * took out of Media's "From the drop folder" filter. Placeholder names.
 */
describe('the Media list, read again on every library change, one naming no presentation included (F6)', () => {
  afterEach(() => {
    useMedia.setState({ media: [], loaded: false, marked: [], anchorId: null, dropOnly: false });
    dropped = false;
  });

  it('shows the file the drop folder took after a change that names no presentation', async () => {
    watchLibrary();
    dropped = false;
    await loadMedia();
    expect(shownMedia({ media: useMedia.getState().media, dropOnly: true })[0]?.fromDrop).toBeUndefined();
    mediaLists = 0;
    // Main marks it taken (dropped_at), then a change naming no presentation comes (an import's end, F6).
    dropped = true;
    await change([]);
    expect(mediaLists, 'read again though the change names no presentation').toBe(1);
    expect(useMedia.getState().media.map((m) => m.fromDrop)).toEqual([true]);
    await change(['B']);
    await change();
    expect(mediaLists, 'and on every other change').toBe(3);
  });
});
