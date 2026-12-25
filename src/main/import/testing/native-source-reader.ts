import { nodePdfAssets } from './pdfjs-assets';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
// Reads the actual retained source and runs the same extraction cores; no known-word lookup or fake elements.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { sourceTimingDeck } from '../../../shared/decks/deck-source-timing';
import { EDITABLE_SOURCE_LIMITS, type PreparedSourcePage } from '../../../shared/decks/editable-source';
import { editablePdfPage } from '../../../shared/pdf/pdf-edit-page';
import type { SourceReader } from '../../documents/source-reader';
import { readEditableWithTiming } from '../../documents/pptx-source-timing';
import { MEDIA_REF } from '../work/model';

const require = createRequire(import.meta.url);
// PDF.js loads Node canvas (including its font discovery) once. Collection owns that cold work,
// along with the fake worker, rather than the first PDF test's timer. Production uses the DOM reader.
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfWorker;
const pdfAssets = nodePdfAssets(dirname(require.resolve('pdfjs-dist/package.json')));
export const nativeSourceReader: SourceReader = async (request) => {
  const isAborted = (): boolean => request.signal.aborted;
  if (isAborted() || !(await request.checkpoint())) return { ok: false, message: 'Cancelled.' };
  await mkdir(request.outDir, { recursive: true });
  const pages: PreparedSourcePage[] = [];
  const failed: number[] = [];
  const failedNotes: Record<number, string[]> = {};
  if (request.ext === 'pptx') {
    // As the document reader does (W6's review N4): the asked pages' clicks too, checked as Main checks them.
    const {
      editable: native,
      decks,
      sourceVideoShapeIds,
    } = await readEditableWithTiming(request.file, request.outDir, request.timingPages ?? []);
    for (const sourceIndex of request.sourcePages) {
      if (isAborted() || !(await request.checkpoint())) return { ok: false, message: 'Cancelled.' };
      const page = native.slides.find((entry) => entry.sourceIndex === sourceIndex);
      if (!page) {
        failed.push(sourceIndex);
        // A page over a limit has its own note for Edit slides, as the document reader passes it (C23's LOW-3).
        const notes = native.failedNotes?.[sourceIndex];
        if (notes?.length) failedNotes[sourceIndex] = notes;
        continue;
      }
      const tokens = new Set(
        page.elements.flatMap((element) =>
          element.kind === 'image' || element.kind === 'video' ? [element.mediaId] : [],
        ),
      );
      const deck = sourceTimingDeck(decks.get(sourceIndex));
      const videoIds = sourceVideoShapeIds.get(sourceIndex);
      pages.push({
        sourceIndex,
        width: native.width,
        height: native.height,
        background: page.background,
        elements: page.elements,
        issues: page.issues,
        ...(deck ? { deck } : {}),
        ...(deck && videoIds ? { sourceVideoShapeIds: videoIds } : {}),
        assets: native.media.flatMap((asset, index) => {
          const token = `${MEDIA_REF}${String(index)}`;
          return tokens.has(token) ? [{ token, file: asset.originalPath, kind: asset.kind }] : [];
        }),
      });
    }
    // The deck's own page count, as the document reader sends it: a page over a limit is among them.
    return {
      ok: true,
      pages,
      total: native.sourceCount,
      failed,
      ...(Object.keys(failedNotes).length > 0 ? { failedNotes } : {}),
    };
  }
  // Uses the installed Node canvas only in unit tests. Production PDF uses bundled DOM renderer/data.
  const loading = pdfjs.getDocument({
    data: new Uint8Array(await readFile(request.file)),
    useWorkerFetch: false,
    useSystemFonts: false,
    disableFontFace: false,
    fontExtraProperties: true,
    ...pdfAssets,
  });
  try {
    const pdf = await loading.promise;
    for (const sourceIndex of request.sourcePages) {
      const page = await pdf.getPage(sourceIndex + 1);
      try {
        const native = await editablePdfPage(pdf, page, pdfjs.OPS, {
          checkpoint: async () => {
            if (isAborted() || !(await request.checkpoint())) throw new Error('Cancelled.');
          },
          maxAssetBytes: EDITABLE_SOURCE_LIMITS.pageAssetBytes,
        });
        const generated: PreparedSourcePage['assets'] = [];
        for (const asset of native.assets) {
          const file = join(request.outDir, `${randomUUID()}.png`);
          await writeFile(file, asset.png, { flag: 'wx', mode: 0o600 });
          generated.push({ token: asset.id, file, kind: 'image' });
        }
        pages.push({
          sourceIndex,
          width: native.width,
          height: native.height,
          background: '#ffffff',
          elements: native.elements,
          assets: generated,
          issues: [],
        });
      } finally {
        page.cleanup();
      }
    }
    return { ok: true, pages, total: pdf.numPages, failed };
  } finally {
    await loading.destroy();
  }
};
