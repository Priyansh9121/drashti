import type { Size } from '../screens/scaling';
import type { CropRect } from '../slides/picture-look';
import type { RenderSlide } from '../slides/model';
import type { PictureLook } from '../slides/picture-look';

/** The largest PDF that is saved: as large as all it is made from may be together (a scanned book is over 64 MB). */
export const MAX_PDF_COPY_BYTES = 256 * 1024 * 1024;

/**
 * How large a slide's shadows are pictured, to a point of its paper: as print has them, 4/3. A slide that would come to
 * more than 4 million dots so (above 1920 x 1080) has them smaller: Main holds each picture whole.
 */
export const effectScale = ({ width, height }: Size): number =>
  Math.min(4 / 3, Math.sqrt(4_000_000 / (width * height)));

export type PdfCopyPage = (
  | {
      kind: 'original';
      sourceId: string;
      page: number;
      /** Turned to the right so often since. */
      turns?: number;
      /** What was put on the page, without the page. */
      over?: RenderSlide;
      /**
       * Some of its own words were changed or taken off: the page goes in as a large picture of itself under what was
       * put on it, so nothing that lies under a patch can be found or copied in the new PDF.
       */
      pictured?: boolean;
    }
  | { kind: 'native'; slide: RenderSlide }
) & { crop?: CropRect };

/** Private to the exact hidden export window. Source bytes never reach an operator or phone. */
export interface PdfCopyJob {
  id: string;
  pages: PdfCopyPage[];
  sources: { id: string; data: Uint8Array }[];
  /** Main requests one PNG of a settled slide for a paired phone. */
  picture?: { scale: number; looks: Record<string, PictureLook> };
}

/**
 * A phone's picture of a settled slide as Main captured it: its pixels as this computer gives them (four bytes each,
 * in `order`, alpha last and multiplied in), row by row. Never encoded on Main's thread: the network's process makes
 * the PNG (network/pictures/png.ts; C6's review, MEDIUM 1).
 */
export interface CapturedPicture {
  width: number;
  height: number;
  pixels: Uint8Array;
  order: 'bgra' | 'rgba';
}

/** Public PDF.js metadata for the fresh buffer returned by Main's preceding print call. */
export interface PdfPrintPage {
  ref: { num: number; gen: number };
  view: number[];
  rotate: number;
}

export type PdfCopyResult =
  | { ok: true; name: string; undoId?: string; undoMessage?: string }
  | { ok: false; message: string; cancelled?: boolean };

export interface PdfCopyFinished {
  id: string;
  data?: Uint8Array;
  /** Dimensions independently read from the assembled PDF before Main publishes it. */
  pages?: { width: number; height: number }[];
  error?: string;
}
