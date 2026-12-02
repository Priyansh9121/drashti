import { beforeEach, describe, expect, it } from 'vitest';
import type { GroupInfo, PresentationDoc, PresentationSummary } from '../../../shared/library';
import { repeatPresentationId } from '../../../shared/repeat';
import { loadLibrary, selectPresentation, showRepeatSteps, useLibrary, watchLibrary } from './library-store';

/*
 * A Repeat Slides playlist's steps in the slide grid (Session 26d) while the library changes (n-a27-libreread §9). A
 * click on such a playlist's item shows its steps as the presentation `repeat:<playlistId>`, which is not in the
 * library's list. Every library change (each import tick, a phone's edit, an autosave) reads the list again, and that
 * read took the steps shown for a removed presentation and chose the library's first instead: the grid left the steps
 * going round, mid-show. The steps stay shown and are read again, and the library's own marks stay as they are (as
 * showRepeatSteps leaves them). The main process is stood in for by a fake that answers with new objects every time,
 * as IPC does. Placeholder names only.
 */

const REPEAT = repeatPresentationId('placeholder-playlist');
const FOCUS = 'placeholder-item/0';

let names: Record<string, string> = {};
let steps: string[] = [];
let heard: ((what: string) => void) | null = null;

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
    Promise.resolve(id === REPEAT || names[id] !== undefined ? docOf(id) : null),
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
  (globalThis as { window?: unknown }).window = { drashti: { library: fake } };
  names = { A: 'Placeholder Alpha', B: 'Placeholder Bravo' };
  steps = ['one', 'two'];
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
});
