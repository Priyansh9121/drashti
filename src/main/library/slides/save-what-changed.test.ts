import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { asSaved } from '../../../shared/decks/as-saved';
import { IPC } from '../../../shared/bridge/ipc';
import {
  type EditDoc,
  type EditSlide,
  type EditSlidesResult,
  type EditSourceUpdate,
  isWhole,
  onlyChanged,
  type SaveSlidesResult,
  type SentDoc,
  type SlidesNow,
  slidesOf,
} from '../../../shared/decks/slide-edit';
import { DEFAULT_THEME } from '../../../shared/slides/themes';
import { addSlideAfter, copySlides, newTimerSlide } from '../../../renderer/src/editor/ops';
import type { ContentRows } from '../../db/library/content';
import { PresentationRepo } from '../../db/library/presentations';
import { SettingsRepo } from '../../db/base/settings';
import { sourceWrite } from '../../documents/source-write';
import { MediaStore } from '../../import/media/media-store';
import { OriginalsStore } from '../../import/media/originals-store';
import { makeTestPdf } from '../../import/testing/make-pdf';
import { makeTestPptx } from '../../import/testing/make-pptx';
import { nativeSourceReader } from '../../import/testing/native-source-reader';
import { originalWorld } from '../../import/testing/original-fixture';
import { Revisions } from './revisions';
import { registerSlidesIpc } from './slides-ipc';
import { themeLook } from './themes';

/*
 * A save sends only the slides that were changed, and the editor goes on without reading the file again (alpha.31): with
 * hundreds of pages all of them were checked, written and read anew at each Save, and Main stood still in a live sabha.
 */
const handlers = new Map<string, (...args: unknown[]) => unknown>();
vi.mock('../../ipc/handle', () => ({
  handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
    handlers.set(channel, fn);
  },
}));
beforeEach(() => handlers.clear());

type Opened = Extract<EditSlidesResult, { ok: true }>;
const PICTURE =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

type World = ReturnType<typeof originalWorld>;
const words = (count: number) => Array.from({ length: count }, (_, n) => `Placeholder page ${String(n + 1)}`);

async function importedPdf(w: World, count: number): Promise<string> {
  const color = [40, 80, 20] as [number, number, number];
  writeFileSync(
    w.source,
    makeTestPdf(words(count).map((text) => ({ width: 960, height: 540, color, text }))),
  );
  const { id } = await w.importPdf({
    drawPdf: (_pdf, outDir) => {
      mkdirSync(outDir, { recursive: true });
      const file = join(outDir, 'page.png');
      writeFileSync(file, Buffer.from(PICTURE, 'base64'));
      const pages = Array.from({ length: count }, (_, index) => ({ index, file, notes: '' }));
      return Promise.resolve({
        ok: true as const,
        width: 1920,
        height: 1080,
        pages,
        total: count,
        failed: [],
      });
    },
  });
  return id;
}

/** A PowerPoint file as its import stores it: each slide its picture, and the page of the file kept with it. */
async function importedPptx(w: World, count: number): Promise<string> {
  const file = join(w.root, 'Placeholder deck.pptx');
  writeFileSync(file, makeTestPptx(words(count).map((text) => ({ text, color: '204060' }))));
  const room = { freeBytes: () => 1024 ** 4 };
  const originals = new OriginalsStore(w.db, w.mediaDir, room);
  const staged = await originals.stage(file, 'pptx');
  if (!staged.ok) throw new Error(staged.message);
  const { sha256 } = staged.original;
  originals.register(staged.original);
  const media = new MediaStore(w.db, { dir: w.mediaDir, ...room });
  const presentations = new PresentationRepo(w.db);
  return presentations.insert({
    libraryId: presentations.ensureLibrary('Placeholder decks'),
    name: 'Placeholder deck',
    width: 1280,
    height: 720,
    source: { kind: 'pictures', path: file, ref: null, importedAt: null },
    sourceHash: sha256,
    groups: [
      {
        name: '',
        slides: words(count).map((_, page) => {
          const drawn = join(w.root, `page ${String(page)}.png`);
          return {
            documentPage: { sha256, ext: 'pptx' as const, page },
            elements: [
              {
                id: randomUUID(),
                kind: 'image' as const,
                mediaId: media.addMissing(drawn, 'image', { kind: 'drashti', path: file }),
                fit: 'fit' as const,
                frame: { x: 0, y: 0, width: 1280, height: 720 },
              },
            ],
          };
        }),
      },
    ],
  });
}

/** A file's pages open in the editor, with the window's part in it: what it sends, its Undo, and how it goes on. */
async function editor(count = 4, reader = nativeSourceReader, kind: 'pdf' | 'pptx' = 'pdf') {
  const w = originalWorld();
  const id = await (kind === 'pdf' ? importedPdf : importedPptx)(w, count);
  const presentations = new PresentationRepo(w.db);
  const revisions = new Revisions();
  const read = vi.fn(reader);
  registerSlidesIpc({
    db: w.db,
    presentations,
    revisions,
    settings: new SettingsRepo(w.db),
    fromOperator: () => true,
    mayPrepareSource: () => true,
    sourceReader: read,
    sourceWrite: sourceWrite(w.db),
    lookFor: (_theme, size) => themeLook({ ...DEFAULT_THEME }, size.width, size.height),
    changed: () => undefined,
  });
  /** The window's page, which asks for the slides and saves them. */
  const from: { sender?: object } = {};
  const open = async (): Promise<Opened> => {
    const result = (await handlers.get(IPC.library.slidesForEdit)?.(from, id)) as EditSlidesResult;
    if (!result.ok) throw new Error(result.message);
    return result;
  };
  const send = async (doc: SentDoc, stamp: string, force = false) =>
    (await handlers.get(IPC.library.saveSlides)?.(
      from,
      id,
      structuredClone(doc),
      stamp,
      force,
    )) as SaveSlidesResult;
  const first = await open();
  const now = { doc: first.doc, opened: first.doc, stamp: first.stamp, past: [] as EditDoc[] };
  const saves: string[] = [];
  /** Save, as the window does it: how many slides went whole. */
  const save = async (doc: EditDoc, anyway = false): Promise<number> => {
    const sent = anyway ? doc : onlyChanged(doc, now.opened);
    const result = await send(sent, now.stamp, anyway);
    if (!result.ok) throw new Error(result.message);
    const settled = asSaved(result.now);
    now.doc = now.opened = settled(doc);
    now.past = now.past.map(settled);
    now.stamp = result.now.stamp;
    saves.push(result.revisionId);
    return sent.groups.flatMap((g) => g.slides).filter(isWhole).length;
  };
  return {
    w,
    id,
    presentations,
    revisions,
    read,
    from,
    open,
    send,
    save,
    saves,
    now,
    rows: () => presentations.content(id),
  };
}

const change = (doc: EditDoc, at: number, how: (slide: EditSlide) => EditSlide): EditDoc => {
  const id = slidesOf(doc)[at]?.id;
  return {
    ...doc,
    groups: doc.groups.map((g) => ({ ...g, slides: g.slides.map((s) => (s.id === id ? how(s) : s)) })),
  };
};
const marked = (slide: EditSlide): EditSlide => ({
  ...slide,
  elements: [
    ...slide.elements,
    {
      id: randomUUID(),
      kind: 'shape',
      shape: 'ellipse',
      frame: { x: 10, y: 10, width: 200, height: 40 },
      fill: null,
      outline: { color: '#c63030', width: 4 },
      cornerRadius: 0,
      opacity: 1,
    },
  ],
});
/** A slide as the volunteer has it; what a page of the file has itself gets other ids each time it is read, or copied. */
const seen = (doc: EditDoc) =>
  slidesOf(doc).map(({ elements, ...slide }) => {
    const theFiles = slide.documentPage && !slide.documentPage.edited;
    return {
      ...slide,
      elements: elements.map((el) =>
        theFiles || el.ofPage === 'object' || el.id.includes('-pptx-') ? { ...el, id: '', mediaId: '' } : el,
      ),
    };
  });

it('one page changed of four is the only one sent and written; the others stay as they are stored', async () => {
  const s = await editor();
  try {
    const before = s.rows();
    expect(await s.save(change(s.now.doc, 1, marked))).toBe(1);
    const after = s.rows();
    const others = (rows: typeof before) => ({
      slides: rows?.slides.filter((_, at) => at !== 1),
      elements: rows?.elements.filter((e) => e.slide_id !== rows.slides[1]?.id),
    });
    expect(others(after)).toEqual(others(before));
    expect(
      after?.elements.filter((e) => e.slide_id === after.slides[1]?.id && e.kind === 'shape'),
    ).toHaveLength(1);
    // The operator window's Undo has all of it as it was before.
    expect(s.revisions.take(s.saves[0] ?? '')).toEqual([before]);
  } finally {
    s.w.clean();
  }
});

it('more words than a slide can hold are refused with the slide’s number, though only that slide was sent', async () => {
  const s = await editor();
  try {
    const before = s.rows();
    // These letters are kept as two each, so there are fewer of them in the window than in the library.
    const full = change(s.now.doc, 2, (slide) => ({
      ...slide,
      elements: [
        ...slide.elements,
        {
          id: randomUUID(),
          kind: 'text',
          text: '\u0958'.repeat(15_000),
          lang: 'hi',
          frame: { x: 0, y: 0, width: 900, height: 500 },
          style: themeLook({ ...DEFAULT_THEME }, 960, 540).style,
        },
      ],
    }));
    const answer = await s.send(onlyChanged(full, s.now.opened), s.now.stamp);
    expect(answer).toMatchObject({
      ok: false,
      message: expect.stringMatching(/^Slide 3 has more words than one slide can hold/u) as string,
    });
    expect(s.rows()).toEqual(before);
    // Nothing of it stands in the way of the next save.
    expect(await s.save(change(s.now.doc, 1, marked))).toBe(1);
  } finally {
    s.w.clean();
  }
});

it('goes on with what a new opening would show, and reads no page again', async () => {
  const s = await editor();
  try {
    const reads = s.read.mock.calls.length;
    let doc = change(s.now.doc, 0, marked);
    doc = change(doc, 2, (slide) => ({ ...slide, notes: 'Placeholder note' }));
    doc = copySlides(doc, [slidesOf(doc)[1]?.id ?? '', slidesOf(doc)[0]?.id ?? '']).doc;
    expect(await s.save(doc)).toBe(4);
    // Again, on the page marked before, on a copy, and with a page away and another moved.
    doc = change(change(s.now.doc, 0, marked), 1, marked);
    const pages = slidesOf(doc);
    doc = {
      ...doc,
      groups: [
        { ...(doc.groups[0] ?? { id: '', name: '', color: null }), slides: pages.slice(0, 5).reverse() },
      ],
    };
    expect(await s.save(doc)).toBe(2);
    expect(s.read.mock.calls.length, 'the PDF read again').toBe(reads);
    const kept = s.now.doc;
    const opened = await s.open();
    expect(seen(kept)).toEqual(seen(opened.doc));
  } finally {
    s.w.clean();
  }
});

it('a copy of a page saved with a mark keeps its own when the mark is taken off it', async () => {
  const s = await editor();
  try {
    await s.save(change(s.now.doc, 0, marked));
    const copied = copySlides(s.now.doc, [slidesOf(s.now.doc)[0]?.id ?? '']).doc;
    const at = slidesOf(copied).findIndex((slide) => !slidesOf(s.now.doc).some((was) => was.id === slide.id));
    await s.save(
      change(copied, at, (slide) => ({ ...slide, elements: slide.elements.filter((e) => e.ofPage) })),
    );
    const { doc } = await s.open();
    const marks = slidesOf(doc).map((slide) => slide.elements.filter((e) => !e.ofPage).length);
    expect([marks[0], marks[at]]).toEqual([1, 0]);
  } finally {
    s.w.clean();
  }
});

it('a page changed somewhere else since is never put back by a slide that was only named', async () => {
  const s = await editor();
  try {
    const sent = onlyChanged(change(s.now.doc, 0, marked), s.now.opened);
    const other = await s.send(
      change(s.now.doc, 3, (slide) => ({ ...slide, notes: 'From the Remote' })),
      s.now.stamp,
    );
    expect(other.ok).toBe(true);
    const before = s.rows();
    expect(await s.send(sent, s.now.stamp)).toMatchObject({ ok: false, changedElsewhere: true });
    // Forced over it, all of them must come whole: only then is it known what they are.
    expect(await s.send(sent, s.now.stamp, true)).toMatchObject({ ok: false, sendAll: true });
    expect(s.rows()).toEqual(before);
    // Nor does a slide that Main has not, or one whose things are in another too.
    const stamp = (other as { now: SlidesNow }).now.stamp;
    const [group] = sent.groups;
    if (!group) throw new Error('no group');
    const strange = {
      ...sent,
      groups: [{ ...group, slides: [...group.slides, { id: randomUUID(), same: true as const }] }],
    };
    expect(await s.send(strange, stamp)).toMatchObject({ ok: false, sendAll: true });
    expect(s.rows()).toEqual(before);
  } finally {
    s.w.clean();
  }
});

it('the pages still being read when it is saved are read on, and can be changed and saved then', async () => {
  let go: () => void = () => undefined;
  const hold = new Promise<void>((resolve) => {
    go = resolve;
  });
  // The first three pages at once, the others when they are let through.
  const reader: typeof nativeSourceReader = async (request) => {
    const result = await nativeSourceReader({ ...request, onPdfPage: undefined });
    if (!result.ok) return result;
    const held = request.sourcePages.length > 3 && request.onPdfPage !== undefined;
    for (const [n, page] of result.pages.entries()) {
      if (held && n === 3) await hold;
      if (!(await request.checkpoint())) return { ok: false, message: 'Cancelled.' };
      await request.onPdfPage?.(page.sourceIndex, page);
    }
    return result;
  };
  const s = await editor(5, reader);
  try {
    // Changed somewhere else since: opened again, the pages are read anew.
    const rows = s.rows();
    if (rows) s.presentations.setContent(rows);
    const updates: EditSourceUpdate[] = [];
    const sender = {
      isDestroyed: () => false,
      send: (_channel: string, update: EditSourceUpdate) => void updates.push(structuredClone(update)),
    };
    s.from.sender = sender;
    const opening = handlers.get(IPC.library.slidesForEdit)?.(s.from, s.id, {
      requestId: randomUUID(),
      slideId: slidesOf(s.now.doc)[0]?.id,
    });
    const opened = (await opening) as Opened;
    const waiting = opened.preparingSource ?? [];
    expect(waiting.length, 'pages still being read').toBeGreaterThan(0);
    const last = waiting.at(-1) ?? '';
    const at = slidesOf(opened.doc).findIndex((slide) => slide.id === last);
    Object.assign(s.now, { doc: opened.doc, opened: opened.doc, stamp: opened.stamp });
    // One that is read is marked, one that is not yet has a note, and it is saved.
    expect(await s.save(change(change(opened.doc, 0, marked), at, (x) => ({ ...x, notes: 'Early' })))).toBe(
      2,
    );
    updates.length = 0;
    go();
    await vi.waitFor(() => {
      expect(updates.some((update) => 'issues' in update)).toBe(true);
    });
    const page = updates
      .flatMap((update) => ('pages' in update ? update.pages : []))
      .find((each) => each.id === last);
    expect(page?.elements.some((element) => element.ofPage === 'object')).toBe(true);
    // As the window takes it in: the same page in what is shown and in what was opened.
    const withPage = change(s.now.doc, at, (slide) => ({
      ...page,
      ...slide,
      elements: page?.elements ?? [],
      ground: page?.ground,
      pageSize: page?.pageSize,
    }));
    Object.assign(s.now, { doc: withPage, opened: withPage });
    expect(await s.save(change(withPage, at, marked))).toBe(1);
    const pages = slidesOf((await s.open()).doc);
    const marks = (slide?: EditSlide) => slide?.elements.filter((e) => !e.ofPage).length;
    expect([marks(pages[0]), marks(pages[at])]).toEqual([1, 1]);
    expect(pages[at]?.notes).toBe('Early');
    expect(pages.map((slide) => Boolean(slide.ground))).toEqual([true, true, true, true, true]);
  } finally {
    go();
    s.w.clean();
  }
});

it('a save from the main window leaves the open editor its pages: its work can still be saved', async () => {
  const s = await editor(2);
  try {
    const editorPage = { isDestroyed: () => false, send: () => undefined };
    const from = <T>(sender: object, channel: string, ...args: unknown[]) =>
      handlers.get(channel)?.({ sender }, s.id, ...structuredClone(args)) as Promise<T>;
    const first = slidesOf(s.now.doc)[0]?.id ?? '';
    const opened = await from<Opened>(editorPage, IPC.library.slidesForEdit, {
      requestId: randomUUID(),
      slideId: first,
    });
    expect(opened.preparingSource, 'every page is read').toBeUndefined();
    const work = change(opened.doc, 0, marked);
    // New Timer Slide, in the main window.
    const mainPage = {};
    const stored = await from<Opened>(mainPage, IPC.library.slidesForEdit, { stored: true });
    const timer = newTimerSlide('alone', randomUUID(), stored.look, stored.doc);
    const added = onlyChanged(addSlideAfter(stored.doc, first, timer), stored.doc);
    expect(
      await from<SaveSlidesResult>(mainPage, IPC.library.saveSlides, added, stored.stamp, false),
    ).toMatchObject({ ok: true });

    const save = (doc: SentDoc, stamp: string, force: boolean) =>
      from<SaveSlidesResult>(editorPage, IPC.library.saveSlides, doc, stamp, force);
    expect(await save(onlyChanged(work, opened.doc), opened.stamp, false)).toMatchObject({
      ok: false,
      changedElsewhere: true,
    });
    // Save anyway.
    const saved = await save(work, opened.stamp, true);
    expect(saved, JSON.stringify(saved)).toMatchObject({ ok: true });
    if (!saved.ok) return;
    // And on from there, with nothing read again.
    const settled = asSaved(saved.now)(work);
    const more = change(settled, 1, marked);
    expect(await save(onlyChanged(more, settled), saved.now.stamp, false)).toMatchObject({ ok: true });
    expect(s.rows()?.elements.filter((row) => row.kind === 'shape')).toHaveLength(2);
  } finally {
    s.w.clean();
  }
});

/** A stored page without the ids it has now and its place. */
const asStored = (rows: ContentRows | null, at: number) => {
  const slide = rows?.slides[at];
  if (!slide) return null;
  const { id, group_id: _group, position: _at, ...rest } = slide;
  const elements = rows.elements.filter((e) => e.slide_id === id);
  return { ...rest, elements: elements.map(({ id: _id, slide_id: _slide, ...element }) => element) };
};
const without = (doc: EditDoc, at: number): EditDoc => {
  const id = slidesOf(doc)[at]?.id;
  return { ...doc, groups: doc.groups.map((g) => ({ ...g, slides: g.slides.filter((s) => s.id !== id) })) };
};

describe.each(['pdf', 'pptx'] as const)('Undo past a Save, in a %s', (kind) => {
  it('a page nobody touched stays as the file made it, whatever is saved beside it', async () => {
    const s = await editor(3, nativeSourceReader, kind);
    try {
      const before = s.rows();
      await s.save(change(s.now.doc, 0, marked));
      // Only its note is new: sent whole, and still the file's own page.
      await s.save(change(s.now.doc, 1, (slide) => ({ ...slide, notes: 'Placeholder note' })));
      await s.save(change(s.now.doc, 0, marked));
      expect(asStored(s.rows(), 2)).toEqual(asStored(before, 2));
      expect(asStored(s.rows(), 1)).toEqual({ ...asStored(before, 1), notes: 'Placeholder note' });
    } finally {
      s.w.clean();
    }
  });

  it('a page deleted and saved comes back with Undo as the file made it, and is saved again', async () => {
    const s = await editor(3, nativeSourceReader, kind);
    try {
      const before = s.rows();
      s.now.past = [s.now.doc];
      await s.save(without(s.now.doc, 1));
      await s.save(change(s.now.doc, 0, marked));
      expect(s.rows()?.slides).toHaveLength(2);
      // Undo, back past both saves.
      const back = s.now.past[0] ?? s.now.doc;
      expect(await s.save(back), 'the page brought back, and the one that had the mark').toBe(2);
      expect(s.rows()?.slides).toHaveLength(3);
      expect(asStored(s.rows(), 1)).toEqual(asStored(before, 1));
      expect(asStored(s.rows(), 2)).toEqual(asStored(before, 2));
      // It is a page like any other again: known, and changed like one.
      expect(await s.save(change(s.now.doc, 1, (slide) => ({ ...slide, notes: 'Again' })))).toBe(1);
      expect(asStored(s.rows(), 1)).toEqual({ ...asStored(before, 1), notes: 'Again' });
      expect(seen(s.now.doc)).toEqual(seen((await s.open()).doc));
    } finally {
      s.w.clean();
    }
  });

  it('a copy that was saved is a page of its own: changed, taken back and brought again', async () => {
    const s = await editor(2, nativeSourceReader, kind);
    try {
      const before = s.rows();
      const marks = () => s.rows()?.elements.filter((e) => e.kind === 'shape').length ?? 0;
      s.now.past = [s.now.doc];
      await s.save(copySlides(s.now.doc, [slidesOf(s.now.doc)[0]?.id ?? '']).doc);
      expect(asStored(s.rows(), 1)).toEqual(asStored(before, 0));
      const none = marks();
      s.now.past.push(s.now.doc);
      await s.save(change(s.now.doc, 1, marked));
      const one = marks();
      expect(one).toBeGreaterThan(none);
      s.now.past.push(s.now.doc);
      const step = (n: number) => s.now.past[n] ?? s.now.doc;
      await s.save(step(0));
      expect(s.rows()?.slides, 'Undo, before the copy').toHaveLength(2);
      await s.save(step(2));
      expect(marks(), 'Redo: the copy with its mark is back').toBe(one);
      expect(asStored(s.rows(), 0)).toEqual(asStored(before, 0));
      expect(asStored(s.rows(), 2)).toEqual(asStored(before, 1));
    } finally {
      s.w.clean();
    }
  });

  it('a copy that was not in a save is saved when Redo, or Undo, brings it back', async () => {
    const s = await editor(3, nativeSourceReader, kind);
    try {
      const before = s.rows();
      const first = slidesOf(s.now.doc)[0]?.id ?? '';
      // Page 2 marked, page 1 copied, Undo; saved; Redo.
      const mark = change(s.now.doc, 1, marked);
      s.now.past = [copySlides(mark, [first]).doc];
      await s.save(mark);
      await s.save(s.now.past[0] ?? s.now.doc);
      expect(s.rows()?.slides).toHaveLength(4);
      expect(asStored(s.rows(), 1)).toEqual(asStored(before, 0));
      // The third page copied and the copy deleted, the first marked; saved; Undo to the copy.
      const copy = copySlides(s.now.doc, [slidesOf(s.now.doc)[3]?.id ?? '']).doc;
      s.now.past = [copy];
      await s.save(change(s.now.doc, 0, marked));
      await s.save(s.now.past[0] ?? s.now.doc);
      expect(s.rows()?.slides).toHaveLength(5);
      expect(asStored(s.rows(), 4)).toEqual(asStored(before, 2));
      expect(seen(s.now.doc)).toEqual(seen((await s.open()).doc));
    } finally {
      s.w.clean();
    }
  });

  it('goes on after Save anyway: the pages are known, and the next saves are kept', async () => {
    const s = await editor(3, nativeSourceReader, kind);
    try {
      const rows = s.rows();
      if (rows)
        s.presentations.setContent({
          ...rows,
          slides: rows.slides.map((slide, n) => (n === 0 ? { ...slide, notes: 'From elsewhere' } : slide)),
        });
      const doc = change(s.now.doc, 1, marked);
      expect(await s.send(onlyChanged(doc, s.now.opened), s.now.stamp)).toMatchObject({
        changedElsewhere: true,
      });
      await s.save(doc, true);
      expect(await s.save(change(s.now.doc, 2, marked))).toBe(1);
      expect(await s.save(change(s.now.doc, 0, (slide) => ({ ...slide, notes: 'Mine' })))).toBe(1);
      expect(s.rows()?.slides[0]?.notes).toBe('Mine');
      expect(seen(s.now.doc)).toEqual(seen((await s.open()).doc));
    } finally {
      s.w.clean();
    }
  });

  it('a step of Undo never goes over what was changed somewhere else since', async () => {
    const s = await editor(3, nativeSourceReader, kind);
    try {
      s.now.past = [s.now.doc];
      await s.save(without(s.now.doc, 1));
      // The file imported again, say, or the Remote.
      const rows = s.rows();
      if (rows)
        s.presentations.setContent({
          ...rows,
          slides: rows.slides.map((slide, n) =>
            n === 0 ? { ...slide, notes: 'From somewhere else' } : slide,
          ),
        });
      const there = s.rows();
      const sent = onlyChanged(s.now.past[0] ?? s.now.doc, s.now.opened);
      expect(await s.send(sent, s.now.stamp)).toMatchObject({ ok: false, changedElsewhere: true });
      expect((await s.send(sent, s.now.stamp, true)).ok).toBe(false);
      expect(s.rows()).toEqual(there);
    } finally {
      s.w.clean();
    }
  });
});
