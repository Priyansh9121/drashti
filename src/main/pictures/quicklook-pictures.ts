import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DrawnPicturePage, DrawPdf, PicturesResult } from '../../shared/slides/pictures';
import { quickLookPage, quickLookPreview } from '../import/deck/keynote/quicklook';
import { quickLookSlideSize } from '../import/deck/keynote/quicklook-slides';
import type { drawQuickLookSlides } from './quicklook-window';

/*
 * alpha.28 (the owner, 10 Dec 2026: "any time ppt or pdf opens, no other apps should open"): a deck's slides as
 * pictures on a Mac by macOS's Quick Look, with no app opened. A .key's preview is one PDF per slide, in the page's
 * order (the 4-slide fixture of 10 Dec: Attachment 1, 4, 3, 5), each drawn by pdf.js; a .ppt's (or .pptx's) is a page
 * of slides, drawn slide by slide in a window with no script (quicklook-window.ts), its vector pictures (PDFs, which
 * Chromium cannot show) drawn first by pdf.js and named on the page as those pictures.
 */

export interface QuickLookPicturesDeps {
  /** Tests: a stand-in for Quick Look's preview. */
  preview?: typeof quickLookPreview;
  /** pdf.js's drawing of a PDF's pages (the main process's pictures windows). */
  drawPdf: DrawPdf;
  /** The page's slides drawn in a window with no script. */
  drawSlides: typeof drawQuickLookSlides;
  /** The size pictures are made at. */
  canvas: { width: number; height: number };
}

/** Why there are no pictures, for the operator: what macOS could not do, and what to do instead. */
const NO_PREVIEW =
  'macOS could not draw this file’s slides. Open it in PowerPoint or Keynote and save it as PDF, then import the PDF.';

/** `file`'s slides as pictures in `outDir`, by Quick Look. */
export async function quickLookPictures(
  file: string,
  outDir: string,
  deps: QuickLookPicturesDeps,
  signal?: AbortSignal,
): Promise<PicturesResult> {
  const work = join(outDir, 'ql');
  await mkdir(work, { recursive: true });
  const preview = await (deps.preview ?? quickLookPreview)(file, work, { signal });
  if (!preview.ok) return { ok: false, message: NO_PREVIEW };

  // A .key's: one PDF per slide, in the page's order.
  if (preview.slides === 0) {
    if (preview.vectors.length === 0) return { ok: false, message: NO_PREVIEW };
    const pages: DrawnPicturePage[] = [];
    let size: { width: number; height: number } | null = null;
    for (const [index, name] of preview.vectors.entries()) {
      if (signal?.aborted) return { ok: false, message: 'Cancelled.' };
      const drawn = await deps.drawPdf(
        join(preview.folder, name),
        join(outDir, `slide-${String(index + 1)}`),
      );
      const first = drawn.ok ? drawn.pages[0] : undefined;
      if (!drawn.ok || !first) return { ok: false, message: NO_PREVIEW };
      size ??= { width: drawn.width, height: drawn.height };
      pages.push({ index, file: first.file, notes: '' });
    }
    return {
      ok: true,
      width: size?.width ?? deps.canvas.width,
      height: size?.height ?? deps.canvas.height,
      pages,
      total: pages.length,
      failed: [],
    };
  }

  // A page of slides: its vector pictures drawn first, then each slide.
  const drawn = new Map<string, string>();
  for (const name of preview.vectors) {
    if (signal?.aborted) return { ok: false, message: 'Cancelled.' };
    const picture = await deps.drawPdf(join(preview.folder, name), join(outDir, 'vectors', name));
    const first = picture.ok ? picture.pages[0] : undefined;
    // A picture that cannot be drawn is left out, as Chromium would have shown nothing for it anyway.
    if (!first) continue;
    await copyFile(first.file, join(preview.folder, `${name}.png`));
    drawn.set(name, `${name}.png`);
  }
  const html = await readFile(preview.page, 'utf8');
  const page = join(preview.folder, 'Drashti.html');
  await writeFile(page, quickLookPage(html, drawn));
  const size = quickLookSlideSize(html) ?? { width: 960, height: 540 };
  // As large as fits the canvas, keeping the slide's shape.
  const zoom = Math.min(deps.canvas.width / size.width, deps.canvas.height / size.height);
  const canvas = { width: Math.round(size.width * zoom), height: Math.round(size.height * zoom) };
  const slidesDir = join(outDir, 'slides');
  await mkdir(slidesDir, { recursive: true });
  const slides = await deps.drawSlides(page, preview.folder, preview.slides, canvas, zoom, slidesDir, {
    signal,
  });
  if (!slides.ok) return { ok: false, message: NO_PREVIEW };
  return {
    ok: true,
    width: canvas.width,
    height: canvas.height,
    pages: slides.files.map((file, index) => ({ index, file, notes: '' })),
    total: slides.files.length,
    failed: [],
  };
}
