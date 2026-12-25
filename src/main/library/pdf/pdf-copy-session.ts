import type { BrowserWindow, WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import {
  effectScale,
  MAX_PDF_COPY_BYTES,
  type CapturedPicture,
  type PdfCopyJob,
  type PdfCopyPage,
  type PdfPrintPage,
} from '../../../shared/pdf/pdf-copy';
import type { RenderSlide } from '../../../shared/slides/model';
import { PICTURE_ASSET_NAME, type PictureAssetKind } from '../../../shared/slides/pictures';
import type { Size } from '../../../shared/screens/scaling';

const LIMIT = 64 * 1024 * 1024;
const PICTURE_LONG_SIDE = 1920;
/** The most a phone's picture may hold as pixels: 3840 x 2160, a 1920 x 1080 slide on a display at twice the size. */
const PICTURE_PIXELS_LIMIT = 3840 * 2160 * 4;
const MAX_PAGES = 400;
/** How long a copy may go without getting further: a long one takes its time, a stuck one ends. */
const STILL_MS = 180_000;
const printPageSchema = z.object({
  ref: z.object({ num: z.number().int().positive(), gen: z.number().int().min(0).max(65535) }),
  view: z.array(z.number()).length(4),
  rotate: z.number().int(),
});
const finishedSchema = z.object({
  id: z.uuid(),
  data: z
    .instanceof(Uint8Array)
    .refine((data) => data.length > 8 && data.length <= MAX_PDF_COPY_BYTES)
    .optional(),
  pages: z
    .array(
      z.object({ width: z.number().positive().max(100_000), height: z.number().positive().max(100_000) }),
    )
    .max(MAX_PAGES)
    .optional(),
  error: z.string().max(300).optional(),
});

/** The exact draw scale and the integer viewport inside it, in CSS pixels. */
export function phoneCaptureGeometry(slide: Size, displayScale: number): Size & { scale: number } {
  const factor = Number.isFinite(displayScale) ? Math.max(1, displayScale) : 1;
  const cssLongSide = Math.max(1, PICTURE_LONG_SIDE / factor);
  const longSide = Math.max(slide.width, slide.height);
  return {
    scale: cssLongSide / longSide,
    width: Math.max(1, Math.floor((slide.width / longSide) * cssLongSide)),
    height: Math.max(1, Math.floor((slide.height / longSide) * cssLongSide)),
  };
}

export interface PdfCopySessionDeps {
  open(picture?: Size): BrowserWindow;
  /** The scale of the display that contains the hidden window. */
  scaleFactor?(win: BrowserWindow): number;
  assetDirs(kind: PictureAssetKind): string[];
  /** Runs only on bytes just printed here; the output geometry worker never receives imported PDFs. */
  normalize(
    data: Uint8Array,
    pages: PdfPrintPage[],
    target: { width: number; height: number },
    signal: AbortSignal,
  ): Promise<Uint8Array>;
  /** The byte order of a captured picture's pixels on this computer (index.ts finds it); left out, blue first. */
  pixelOrder?(): CapturedPicture['order'];
}
interface ActiveCopy {
  win: BrowserWindow;
  job: PdfCopyJob;
  pictureViewport: Size | undefined;
  signal: AbortSignal;
  current(): boolean;
  finish(data: Uint8Array | CapturedPicture | null): void;
  /** It got further: its time without a step begins again. A phone's picture has one time for all of it. */
  further(): void;
  taken: boolean;
  captureBytes: number;
  next: number;
  printing: boolean;
  fresh: { index: number; data: Uint8Array } | null;
}

/** One private hidden export job; no operator/phone page can print, submit metadata or supply output bytes. */
export class PdfCopySession {
  private active: ActiveCopy | null = null;

  constructor(private readonly deps: PdfCopySessionDeps) {}

  async picture(
    slide: Extract<PdfCopyJob['pages'][number], { kind: 'native' }>['slide'],
    looks: NonNullable<PdfCopyJob['picture']>['looks'],
    current: () => boolean,
    signal: AbortSignal,
  ): Promise<CapturedPicture | null> {
    const scale = PICTURE_LONG_SIDE / Math.max(slide.width, slide.height);
    const out = await this.start(
      { pages: [{ kind: 'native', slide }], sources: [], picture: { scale, looks } },
      current,
      signal,
    );
    return out instanceof Uint8Array ? null : out;
  }

  async run(
    plan: Omit<PdfCopyJob, 'id'>,
    current: () => boolean,
    signal: AbortSignal,
  ): Promise<Uint8Array | null> {
    const out = await this.start(plan, current, signal);
    return out instanceof Uint8Array ? out : null;
  }

  private async start(
    plan: Omit<PdfCopyJob, 'id'>,
    current: () => boolean,
    signal: AbortSignal,
  ): Promise<Uint8Array | CapturedPicture | null> {
    if (!plan.pages.length || plan.pages.length > MAX_PAGES) return null;
    if (plan.sources.reduce((total, source) => total + source.data.length, 0) > MAX_PDF_COPY_BYTES)
      return null;
    const ids = new Set(plan.sources.map((source) => source.id));
    for (const page of plan.pages) {
      if (
        page.kind === 'original' &&
        (!ids.has(page.sourceId) || !Number.isInteger(page.page) || page.page < 0)
      )
        return null;
      const sheet = sheetOf(page);
      if (
        sheet &&
        (sheet.deck || sheet.width < 16 || sheet.height < 16 || sheet.width > 14_400 || sheet.height > 14_400)
      )
        return null;
    }
    if (signal.aborted || !current()) return null;
    // A phone's picture is the lowest of this window's jobs (C6's review, LOW 1): the operator's copy ends it (the
    // phone gets a picture from the slide) and goes ahead, while a picture never waits for another job.
    if (this.active?.job.picture && !plan.picture) this.active.finish(null);
    if (this.active) return null;
    const picture = plan.picture;
    const first = plan.pages[0];
    const pictureSize =
      picture && first?.kind === 'native'
        ? { width: first.slide.width, height: first.slide.height }
        : undefined;
    let opened: BrowserWindow | undefined;
    let geometry: ReturnType<typeof phoneCaptureGeometry> | undefined;
    try {
      opened = pictureSize ? this.deps.open(pictureSize) : this.deps.open();
      if (pictureSize) geometry = phoneCaptureGeometry(pictureSize, this.deps.scaleFactor?.(opened) ?? 1);
    } catch {
      if (opened && !opened.isDestroyed()) opened.destroy();
      return null;
    }
    const win = opened;
    return new Promise((resolve) => {
      let ended = false;
      const finish = (data: Uint8Array | CapturedPicture | null) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        if (this.active === active) this.active = null;
        if (!win.isDestroyed()) win.destroy();
        resolve(data);
      };
      const active: ActiveCopy = {
        win,
        job: {
          ...plan,
          ...(picture && geometry ? { picture: { ...picture, scale: geometry.scale } } : {}),
          id: randomUUID(),
        },
        pictureViewport: geometry,
        signal,
        current,
        finish,
        further: () => {
          if (!picture) timer.refresh();
        },
        taken: false,
        captureBytes: 0,
        next: nextSheet(plan.pages, 0),
        printing: false,
        fresh: null,
      };
      const abort = () => finish(null);
      const timer = setTimeout(abort, picture ? 8_000 : STILL_MS);
      this.active = active;
      signal.addEventListener('abort', abort, { once: true });
      win.webContents.once('render-process-gone', abort);
      win.once('closed', abort);
      win.webContents.once('dom-ready', () => {
        try {
          setPriority(win.webContents.getOSProcessId(), constants.priority.PRIORITY_LOW);
        } catch {
          /* The owned process still has a bounded deadline. */
        }
      });
      if (signal.aborted || !current()) abort();
    });
  }

  private own(sender: WebContents): ActiveCopy | null {
    const active = this.active;
    if (active?.win.webContents.id !== sender.id) return null;
    if (active.signal.aborted || !active.current()) {
      active.finish(null);
      return null;
    }
    return active;
  }

  /** Whether this is the hidden page now printing. */
  prints(sender: WebContents): boolean {
    return this.own(sender) !== null;
  }

  job(sender: WebContents): PdfCopyJob | null {
    const active = this.own(sender);
    if (!active || active.taken) return null;
    active.taken = true;
    return active.job;
  }

  /** Only the owned hidden page can flatten its decorative text effects.
   * The actual words remain native/searchable in the subsequent print. */
  async capture(sender: WebContents, id: unknown, index: unknown): Promise<Uint8Array | null> {
    const active = this.own(sender);
    if (
      !active ||
      typeof index !== 'number' ||
      !active.taken ||
      active.job.id !== id ||
      active.next !== index ||
      active.printing ||
      active.fresh
    )
      return null;
    // A phone's picture that cannot be made ends at once: the phone gets a picture from the slide without waiting out
    // the job's time (C6's review, LOW 4).
    const refuse = () => {
      if (active.job.picture) active.finish(null);
      return null;
    };
    const sheet = sheetOf(active.job.pages[index]);
    if (!sheet) return refuse();
    // Either is bounded, and so is the picture's memory; captureBytes bounds all of them together.
    const scale = effectScale(sheet);
    const { width, height } = active.pictureViewport ?? {
      width: Math.ceil(sheet.width * scale),
      height: Math.ceil(sheet.height * scale),
    };
    active.printing = true;
    try {
      active.win.setContentSize(width, height);
      await active.win.webContents.executeJavaScript(
        'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
      );
      if (this.own(sender) !== active) return null;
      const image = await active.win.webContents.capturePage(
        { x: 0, y: 0, width, height },
        { stayHidden: true },
      );
      if (this.own(sender) !== active) return null;
      if (image.isEmpty()) return refuse();
      if (active.job.picture) {
        // Never encoded on Main's thread (C6's review, MEDIUM 1): its pixels as captured (a copy) go on to the
        // network's process, which makes the PNG. The hidden page is told nothing back.
        const { width: wide, height: high } = image.getSize();
        const bytes = wide * high * 4;
        if (wide < 1 || high < 1 || !Number.isSafeInteger(bytes) || bytes > PICTURE_PIXELS_LIMIT)
          return refuse();
        const pixels = image.toBitmap();
        if (pixels.length !== bytes) return refuse();
        active.finish({
          width: wide,
          height: high,
          pixels: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.length),
          order: this.deps.pixelOrder?.() ?? 'bgra',
        });
        return null;
      }
      const data = image.toPNG();
      active.captureBytes += data.length;
      if (data.length > 32 * 1024 * 1024 || active.captureBytes > LIMIT) return null;
      active.further();
      return new Uint8Array(data);
    } catch {
      active.finish(null);
      return null;
    } finally {
      active.printing = false;
    }
  }

  async print(sender: WebContents, id: unknown, index: unknown): Promise<Uint8Array | null> {
    const active = this.own(sender);
    if (
      !active ||
      active.job.picture ||
      typeof index !== 'number' ||
      !active.taken ||
      active.job.id !== id ||
      active.next !== index ||
      active.printing ||
      active.fresh
    )
      return null;
    if (!sheetOf(active.job.pages[index])) return null;
    active.printing = true;
    try {
      // The hidden page uses point-sized CSS paper and the common native slide renderer.
      const data = await active.win.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false,
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        generateTaggedPDF: false,
        generateDocumentOutline: false,
      });
      if (
        this.own(sender) !== active ||
        !data.subarray(0, 5).equals(Buffer.from('%PDF-')) ||
        data.length > LIMIT
      )
        return null;
      active.fresh = { index, data: new Uint8Array(data) };
      active.further();
      return active.fresh.data;
    } catch {
      active.finish(null);
      return null;
    } finally {
      active.printing = false;
    }
  }

  async normalized(
    sender: WebContents,
    id: unknown,
    index: unknown,
    raw: unknown,
  ): Promise<Uint8Array | null> {
    const active = this.own(sender);
    const checked = z.array(printPageSchema).length(1).safeParse(raw);
    if (
      !active ||
      active.job.picture ||
      typeof index !== 'number' ||
      active.job.id !== id ||
      active.next !== index ||
      !checked.success ||
      active.printing ||
      active.fresh?.index !== index
    )
      return null;
    const sheet = sheetOf(active.job.pages[index]);
    if (!sheet) return null;
    const fresh = active.fresh;
    active.fresh = null;
    active.printing = true;
    try {
      const bytes = await this.deps.normalize(fresh.data, checked.data, sheet, active.signal);
      if (this.own(sender) !== active || bytes.length > LIMIT) return null;
      active.next = nextSheet(active.job.pages, index + 1);
      active.further();
      return bytes;
    } catch {
      active.finish(null);
      return null;
    } finally {
      active.printing = false;
    }
  }

  done(sender: WebContents, raw: unknown): boolean {
    const active = this.own(sender);
    const checked = finishedSchema.safeParse(raw);
    if (!active || !checked.success || checked.data.id !== active.job.id) return false;
    const value = checked.data;
    if (active.job.picture || value.error) {
      active.finish(null);
      return true;
    }
    if (
      active.next !== active.job.pages.length ||
      active.printing ||
      active.fresh ||
      !value.data ||
      value.pages?.length !== active.job.pages.length ||
      !Buffer.from(value.data.subarray(0, 5)).equals(Buffer.from('%PDF-'))
    ) {
      active.finish(null);
      return false;
    }
    for (const [index, page] of active.job.pages.entries()) {
      const actual = value.pages[index];
      const matches =
        page.kind !== 'native' ||
        (actual !== undefined &&
          (page.crop
            ? // CropBox edges are decimal PDF numbers; subtraction can differ by a sub-millionth of a point.
              Math.abs(actual.width - page.slide.width * page.crop.w) <= 1e-6 &&
              Math.abs(actual.height - page.slide.height * page.crop.h) <= 1e-6
            : actual.width === page.slide.width && actual.height === page.slide.height));
      if (!matches) {
        active.finish(null);
        return false;
      }
    }
    active.finish(value.data);
    return true;
  }

  async asset(sender: WebContents, kind: unknown, name: unknown): Promise<Uint8Array | null> {
    if (
      !this.own(sender) ||
      (kind !== 'standardFontDataUrl' && kind !== 'wasmUrl' && kind !== 'cMapUrl') ||
      typeof name !== 'string' ||
      !PICTURE_ASSET_NAME.test(name) ||
      name.startsWith('.')
    )
      return null;
    for (const dir of this.deps.assetDirs(kind)) {
      try {
        return new Uint8Array(await readFile(join(dir, name)));
      } catch {
        /* Try the packaged fallback. */
      }
    }
    return null;
  }

  stop(): void {
    this.active?.finish(null);
  }
}

/** What of a page is printed: all of it, or what was put on a page of the original. */
const sheetOf = (page: PdfCopyPage | undefined): RenderSlide | undefined =>
  page?.kind === 'native' ? page.slide : page?.over;

function nextSheet(pages: PdfCopyPage[], start: number): number {
  for (let index = start; index < pages.length; index++) if (sheetOf(pages[index])) return index;
  return pages.length;
}
