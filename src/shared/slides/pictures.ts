import type { PagePart } from '../pdf/page-part';
import type { SabhaFlowReading } from '../sabha-flow/sabha-flow';
import { cutText } from '../words/text';

/*
 * PDF, PowerPoint and Keynote as pictures (Session 15). Each page of a
 * document becomes a slide holding one full-frame picture at the canvas
 * size, with the speaker notes as the slide's notes where the file has them.
 * A PDF is drawn by pdf.js in a hidden window of its own; a PowerPoint or
 * Keynote file is first saved as PDF by Keynote (on a Mac) or PowerPoint
 * (where it is installed). Animations and builds come out as each slide's
 * finished picture. It goes through the import worker's queue like any other
 * import, so it never slows the show.
 */

/** The files that become pictures, by extension. */
export const PICTURE_EXTENSIONS = ['pdf', 'pptx', 'ppt', 'key'] as const;
export type PictureSource = (typeof PICTURE_EXTENSIONS)[number];

export function pictureSourceOf(ext: string): PictureSource | null {
  const lower = ext.toLowerCase();
  return (PICTURE_EXTENSIONS as readonly string[]).includes(lower) ? (lower as PictureSource) : null;
}

/** At most this many pages of one document become slides; the report says when there were more. */
export const MAX_PICTURE_PAGES = 400;

/** Per-page text used only to compare two exports of a Keynote deck. */
export const MAX_PAGE_TEXT = 4096;

export type DrawPdf = (pdf: string, outDir: string, readPageText?: boolean) => Promise<PicturesResult>;

/** What the hidden window is asked to draw (it asks for it when it has loaded). */
export interface PictureJob {
  /** The PDF's bytes. */
  data: Uint8Array;
  /** The picture's size: the canvas every page is fitted into, on black. */
  width: number;
  height: number;
  maxPages: number;
  readPageText?: boolean;
  /**
   * The pages this window draws (Session 56: several windows draw a document's pages at once while nothing is on the
   * screens or the stream): every `every`th from `from`, or the pages listed (from 0). Left out: every page.
   */
  share?: PageShare;
  /**
   * Make a slide… (alpha.21): only this part of the page drawn (its first page; shares of it from its top-left), as
   * large as fits in `width` x `height`, its own shape kept (shared/pdf/page-part.ts partDrawing), on the page's white:
   * the picture is the part's size, not the canvas's.
   */
  part?: PagePart;
  /**
   * Book OCR (alpha.21): the page on white either side instead of black, for reading its words (a black band reads as
   * marks). Left out: black, as the screens show a page.
   */
  onWhite?: boolean;
  /**
   * Sabha flow (alpha.23): with `part` the whole page; the window also reads each page's text layer and borders, and
   * reads the flow from them once the pages are drawn (renderer/src/pictures/flow-reading.ts), handing the reading
   * over with `done`. Main never reads a PDF's words itself.
   */
  flowText?: boolean;
}

export type PageShare = { every: number; from: number } | { pages: number[] };

/** Whether page `index` (from 0) is a share's to draw (every page, with no share). */
export function inShare(share: PageShare | undefined, index: number): boolean {
  if (!share) return true;
  return 'pages' in share ? share.pages.includes(index) : index % share.every === share.from;
}

/** One page as the hidden window drew it: a PNG of the canvas size, and the page's comments. */
export interface PicturePage {
  /** From 0. */
  index: number;
  png: Uint8Array;
  /** The page's comments (sticky notes), as a PDF's speaker notes: '' when it has none. */
  notes: string;
  pageText?: string;
}

/** How the drawing ended. */
export interface PicturesDone {
  /** Pages in the document. */
  total: number;
  /** Pages that could not be drawn (from 0). */
  failed: number[];
  /** Why nothing could be drawn (a password, a damaged file), when that is so. */
  error?: string;
  /** Sabha flow: what the window's reader made of the pages' text (a flow job only; Main checks it). */
  flowReading?: SabhaFlowReading;
  /** Sabha flow: the window's reader stopped with an error (no reading). */
  flowReadCrashed?: boolean;
}

/** Why a Sabha flow's drawing came with no reading that passed the check (for Main's log; never the PDF's words). */
export type FlowReadProblem = 'crashed' | 'failed-check' | 'missing';

/** Where pdf.js's own data comes from (fonts PDFs name without embedding them, and its decoders). */
export type PictureAssetKind = 'standardFontDataUrl' | 'wasmUrl' | 'cMapUrl';

/** A file pdf.js may ask for: a plain name, nothing that could reach another folder. */
export const PICTURE_ASSET_NAME = /^[A-Za-z0-9_.-]{1,80}$/u;

export interface DrawnPicturePage extends Pick<PicturePage, 'index' | 'notes' | 'pageText'> {
  file: string;
}

/** What the main process gives the import for a drawn document. */
export type PicturesResult =
  | {
      ok: true;
      width: number;
      height: number;
      /** Each page drawn, in order: which page it is (from 0), its PNG on disk and its comments. */
      pages: DrawnPicturePage[];
      /** Pages in the document (more than were drawn when it is over the limit). */
      total: number;
      failed: number[];
      /** Sabha flow: the window's reading of the pages' text, as checked (left out when none passed the check). */
      flowReading?: SabhaFlowReading;
      /** Sabha flow: why there is no reading, when there is none. */
      flowReadProblem?: FlowReadProblem;
    }
  | { ok: false; message: string };

/**
 * Where a page goes on the canvas: as large as fits, in the middle, keeping
 * its shape (black either side, or above and below, when the shapes differ).
 */
export function fitPage(
  pageWidth: number,
  pageHeight: number,
  width: number,
  height: number,
): { scale: number; x: number; y: number; w: number; h: number } {
  const scale = Math.min(width / pageWidth, height / pageHeight);
  const w = Math.round(pageWidth * scale);
  const h = Math.round(pageHeight * scale);
  return { scale, x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h };
}

/** Notes as a slide keeps them: lines trimmed, runs of blank lines made one, at most 4,000 characters. */
export function tidyNotes(text: string): string {
  return cutText(
    text
      .replace(/\r\n?/gu, '\n')
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      .replace(/\n{3,}/gu, '\n\n')
      .trim(),
    4000,
  );
}

/** The display source bound, applied before grant, by its private protocol, and by its worker reader. */
export const MAX_DISPLAY_SOURCE_BYTES = 256 * 1024 * 1024;

/** The existing limit on one encoded display rendition, checked again before its native file write. */
export const MAX_DISPLAY_COPY_BYTES = 512 * 1024 * 1024;

/** A worker-owned encoded Blob; its bytes stay in Chromium until its private native file write ends. */
export interface DisplayCopyBlob {
  url: string;
  bytes: number;
}

interface PictureCopyJob {
  key: string;
  percent: number;
  type: 'image/jpeg' | 'image/png';
  maxPixels: number;
  box: { width: number; height: number } | null;
}
/** Sharpen jobs retain their bytes; a display job names only its current private streamed original. */
export type SharpenJobView = PictureCopyJob &
  (
    | { data: Uint8Array; resizeOnly?: never; sourceSize?: never; source?: never; maxBytes?: never }
    | {
        resizeOnly: true;
        source: string;
        maxBytes: number;
        sourceSize: { width: number; height: number };
        box: { width: number; height: number };
        data?: never;
      }
  );
