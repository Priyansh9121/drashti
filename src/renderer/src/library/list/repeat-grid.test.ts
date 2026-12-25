import { beforeEach, describe, expect, it } from 'vitest';
import type { GroupInfo, PresentationDoc, PresentationSummary } from '../../../../shared/library/library';
import type { PlaylistNode } from '../../../../shared/playlists/playlists';
import { repeatPresentationId } from '../../../../shared/playlists/repeat';
import { loadTree, usePlaylists, watchPlaylists } from '../../playlists/panel/playlist-store';
import {
  loadLibrary,
  selectPresentation,
  showItem,
  type ShownItem,
  showRepeatSteps,
  useLibrary,
  watchLibrary,
} from './library-store';

/*
 * A Repeat Slides playlist's steps in the slide grid (Session 26d) while the library changes (n-a27-libreread §9). A
 * click on such a playlist's item shows its steps as the presentation `repeat:<playlistId>`, which is not in the
 * library's list. Every library change (each import tick, a phone's edit, an autosave) reads the list again, and that
 * read took the steps shown for a removed presentation and chose the library's first instead: the grid left the steps
 * going round, mid-show. The steps stay shown and are read again, and the library's own marks stay as they are (as
 * showRepeatSteps leaves them). The main process is stood in for by a fake that answers with new objects every time,
 * as IPC does. Placeholder names only.
 *
 * Chosen or read again through selectPresentation (a library change, a playlists change, Try again), the steps leave
 * what the grid shows from another playlist as it is (a video clicked in the service's playlist after the steps), so
 * the show still follows it (n-responsive2-review-a27-repeatgrid M1). And a Repeat Slides playlist deleted while its
 * steps are chosen and it is not open lets them go, as the open playlist does (S1), rather than staying chosen and
 * unreadable.
 */

const REPEAT = repeatPresentationId('placeholder-playlist');
const FOCUS = 'placeholder-item/0';

let names: Record<string, string> = {};
let steps: string[] = [];
let heard: ((what: string) => void) | null = null;
/** The Repeat Slides playlist is deleted: the main process answers null for its steps (repeat-slides.ts). */
let repeatGone = false;
let playlistsHeard: (() => void) | null = null;
let tree: PlaylistNode[] = [];

/** A video in the service's playlist (another playlist than the Repeat Slides one), as a click on its row shows it. */
const VIDEO: ShownItem = {
  id: 'placeholder-video-row',
  kind: 'media',
  label: 'Placeholder video',
  mediaId: 'placeholder-video',
  media: 'video',
  missing: false,
  unplayable: null,
  timers: [],
  playlistId: 'placeholder-service',
};

const playlist = (id: string, kind: 'normal' | 'repeat'): PlaylistNode =>
  ({
    id,
    name: `Placeholder ${id}`,
    parentId: null,
    isFolder: false,
    template: false,
    kind,
    itemCount: 1,
    placeholders: 0,
  }) as unknown as PlaylistNode;

const playlistsFake = {
  tree: () => Promise.resolve(tree),
  templates: () => Promise.resolve([]),
  items: () => Promise.resolve([]),
  opened: () => Promise.resolve(null),
  onChanged: (listener: () => void) => {
    playlistsHeard = listener;
    return () => undefined;
  },
};

const summary = (id: string): PresentationSummary => ({
  id,
  name: names[id] ?? id,
  libraryName: 'Default',
  slideCount: 1,
  width: 1920,
  height: 1080,
  kirtanTracks: null,
  kirtan: null,
});
const docOf = (id: string): PresentationDoc => ({
  id,
  name: names[id] ?? 'Placeholder Repeat',
  width: 1920,
  height: 1080,
  groups: [
    {
      id: 'g1',
      name: 'Placeholder',
      color: null,
      slides: (id === REPEAT ? steps : ['one']).map((w, i) => ({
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
  loop: id === REPEAT,
  kirtan: null,
  source: null,
  repeat: id === REPEAT ? { playlistId: 'placeholder-playlist' } : null,
});

const fake = {
  // The library's list never holds a Repeat Slides playlist's steps: they are made from the playlist when read.
  listPresentations: () => Promise.resolve(Object.keys(names).map(summary)),
  getPresentation: (id: string) =>
    Promise.resolve((id === REPEAT && !repeatGone) || names[id] !== undefined ? docOf(id) : null),
  onChanged: (listener: (what: string) => void) => {
    heard = listener;
    return () => undefined;
  },
};

/** Let a change the window heard run to its end (the list read, then the shown presentation read). */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

const texts = (doc: PresentationDoc | null): string[] =>
  (doc?.groups[0]?.slides ?? []).map((s) => (s.slide.elements[0] as { text: string }).text);

beforeEach(() => {
  (globalThis as { window?: unknown }).window = { drashti: { library: fake, playlists: playlistsFake } };
  names = { A: 'Placeholder Alpha', B: 'Placeholder Bravo' };
  steps = ['one', 'two'];
  repeatGone = false;
  tree = [playlist('placeholder-playlist', 'repeat'), playlist('placeholder-service', 'normal')];
  usePlaylists.setState({ openId: null, items: [], tree: [], templates: [] });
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

describe('a Repeat Slides playlist’s steps in the slide grid while the library changes', () => {
  it('stay shown when the library’s list is read again, the library’s own marks as they were', async () => {
    await loadLibrary();
    await selectPresentation('B');
    await showRepeatSteps(REPEAT, FOCUS);
    const { marked, anchorId } = useLibrary.getState();
    expect(useLibrary.getState()).toMatchObject({ selectedId: REPEAT, focusSlideId: FOCUS, marked: ['B'] });
    await loadLibrary();
    const s = useLibrary.getState();
    expect(s).toMatchObject({ selectedId: REPEAT, focusSlideId: FOCUS, item: null, marked, anchorId });
    expect(s.doc?.id).toBe(REPEAT);
  });

  it('are read again on each library change the window hears, the library’s own marks still as they were', async () => {
    watchLibrary();
    expect(heard).not.toBeNull();
    await loadLibrary();
    await selectPresentation('B');
    await showRepeatSteps(REPEAT, FOCUS);
    const { marked, anchorId } = useLibrary.getState();
    expect(marked).toEqual(['B']);
    steps = ['one', 'TWO'];
    heard?.('presentations');
    await settle();
    let s = useLibrary.getState();
    expect(s).toMatchObject({ selectedId: REPEAT, focusSlideId: FOCUS, marked, anchorId, unreadId: null });
    expect(s.doc?.id).toBe(REPEAT);
    expect(texts(s.doc)).toEqual(['one', 'TWO']);
    // A second tick (an import goes on): still the steps, still the same marks.
    heard?.('presentations');
    await settle();
    s = useLibrary.getState();
    expect(s).toMatchObject({ selectedId: REPEAT, marked, anchorId });
    expect(s.doc?.id).toBe(REPEAT);
  });

  it('leave the library’s choosing as it was: a removed presentation shown still gives way to the first', async () => {
    await loadLibrary();
    await selectPresentation('B');
    names = { A: 'Placeholder Alpha' };
    await loadLibrary();
    expect(useLibrary.getState()).toMatchObject({ selectedId: 'A', marked: ['A'] });
    expect(useLibrary.getState().doc?.id).toBe('A');
  });

  it('are chosen by selectPresentation too, as any presentation is, what the grid shows and the marks as they were (M1)', async () => {
    // As library-reread.test.ts (F1) chooses them: the plain path, which never touches what the grid shows (`item`).
    await loadLibrary();
    await selectPresentation('B');
    await showItem(VIDEO);
    const { marked, anchorId } = useLibrary.getState();
    await selectPresentation(REPEAT);
    const s = useLibrary.getState();
    expect(s).toMatchObject({
      selectedId: REPEAT,
      nothingChosen: false,
      unreadId: null,
      item: VIDEO,
      marked,
      anchorId,
    });
    expect(texts(s.doc)).toEqual(['one', 'two']);
  });

  it('leave a video shown from another playlist as it is when the library changes, so the show follows it (M1)', async () => {
    watchLibrary();
    await loadLibrary();
    await selectPresentation('B');
    await showRepeatSteps(REPEAT, FOCUS);
    // Then a video in the service's playlist: it is shown, and the steps stay chosen (a video chooses nothing).
    await showItem(VIDEO);
    expect(useLibrary.getState()).toMatchObject({ item: VIDEO, selectedId: REPEAT });
    steps = ['one', 'TWO'];
    // A change that names no presentation (an import tick), then a second one.
    heard?.('presentations');
    await settle();
    let s = useLibrary.getState();
    expect(s).toMatchObject({ item: VIDEO, selectedId: REPEAT, focusSlideId: FOCUS, unreadId: null });
    expect(texts(s.doc)).toEqual(['one', 'TWO']);
    heard?.('presentations');
    await settle();
    s = useLibrary.getState();
    expect(s).toMatchObject({ item: VIDEO, selectedId: REPEAT, focusSlideId: FOCUS });
  });

  it('leave a video shown from another playlist as it is when the playlists change, the steps read again (M1)', async () => {
    watchPlaylists();
    expect(playlistsHeard).not.toBeNull();
    await loadLibrary();
    await loadTree();
    await showRepeatSteps(REPEAT, FOCUS);
    await showItem(VIDEO);
    // A phone's added photo, a reorder, a rename: the steps follow their playlist, the video stays shown.
    steps = ['one', 'TWO'];
    playlistsHeard?.();
    await settle();
    const s = useLibrary.getState();
    expect(s).toMatchObject({ item: VIDEO, selectedId: REPEAT, focusSlideId: FOCUS, unreadId: null });
    expect(texts(s.doc)).toEqual(['one', 'TWO']);
  });

  it('let go when their Repeat Slides playlist is deleted while not open, as the open playlist’s do (S1)', async () => {
    watchPlaylists();
    await loadLibrary();
    await selectPresentation('B');
    await loadTree();
    await showRepeatSteps(REPEAT, FOCUS);
    await showItem(VIDEO);
    const { marked, anchorId } = useLibrary.getState();
    // Deleted here, from a phone, or with its folder, while another playlist (or none) is open.
    tree = [playlist('placeholder-service', 'normal')];
    repeatGone = true;
    playlistsHeard?.();
    await settle();
    const s = useLibrary.getState();
    expect(s).toMatchObject({ selectedId: null, doc: null, unreadId: null, nothingChosen: true });
    // What the grid showed from a playlist, and the library's own marks, stay as they were.
    expect(s).toMatchObject({ item: VIDEO, marked, anchorId });
    // And a library change after it leaves nothing chosen, as Delete… in the middle does.
    heard?.('presentations');
    await settle();
    expect(useLibrary.getState()).toMatchObject({ selectedId: null, nothingChosen: true, unreadId: null });
  });
});
