import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { turnPdfPageRight } from '../../../renderer/src/editor/pdf/pdf-page-ops';
import type { SlideElement, TextElement } from '../../../shared/slides/model';
import { editDocSchema, slidesOf, type EditDoc, type EditSlide } from '../../../shared/decks/slide-edit';
import { writeChangedPages } from '../../../shared/pdf/page-picture';
import { pdfWordBaseline } from '../../../shared/pdf/pdf-word-font';
import { resizePresentation } from '../../../shared/slides/slide-size';
import { PresentationRepo } from '../../db/library/presentations';
import { sourceWrite } from '../../documents/source-write';
import { makeTestPdf } from '../../import/testing/make-pdf';
import { nativeSourceReader } from '../../import/testing/native-source-reader';
import { originalWorld } from '../../import/testing/original-fixture';
import { ImportedSlides } from '../slides/imported-slides';
import { applySlideEdit, editDocOf } from '../slides/slides';

/*
 * A page of a PDF is its own picture, whatever is put on it, on every screen and when it is opened again; only a change
 * of its own words writes it anew.
 */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const paper = { width: 540, height: 960 };
const guard = { signal: new AbortController().signal, allowed: () => true };
const ring: SlideElement = {
  id: 'ring',
  kind: 'shape',
  shape: 'ellipse',
  frame: { x: 54, y: 96, width: 108, height: 96 },
  fill: null,
  cornerRadius: 0,
  opacity: 1,
  outline: { color: '#c62828', width: 4 },
};

let w: ReturnType<typeof originalWorld>;
let repo: PresentationRepo;
let slides: ImportedSlides;
let id: string;
let stamps = 0;
beforeEach(async () => {
  w = originalWorld();
  const size = { ...paper, color: [40, 80, 120] as const };
  writeFileSync(
    w.source,
    makeTestPdf(
      ['Placeholder first page', 'Placeholder second page'].map((text) => ({
        ...size,
        color: [40, 80, 120],
        text,
      })),
    ),
  );
  const made = await w.importPdf({
    drawPdf: (_pdf, outDir) => {
      mkdirSync(outDir, { recursive: true });
      const pages = [0, 1].map((index) => {
        const file = join(outDir, `${String(index)}.png`);
        writeFileSync(file, PIXEL);
        return { index, file, notes: '' };
      });
      return Promise.resolve({ ok: true as const, width: 1920, height: 1080, pages, total: 2, failed: [] });
    },
  });
  id = made.id;
  repo = new PresentationRepo(w.db);
  slides = new ImportedSlides(w.db, w.mediaDir, {
    sourceReader: nativeSourceReader,
    sourceWrite: sourceWrite(w.db),
  });
});
afterEach(() => {
  w.clean();
});

const rows = () => {
  const content = repo.content(id);
  if (!content) throw new Error('no rows');
  return content;
};
const open = async () => {
  const stamp = `stamp-${String((stamps += 1))}`;
  const { doc } = await slides.prepare(rows(), editDocOf(rows(), 'Placeholder').doc, stamp, guard);
  expect(editDocSchema.safeParse(doc).success).toBe(true);
  return { doc, stamp };
};
const page = (doc: EditDoc, at = 0): EditSlide => {
  const slide = slidesOf(doc)[at];
  if (!slide) throw new Error('no page');
  return slide;
};
/** The page with a change to it, as the editor takes a change in. */
const changed = (doc: EditDoc, change: (slide: EditSlide) => EditSlide): EditDoc => {
  const first = page(doc).id;
  const next = {
    ...doc,
    groups: doc.groups.map((group) => ({
      ...group,
      slides: group.slides.map((slide) => (slide.id === first ? change(slide) : slide)),
    })),
  };
  return writeChangedPages(doc, next, widthOf).doc;
};
/** Letters all half as wide as they are high. */
const widthOf = ({ text, style }: TextElement) => (text.length * style.fontSize) / 2;
const save = (doc: EditDoc, stamp: string) => {
  // As it comes from the window: read by the schema first (slides-ipc.ts).
  const checked = slides.forSave(rows(), editDocSchema.parse(structuredClone(doc)), stamp);
  if (!checked.ok) throw new Error(checked.message);
  repo.setContent(applySlideEdit(rows(), checked.doc));
};
const hall = (at = 0) => {
  const slide = repo.get(id)?.groups.flatMap((group) => group.slides)[at]?.slide;
  if (!slide) throw new Error('no slide');
  return slide;
};
const marked = (slide: EditSlide): EditSlide => ({ ...slide, elements: [...slide.elements, ring] });

it('opens a page as its own picture, with its own words beside it to be chosen', async () => {
  const { doc } = await open();
  const first = page(doc);
  expect(first.ground).toMatchObject([{ kind: 'image', ofPage: 'picture', fit: 'stretch' }]);
  expect(first.elements.length).toBeGreaterThan(0);
  expect(first.elements.every((element) => element.ofPage === 'object')).toBe(true);
  expect(first.elements.some((element) => element.kind === 'text')).toBe(true);
});

it('shows the same picture in the same place in the hall after a mark, with only the mark over it', async () => {
  const before = hall();
  const other = hall(1);
  const { doc, stamp } = await open();
  save(changed(doc, marked), stamp);
  const after = hall();
  expect({ width: after.width, height: after.height }).toEqual({
    width: before.width,
    height: before.height,
  });
  const [picture, mark, ...more] = after.elements;
  expect(more).toEqual([]);
  expect(picture).toMatchObject({
    id: before.elements[0]?.id,
    mediaId: (before.elements[0] as { mediaId: string }).mediaId,
    frame: before.elements[0]?.frame,
  });
  expect(picture && 'crop' in picture).toBe(false);
  // The page stands 607.5 wide in the middle of 1920 by 1080: the ring is a tenth in and a tenth down.
  expect(mark?.frame.x).toBeCloseTo((1920 - 607.5) / 2 + 60.75, 3);
  expect(mark?.frame.y).toBeCloseTo(108, 3);
  expect(mark?.frame.width).toBeCloseTo(121.5, 3);
  expect(hall(1)).toEqual(other);
});

it('stores the picture and the mark, so alpha.30 opens the page with both', async () => {
  const { doc, stamp } = await open();
  save(changed(doc, marked), stamp);
  const stored = rows().elements.filter((row) => row.slide_id === page(doc).id);
  expect(stored.map((row) => row.kind)).toEqual(['image', 'shape']);
  // What alpha.30 does not know it leaves out: a whole page's picture in the page's own measure, and the mark over it.
  const { ofPage, ...props } = JSON.parse(stored[0]?.props ?? '{}') as Record<string, unknown>;
  expect(ofPage).toBe('picture');
  expect(props).toMatchObject({ fit: 'stretch', crop: { y: 0, height: 1 } });
  expect(stored[0]?.x).toBeCloseTo(0, 0);
  expect(stored[0]?.width).toBeCloseTo(paper.width, 0);
  expect(JSON.parse(rows().slides[0]?.document_page ?? '{}')).toMatchObject({ edited: true, page: 0 });
});

it('opens a marked page again with its words still there to be chosen, and stores it as it was when nothing changes', async () => {
  const first = await open();
  save(changed(first.doc, marked), first.stamp);
  const kept = rows();
  const again = await open();
  const slide = page(again.doc);
  expect(slide.ground?.map((element) => element.ofPage)).toEqual(['picture']);
  expect(slide.elements.filter((element) => element.ofPage === 'object').length).toBeGreaterThan(0);
  expect(slide.elements.at(-1)).toMatchObject({ kind: 'shape', frame: ring.frame });
  save(again.doc, again.stamp);
  expect(rows()).toEqual(kept);
});

it('writes only the changed line in our letters, over a patch, as wide as the PDF has it', async () => {
  const { doc, stamp } = await open();
  const own = page(doc).elements.find((element) => element.kind === 'text');
  if (own?.kind !== 'text') throw new Error('no words');
  const text = `${own.text}, new`;
  const next = changed(doc, (slide) => ({
    ...slide,
    elements: slide.elements.map((element) => (element === own ? { ...element, text } : element)),
  }));
  // Drashti's letters are wider than the print's: they are smaller, as wide as those by nature, on the same line.
  const small = own.frame.width / widthOf(own);
  expect(small).toBeLessThan(1);
  expect(page(next).ground?.map((element) => element.ofPage)).toEqual(['picture', 'patch']);
  const written = page(next).elements.find((element) => element.id === own.id);
  expect(written?.ofPage).toBeUndefined();
  expect(written).toMatchObject({ text, frame: { x: own.frame.x }, style: { noWrap: true, stretch: 1 } });
  if (written?.kind !== 'text') throw new Error('no line');
  const lineOf = ({ frame, style }: TextElement) =>
    frame.y + style.fontSize * pdfWordBaseline(style.fontFamily);
  expect(written.style.fontSize).toBeCloseTo(own.style.fontSize * small, 6);
  expect(lineOf(written)).toBeCloseTo(lineOf(own), 6);
  expect(written.frame.width).toBeCloseTo(widthOf({ ...own, text }) * small, 6);
  expect(page(next, 1)).toBe(page(doc, 1));
  const before = hall();
  save(next, stamp);
  const [picture, patch, words, ...more] = hall().elements;
  expect(more).toEqual([]);
  expect(picture?.frame).toEqual(before.elements[0]?.frame);
  // The words stand in a blue box: so does their patch.
  expect(patch).toMatchObject({ kind: 'shape', fill: '#285078' });
  expect(patch).not.toHaveProperty('ofPage');
  expect(words).toMatchObject({ kind: 'text', text });
  // Opened again, the words that are gone are not there to be chosen under the ones in their place.
  const again = await open();
  const wordsOf = (slide: EditSlide) =>
    slide.elements.flatMap((element) => (element.kind === 'text' ? [element.text] : []));
  const now = wordsOf(page(doc)).map((each) => (each === own.text ? text : each));
  expect(page(again.doc).ground).toHaveLength(2);
  expect(wordsOf(page(again.doc))).toEqual(now);
  // Nor on the page once it is turned.
  save(turnPdfPageRight(again.doc, page(again.doc).id), again.stamp);
  expect(wordsOf(page((await open()).doc))).toEqual(now);
});

it('keeps a line made longer on its page with narrower letters, which stay letters to read', async () => {
  const { doc } = await open();
  const own = page(doc).elements.find((element) => element.kind === 'text');
  const paper = page(doc).ground?.[0]?.frame;
  if (own?.kind !== 'text' || !paper) throw new Error('no words');
  const small = own.frame.width / widthOf(own);
  /** The line with so many letters, as it is written. */
  const long = (letters: number, from = doc) => {
    const next = changed(from, (slide) => ({
      ...slide,
      elements: slide.elements.map((el) =>
        el.id === own.id && el.kind === 'text' ? { ...el, text: 'a'.repeat(letters) } : el,
      ),
    }));
    const line = page(next).elements.find((element) => element.id === own.id);
    if (line?.kind !== 'text') throw new Error('no line');
    return { next, end: line.frame.x + line.frame.width, stretch: line.style.stretch ?? 1 };
  };
  const right = paper.x + paper.width;
  const fits = Math.floor((right - own.frame.x) / (own.style.fontSize / 2) / small);
  expect(long(fits - 4).stretch).toBe(1);
  const longer = long(Math.floor(fits * 1.15));
  expect(longer.stretch).toBeLessThan(0.95);
  expect(longer.end).toBeLessThan(right);
  expect(long(fits * 4).stretch).toBe(0.7);
  // Shorter again, it has its own letters again.
  expect(long(fits - 4, long(fits * 4).next)).toMatchObject({ end: long(fits - 4).end, stretch: 1 });
  // One in the middle of its page grows to both sides, and reaches neither edge.
  const title = { ...own, style: { ...own.style, align: 'center' as const } };
  const slide = page(doc);
  const middle = own.frame.x + own.frame.width / 2;
  const next = changed(doc, () => ({
    ...slide,
    elements: slide.elements.map((el) => (el === own ? { ...title, text: 'a'.repeat(fits) } : el)),
  }));
  const line = page(next).elements.find((element) => element.id === own.id);
  if (!line) throw new Error('no line');
  expect(line.frame.x + line.frame.width / 2).toBeCloseTo(middle, 4);
  expect(line.frame.width).toBeGreaterThan(own.frame.width);
  expect(line.frame.x).toBeGreaterThanOrEqual(paper.x);
});

it('writes the page anew when its paper is changed, each line as wide as the PDF has it', async () => {
  const { doc, stamp } = await open();
  const next = changed(doc, (slide) => ({ ...slide, background: '#fff3d6' }));
  expect(page(next).ground).toBeUndefined();
  expect(page(next).elements.some((element) => element.ofPage)).toBe(false);
  for (const element of page(next).elements)
    if (element.kind === 'text') expect(element.style).toMatchObject({ noWrap: true });
  save(next, stamp);
  expect(rows().elements.some((row) => row.props.includes('ofPage'))).toBe(false);
});

it('turns the picture with the page, and opens the turned page with its words where they are on it', async () => {
  const { doc, stamp } = await open();
  save(changed(turnPdfPageRight(doc, page(doc).id), marked), stamp);
  const shown = hall();
  expect(shown.elements[0]).toMatchObject({ kind: 'image', rotation: 90 });
  const again = page((await open()).doc);
  const turned = page(turnPdfPageRight(doc, page(doc).id));
  const place = (slide: EditSlide) =>
    slide.elements
      .filter((element) => element.ofPage)
      .map(({ frame, rotation }) => [
        rotation,
        ...Object.values(frame).map((n) => Math.round(n * 100) / 100),
      ]);
  expect(again.pageSize).toEqual({ width: paper.height, height: paper.width });
  expect(place(again)).toEqual(place(turned));
});

it('keeps the picture through a second mark on a page marked and saved before', async () => {
  const first = await open();
  save(changed(first.doc, marked), first.stamp);
  const again = await open();
  save(
    changed(again.doc, (slide) => ({ ...slide, elements: [...slide.elements, { ...ring, id: 'second' }] })),
    again.stamp,
  );
  expect(hall().elements.map((element) => element.kind)).toEqual(['image', 'shape', 'shape']);
});

it('finds its words where they are seen on paper made larger round the page', async () => {
  const { doc, stamp } = await open();
  const wide = resizePresentation(
    { ...doc, groups: doc.groups.map((group) => ({ ...group, slides: group.slides.slice(0, 1) })) },
    { width: 2000, height: 1500 },
    false,
  );
  save(changed(wide, marked), stamp);
  const again = page((await open()).doc);
  const where = (slide: EditSlide) =>
    slide.elements.filter((element) => element.ofPage === 'object').map((element) => element.frame);
  const [was, now] = [where(page(doc)), where(again)];
  expect(now).toHaveLength(was.length);
  for (const [at, frame] of now.entries()) {
    expect(frame.x).toBeCloseTo(was[at]?.x ?? NaN, 0);
    expect(frame.y).toBeCloseTo(was[at]?.y ?? NaN, 0);
    expect(frame.width).toBeCloseTo(was[at]?.width ?? NaN, 0);
  }
});

it('takes marks and a changed word on a page of as many objects as are read from a PDF', async () => {
  const { doc } = await open();
  const words = page(doc).elements.find((element) => element.kind === 'text');
  if (!words) throw new Error('no words');
  const full = changed(doc, (slide) => ({
    ...slide,
    elements: Array.from({ length: 500 }, (_, n) => ({ ...words, id: `own-${String(n)}` })),
  }));
  const kept = (next: EditDoc) => editDocSchema.safeParse(next).success;
  const both = changed(full, marked);
  expect(kept(both)).toBe(true);
  expect(
    kept(
      changed(both, (slide) => ({
        ...slide,
        elements: slide.elements.map((element, at) =>
          at === 0 && element.kind === 'text' ? { ...element, text: 'Placeholder changed' } : element,
        ),
      })),
    ),
  ).toBe(true);
});

it('can always be saved, also where each changed line lies over hundreds of shapes', async () => {
  const { doc } = await open();
  const words = page(doc).elements.find((element) => element.kind === 'text');
  if (!words) throw new Error('no words');
  const lines = Array.from({ length: 6 }, (_, n) => ({
    ...words,
    id: randomUUID(),
    frame: { x: 40, y: 40 + n * 60, width: 200, height: 24 },
  }));
  const dots = Array.from({ length: 420 }, (_, n) => ({
    id: randomUUID(),
    kind: 'shape' as const,
    shape: 'path' as const,
    frame: { x: 0, y: 0, width: 400, height: 400 },
    fill: '#ddccaa',
    cornerRadius: 0,
    opacity: 1,
    path: {
      commands: [
        { op: 'M' as const, x: 0, y: 0 },
        { op: 'L' as const, x: 1, y: n / 420 },
        { op: 'L' as const, x: 0, y: 1 },
        { op: 'Z' as const },
      ],
      fillRule: 'nonzero' as const,
      lineCap: 'butt' as const,
      lineJoin: 'miter' as const,
    },
    ofPage: 'object' as const,
  }));
  let now = changed(doc, (slide) => ({ ...slide, elements: [...dots, ...lines] }));
  for (const { id } of lines) {
    now = changed(now, (slide) => ({
      ...slide,
      elements: slide.elements.map((element) =>
        element.id === id && element.kind === 'text' ? { ...element, text: 'Placeholder changed' } : element,
      ),
    }));
    expect(editDocSchema.safeParse(now).error?.issues ?? []).toEqual([]);
  }
  expect(page(now).elements.filter((element) => element.kind === 'text')).toHaveLength(6);
});
