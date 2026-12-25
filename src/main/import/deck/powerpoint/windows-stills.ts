import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import type { DrawPdf, PicturesResult } from '../../../../shared/slides/pictures';
import { type ConvertOptions, convertToPdf } from '../../decks/deck-converters';
import type { PptxSlide } from '../../pictures/pictures';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"; the lead: Windows keeps
 * PowerPoint by COM with no window, only for the slides Drashti's own reading cannot draw). On Windows those slides
 * alone are saved as PDF by PowerPoint, with no window (deck-converters.ts `only`: every other slide hidden in its
 * copy), and drawn by pdf.js as any PDF is, each picture then given its slide's place in the deck. A Mac draws the
 * same slides by Quick Look instead, and never opens PowerPoint.
 */

/** The slides' pictures by their place in the deck (from 0), or why there are none, said plainly. */
export type SlideStills =
  | {
      ok: true;
      pictures: Map<number, string>;
      /** The pictures' size (null: none were drawn, none being asked for). */
      size: { width: number; height: number } | null;
    }
  | { ok: false; message: string; cancelled?: true };

export interface WindowsStillsDeps {
  /** pdf.js's drawing of a PDF's pages (the main process's pictures windows). */
  drawPdf: DrawPdf;
  /** How PowerPoint is asked (tests: a stand-in for PowerShell; CI has no Office). */
  options?: ConvertOptions;
  /** Tests: a stand-in for PowerPoint's PDF. */
  convert?: typeof convertToPdf;
}

/** "slides 2 and 5", counted from 1. */
const slideWords = (indices: readonly number[]) => {
  const n = indices.map((i) => String(i + 1));
  return n.length === 1 ? `slide ${n[0] ?? ''}` : `slides ${n.slice(0, -1).join(', ')} and ${n.at(-1) ?? ''}`;
};

/**
 * The pictures of the deck's slides `indices` (its own places, from 0: shown slides that Drashti's own reading cannot
 * draw), by PowerPoint on Windows with no window, drawn in `work`. `slides` is every slide of the deck, as read.
 */
export async function windowsSlideStills(
  file: string,
  indices: readonly number[],
  slides: readonly PptxSlide[],
  work: string,
  deps: WindowsStillsDeps,
): Promise<SlideStills> {
  if (indices.length === 0) return { ok: true, pictures: new Map(), size: null };
  const folder = await mkdtemp(join(work, 'powerpoint-stills-'));
  const converted = await (deps.convert ?? convertToPdf)('powerpoint', file, folder, {
    ...deps.options,
    slideCount: slides.length,
    only: indices,
  });
  if (!converted.ok)
    return converted.cancelled
      ? { ok: false, message: converted.message, cancelled: true }
      : { ok: false, message: converted.message };
  const drawn = await deps.drawPdf(converted.pdf, join(folder, 'pages'));
  if (!drawn.ok) return { ok: false, message: drawn.message };
  // The PDF's k-th page: the k-th slide asked for (the others hidden, so left out); or, should PowerPoint have kept
  // them, the deck's own k-th slide (every slide), or its k-th shown slide (hidden ones left out as before).
  const shown = slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  const placeOf: (k: number) => number | undefined =
    drawn.total === indices.length
      ? (k) => indices[k]
      : drawn.total === slides.length
        ? (k) => k
        : drawn.total === shown.length
          ? (k) => shown[k]
          : () => undefined;
  const pictures = new Map<number, string>();
  for (const page of drawn.pages) {
    const place = placeOf(page.index);
    if (place !== undefined && indices.includes(place)) pictures.set(place, page.file);
  }
  if (indices.some((i) => !pictures.has(i)))
    return {
      ok: false,
      message: `PowerPoint’s pictures of ${slideWords(indices)} did not match the deck’s slides one for one. Open it in PowerPoint and choose File > Save As, PDF, then import the PDF.`,
    };
  return {
    ok: true,
    pictures: new Map(indices.map((i) => [i, pictures.get(i) ?? ''])),
    size: { width: drawn.width, height: drawn.height },
  };
}

/**
 * The deck's flow's slide pictures on Windows (alpha.28; the shape of the Mac's Quick Look ones, a28-import-mix's
 * `slidePictures`): PowerPoint's pictures of the slides in `need` alone, each at its place among the shown slides, so
 * `pagesOfShown` (deck-flow.ts) gives each its slide and none to the slides Drashti draws itself.
 */
export async function windowsSlidePictures(
  file: string,
  need: readonly number[],
  slides: readonly PptxSlide[],
  work: string,
  deps: WindowsStillsDeps,
): Promise<PicturesResult> {
  const stills = await windowsSlideStills(file, need, slides, work, deps);
  if (!stills.ok) return { ok: false, message: stills.message };
  const shown = slides.flatMap((s, i) => (s.hidden ? [] : [i]));
  const pages = shown.flatMap((place, index) => {
    const picture = stills.pictures.get(place);
    return picture ? [{ index, file: picture, notes: '' }] : [];
  });
  return {
    ok: true,
    width: stills.size?.width ?? 0,
    height: stills.size?.height ?? 0,
    pages,
    total: shown.length,
    failed: [],
  };
}
