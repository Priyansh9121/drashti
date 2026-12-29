import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  EditDoc,
  EditSlidesResult,
  EditSourceRequest,
  EditSourceUpdate,
  EditSlide,
  SaveSlidesResult,
} from '../../../../shared/decks/slide-edit';
import {
  beginGesture,
  commit,
  endGesture,
  isDirty,
  noteOutside,
  openSlideEditor,
  startEditing,
  stopEditing,
  undo,
  updateGesture,
  useEditor,
} from '../editor-store';
import { LINE_WRITTEN_ANEW, PAGE_WRITTEN_ANEW } from '../../../../shared/pdf/page-picture';
import { WORDS_AS_PRINTED, WORDS_STAY } from '../../../../shared/pdf/pdf-word-font';
import type { SlideElement, TextElement } from '../../../../shared/slides/model';
import { writeAnew } from '../AddTools';
import { addSlideAfter, changeSlide, copySlide, newSlide, removeSlides } from '../ops';
import { saveSlides } from '../save-slides';

const doc: EditDoc = {
  presentationId: 'placeholder-pdf',
  name: 'Placeholder PDF',
  width: 480,
  height: 320,
  transition: null,
  loop: false,
  groups: [{ id: 'group', name: '', color: null, slides: [{ ...newSlide(null), id: 'page' }] }],
};
const result = (sourceIssues?: string[]): EditSlidesResult => ({
  ok: true,
  doc,
  stamp: 'placeholder-stamp',
  look: {
    langs: {},
    background: null,
    frame: { x: 10, y: 10, width: 460, height: 300 },
    style: {
      fontFamily: null,
      fontSize: 28,
      fontWeight: 400,
      color: '#ffffff',
      align: 'left',
      verticalAlign: 'top',
      lineHeight: 1.2,
      shadow: false,
    },
  },
  unreadable: 0,
  ...(sourceIssues ? { sourceIssues } : {}),
});

const addedText = (id: string, text: string): TextElement => ({
  id,
  kind: 'text',
  text,
  lang: 'en',
  frame: { x: 20, y: 20, width: 200, height: 30 },
  style: {
    fontFamily: null,
    fontSize: 20,
    fontWeight: 400,
    color: '#000000',
    align: 'left',
    verticalAlign: 'top',
    lineHeight: 1,
    shadow: false,
  },
});

afterEach(() => vi.unstubAllGlobals());

describe('source document limits in the editor view', () => {
  it('retains preparation limits from the existing open API and clears them on the next clean open', async () => {
    const issues = ['Placeholder source objects could not be prepared safely. Saved playback is unchanged.'];
    const slidesForEdit = vi
      .fn<() => Promise<EditSlidesResult>>()
      .mockResolvedValueOnce(result(issues))
      .mockResolvedValueOnce(result());
    vi.stubGlobal('window', {
      drashti: { library: { slidesForEdit }, slideEditor: { onSourcePrepared: () => () => undefined } },
    });

    await openSlideEditor(doc.presentationId, doc.name);
    expect(useEditor.getState()).toHaveProperty('sourceIssues', issues);
    expect(useEditor.getState().doc).toBe(doc);
    expect(useEditor.getState().past).toEqual([]);

    await openSlideEditor(doc.presentationId, doc.name);
    expect(useEditor.getState()).toHaveProperty('sourceIssues', []);
    expect(useEditor.getState().doc).toBe(doc);
    expect(useEditor.getState().past).toEqual([]);
  });
});

it('keeps the newly editable page through an undo of earlier notes edits', async () => {
  let request: EditSourceRequest | undefined;
  let receive: ((update: EditSourceUpdate) => void) | undefined;
  const opened = result();
  if (!opened.ok) throw new Error(opened.message);
  const slide = opened.doc.groups[0]?.slides[0];
  if (!slide) throw new Error('Missing placeholder page.');
  vi.stubGlobal('window', {
    drashti: {
      library: {
        slidesForEdit: (_id: string, pending: EditSourceRequest) => {
          request = pending;
          return Promise.resolve({ ...opened, preparingSource: [slide.id] });
        },
      },
      slideEditor: {
        onSourcePrepared: (listener: typeof receive) => {
          receive = listener;
          return () => {
            receive = undefined;
          };
        },
      },
    },
  });
  await openSlideEditor(doc.presentationId, doc.name);
  expect(useEditor.getState().preparingSource.has(slide.id)).toBe(true);
  commit(changeSlide(opened.doc, slide.id, { notes: 'Placeholder edit' }));
  if (!request || !receive) throw new Error('Missing PDF update subscription.');
  const { requestId } = request;
  receive({ requestId, pages: [{ ...slide, background: '#123456' }], settled: [slide.id] });
  expect(useEditor.getState().preparingSource.has(slide.id)).toBe(false);
  expect(useEditor.getState().doc?.groups[0]?.slides[0]).toMatchObject({
    notes: 'Placeholder edit',
    background: '#123456',
  });
  expect(isDirty(useEditor.getState())).toBe(true);
  undo();
  expect(useEditor.getState().doc?.groups[0]?.slides[0]).toMatchObject({
    notes: slide.notes,
    background: '#123456',
  });
  expect(isDirty(useEditor.getState())).toBe(false);
  receive({ requestId, issues: [] });
});

describe('a page still being read from its PDF (Session 57, C2 part 1)', () => {
  const PREPARING_NOTE =
    'Pages marked Preparing… are still being read from their PDF. Try again once they’re ready.';
  const imported: EditSlide = {
    ...newSlide(null),
    id: 'imported-page',
    documentPage: { sha256: 'a'.repeat(64), ext: 'pdf', page: 3 },
    sourceOccurrenceId: 'imported-page',
  };
  const group = { id: 'group', name: '', color: null };
  const importedDoc: EditDoc = { ...doc, groups: [{ ...group, slides: [imported] }] };

  async function openPreparing(opening: EditDoc) {
    let request: EditSourceRequest | undefined;
    let receive: ((update: EditSourceUpdate) => void) | undefined;
    const opened = result();
    if (!opened.ok) throw new Error(opened.message);
    vi.stubGlobal('window', {
      drashti: {
        library: {
          slidesForEdit: (_id: string, pending: EditSourceRequest) => {
            request = pending;
            return Promise.resolve({ ...opened, doc: opening, preparingSource: ['imported-page'] });
          },
        },
        slideEditor: {
          onSourcePrepared: (listener: typeof receive) => {
            receive = listener;
            return () => {
              receive = undefined;
            };
          },
        },
      },
    });
    await openSlideEditor(opening.presentationId, opening.name);
    if (!request || !receive) throw new Error('Missing PDF update subscription.');
    const { requestId } = request;
    const deliver = receive;
    return (update: { pages: EditSlide[]; settled: string[] }) => deliver({ requestId, ...update });
  }
  const shown = () => useEditor.getState().doc?.groups[0]?.slides ?? [];

  it('can’t be changed or copied until it is ready, says so, and still takes its notes', async () => {
    const deliver = await openPreparing(importedDoc);
    const before = useEditor.getState().doc;
    if (!before) throw new Error('The editor did not open.');
    commit(changeSlide(before, imported.id, { background: '#000000' }));
    expect(useEditor.getState().doc).toBe(before);
    expect(useEditor.getState().note).toBe(PREPARING_NOTE);
    commit(addSlideAfter(before, imported.id, copySlide(imported)));
    expect(useEditor.getState().doc).toBe(before);
    expect(isDirty(useEditor.getState())).toBe(false);
    // Its notes never make it a picture page: they still change.
    commit(changeSlide(before, imported.id, { notes: 'Placeholder notes while preparing' }));
    expect(shown()[0]?.notes).toBe('Placeholder notes while preparing');
    // Once it is ready, it changes as any page does.
    deliver({ pages: [{ ...imported, background: '#123456' }], settled: [imported.id] });
    const ready = useEditor.getState().doc;
    if (!ready) throw new Error('The editor closed.');
    commit(changeSlide(ready, imported.id, { background: '#000000' }));
    expect(shown()[0]?.background).toBe('#000000');
    commit(addSlideAfter(useEditor.getState().doc ?? ready, imported.id, copySlide(imported)));
    expect(shown()).toHaveLength(2);
  });

  /* A page is its own picture (alpha.31): what is put on it lies over that, until its own words are changed. */
  const own = { ...addedText('own', 'Placeholder words of the page'), ofPage: 'object' as const };
  const mark: SlideElement = {
    id: 'mark',
    kind: 'shape',
    frame: { x: 10, y: 10, width: 40, height: 20 },
    fill: '#f4c542',
    cornerRadius: 0,
    opacity: 0.32,
  };
  const page: EditSlide = {
    ...imported,
    background: '#ffffff',
    ground: [
      {
        id: 'picture',
        kind: 'image',
        mediaId: 'placeholder-picture',
        fit: 'stretch',
        frame: { x: 0, y: 0, width: 480, height: 320 },
        ofPage: 'picture',
      },
    ],
    elements: [own],
  };
  const now = () => {
    const at = useEditor.getState().doc;
    if (!at) throw new Error('The editor closed.');
    return at;
  };
  const change = (part: Partial<EditSlide>, coalesce?: string) => {
    commit(changeSlide(now(), imported.id, part), { coalesce });
  };

  it('stays its own picture under a mark and a changed line, and is written anew when its paper is changed, which is said until it is undone', async () => {
    const deliver = await openPreparing(importedDoc);
    deliver({ pages: [page], settled: [imported.id] });
    change({ elements: [own, mark] });
    expect(shown()[0]).toMatchObject({ ground: [{ id: 'picture' }], documentPage: { edited: true } });
    expect(useEditor.getState().said).toBeNull();
    // The same words put on it once more are one's own, and leave the page as it is.
    change({ elements: [own, mark, { ...own, id: 'again' }] });
    expect(shown()[0]?.ground).toBeDefined();
    expect(shown()[0]?.elements.map((element) => element.ofPage)).toEqual(['object', undefined, undefined]);

    // A changed line is written over a patch, and the rest of the page stays its picture.
    change({ elements: [{ ...own, text: 'Placeholder w' }, mark] }, 'typing');
    expect(shown()[0]?.ground?.map((element) => element.ofPage)).toEqual(['picture', 'patch']);
    expect(shown()[0]?.elements.some((element) => element.ofPage)).toBe(false);
    expect(useEditor.getState().said).toEqual({ words: LINE_WRITTEN_ANEW, doc: now() });
    // Said on while the line is typed on.
    change({ elements: [{ ...own, ofPage: undefined, text: 'Placeholder wo' }, mark] }, 'typing');
    expect(useEditor.getState().said).toEqual({ words: LINE_WRITTEN_ANEW, doc: now() });
    undo();

    change({ background: '#fff3d6' }, 'paper');
    expect(shown()[0]?.ground).toBeUndefined();
    expect(shown()[0]?.elements.some((element) => element.ofPage)).toBe(false);
    change({ background: '#fff3d7' }, 'paper');
    expect(useEditor.getState().said).toEqual({ words: PAGE_WRITTEN_ANEW, doc: now() });
    undo();
    expect(shown()[0]?.ground).toBeDefined();
  });

  it('says of letters that cannot be typed over what can be done with them, and types nothing', async () => {
    const picture = {
      ...mark,
      id: 'printed',
      kind: 'image',
      mediaId: 'm',
      fit: 'stretch',
      name: WORDS_AS_PRINTED,
    };
    const deliver = await openPreparing(importedDoc);
    deliver({ pages: [{ ...page, elements: [picture] } as EditSlide], settled: [imported.id] });
    startEditing('printed');
    expect(useEditor.getState()).toMatchObject({ editing: null, note: WORDS_STAY });
  });

  it('has a line for new words in the place of letters that cannot be read, in one step for Undo', async () => {
    const picture: SlideElement = {
      ...mark,
      id: 'printed',
      kind: 'image',
      mediaId: 'm',
      fit: 'stretch',
      name: WORDS_AS_PRINTED,
      frame: { x: 40, y: 60, width: 200, height: 20 },
      ofPage: 'object',
    };
    const deliver = await openPreparing(importedDoc);
    deliver({ pages: [{ ...page, elements: [picture, own] }], settled: [imported.id] });
    writeAnew(picture);
    const [kept, line] = shown()[0]?.elements ?? [];
    expect(kept?.id).toBe(own.id);
    expect(line).toMatchObject({
      kind: 'text',
      text: '',
      frame: { x: 40, width: 200 },
      style: { fontSize: 20 },
    });
    expect(useEditor.getState()).toMatchObject({ editing: line?.id, selection: [line?.id] });
    // The printed letters are covered, and one Undo has them back.
    expect(shown()[0]?.ground?.map((element) => element.ofPage)).toEqual(['picture', 'patch']);
    stopEditing();
    undo();
    expect(shown()[0]?.elements.map((element) => element.id)).toEqual(['printed', own.id]);
  });

  it('is saved, with nothing left to save, when its words arrive while another page is saved', async () => {
    const other = { ...newSlide(null), id: 'other-page' };
    const deliver = await openPreparing({
      ...importedDoc,
      groups: [{ ...group, slides: [imported, other] }],
    });
    let answer: ((result: SaveSlidesResult) => void) | undefined;
    window.drashti.library.saveSlides = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    commit(changeSlide(now(), other.id, { notes: 'Placeholder notes' }));
    const saving = saveSlides({ stay: true });
    deliver({ pages: [page], settled: [imported.id] });
    const { look } = useEditor.getState();
    if (!answer || !look) throw new Error('Nothing was sent.');
    answer({ ok: true, revisionId: 'revision', now: { stamp: 'next', look, ids: [], own: [] } });
    await saving;
    expect(shown()[0]?.elements).toEqual([own]);
    expect(isDirty(useEditor.getState())).toBe(false);
  });

  it('has its words when Undo brings it back, though it was deleted and that was saved before they came', async () => {
    const other = { ...newSlide(null), id: 'other-page' };
    const deliver = await openPreparing({
      ...importedDoc,
      groups: [{ ...group, slides: [imported, other] }],
    });
    const { look } = useEditor.getState();
    if (!look) throw new Error('The editor did not open.');
    window.drashti.library.saveSlides = () =>
      Promise.resolve({ ok: true, revisionId: 'revision', now: { stamp: 'next', look, ids: [], own: [] } });
    commit(removeSlides(now(), [imported.id]));
    await saveSlides({ stay: true });
    deliver({ pages: [page], settled: [imported.id] });
    undo();
    expect(shown()[0]?.elements).toEqual([own]);
  });

  it('takes marks while its own words are still read, and puts those in under them', async () => {
    const marked = { ...page, documentPage: { ...imported.documentPage, edited: true }, elements: [mark] };
    const deliver = await openPreparing({
      ...importedDoc,
      groups: [{ ...group, slides: [marked] }],
    } as EditDoc);
    change({ elements: [mark, { ...mark, id: 'second' }] });
    expect(useEditor.getState().note).toBeNull();
    // Nothing takes the picture of a page away whose words are not there.
    change({ background: '#000000' });
    expect(shown()[0]?.ground).toBeDefined();
    undo();
    deliver({ pages: [{ ...marked, elements: [own, mark] } as EditSlide], settled: [imported.id] });
    expect(shown()[0]?.elements.map((element) => element.id)).toEqual(['own', 'mark', 'second']);
    undo();
    expect(shown()[0]?.elements.map((element) => element.id)).toEqual(['own', 'mark']);
    expect(isDirty(useEditor.getState())).toBe(false);
  });

  it('is copied with a picture of its own', () => {
    const copy = copySlide(page);
    expect(copy.ground).toMatchObject([{ mediaId: 'placeholder-picture', ofPage: 'picture' }]);
    expect(copy.ground?.[0]?.id).not.toBe('picture');
  });

  it('takes a prepared page’s deck with it, keeping the editor’s own transitions', async () => {
    const own = { transition: { kind: 'dissolve' as const, durationMs: 400 }, mode: 'over' as const };
    const stored = {
      ...imported,
      deck: { steps: [], media: [], stepTransitions: { 1: own } },
    } satisfies EditSlide;
    const deliver = await openPreparing({
      ...doc,
      groups: [{ id: 'group', name: '', color: null, slides: [stored] }],
    });
    // The editor sets its own transition into the slide while the page is read.
    const opened = useEditor.getState().doc;
    if (!opened) throw new Error('The editor did not open.');
    commit(changeSlide(opened, stored.id, { deck: { ...stored.deck, drashti: own } }));
    const motion = { effects: [], stepsMs: [400, 600], approximate: false };
    deliver({
      pages: [
        {
          ...stored,
          deck: { steps: [], media: [], motion, transition: { name: 'Placeholder', durationMs: 300 } },
        },
      ],
      settled: [stored.id],
    });
    expect(shown()[0]?.deck).toEqual({
      steps: [],
      media: [],
      motion,
      transition: { name: 'Placeholder', durationMs: 300 },
      drashti: own,
      stepTransitions: { 1: own },
    });
  });
});

describe('a page read from its PDF meanwhile (alpha.33)', () => {
  const two: EditDoc = {
    ...doc,
    groups: doc.groups.map((g) => ({ ...g, slides: [...g.slides, { ...newSlide(null), id: 'next' }] })),
  };
  /** The PDF open, its second page still being read; gives what tells of it. */
  const reading = async () => {
    let request: EditSourceRequest | undefined;
    let receive: ((update: EditSourceUpdate) => void) | undefined;
    const opened = { ...result(), doc: two } as EditSlidesResult;
    vi.stubGlobal('window', {
      drashti: {
        library: {
          slidesForEdit: (_id: string, pending: EditSourceRequest) => {
            request = pending;
            return Promise.resolve({ ...opened, preparingSource: ['next'] });
          },
        },
        slideEditor: {
          onSourcePrepared: (listener: typeof receive) => ((receive = listener), () => undefined),
        },
      },
    });
    await openSlideEditor(doc.presentationId, doc.name);
    return () =>
      receive?.({
        requestId: request?.requestId ?? '',
        pages: [{ ...newSlide(null), id: 'next', background: '#123456' }],
        settled: ['next'],
      });
  };
  const next = (of: EditDoc | null) => of?.groups[0]?.slides[1]?.background;

  it('stays read when something on another page is being dragged', async () => {
    const arrives = await reading();
    const drag = (notes: string) => updateGesture((from) => changeSlide(from, 'page', { notes }));
    beginGesture();
    drag('Placeholder, on its way');
    arrives();
    drag('Placeholder, there');
    endGesture();
    const s = useEditor.getState();
    expect(s.doc?.groups[0]?.slides[0]?.notes).toBe('Placeholder, there');
    expect([next(s.doc), next(s.opened)]).toEqual(['#123456', '#123456']);
  });

  it('is in every step of Undo, though a change outside was being taken back', async () => {
    const arrives = await reading();
    commit(changeSlide(two, 'page', { notes: 'Placeholder' }));
    let done: (ok: boolean) => void = () => undefined;
    noteOutside({ undo: () => new Promise<boolean>((resolve) => (done = resolve)), redo: () => true });
    undo();
    arrives();
    done(true);
    await Promise.resolve();
    await Promise.resolve();
    const s = useEditor.getState();
    expect([s.past.length, s.future.length]).toEqual([1, 1]);
    undo();
    expect(next(useEditor.getState().doc)).toBe('#123456');
  });
});
