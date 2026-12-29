import type { BrowserWindow, WebContents } from 'electron';
import type * as FsPromises from 'node:fs/promises';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ScreenConfig } from '../../shared/screens/screens';
import { MAX_PDF_BYTES, PdfPictures, type PdfPicturesDeps, pictureSize } from './pdf-pictures';

// A drive with no room left, where a test says.
const full = vi.hoisted(() => ({ now: false }));
/** The files read whole. */
const reads = vi.hoisted((): unknown[] => []);
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  return {
    ...real,
    readFile: (...args: Parameters<typeof real.readFile>) => {
      reads.push(args[0]);
      return real.readFile(...args);
    },
    writeFile: (...args: Parameters<typeof real.writeFile>) =>
      full.now
        ? Promise.reject(Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }))
        : real.writeFile(...args),
  };
});

/*
 * Drawing a PDF's pages as pictures, the main process's side (Session 15): the
 * hidden window is a stand-in here; what it draws is tested end to end.
 */

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

class FakeWindow {
  destroyed = false;
  readonly handlers = new Map<string, () => void>();
  readonly webContents: {
    id: number;
    on: (e: string, f: () => void) => void;
    once: (e: string, f: () => void) => void;
    getOSProcessId: () => number;
  };

  constructor(id: number) {
    this.webContents = {
      id,
      on: (e, f) => this.handlers.set(e, f),
      once: (e, f) => this.handlers.set(e, f),
      // No such process: lowering its priority fails quietly.
      getOSProcessId: () => 2 ** 30,
    };
  }

  isDestroyed() {
    return this.destroyed;
  }

  destroy() {
    this.destroyed = true;
  }
}

function setup(assets: string[] = [], more: Pick<PdfPicturesDeps, 'wide' | 'atOnce' | 'flowTimeoutMs'> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pdf-pictures-'));
  const pdf = join(dir, 'Placeholder.pdf');
  writeFileSync(pdf, '%PDF-1.4 placeholder');
  const windows: FakeWindow[] = [];
  const log: string[] = [];
  const pictures = new PdfPictures({
    open: () => {
      const w = new FakeWindow(100 + windows.length);
      windows.push(w);
      return w as unknown as BrowserWindow;
    },
    size: () => ({ width: 1920, height: 1080 }),
    assetDirs: () => assets,
    log: (m) => log.push(m),
    ...more,
  });
  const sender = (id: number) => ({ id }) as unknown as WebContents;
  // The window opens once the PDF has been read: wait for it.
  const opened = async () => {
    for (let i = 0; i < 100 && windows.length === 0; i++) await new Promise((r) => setTimeout(r, 5));
    const w = windows.at(-1);
    if (!w) throw new Error('no window');
    return w;
  };
  return { dir, pdf, pictures, windows, sender, opened, log };
}

describe('drawing a PDF as pictures (the main process)', () => {
  it('gives the job to the drawing window only, keeps each page as a PNG, and answers in page order', async () => {
    const t = setup();
    const out = join(t.dir, 'pages');
    const drawn = t.pictures.draw(t.pdf, out);
    const w = await t.opened();
    expect(t.pictures.job(t.sender(7))).toBeNull();
    const job = t.pictures.job(t.sender(w.webContents.id));
    expect(job).toMatchObject({ width: 1920, height: 1080, maxPages: 400 });
    expect(Buffer.from(job?.data ?? []).toString()).toBe('%PDF-1.4 placeholder');
    // Pages may come in any order; a page from another window is ignored.
    expect(
      await t.pictures.page(t.sender(w.webContents.id), { index: 1, png: PNG, notes: '  second  ' }),
    ).toBe(true);
    expect(await t.pictures.page(t.sender(w.webContents.id), { index: 0, png: PNG, notes: '' })).toBe(true);
    expect(await t.pictures.page(t.sender(9), { index: 2, png: PNG, notes: '' })).toBe(false);
    t.pictures.done(t.sender(w.webContents.id), { total: 3, failed: [2] });
    const result = await drawn;
    expect(result).toEqual({
      ok: true,
      width: 1920,
      height: 1080,
      pages: [
        { index: 0, file: join(out, 'page-0001.png'), notes: '' },
        { index: 1, file: join(out, 'page-0002.png'), notes: 'second' },
      ],
      total: 3,
      failed: [2],
    });
    expect(readFileSync(join(out, 'page-0002.png'))).toEqual(PNG);
    expect(existsSync(join(out, 'page-0003.png'))).toBe(false);
    // The window goes once the document is drawn.
    expect(w.destroyed).toBe(true);
  });

  it('a PDF too big to draw is refused by its size, never read first, and says so past 2 GB too', async () => {
    const t = setup();
    for (const bytes of [MAX_PDF_BYTES + 1, 2 * 1024 ** 3 + 1]) {
      truncateSync(t.pdf, bytes);
      reads.length = 0;
      expect(await t.pictures.draw(t.pdf, join(t.dir, 'pages'))).toMatchObject({
        ok: false,
        message: expect.stringContaining('too big to draw') as string,
      });
      expect(reads).toEqual([]);
    }
    expect(t.windows).toEqual([]);
  });

  it.each([false, true])('returns bounded page text only for a requesting job (%s)', async (readPageText) => {
    const t = setup();
    const out = join(t.dir, 'pages');
    const drawn = t.pictures.draw(t.pdf, out, undefined, readPageText);
    const w = await t.opened();
    const sender = t.sender(w.webContents.id);
    const job = t.pictures.job(sender);
    if (readPageText) expect(job).toHaveProperty('readPageText', true);
    else expect(job).not.toHaveProperty('readPageText');
    await t.pictures.page(sender, { index: 0, png: PNG, notes: '', pageText: 'Placeholder slide words' });
    await t.pictures.page(sender, { index: 1, png: PNG, notes: '', pageText: 'x'.repeat(4097) });
    t.pictures.done(sender, { total: 2, failed: [] });
    expect(await drawn).toMatchObject({
      ok: true,
      pages: [
        {
          index: 0,
          file: join(out, 'page-0001.png'),
          notes: '',
          ...(readPageText ? { pageText: 'Placeholder slide words' } : {}),
        },
        { index: 1, file: join(out, 'page-0002.png'), notes: '' },
      ],
    });
    const result = await drawn;
    expect(result.ok && result.pages.map((page) => page.pageText)).toEqual([
      readPageText ? 'Placeholder slide words' : undefined,
      undefined,
    ]);
  });

  it('keeps nothing that is not a PNG, or past the last page it may draw', async () => {
    const t = setup();
    const out = join(t.dir, 'pages');
    const drawn = t.pictures.draw(t.pdf, out);
    const w = await t.opened();
    const id = w.webContents.id;
    await t.pictures.page(t.sender(id), { index: 0, png: Buffer.from('not a picture'), notes: '' });
    await t.pictures.page(t.sender(id), { index: 400, png: PNG, notes: '' });
    await t.pictures.page(t.sender(id), { index: -1, png: PNG, notes: '' });
    t.pictures.done(t.sender(id), { total: 1, failed: [] });
    expect(await drawn).toEqual({ ok: false, message: 'No page could be drawn.' });
  });

  it('says why when the window could not read the PDF', async () => {
    const t = setup();
    const drawn = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    const w = await t.opened();
    t.pictures.done(t.sender(w.webContents.id), {
      total: 0,
      failed: [],
      error: 'The PDF is protected with a password: save a copy without one and import that.',
    });
    expect(await drawn).toEqual({
      ok: false,
      message: 'The PDF is protected with a password: save a copy without one and import that.',
    });
  });

  it('stops when the import is cancelled, and when the window stops', async () => {
    const t = setup();
    const stop = new AbortController();
    const cancelled = t.pictures.draw(t.pdf, join(t.dir, 'a'), stop.signal);
    const first = await t.opened();
    stop.abort();
    expect(await cancelled).toEqual({ ok: false, message: 'Cancelled.' });
    expect(first.destroyed).toBe(true);
    // One document at a time: the next has a window of its own.
    const crashed = t.pictures.draw(t.pdf, join(t.dir, 'b'));
    for (let i = 0; i < 100 && t.windows.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
    t.windows[1]?.handlers.get('render-process-gone')?.();
    // What happened, and what to do next.
    const result = await crashed;
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(
      /^The window drawing the pages stopped unexpectedly: import the PDF again/u,
    );
  });

  /** The pages a window was given to draw (none said: every page). */
  const shareOf = (t: ReturnType<typeof setup>, id: number) => {
    const job = t.pictures.job(t.sender(id));
    return job && 'share' in job ? job.share : undefined;
  };

  /** Wait for this many windows to have opened. */
  const windowsOpen = async (t: ReturnType<typeof setup>, n: number) => {
    for (let i = 0; i < 100 && t.windows.length < n; i++) await new Promise((r) => setTimeout(r, 5));
    return t.windows.map((w) => w.webContents.id);
  };

  it('draws several pages at once while nothing is up and the stream is off: each window its share (Session 56)', async () => {
    const t = setup([], { wide: () => true, atOnce: 3 });
    const drawn = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    const ids = await windowsOpen(t, 3);
    expect(ids).toHaveLength(3);
    expect(ids.map((id) => shareOf(t, id))).toEqual([
      { every: 3, from: 0 },
      { every: 3, from: 1 },
      { every: 3, from: 2 },
    ]);
    // A page that is not a window's own is not kept from it.
    expect(await t.pictures.page(t.sender(ids[1] ?? 0), { index: 0, png: PNG, notes: '' })).toBe(true);
    for (const [k, id] of ids.entries())
      for (let i = k; i < 7; i += 3) await t.pictures.page(t.sender(id), { index: i, png: PNG, notes: '' });
    for (const id of ids) t.pictures.done(t.sender(id), { total: 7, failed: [] });
    const result = await drawn;
    expect(result.ok && result.pages.map((p) => p.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(result.ok && result.total).toBe(7);
    expect(t.windows.every((w) => w.destroyed)).toBe(true);
    expect(t.log.at(-1)).toMatch(/^Pictures: drew 7 page\(s\) of 7 in \d+ ms, 3 at once$/u);
  });

  it('draws one page at a time while anything is up or the stream is on air, as before (Session 56)', async () => {
    const t = setup([], { wide: () => false, atOnce: 3 });
    const drawn = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    const w = await t.opened();
    await new Promise((r) => setTimeout(r, 30));
    expect(t.windows).toHaveLength(1);
    expect(shareOf(t, w.webContents.id)).toBeUndefined();
    await t.pictures.page(t.sender(w.webContents.id), { index: 0, png: PNG, notes: '' });
    t.pictures.done(t.sender(w.webContents.id), { total: 1, failed: [] });
    expect((await drawn).ok).toBe(true);
    expect(t.log.at(-1)).toMatch(/, 1 at once$/u);
  });

  it('stops the windows beside the first once the show starts, then draws the pages they left with one (Session 56)', async () => {
    let wide = true;
    const t = setup([], { wide: () => wide, atOnce: 2 });
    const drawn = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    const [first = 0, second = 0] = await windowsOpen(t, 2);
    expect(await t.pictures.page(t.sender(second), { index: 1, png: PNG, notes: '' })).toBe(true);
    // A slide goes up: the second window stops at its next page, which is kept; the first goes on.
    wide = false;
    expect(await t.pictures.page(t.sender(second), { index: 3, png: PNG, notes: '' })).toBe(false);
    t.pictures.done(t.sender(second), { total: 6, failed: [] });
    for (const i of [0, 2, 4])
      expect(await t.pictures.page(t.sender(first), { index: i, png: PNG, notes: '' })).toBe(true);
    t.pictures.done(t.sender(first), { total: 6, failed: [] });
    // One window of its own for the page the second left.
    const ids = await windowsOpen(t, 3);
    const third = ids[2] ?? 0;
    expect(shareOf(t, third)).toEqual({ pages: [5] });
    await t.pictures.page(t.sender(third), { index: 5, png: PNG, notes: '' });
    t.pictures.done(t.sender(third), { total: 6, failed: [] });
    const result = await drawn;
    expect(result.ok && result.pages.map((p) => p.index)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(t.windows.every((w) => w.destroyed)).toBe(true);
  });

  it('holds a PDF once in Main, however many windows draw it (an 8 GB computer’s memory)', async () => {
    const t = setup([], { wide: () => true, atOnce: 3 });
    // Bigger than what Node hands out of memory shared by small files.
    writeFileSync(t.pdf, Buffer.alloc(1024 * 1024, 'placeholder'));
    const drawn = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    const ids = await windowsOpen(t, 3);
    const given = ids.flatMap((id) => t.pictures.job(t.sender(id))?.data ?? []);
    expect(given.map((data) => data.byteLength)).toEqual([1024 * 1024, 1024 * 1024, 1024 * 1024]);
    expect(new Set(given.map((data) => data.buffer)).size).toBe(1);
    // Sent to a window, nothing goes with it but the PDF.
    expect(given[0]?.buffer.byteLength).toBe(1024 * 1024);
    for (const id of ids) t.pictures.done(t.sender(id), { total: 0, failed: [] });
    await drawn;
  });

  it('stops at once when the drive is full, and says so: never as pages the PDF is to blame for', async () => {
    const t = setup();
    const out = join(t.dir, 'pages');
    const drawn = t.pictures.draw(t.pdf, out);
    const w = await t.opened();
    const id = w.webContents.id;
    expect(await t.pictures.page(t.sender(id), { index: 0, png: PNG, notes: '' })).toBe(true);
    full.now = true;
    try {
      expect(await t.pictures.page(t.sender(id), { index: 1, png: PNG, notes: '' })).toBe(false);
      expect(await drawn).toEqual({
        ok: false,
        message:
          'The PDF’s pages could not be drawn. This computer’s drive is full. Free some space on it, then try again.',
      });
    } finally {
      full.now = false;
    }
    expect(w.destroyed).toBe(true);
  });

  it('gives pdf.js its own data by plain name only, from the first folder that has it', async () => {
    const t0 = mkdtempSync(join(tmpdir(), 'drashti-pdfjs-'));
    const [a, b] = [join(t0, 'a'), join(t0, 'b')];
    mkdirSync(a);
    mkdirSync(b);
    writeFileSync(join(b, 'FoxitSymbol.pfb'), 'placeholder font');
    writeFileSync(join(t0, 'secret.txt'), 'not for pdf.js');
    const t = setup([a, b]);
    const drawn = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    const w = await t.opened();
    const id = w.webContents.id;
    expect(
      Buffer.from(
        (await t.pictures.asset(t.sender(id), 'standardFontDataUrl', 'FoxitSymbol.pfb')) ?? [],
      ).toString(),
    ).toBe('placeholder font');
    expect(await t.pictures.asset(t.sender(id), 'standardFontDataUrl', '../secret.txt')).toBeNull();
    expect(await t.pictures.asset(t.sender(id), 'standardFontDataUrl', '.hidden')).toBeNull();
    expect(await t.pictures.asset(t.sender(id), 'somethingElse', 'FoxitSymbol.pfb')).toBeNull();
    expect(await t.pictures.asset(t.sender(3), 'standardFontDataUrl', 'FoxitSymbol.pfb')).toBeNull();
    t.pictures.done(t.sender(id), { total: 0, failed: [] });
    await drawn;
  });
});

describe('the size pictures are made at', () => {
  const screen = (groupId: string, w: number, h: number) =>
    ({ id: `${groupId}-s`, groupId, canvasWidth: w, canvasHeight: h }) as ScreenConfig;
  it("is the first audience group's canvas, or 1920 × 1080", () => {
    expect(pictureSize([screen('stage', 1280, 720), screen('hall', 3840, 1080)], 'hall')).toEqual({
      width: 3840,
      height: 1080,
    });
    expect(pictureSize([], null)).toEqual({ width: 1920, height: 1080 });
    expect(pictureSize([screen('hall', 99_999, 10)], 'hall')).toEqual({ width: 7680, height: 180 });
  });
});

describe('Make a slide… (alpha.21): a part of a page drawn by the same window', () => {
  it('asks one window for that part of the first page at the hall’s size, and hands back its PNG', async () => {
    const t = setup([], { wide: () => true, atOnce: 3 });
    const part = { x: 0, y: 0, w: 0.25, h: 0.5 };
    const drawn = t.pictures.drawPart(new TextEncoder().encode('%PDF-1.4 printed page'), part);
    const w = await t.opened();
    const job = t.pictures.job(t.sender(w.webContents.id));
    // One window even while several may draw at once; the first page only; the part, fitted into the hall's size.
    expect(t.windows).toHaveLength(1);
    expect(job).toMatchObject({ width: 1920, height: 1080, maxPages: 1, part });
    expect(Buffer.from(job?.data ?? []).toString()).toBe('%PDF-1.4 printed page');
    expect(await t.pictures.page(t.sender(w.webContents.id), { index: 0, png: PNG, notes: '' })).toBe(true);
    t.pictures.done(t.sender(w.webContents.id), { total: 1, failed: [] });
    const result = await drawn;
    expect(result).toEqual({ ok: true, png: new Uint8Array(PNG) });
    expect(w.destroyed).toBe(true);
  });

  it('says why when the window could not draw it', async () => {
    const t = setup();
    const drawn = t.pictures.drawPart(new TextEncoder().encode('%PDF-1.4 printed page'), {
      x: 0,
      y: 0,
      w: 1,
      h: 1,
    });
    const w = await t.opened();
    t.pictures.done(t.sender(w.webContents.id), { total: 1, failed: [0] });
    const result = await drawn;
    expect(result.ok).toBe(false);
  });
});

describe('drawing pages for reading their words (book OCR, alpha.21)', () => {
  it('draws only the pages asked for, by one window even when several may, at the reading size on white', async () => {
    const t = setup([], { wide: () => true, atOnce: 3 });
    const out = join(t.dir, 'read');
    const drawn = t.pictures.drawForReading(t.pdf, out, [1, 2], { width: 2480, height: 3508 });
    const w = await t.opened();
    const sender = t.sender(w.webContents.id);
    expect(t.windows).toHaveLength(1);
    expect(t.pictures.job(sender)).toMatchObject({
      width: 2480,
      height: 3508,
      share: { pages: [1, 2] },
      onWhite: true,
    });
    // A page not asked for is not kept.
    await t.pictures.page(sender, { index: 0, png: PNG, notes: '' });
    await t.pictures.page(sender, { index: 2, png: PNG, notes: '' });
    await t.pictures.page(sender, { index: 1, png: PNG, notes: '' });
    t.pictures.done(sender, { total: 5, failed: [] });
    expect(await drawn).toEqual({
      ok: true,
      width: 2480,
      height: 3508,
      pages: [
        { index: 1, file: join(out, 'page-0002.png'), notes: '' },
        { index: 2, file: join(out, 'page-0003.png'), notes: '' },
      ],
      total: 5,
      failed: [],
    });
    expect(existsSync(join(out, 'page-0001.png'))).toBe(false);
  });

  it('past the end of the document: no pages and its total, not a failure; an import still fails with none', async () => {
    const t = setup();
    const drawn = t.pictures.drawForReading(t.pdf, join(t.dir, 'read'), [3], { width: 2480, height: 3508 });
    const w = await t.opened();
    t.pictures.done(t.sender(w.webContents.id), { total: 3, failed: [] });
    expect(await drawn).toMatchObject({ ok: true, pages: [], total: 3, failed: [] });
    // A whole document drawn as before: none drawn is still a failure.
    const whole = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    for (let i = 0; i < 100 && t.windows.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
    const second = t.windows.at(-1);
    if (!second) throw new Error('no window');
    expect(t.pictures.job(t.sender(second.webContents.id))).not.toHaveProperty('onWhite');
    t.pictures.done(t.sender(second.webContents.id), { total: 3, failed: [0, 1, 2] });
    expect(await whole).toEqual({ ok: false, message: 'No page could be drawn.' });
  });
});

describe('drawing a Sabha flow’s pages (alpha.23)', () => {
  // What the window's reader made of the pages (src/renderer/src/pictures/flow-reading.ts): Main only checks it.
  const flowReading = {
    status: 'read',
    lang: 'en',
    title: 'Placeholder order',
    headers: ['No.', 'Program'],
    items: [{ no: '1', cells: ['Placeholder'] }],
  };

  it('draws every page up to its limit by one window, each whole at its own shape; the reading comes with done, checked', async () => {
    const t = setup([], { wide: () => true, atOnce: 3 });
    const out = join(t.dir, 'flow');
    const drawn = t.pictures.drawForFlow(t.pdf, out, 20, { width: 2000, height: 2000 });
    const w = await t.opened();
    const sender = t.sender(w.webContents.id);
    expect(t.windows).toHaveLength(1);
    const job = t.pictures.job(sender);
    expect(job).toMatchObject({
      width: 2000,
      height: 2000,
      maxPages: 20,
      part: { x: 0, y: 0, w: 1, h: 1 },
      flowText: true,
    });
    expect(job).not.toHaveProperty('share');
    // A page's text never comes to Main: only its picture is kept.
    await t.pictures.page(sender, {
      index: 0,
      png: PNG,
      notes: '',
      flowPage: { width: 595, height: 842, texts: [], rules: [] },
    });
    await t.pictures.page(sender, { index: 1, png: PNG, notes: '' });
    t.pictures.done(sender, { total: 2, failed: [], flowReading });
    expect(await drawn).toEqual({
      ok: true,
      width: 2000,
      height: 2000,
      pages: [
        { index: 0, file: join(out, 'page-0001.png'), notes: '' },
        { index: 1, file: join(out, 'page-0002.png'), notes: '' },
      ],
      total: 2,
      failed: [],
      flowReading,
    });
  });

  it('leaves out a reading that does not pass the check, and never takes one from any other drawing', async () => {
    const t = setup();
    const drawn = t.pictures.drawForFlow(t.pdf, join(t.dir, 'flow'), 20, { width: 2000, height: 2000 });
    const w = await t.opened();
    await t.pictures.page(t.sender(w.webContents.id), { index: 0, png: PNG, notes: '' });
    t.pictures.done(t.sender(w.webContents.id), {
      total: 1,
      failed: [],
      flowReading: { ...flowReading, items: [{ no: '', cells: 'not cells' }] },
    });
    expect(await drawn).not.toHaveProperty('flowReading');
    const whole = t.pictures.draw(t.pdf, join(t.dir, 'pages'));
    for (let i = 0; i < 100 && t.windows.length < 2; i++) await new Promise((r) => setTimeout(r, 5));
    const second = t.windows.at(-1);
    if (!second) throw new Error('no window');
    expect(t.pictures.job(t.sender(second.webContents.id))).not.toHaveProperty('flowText');
    await t.pictures.page(t.sender(second.webContents.id), { index: 0, png: PNG, notes: '' });
    t.pictures.done(t.sender(second.webContents.id), { total: 1, failed: [], flowReading });
    expect(await whole).not.toHaveProperty('flowReading');
  });

  it('says why there is no reading (for the log): the window’s reader stopped, the reading failed the check, none came', async () => {
    const ask = async (done: Record<string, unknown>) => {
      const t = setup();
      const drawn = t.pictures.drawForFlow(t.pdf, join(t.dir, 'flow'), 20, { width: 2000, height: 2000 });
      const w = await t.opened();
      await t.pictures.page(t.sender(w.webContents.id), { index: 0, png: PNG, notes: '' });
      t.pictures.done(t.sender(w.webContents.id), { total: 1, failed: [], ...done });
      return drawn;
    };
    expect(await ask({ flowReadCrashed: true })).toMatchObject({ ok: true, flowReadProblem: 'crashed' });
    expect(await ask({ flowReading: { status: 'read' } })).toMatchObject({
      ok: true,
      flowReadProblem: 'failed-check',
    });
    expect(await ask({})).toMatchObject({ ok: true, flowReadProblem: 'missing' });
    const good = await ask({ flowReading });
    expect(good).toMatchObject({ ok: true, flowReading });
    expect(good).not.toHaveProperty('flowReadProblem');
  });

  it('gives up a flow whose drawing takes too long (S7: within its own bound, not the import’s 15 minutes)', async () => {
    const t = setup([], { flowTimeoutMs: 40 });
    const drawn = t.pictures.drawForFlow(t.pdf, join(t.dir, 'flow'), 20, { width: 2000, height: 2000 });
    const w = await t.opened();
    expect(await drawn).toEqual({
      ok: false,
      message:
        'Reading the PDF took too long: save it again from the program that made it, then choose it again.',
    });
    expect(w.destroyed).toBe(true);
  });

  it('stops when the flow’s choice is stopped (Remove, or another PDF chosen)', async () => {
    const t = setup();
    const stop = new AbortController();
    const drawn = t.pictures.drawForFlow(
      t.pdf,
      join(t.dir, 'flow'),
      20,
      { width: 2000, height: 2000 },
      stop.signal,
    );
    const w = await t.opened();
    stop.abort();
    expect(await drawn).toEqual({ ok: false, message: 'Cancelled.' });
    expect(w.destroyed).toBe(true);
  });
});
