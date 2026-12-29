import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asSaved } from '../../../shared/decks/as-saved';
import type {
  EditDoc,
  EditSlide,
  SaveSlidesResult,
  SentDoc,
  SlidesNow,
} from '../../../shared/decks/slide-edit';
import { canBeSaved, isWhole, slidesOf } from '../../../shared/decks/slide-edit';
import { commit, isDirty, redo, setCloseWindow, undo, useEditor } from './editor-store';
import { changeSlide, newShape, newSlide } from './ops';
import { saveSlides } from './save-slides';

/*
 * Save, and go on (alpha.31): the slides stay open as they are, their Undo too, with the library's own ids for what was
 * made here, so the next save changes those same slides and the one on the screens stays the one on the screens.
 */

const look = {
  frame: { x: 0, y: 0, width: 100, height: 100 },
  style: {
    fontFamily: null,
    fontSize: 60,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center' as const,
    verticalAlign: 'middle' as const,
    lineHeight: 1.2,
    shadow: false,
  },
  langs: {},
  background: null,
};
const size = { width: 1920, height: 1080 };
const slide = (id: string, more: Partial<EditSlide> = {}): EditSlide => ({ ...newSlide(null), id, ...more });
const first: EditDoc = {
  presentationId: 'p',
  name: 'Placeholder',
  ...size,
  transition: null,
  loop: false,
  groups: [{ id: 'g', name: 'Verse', color: null, slides: [slide('one'), slide('two')] }],
};
const made = slide('made-here', { elements: [{ ...newShape('rectangle', look, size), id: 'shape-here' }] });
const withMade = (doc: EditDoc): EditDoc => ({
  ...doc,
  groups: doc.groups.map((g) => ({ ...g, slides: [...g.slides, made] })),
});
/** The library's own ids for what was made here. */
const ids: SlidesNow['ids'] = [
  ['made-here', 'lib-slide'],
  ['shape-here', 'lib-shape'],
];
/** Each slide as it was sent: whole, or only its id. */
const sent = (doc: SentDoc | undefined) => (doc?.groups ?? []).flatMap((group) => group.slides);
const whole = (doc: SentDoc | undefined) => sent(doc).filter(isWhole);
const labelled = (doc: EditDoc, id: string, label: string) => changeSlide(doc, id, { label });

describe('the library’s ids for what was made here', () => {
  it('are put wherever it is named; the rest is the very same, and a slide of two documents is one in both', () => {
    const doc = withMade(first);
    const settled = asSaved({ ids, own: [] });
    const now = settled(doc);
    expect(slidesOf(now).map((x) => x.id)).toEqual(['one', 'two', 'lib-slide']);
    expect(slidesOf(now)[2]?.elements[0]?.id).toBe('lib-shape');
    expect(slidesOf(now)[0]).toBe(slidesOf(doc)[0]);
    expect(settled(first)).toBe(first);
    expect(slidesOf(settled(labelled(doc, 'one', 'Meanwhile')))[2]).toBe(slidesOf(now)[2]);
  });

  it('tell a copy that was not saved which page it was made of, by the id that page has now', () => {
    const documentPage = { sha256: 'a'.repeat(64), ext: 'pdf' as const, page: 0 };
    const page = slide('put-in', { documentPage, sourceOccurrenceId: 'put-in' });
    const doc = (...slides: EditSlide[]): EditDoc => ({
      ...first,
      groups: first.groups.map((g) => ({ ...g, slides })),
    });
    const settled = asSaved({ ids: [['put-in', 'lib-page']], own: [] });
    const pages = slidesOf(settled(doc(page, { ...page, id: 'copy' }, slide('one', { documentPage }))));
    expect(pages.map((x) => [x.id, x.sourceOccurrenceId])).toEqual([
      ['lib-page', 'lib-page'],
      ['copy', 'lib-page'],
      ['one', undefined],
    ]);
  });
});

type Save = (id: string, doc: SentDoc, stamp: string) => Promise<SaveSlidesResult>;

describe('Save, and go on', () => {
  const saves: SentDoc[] = [];
  beforeEach(() => {
    saves.length = 0;
    vi.stubGlobal('window', {
      drashti: {
        slideEditor: { onSourcePrepared: () => () => undefined },
        library: {
          saveSlides: (_id: string, doc: SentDoc, stamp: string): Promise<SaveSlidesResult> => {
            if (stamp !== `stamp${String(saves.length)}`)
              return Promise.resolve({ ok: false, message: 'Changed', changedElsewhere: true });
            saves.push(doc);
            const now = { stamp: `stamp${String(saves.length)}`, look, ids, own: [] };
            return Promise.resolve({ ok: true, revisionId: 'r', now });
          },
        },
      },
    });
    useEditor.setState({
      open: { presentationId: 'p', name: 'Placeholder' },
      doc: first,
      opened: first,
      stamp: 'stamp0',
      look,
      slideId: 'one',
      past: [],
      future: [],
      selection: [],
      editing: null,
      typing: { undo: 0, redo: 0 },
      saving: false,
      conflict: null,
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the slide, what is chosen and every step of Undo, and is saved', async () => {
    commit(withMade(first), { select: [] });
    useEditor.setState({ slideId: 'made-here', selection: ['shape-here'] });
    await saveSlides({ stay: true });
    const s = useEditor.getState();
    expect(isDirty(s)).toBe(false);
    expect([s.slideId, s.selection, s.saving, s.stamp]).toEqual([
      'lib-slide',
      ['lib-shape'],
      false,
      'stamp1',
    ]);
    undo();
    expect(slidesOf(useEditor.getState().doc ?? first).map((x) => x.id)).toEqual(['one', 'two']);
    expect(isDirty(useEditor.getState()), 'taken back after the save: a change again').toBe(true);
  });

  it('saves the same slides a second time under the ids they have by then', async () => {
    commit(withMade(first), { select: [] });
    await saveSlides({ stay: true });
    commit(labelled(useEditor.getState().doc ?? first, 'lib-slide', 'Placeholder label'), {});
    await saveSlides({ stay: true });
    expect(saves).toHaveLength(2);
    expect(sent(saves[1]).map((x) => x.id)).toEqual(['one', 'two', 'lib-slide']);
  });

  /** What the library does with a slide it does not take: it refuses the whole save. */
  const refusing = () => {
    const { library: real } = window.drashti as unknown as {
      library: { saveSlides: (id: string, doc: SentDoc, stamp: string) => Promise<unknown> };
    };
    const save = real.saveSlides;
    real.saveSlides = (id, doc, stamp) =>
      whole(doc).every(canBeSaved)
        ? save(id, doc, stamp)
        : Promise.resolve({ ok: false, message: 'Those slides cannot be saved.' });
  };
  const broken = {
    elements: Array.from({ length: 1001 }, (_, n) => ({ ...made.elements[0], id: `e${String(n)}` })),
  };

  it('saves all others when one slide is refused, which goes back to what was saved, and says which', async () => {
    refusing();
    commit(labelled(first, 'one', 'Kept'), {});
    commit(changeSlide(useEditor.getState().doc ?? first, 'two', broken as Partial<EditSlide>), {});
    await saveSlides();
    expect(saves).toHaveLength(1);
    // The one refused is what Main has.
    expect(sent(saves[0]).map((x) => (isWhole(x) ? [x.label, x.elements.length] : x))).toEqual([
      ['Kept', 0],
      { id: 'two', same: true },
    ]);
    const s = useEditor.getState();
    expect(s.problem).toBe(
      'Slide 2 could not be saved with its last changes, so it is as it was before. Undo brings them back.',
    );
    expect([s.saving, isDirty(s)]).toEqual([false, false]);
    undo();
    const back = useEditor.getState();
    expect(slidesOf(back.doc ?? first).map((x) => [x.label, x.elements.length])).toEqual([
      ['Kept', 0],
      ['', 1001],
    ]);
    expect([isDirty(back), back.problem]).toEqual([true, null]);
  });

  it('brings the last changes of a PDF’s page back in one Undo too', async () => {
    const page = (n: number) => ({
      documentPage: { sha256: 'a'.repeat(64), ext: 'pdf' as const, page: n, edited: true },
    });
    const pdf = changeSlide(changeSlide(first, 'one', page(0)), 'two', page(1));
    useEditor.setState({ doc: pdf, opened: pdf });
    refusing();
    commit(labelled(pdf, 'one', 'Kept'), {});
    commit(changeSlide(useEditor.getState().doc ?? pdf, 'two', broken as Partial<EditSlide>), {});
    await saveSlides();
    expect(useEditor.getState().problem).toBe(
      'Page 2 could not be saved with its last changes, so it is as it was before. Undo brings them back.',
    );
    expect(slidesOf(useEditor.getState().doc ?? first).map((x) => x.elements.length)).toEqual([0, 0]);
    undo();
    const s = useEditor.getState();
    expect(slidesOf(s.doc ?? first).map((x) => [x.label, x.elements.length])).toEqual([
      ['Kept', 0],
      ['', 1001],
    ]);
    // The one too much taken out: it is saved with all the rest.
    commit(
      changeSlide(s.doc ?? first, 'two', { elements: broken.elements.slice(1) } as Partial<EditSlide>),
      {},
    );
    await saveSlides({ stay: true });
    expect(whole(saves[1]).map((x) => [x.id, x.elements.length])).toEqual([['two', 1000]]);
    expect(useEditor.getState().problem).toBeNull();
  });

  it('keeps every step of Undo of a file’s pages past two saves, and is saved again at the step that was', async () => {
    const page = { documentPage: { sha256: 'a'.repeat(64), ext: 'pptx' as const, page: 0 } };
    const deck = changeSlide(first, 'one', page);
    useEditor.setState({ doc: deck, opened: deck });
    commit(withMade(deck), {});
    await saveSlides({ stay: true });
    commit(labelled(useEditor.getState().doc ?? deck, 'one', 'Changed'), {});
    await saveSlides({ stay: true });
    undo();
    undo();
    const back = useEditor.getState();
    expect([slidesOf(back.doc ?? deck).length, back.past.length, isDirty(back)]).toEqual([2, 0, true]);
    redo();
    redo();
    expect(isDirty(useEditor.getState())).toBe(false);
  });

  it('goes back no further than to where a page was linked to its file, once that is saved', async () => {
    const link = { documentPage: { sha256: 'a'.repeat(64), ext: 'pdf' as const, page: 0, edited: true } };
    commit(labelled(first, 'two', 'Before'), {});
    commit(changeSlide(useEditor.getState().doc ?? first, 'one', link), {});
    commit(labelled(useEditor.getState().doc ?? first, 'two', 'After'), {});
    await saveSlides({ stay: true });
    const { past } = useEditor.getState();
    expect(past).toHaveLength(1);
    undo();
    expect(slidesOf(useEditor.getState().doc ?? first)[0]?.documentPage).toBeDefined();
  });

  it('names it in the question too when the slides were changed somewhere else meanwhile', async () => {
    refusing();
    commit(changeSlide(first, 'two', broken as Partial<EditSlide>), {});
    useEditor.setState({ stamp: 'another' });
    await saveSlides();
    const s = useEditor.getState();
    expect(s.conflict?.words).toBe(
      'Slide 2 could not be saved with its last changes, so it is as it was before. Undo brings them back. Changed',
    );
    expect([saves.length, s.past.length]).toEqual([0, 2]);
  });

  it('says which new slide to delete when that one is refused, and saves once it is gone', async () => {
    refusing();
    commit(changeSlide(withMade(first), 'made-here', broken as Partial<EditSlide>), {});
    await saveSlides({ stay: true });
    expect(useEditor.getState().problem).toBe(
      'Nothing is saved yet: slide 3 cannot be saved. Delete it, then save again.',
    );
    undo();
    commit(labelled(useEditor.getState().doc ?? first, 'one', 'Kept'), {});
    await saveSlides({ stay: true });
    expect(saves).toHaveLength(1);
    expect(useEditor.getState().problem).toBeNull();
  });

  it('sends one page of 400 whole when one was changed, and the same after the next change', async () => {
    const book: EditDoc = {
      ...first,
      groups: [
        {
          id: 'g',
          name: '',
          color: null,
          slides: Array.from({ length: 400 }, (_, n) => slide(`p${String(n)}`)),
        },
      ],
    };
    useEditor.setState({ doc: book, opened: book, slideId: 'p7' });
    commit(labelled(book, 'p7', 'Changed'), {});
    await saveSlides({ stay: true });
    commit(labelled(useEditor.getState().doc ?? book, 'p8', 'Changed'), {});
    await saveSlides({ stay: true });
    expect(saves.map((doc) => [sent(doc).length, whole(doc).map((x) => x.id)])).toEqual([
      [400, ['p7']],
      [400, ['p8']],
    ]);
  });

  it('sends every slide whole over somebody else’s change, when the master is another, and when Main asks for all', async () => {
    commit(labelled(first, 'one', 'Changed'), {});
    await saveSlides({ stay: true, force: true });
    commit({ ...(useEditor.getState().doc ?? first), master: slide('master') }, {});
    await saveSlides({ stay: true });
    const { library } = window.drashti as unknown as { library: { saveSlides: Save } };
    const save = library.saveSlides;
    library.saveSlides = (id, doc, stamp) =>
      sent(doc).every(isWhole)
        ? save(id, doc, stamp)
        : Promise.resolve({ ok: false, sendAll: true, message: 'All, please' });
    commit(labelled(useEditor.getState().doc ?? first, 'two', 'Changed'), {});
    await saveSlides({ stay: true });
    expect(saves.map((doc) => whole(doc).length)).toEqual([2, 2, 2]);
    expect(useEditor.getState().problem).toBeNull();
  });

  it('keeps what is changed while it saves, as a change to save', async () => {
    commit(withMade(first), { select: [] });
    const saving = saveSlides({ stay: true });
    commit(labelled(useEditor.getState().doc ?? first, 'two', 'Meanwhile'), {});
    await saving;
    const s = useEditor.getState();
    expect(slidesOf(s.doc ?? first).map((x) => [x.id, x.label])).toEqual([
      ['one', ''],
      ['two', 'Meanwhile'],
      ['lib-slide', ''],
    ]);
    expect(isDirty(s)).toBe(true);
  });

  /** The window's own close, told each time. */
  const closing = () => {
    const closed = vi.fn();
    setCloseWindow(closed);
    return closed;
  };

  it('stays open for what is changed while it saves to close: until alpha.33 that went with the window', async () => {
    const closed = closing();
    commit(withMade(first), { select: [] });
    const saving = saveSlides();
    commit(labelled(useEditor.getState().doc ?? first, 'two', 'Meanwhile'), {});
    await saving;
    const s = useEditor.getState();
    expect(closed).not.toHaveBeenCalled();
    expect(slidesOf(s.doc ?? first).map((x) => [x.id, x.label])).toEqual([
      ['one', ''],
      ['two', 'Meanwhile'],
      ['lib-slide', ''],
    ]);
    expect([isDirty(s), s.saving]).toEqual([true, false]);
    await saveSlides();
    expect(closed).toHaveBeenCalledOnce();
    expect(saves).toHaveLength(2);
  });

  it('stays open for words being typed as it saves to close', async () => {
    const closed = closing();
    commit(labelled(first, 'one', 'Changed'), {});
    const saving = saveSlides();
    useEditor.setState({ editing: 'words', typing: { undo: 1, redo: 0 } });
    await saving;
    expect(closed).not.toHaveBeenCalled();
    expect(useEditor.getState().editing).toBe('words');
  });

  it.each([true, false])(
    'leaves the slides opened since alone when the answer comes for those closed (stay: %s)',
    async (stay) => {
      const closed = closing();
      commit(labelled(first, 'one', 'Changed'), {});
      const saving = saveSlides({ stay });
      // Thrown away meanwhile, and another presentation opened in the same window.
      const other: EditDoc = { ...first, presentationId: 'q', name: 'Placeholder other' };
      const changed = labelled(other, 'two', 'Being written');
      const open = { presentationId: 'q', name: other.name };
      useEditor.setState({ open, doc: changed, opened: other, sent: null, stamp: 'its own', saving: false });
      await saving;
      const s = useEditor.getState();
      expect(closed).not.toHaveBeenCalled();
      expect([s.doc, s.opened, s.stamp]).toEqual([changed, other, 'its own']);
    },
  );

  it('does nothing with nothing to save', async () => {
    await saveSlides({ stay: true });
    expect(saves).toEqual([]);
    expect(useEditor.getState().open).not.toBeNull();
  });
});
