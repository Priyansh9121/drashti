import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import * as pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs';
import type { PictureAssetKind } from '../../../shared/slides/pictures';
import {
  effectScale,
  MAX_PDF_COPY_BYTES,
  type PdfCopyJob,
  type PdfPrintPage,
} from '../../../shared/pdf/pdf-copy';
import type { Size } from '../../../shared/screens/scaling';
import { SlideView } from '../render/slide/SlideView';
import { ScreenPictures } from '../render/slide/picture-looks';
import { widthOfWords } from '../render/letters/words-width';
import { faintLine } from '../../../shared/pdf/page-picture';
import { fitElements } from '../../../shared/slides/slide-size';
import { preloadFonts } from '../render/letters/fonts';
import { stillSettled } from '../render/video/stills';
import '../render/letters/fonts.css';
import '../styles/app.css';
import './print.css';
import { rasterizeTextEffects } from './text-effects';
import { cropPdfCopy } from '../../../shared/pdf/pdf-crop-copy';
import { markPdfCopy } from '../../../shared/pdf/pdf-mark-copy';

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

/** A page of the original as a picture of its own, sharp on paper: 300 dots to the inch, a poster's fewer. */
async function pictureOf(source: PDFDocumentProxy, index: number): Promise<HTMLImageElement> {
  const page = await source.getPage(index + 1);
  const { width, height } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(300 / 72, Math.sqrt(16e6 / (width * height))) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  // To the last dot of the canvas, which has only whole ones: the page is as large in the picture as on its paper.
  const transform = [canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0];
  await page.render({ canvas, viewport, transform, intent: 'print' }).promise;
  const blobOf = (type: string) =>
    new Promise<Blob | null>((made) => {
      canvas.toBlob(made, type, 0.92);
    });
  // Letters stay as sharp as they are; a photo's page would fill the whole copy so.
  let blob = await blobOf('image/png');
  if (blob && blob.size > 4e6) blob = await blobOf('image/jpeg');
  canvas.width = 0;
  if (!blob) throw new Error('A page could not be drawn.');
  const image = new Image();
  image.src = URL.createObjectURL(blob);
  await image.decode();
  return image;
}

/** That picture as large as its page's paper, turned as the page was. */
function PagePaper({ src, turns, paper }: { src: string; turns: number; paper: Size }) {
  const [width, height] = turns % 2 ? [paper.height, paper.width] : [paper.width, paper.height];
  return (
    <img
      src={src}
      alt=""
      style={{
        position: 'absolute',
        left: (paper.width - width) / 2,
        top: (paper.height - height) / 2,
        width,
        height,
        maxWidth: 'none',
        rotate: `${String(turns * 90)}deg`,
      }}
    />
  );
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
      const own = page.kind === 'original' && !page.pictured;
      const data = own ? sources.get(page.sourceId) : printed.get(index);
      if (!data) throw new Error('A PDF source page is unavailable.');
      let external: Uint8Array | null = null;
      if (data !== primary) {
        external = copiedSources.get(data) ?? data.slice();
        copiedSources.set(data, external);
      }
      return {
        document: external,
        includePages: [own ? page.page : 0],
        pageIndices: [index],
      };
    });
    const result = await doc.extractPages(pages);
    if (!(result instanceof Uint8Array) || result.length === 0 || result.length > MAX_PDF_COPY_BYTES)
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
  const read = new Map<Uint8Array, ReturnType<typeof load>>();
  try {
    await preloadFonts();
    for (const [index, page] of job.pages.entries()) {
      // What was put on a page of the original is printed on clear paper, and laid over that page.
      const slide = page.kind === 'native' ? page.slide : page.over;
      if (!slide) continue;
      const { width, height } = slide;
      const picture = job.picture;
      const source =
        page.kind === 'original' && page.pictured
          ? job.sources.find(({ id }) => id === page.sourceId)?.data
          : undefined;
      const opened = source && (read.get(source) ?? load(source));
      if (opened) read.set(source, opened);
      const paper =
        page.kind === 'original' && opened ? await pictureOf(await opened.promise, page.page) : null;
      if (picture) {
        sheet.textContent = 'html,body,#root{margin:0;padding:0;overflow:hidden;background:#000}';
      }
      // Chromium lays each edge on a whole unit. What lies over a page's picture has to meet it closer than a point.
      const fine = paper ? 8 : 1;
      const size = { width: width * fine, height: height * fine };
      const scale = (picture?.scale ?? 4 / 3) / fine;
      const shown = {
        ...slide,
        ...size,
        elements: fitElements(
          picture ? slide.elements : slide.elements.map((each) => faintLine(each, widthOfWords)),
          slide,
          size,
        ),
      };
      // Element geometry is in design pixels; one design unit is one PDF point.
      // Chromium uses 96 CSS pixels per inch and PDF uses 72 points per inch.
      if (!picture)
        sheet.textContent = `@page{size:${width}pt ${height}pt;margin:0}html,body,#root{margin:0;padding:0;width:${width}pt;height:${height}pt;overflow:hidden;background:${page.kind === 'native' || paper ? 'white' : 'transparent'}}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}`;
      flushSync(() =>
        root.render(
          <div
            style={{
              position: picture ? 'relative' : undefined,
              transform: `scale(${String(scale)})`,
              transformOrigin: 'top left',
              ...size,
            }}
          >
            {paper && page.kind === 'original' && (
              <PagePaper src={paper.src} turns={page.turns ?? 0} paper={size} />
            )}
            {picture ? (
              <ScreenPictures.Provider value={{ pictures: picture.looks, liveZoom: null }}>
                <SlideView slide={shown} media="still" />
              </ScreenPictures.Provider>
            ) : (
              <SlideView slide={shown} media="still" />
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
      const cleanupEffects = await rasterizeTextEffects(mount, size, effectScale(slide) / fine, () =>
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
        if (paper) URL.revokeObjectURL(paper.src);
      }
    }
    const marked = await markPdfCopy(
      await assemble(job, printed),
      job.pages.map((page, index) =>
        page.kind === 'original' && !page.pictured
          ? { turns: page.turns, over: printed.get(index) }
          : undefined,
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
    for (const opened of read.values()) await opened.destroy();
    root.unmount();
    sheet.remove();
  }
}

void draw();
