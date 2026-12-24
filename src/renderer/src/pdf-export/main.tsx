import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import * as pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs';
import type { PictureAssetKind } from '../../../shared/pictures';
import type { PdfCopyJob, PdfPrintPage } from '../../../shared/pdf-copy';
import { SlideView } from '../render/SlideView';
import { ScreenPictures } from '../render/picture-looks';
import { preloadFonts } from '../render/fonts';
import { stillSettled } from '../render/stills';
import '../render/fonts.css';
import '../styles/app.css';
import './print.css';
import { rasterizeTextEffects } from './text-effects';
import { cropPdfCopy } from '../../../shared/pdf-crop-copy';
import { markPdfCopy } from '../../../shared/pdf-mark-copy';

(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfWorker;

class BridgeDataFactory {
  async fetch({ kind, filename }: { kind: PictureAssetKind; filename: string }): Promise<Uint8Array> {
    const data = await window.drashti.pdfExport.asset(kind, filename);
    if (!data) throw new Error('An offline PDF resource is unavailable.');
    return data;
  }
}

function load(data: Uint8Array) {
  return getDocument({
    data: data.slice(),
    BinaryDataFactory: BridgeDataFactory,
    standardFontDataUrl: 'drashti/',
    cMapUrl: 'drashti/',
    cMapPacked: true,
    wasmUrl: 'drashti/',
    useWorkerFetch: false,
    useSystemFonts: false,
  });
}

async function printMetadata(data: Uint8Array): Promise<PdfPrintPage[]> {
  const loading = load(data);
  try {
    const doc = await loading.promise;
    if (doc.numPages !== 1) throw new Error('An edited page printed onto more than one sheet.');
    const page = await doc.getPage(1);
    if (!page.ref) throw new Error('The printed sheet has no page identity.');
    return [{ ref: page.ref, view: [...page.view], rotate: page.rotate }];
  } finally {
    await loading.destroy();
  }
}

async function dimensions(data: Uint8Array): Promise<{ width: number; height: number }[]> {
  const loading = load(data);
  try {
    const doc = await loading.promise;
    const sizes = [];
    for (let index = 1; index <= doc.numPages; index++) {
      const page = await doc.getPage(index);
      const viewport = page.getViewport({ scale: 1 });
      sizes.push({ width: viewport.width, height: viewport.height });
    }
    return sizes;
  } finally {
    await loading.destroy();
  }
}

async function assemble(job: PdfCopyJob, printed: Map<number, Uint8Array>): Promise<Uint8Array> {
  const sources = new Map(job.sources.map((source) => [source.id, source.data]));
  const primary = job.sources[0]?.data ?? printed.values().next().value;
  if (!primary) throw new Error('There are no pages to export.');
  const loading = load(primary);
  try {
    const doc: PDFDocumentProxy = await loading.promise;
    const copiedSources = new Map<Uint8Array, Uint8Array>();
    const pages = job.pages.map((page, index) => {
      const data = page.kind === 'original' ? sources.get(page.sourceId) : printed.get(index);
      if (!data) throw new Error('A PDF source page is unavailable.');
      let external: Uint8Array | null = null;
      if (data !== primary) {
        external = copiedSources.get(data) ?? data.slice();
        copiedSources.set(data, external);
      }
      return {
        document: external,
        includePages: [page.kind === 'original' ? page.page : 0],
        pageIndices: [index],
      };
    });
    const result = await doc.extractPages(pages);
    if (!(result instanceof Uint8Array) || result.length === 0 || result.length > 64 * 1024 * 1024)
      throw new Error('The PDF copy is outside the supported size limit.');
    return result;
  } finally {
    await loading.destroy();
  }
}

/**
 * A picture, whole. A video prints as its still picture: made here where no window has shown the video yet, and a dark
 * place where none can be made (its file is missing, or cannot be played). A phone's picture never waits for one.
 */
async function drawn(image: HTMLImageElement, waits: boolean): Promise<void> {
  try {
    await image.decode();
  } catch (error) {
    const { still, mediaId } = image.dataset;
    if (!waits || still === undefined || !mediaId) throw error;
    await stillSettled(mediaId);
    flushSync(() => undefined);
    if (image.isConnected) await image.decode();
  }
  if (image.isConnected && !image.naturalWidth) throw new Error('A page picture is unavailable.');
}

async function draw(): Promise<void> {
  const job = await window.drashti.pdfExport.job();
  if (!job) return;
  const mount = document.getElementById('root');
  if (!mount) return;
  const root = createRoot(mount);
  const sheet = document.createElement('style');
  document.head.append(sheet);
  const printed = new Map<number, Uint8Array>();
  try {
    await preloadFonts();
    for (const [index, page] of job.pages.entries()) {
      // What was put on a page of the original is printed on clear paper, and laid over that page.
      const slide = page.kind === 'native' ? page.slide : page.over;
      if (!slide) continue;
      const { width, height } = slide;
      const picture = job.picture;
      if (picture) {
        sheet.textContent = 'html,body,#root{margin:0;padding:0;overflow:hidden;background:#000}';
      }
      // Element geometry is in design pixels; one design unit is one PDF point.
      // Chromium uses 96 CSS pixels per inch and PDF uses 72 points per inch.
      if (!picture)
        sheet.textContent = `@page{size:${width}pt ${height}pt;margin:0}html,body,#root{margin:0;padding:0;width:${width}pt;height:${height}pt;overflow:hidden;background:${page.kind === 'native' ? 'white' : 'transparent'}}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}`;
      flushSync(() =>
        root.render(
          <div
            style={{
              position: picture ? 'relative' : undefined,
              transform: `scale(${String(picture?.scale ?? 4 / 3)})`,
              transformOrigin: 'top left',
              width,
              height,
            }}
          >
            {picture ? (
              <ScreenPictures.Provider value={{ pictures: picture.looks, liveZoom: null }}>
                <SlideView slide={slide} media="still" />
              </ScreenPictures.Provider>
            ) : (
              <SlideView slide={slide} media="still" />
            )}
          </div>,
        ),
      );
      await document.fonts.ready;
      await Promise.all([...mount.querySelectorAll('img')].map((image) => drawn(image, !picture)));
      if (picture) {
        await window.drashti.pdfExport.capture(job.id, index);
        return;
      }
      const cleanupEffects = await rasterizeTextEffects(mount, { width, height }, () =>
        window.drashti.pdfExport.capture(job.id, index),
      );
      try {
        const fresh = await window.drashti.pdfExport.print(job.id, index);
        if (!fresh) throw new Error('The edited page could not be printed.');
        const metadata = await printMetadata(fresh);
        const corrected = await window.drashti.pdfExport.normalized(job.id, index, metadata);
        if (!corrected) throw new Error('The printed page could not retain its exact paper size.');
        printed.set(index, corrected);
      } finally {
        cleanupEffects();
      }
    }
    const marked = await markPdfCopy(
      await assemble(job, printed),
      job.pages.map((page, index) =>
        page.kind === 'original' ? { turns: page.turns, over: printed.get(index) } : undefined,
      ),
    );
    const data = await cropPdfCopy(
      marked,
      job.pages.map((page) => page.crop),
    );
    const pages = await dimensions(data);
    await window.drashti.pdfExport.done({ id: job.id, data, pages });
  } catch {
    await window.drashti.pdfExport.done({
      id: job.id,
      error: 'The PDF copy could not be generated safely. Its original is unchanged.',
    });
  } finally {
    root.unmount();
    sheet.remove();
  }
}

void draw();
