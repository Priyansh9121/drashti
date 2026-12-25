import { getDocument, OPS } from 'pdfjs-dist';
import type { PDFPageProxy } from 'pdfjs-dist';
import type { EditablePdfJob } from '../../../shared/decks/editable-source';
import { editablePdfPage } from '../../../shared/pdf/pdf-edit-page';
import type { PictureAssetKind } from '../../../shared/slides/pictures';

type BinaryDataFactory = new () => {
  fetch(input: { kind: PictureAssetKind; filename: string }): Promise<Uint8Array>;
};

const MAX_PAGE_MS = 8_000;
/**
 * A job of this many pages or fewer gives each page its whole fair share of the time left (Session 57, leftovers PX-2):
 * alpha.16 had no cap per page, and 8 s left a heavy page as its picture when only one or a few were asked.
 */
const FEW_PAGES = 3;
/** PDF.js goes round for ever in some damaged files: with no sign from it for so long, these pages stay their pictures. */
const QUIET_MS = 20_000;
const PDF_CLEANUP_MS = 250;
/*
 * How this window shares the processor as it prepares the pages (Session 57). Main runs it at the lowest priority;
 * besides, it gives way for GIVE_WAY_MS after each WORK_SLICE_MS of work, and asks Main whether it may go on once
 * WORK_SLICE_MS have passed since Main last said so (Main checks again as it takes each page). It did both at each of a
 * page's small steps (about ten a page), so a big PDF's opening was mostly waiting: the generated 100-page PDF stayed at
 * "Opening the slides…" past 30 s on CI's Mac, where a 10 ms pause takes 38 ms. A pause that takes longer than asked
 * gave the processor away for that long, so the work before the next one may be four times as long (up to
 * MAX_SLICE_MS): the window gives way about a fifth of the time.
 */
const WORK_SLICE_MS = 50;
const MAX_SLICE_MS = 250;
const GIVE_WAY_MS = 10;

export async function drawEditablePdf(
  job: EditablePdfJob,
  BinaryDataFactory: BinaryDataFactory,
): Promise<void> {
  const finishBy = performance.now() + Math.max(0, job.timeBudgetMs - PDF_CLEANUP_MS);
  const task = getDocument({
    data: job.data,
    BinaryDataFactory,
    standardFontDataUrl: 'drashti/',
    wasmUrl: 'drashti/',
    cMapUrl: 'drashti/',
    cMapPacked: true,
    useWorkerFetch: false,
    useSystemFonts: false,
    disableFontFace: false,
    // The fonts' names: bold words stay bold when they are changed.
    fontExtraProperties: true,
    isOffscreenCanvasSupported: true,
  });
  let total = 0;
  const failed: number[] = [];
  let jobBytes = 0;
  const preparation = { stopped: false };
  let error: string | undefined;
  // When this window last gave way, the work it may do before the next pause, and when Main last said it may go on
  // (null: not asked yet).
  let gaveWayAt = performance.now();
  let slice = WORK_SLICE_MS;
  let answeredAt: number | null = null;
  // Its last sign; none is waited for while Main is asked.
  let heardAt = performance.now();
  let hung = false as boolean;
  let giveUp: ReturnType<typeof setInterval> | undefined;
  const noAnswer = new Promise<never>((_, reject) => {
    giveUp = setInterval(() => {
      if (performance.now() - heardAt < QUIET_MS) return;
      hung = true;
      reject(new Error('PDF.js gave no answer.'));
    }, 1_000);
  });
  noAnswer.catch(() => undefined);
  try {
    const doc = await Promise.race([task.promise, noAnswer]);
    total = doc.numPages;
    for (const [position, sourceIndex] of job.sourcePages.entries()) {
      const start = (heardAt = performance.now());
      const remainingMs = finishBy - start;
      if (remainingMs <= 0) {
        failed.push(...job.sourcePages.slice(position));
        break;
      }
      const share = remainingMs / (job.sourcePages.length - position);
      const pageEnds = start + (job.sourcePages.length <= FEW_PAGES ? share : Math.min(MAX_PAGE_MS, share));
      const checkTime = () => {
        if (performance.now() >= pageEnds) throw new Error('This page took too long to prepare.');
      };
      let page: PDFPageProxy | undefined;
      try {
        const checkpoint = async () => {
          checkTime();
          heardAt = performance.now();
          if (performance.now() - gaveWayAt >= slice) {
            const pausedAt = performance.now();
            await new Promise((resolve) => setTimeout(resolve, GIVE_WAY_MS));
            gaveWayAt = performance.now();
            slice = Math.min(MAX_SLICE_MS, Math.max(WORK_SLICE_MS, 4 * (gaveWayAt - pausedAt)));
          } else if (answeredAt !== null && performance.now() - answeredAt < WORK_SLICE_MS) return;
          // The first one also tells Main the page count.
          heardAt = Infinity;
          if (
            !(await window.drashti.pictures.page({
              mode: 'editable-checkpoint',
              jobId: job.jobId,
              sourceIndex,
              total,
            }))
          ) {
            preparation.stopped = true;
            throw new Error('Editable source preparation stopped.');
          }
          answeredAt = heardAt = performance.now();
          checkTime();
        };
        await checkpoint();
        page = await Promise.race([doc.getPage(sourceIndex + 1), noAnswer]);
        const native = await Promise.race([
          editablePdfPage(doc, page, OPS, {
            checkpoint,
            maxAssetBytes: Math.min(job.limits.pageAssetBytes, job.limits.jobAssetBytes - jobBytes),
          }),
          noAnswer,
        ]);
        heardAt = Infinity;
        checkTime();
        const assets = native.assets.map(({ id, png }) => ({ token: id, png }));
        const accepted = await window.drashti.pictures.page({
          mode: 'editable-source',
          jobId: job.jobId,
          sourceIndex,
          width: native.width,
          height: native.height,
          elements: native.elements,
          assets,
          issues: [],
        });
        if (!accepted) break;
        // Main checked again as it took the page (kept it, or kept its saved picture: 'skipped').
        answeredAt = performance.now();
        if (accepted === true) jobBytes += assets.reduce((sum, asset) => sum + asset.png.byteLength, 0);
      } catch {
        failed.push(...job.sourcePages.slice(position, hung ? undefined : position + 1));
      } finally {
        page?.cleanup();
      }
      if (preparation.stopped || hung) break;
    }
  } catch {
    error = 'This PDF could not be prepared safely. Saved playback is unchanged.';
  } finally {
    clearInterval(giveUp);
    // Destroy first: no live PDF callbacks may outlast the terminal reply/window cleanup. One that hangs answers this
    // no more either: it ends with its window.
    if (!hung) await task.destroy().catch(() => undefined);
  }
  await window.drashti.pictures.done({
    mode: 'editable-source',
    jobId: job.jobId,
    total,
    failed,
    ...(error ? { error } : {}),
  });
}
