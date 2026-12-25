import type { DeckSlide } from './deck';
import type { Rect, SlideElement } from '../slides/model';
import type { PictureJob, PicturePage, PicturesDone } from '../slides/pictures';

export const EDITABLE_SOURCE_LIMITS = {
  pages: 400,
  pageElements: 500,
  pageAssetBytes: 32 * 1024 * 1024,
  jobAssetBytes: 128 * 1024 * 1024,
  pageMetadataBytes: 2 * 1024 * 1024,
  jobMetadataBytes: 16 * 1024 * 1024,
  pending: 4,
  timeoutMs: 180_000,
} as const;

export interface EditablePdfJob {
  mode: 'editable-source';
  jobId: string;
  data: Uint8Array;
  sourcePages: number[];
  limits: typeof EDITABLE_SOURCE_LIMITS;
  /** Time left when the hidden renderer claims the job. */
  timeBudgetMs: number;
}
export interface EditablePdfPageWire {
  mode: 'editable-source';
  jobId: string;
  sourceIndex: number;
  width: number;
  height: number;
  elements: SlideElement[];
  assets: { token: string; png: Uint8Array }[];
  issues: string[];
}
export interface EditablePdfCheckpoint {
  mode: 'editable-checkpoint';
  jobId: string;
  sourceIndex: number;
  /** Count from the opened PDF, so Main can report an interrupted preparation. */
  total?: number;
}
export interface EditablePdfDone {
  mode: 'editable-source';
  jobId: string;
  total: number;
  failed: number[];
  // Controlled product text only; never an exception/document filename/source text.
  error?: string;
}
export type PdfJob = PictureJob | EditablePdfJob;
export type PdfPage = PicturePage | EditablePdfPageWire | EditablePdfCheckpoint;
/** Main may keep an editable page’s saved picture and continue with the next page. */
export type PdfPageReceipt = boolean | 'skipped';
export type PdfDone = PicturesDone | EditablePdfDone;

/** Prepared PPTX object whose picture is taken from this occurrence’s retained source slide. */
export const RETAINED_SLIDE_PICTURE = 'retained-slide-picture';

export function pptxAssetTokens(elements: readonly SlideElement[]): Set<string> {
  return new Set(
    elements.flatMap((element) =>
      (element.kind === 'image' && element.mediaId !== RETAINED_SLIDE_PICTURE) || element.kind === 'video'
        ? [element.mediaId]
        : [],
    ),
  );
}

export function sourcePictureRegion(frame: Rect, size: { width: number; height: number }) {
  const within = (start: number, length: number, whole: number) => {
    const left = Math.max(0, start);
    const right = Math.min(whole, start + length);
    if (!(right > left)) return null;
    // A small amount of surrounding pixels keeps narrow drawings inside the supported crop range.
    const span = Math.max(right - left, whole * 0.010001);
    return { start: Math.max(0, Math.min(whole - span, (left + right - span) / 2)), span };
  };
  const x = within(frame.x, frame.width, size.width);
  const y = within(frame.y, frame.height, size.height);
  if (!x || !y) return null;
  return {
    frame: { x: x.start, y: y.start, width: x.span, height: y.span },
    crop: {
      x: x.start / size.width,
      y: y.start / size.height,
      width: x.span / size.width,
      height: y.span / size.height,
    },
  };
}

/** Main-only generated file locations; never returned as paths chosen by the hidden renderer. */
export interface PreparedSourcePage {
  sourceIndex: number;
  width: number;
  height: number;
  background: string | null;
  elements: SlideElement[];
  assets: { token: string; file: string; kind: 'image' | 'video' | 'audio' }[];
  issues: string[];
  /**
   * A PowerPoint page asked for its clicks (SourceRead's `timingPages`): its clicks and transition as alpha.17's import
   * reads them (W6's review N4), for a slide imported before alpha.17 to keep through an edit.
   */
  deck?: DeckSlide;
  /** Video drawing IDs read from the same requested PowerPoint page as its timing. */
  sourceVideoShapeIds?: string[];
}
export type PreparedSource =
  | {
      ok: true;
      pages: PreparedSourcePage[];
      /** The pages in the document, as read; 0 for a PDF job the show stopped before its page count (all `unread`). */
      total: number;
      failed: number[];
      /** Reasons for specific failed source pages, keyed by their index from 0. */
      failedNotes?: Record<number, string[]>;
      /**
       * Pages not read yet because the show needed the computer (Session 57: Edit slides' PDF reading behind the
       * editor ends its job there); never failed, they are read in a new job once the show is idle.
       */
      unread?: number[];
    }
  | { ok: false; message: string; retainOutput?: true };
