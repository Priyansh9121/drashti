import { AnnotationMode, getDocument, OPS } from 'pdfjs-dist';
import { drawEditablePdf } from './editable-main';
import { pageTextOf } from './page-text';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import * as pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs';
import { partDrawing } from '../../../shared/pdf/page-part';
import type { PictureAssetKind } from '../../../shared/slides/pictures';
import { fitPage, inShare, tidyNotes } from '../../../shared/slides/pictures';
import type { FlowTextPage } from '../../../shared/sabha-flow/sabha-flow-text';
import { flowPageSafely, readFlowSafely } from './flow-reading';

/*
 * The hidden window that draws a PDF's pages as pictures (Session 15): each
 * page fitted into the canvas size on black, as a PNG, with the page's
 * comments (sticky notes) as its notes. One page at a time, handed to the
 * main process as each is done; the main process runs this window's process
 * at the lowest priority, so it never takes from the show. While nothing is
 * on the screens or the stream, several such windows draw a document at once
 * (Session 56), each its own share of the pages.
 */

// pdf.js parses in this page, not in a worker: a worker script cannot be started from a page on disk.
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfWorker;

/** pdf.js's own data (fonts a PDF names without embedding them, its decoders), through the bridge. */
class BridgeDataFactory {
  async fetch({ kind, filename }: { kind: PictureAssetKind; filename: string }): Promise<Uint8Array> {
    const data = await window.drashti.pictures.asset(kind, filename);
    if (!data) throw new Error(`No ${kind} ${filename}`);
    return data;
  }
}

const canvasPng = (canvas: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('The page could not be made into a picture.'));
      else void blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject);
    }, 'image/png');
  });

/** A page's comments: what its sticky notes say, in the order they are on the page. */
async function commentsOf(doc: PDFDocumentProxy, n: number): Promise<string> {
  const page = await doc.getPage(n);
  const annotations = (await page.getAnnotations()) as { subtype?: string; contentsObj?: { str?: string } }[];
  return tidyNotes(
    annotations
      .filter((a) => a.subtype === 'Text' || a.subtype === 'FreeText')
      .map((a) => a.contentsObj?.str ?? '')
      .filter((text) => text.trim() !== '')
      .join('\n\n'),
  );
}

async function draw(): Promise<void> {
  const job = await window.drashti.pictures.job();
  if (!job) return;
  if ('mode' in job) {
    await drawEditablePdf(job, BridgeDataFactory);
    return;
  }
  const task = getDocument({
    data: job.data,
    // pdf.js's own data comes through the bridge: these name no place (it never fetches), they only
    // say the data is there. Fonts a PDF names without embedding are the computer's own.
    BinaryDataFactory: BridgeDataFactory,
    standardFontDataUrl: 'drashti/',
    wasmUrl: 'drashti/',
    useWorkerFetch: false,
    isOffscreenCanvasSupported: true,
  });
  let doc: PDFDocumentProxy;
  try {
    doc = await task.promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    await window.drashti.pictures.done({
      total: 0,
      failed: [],
      // A Sabha flow is chosen, not imported: its own words for what to do next.
      error:
        name === 'PasswordException'
          ? job.flowText
            ? 'The PDF is protected with a password: save a copy without one, then choose that.'
            : 'The PDF is protected with a password: save a copy without one and import that.'
          : job.flowText
            ? 'The PDF could not be read: it may be damaged. Save it again from the program that made it, then choose it again.'
            : 'The PDF could not be read: it may be damaged. Save it again from the program that made it.',
    });
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = job.width;
  canvas.height = job.height;
  const ctx = canvas.getContext('2d', { alpha: false });
  // The page is drawn on a canvas of its own, its fitted size: pdf.js paints the whole canvas it
  // draws on white first, which would whiten the black either side of a page of another shape.
  const sheet = document.createElement('canvas');
  // Not `alpha: false`: on such a canvas Windows smooths letters in colour, thin red and blue edges on a hall's screen
  // (alpha.32). It is as opaque: pdf.js paints it white first.
  const sheetCtx = sheet.getContext('2d');
  const failed: number[] = [];
  // Sabha flow: each page's text layer, read once every page is drawn.
  const flowPages: FlowTextPage[] = [];
  const count = Math.min(doc.numPages, job.maxPages);
  if (!ctx || !sheetCtx) {
    await window.drashti.pictures.done({ total: doc.numPages, failed: [], error: 'Nothing to draw with.' });
    return;
  }
  for (let i = 0; i < count; i++) {
    if (!inShare(job.share, i)) continue;
    try {
      const page = await doc.getPage(i + 1);
      const base = page.getViewport({ scale: 1 });
      if (job.part) {
        // Make a slide… (alpha.21): only the part, as large as fits in the canvas size, on the page's own white.
        const d = partDrawing(job.part, base, job);
        canvas.width = sheet.width = d.width;
        canvas.height = sheet.height = d.height;
        await page.render({
          canvas: sheet,
          canvasContext: sheetCtx,
          viewport: page.getViewport({ scale: d.scale }),
          transform: [1, 0, 0, 1, -d.dx, -d.dy],
          intent: 'print',
          annotationMode: AnnotationMode.DISABLE,
        }).promise;
        ctx.drawImage(sheet, 0, 0);
        const png = await canvasPng(canvas);
        // Sabha flow (alpha.23): the page's own words and borders, kept here for the reading; a page whose text layer
        // cannot be read still sends its picture.
        if (job.flowText) {
          const flowPage = await flowPageSafely(page, OPS);
          if (flowPage) flowPages.push(flowPage);
        }
        page.cleanup();
        if (!(await window.drashti.pictures.page({ index: i, png, notes: '' }))) break;
        continue;
      }
      const at = fitPage(base.width, base.height, job.width, job.height);
      // The page on white (as it prints), with its content...
      sheet.width = at.w;
      sheet.height = at.h;
      await page.render({
        canvas: sheet,
        canvasContext: sheetCtx,
        viewport: page.getViewport({ scale: at.scale }),
        // As it prints: drawn straight through (a hidden window has no animation frames to wait for).
        intent: 'print',
        // Comments are notes, not part of the picture.
        annotationMode: AnnotationMode.DISABLE,
      }).promise;
      // ...in the middle of the picture, black either side (white for reading its words: book OCR, alpha.21).
      ctx.fillStyle = job.onWhite ? '#ffffff' : '#000000';
      ctx.fillRect(0, 0, job.width, job.height);
      ctx.drawImage(sheet, at.x, at.y);
      const png = await canvasPng(canvas);
      const notes = await commentsOf(doc, i + 1);
      const pageText = job.readPageText ? await pageTextOf(page) : undefined;
      page.cleanup();
      if (!(await window.drashti.pictures.page({ index: i, png, notes, pageText }))) break;
    } catch {
      failed.push(i);
    }
    // A moment between pages: this window's process never holds on to the processor.
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  // Sabha flow: read here, never in Main (which checks it); a reader that fails says so.
  const flowReading = job.flowText ? readFlowSafely(flowPages) : undefined;
  await window.drashti.pictures.done({
    total: doc.numPages,
    failed,
    ...(flowReading ? { flowReading } : flowReading === null ? { flowReadCrashed: true } : {}),
  });
  await task.destroy();
}

void draw();
