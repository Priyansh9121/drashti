import { expect, type CDPSession, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { luminance } from '../../../../src/shared/stream/flash';
import { decodePng } from './png-decode';

/*
 * "Never blank" (alpha.30: A30-MODE-SWITCH-FLICKER, the oracle A30-ALL-COMBINATIONS builds on). The screens an action
 * may disturb are recorded frame by frame while it happens, and what they showed is judged afterwards, in the test:
 *
 *   const rec = await recordNeverBlank(app, [
 *     { name: 'operator', page: win },
 *     { name: 'LIVE', page: win, part: LIVE_SCENE },
 *     { name: 'hall', page: hall },
 *   ], { readback: true, chromiumLog });
 *   const asked = rec.mark('to Simple');
 *   ... the action ...
 *   const report = await rec.stop();
 *   const live = faultsOf(screenOf(report, 'LIVE'));   // black, blank, transient, gaps, readBack: Span[]
 *   expect(said(report, live.black)).toEqual([]);      // "1020-1832 ms (812 ms, 1 frames, after "to Simple")"
 *   spansIn(live.gaps, asked, asked + 1500);           // the spans placed after a mark (by their middle)
 *
 * faultsOf judges against what a screen showed as the recording began (a key output black from the start is its
 * picture, not a fault). summaryLines(report) says every screen in a line, for the test's output.
 * never-blank-oracle.spec.ts proves it on faults made on purpose; mode-switch.spec.ts uses it.
 *
 * Each watched page (or `part` of it: a CSS selector, followed as it moves) is read from Chromium's own screencast of
 * the page (its composited frames, each with the compositor's time), small (FRAME), decoded here, never in the page.
 * A frame is
 *   blank      one colour, any colour: UNIFORM of it in one colour bin and no part of it (of 16 x 9) lighter or
 *              darker than another by over FLAT (white words on black are not blank: their parts differ);
 *   black      blank, its mean light (WCAG luminance) under BLACK;
 *   transient  in a run of up to MAX_FLICKER_FRAMES frames unlike the frames before and after it (TRANSIENT), which
 *              are alike: a flicker (the screen came back to what it showed);
 * and the part is `absent` while its element is not on the page (its frames within MOVED_MS of its moving are not
 * judged). Each page's own frame clock (requestAnimationFrame) is recorded too: a `gap` is a wait over GAP_MS between
 * two of its frames (its page held, or not drawing). With `readback`, Main reads every screen back as the GPU holds it
 * too (a surface dropped shows there, never in the page's frames). Main's child-process-gone and render-process-gone
 * events, and the GPU process's id before and after, say whether the GPU process went away; launch with
 * chromiumLogArgs(file) and pass `chromiumLog` to read Chromium's own GPU lines. A still screen sends no frames: a
 * recording starts from the last frame before it.
 */

/** The size frames are taken at (a part is cut from its page's frame). */
const FRAME = { maxWidth: 480, maxHeight: 480 };
/** Under this mean light (linear, 0-1: #0f0f0f is 0.005), a one-colour frame is black. */
export const BLACK = 0.005;
/** This share of a frame's pixels in one colour bin (16 levels a channel)... */
export const UNIFORM = 0.985;
/** ...and its 16 x 9 parts' mean light this close: blank. */
export const FLAT = 0.01;
/**
 * Frames this far (mean light, cell by cell) from the frames on either side of them, which are this/2 apart at most:
 * transient, a flicker, of up to MAX_FLICKER_FRAMES frames.
 */
export const TRANSIENT = 0.04;
export const MAX_FLICKER_FRAMES = 6;
/** A pixel this much lighter than its frame's mean light stands out from it (sRGB 63 of 255 on black). */
export const LIT = 0.05;
/** A wait between two of a page's own frames over this: a gap. */
export const GAP_MS = 100;
/**
 * A part's frames this close to its moving are not judged: the page reads where it is a frame or more before the
 * screencast's frame shows it there (19 Dec 2026: LIVE's box read at Pro Mode's place cut Simple Mode's last frame).
 */
export const MOVED_MS = 50;

/** A screen to record: its page, or a part of it (a CSS selector). */
export interface Watched {
  name: string;
  page: Page;
  part?: string;
}

/** One frame, judged: when (ms since the epoch, the compositor's own time) and what it showed. */
export interface Frame {
  t: number;
  /** Mean light, 0-1. */
  mean: number;
  /** The share of its pixels in its commonest colour bin. */
  uniform: number;
  black: boolean;
  blank: boolean;
  transient: boolean;
  /** The share of its pixels lighter than its mean by over LIT: words, however small or thin, still seen on black. */
  lit: number;
  /** The part was not on the page. */
  absent: boolean;
  /** The part moved or changed size within MOVED_MS of it: not judged (where it was in this frame is not known). */
  moved: boolean;
}

/** A run of frames alike in a fault: from its first frame's time to the next good frame's (or the recording's end). */
export interface Span {
  from: number;
  to: number;
  ms: number;
  frames: number;
}

export interface ScreenRecord {
  name: string;
  frames: Frame[];
  black: Span[];
  blank: Span[];
  transient: Span[];
  absent: Span[];
  /** Waits between two of the page's own frames over GAP_MS. */
  gaps: Span[];
  /** The page's own frames, counted. */
  ownFrames: number;
  /**
   * With `readback`: what Main read back of the window (or part) as the GPU holds it, sampled meanwhile, and its runs
   * of black, blank and unreadable (no picture held: its surface dropped).
   */
  readback?: { samples: number; first: Reading | null; black: Span[]; blank: Span[]; unreadable: Span[] };
}

export interface NeverBlankReport {
  since: number;
  until: number;
  marks: { label: string; t: number }[];
  screens: ScreenRecord[];
  /** Main's process events while recording (a GPU or page process gone), with their times. */
  processes: { t: number; event: string; type: string; reason: string; url?: string }[];
  /** The GPU process's id as the recording started and ended: a new one, the GPU process started again. */
  gpuPid: { before: number | null; after: number | null };
  /** Chromium's own log lines about the GPU, compositing and surfaces (chromiumLog), as written. */
  gpuLog: string[];
}

export interface RecordOptions {
  /** The file chromiumLogArgs named at launch: its GPU lines written while recording go in the report. */
  chromiumLog?: string;
  /** A folder to keep every frame in, as `<screen>-<ms after the start>.png` (to look at a fault). */
  keepFrames?: string;
  /**
   * Also read each screen back from Main (webContents.capturePage: what the GPU holds for the window, as the system
   * shows it), round after round while recording: a surface dropped or drawn black without the page drawing anew shows
   * here, never in the page's own frames. It costs the GPU a copy of every screen each round.
   */
  readback?: boolean;
}

export interface Recording {
  /** A moment named, for the report (ms since the epoch). */
  mark(label: string): number;
  stop(): Promise<NeverBlankReport>;
}

/** Chromium's own log, to a file (Electron's --enable-logging=file and --log-file): pass to launchApp's Chromium args. */
export const chromiumLogArgs = (file: string): string[] => ['--enable-logging=file', `--log-file=${file}`];

const GPU_LINE =
  /gpu|viz|compositor|surface|shared ?image|context (was )?lost|gl_|gles|metal|angle|skia|display_compositor|frame_sink/iu;

interface RawFrame {
  t: number;
  png: Buffer;
  cssWidth: number;
}

interface OwnClock {
  frames: number[];
  boxes: { t: number; box: { x: number; y: number; width: number; height: number } | null }[];
}

class Screencast {
  readonly raw: RawFrame[] = [];
  private last: RawFrame | null = null;
  private constructor(private readonly cdp: CDPSession) {
    cdp.on('Page.screencastFrame', (f) => {
      const frame = {
        t: (f.metadata.timestamp ?? Date.now() / 1000) * 1000,
        png: Buffer.from(f.data, 'base64'),
        cssWidth: f.metadata.deviceWidth,
      };
      this.raw.push(frame);
      this.last = frame;
      void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
    });
  }
  static async of(page: Page): Promise<Screencast> {
    const cast = new Screencast(await page.context().newCDPSession(page));
    await cast.cdp.send('Page.startScreencast', { format: 'png', ...FRAME, everyNthFrame: 1 });
    return cast;
  }
  get drawn(): boolean {
    return this.last !== null;
  }
  /** The frames from now on, the last one before them first (put at the recording's start). */
  begin(since: number): void {
    const before = this.last;
    this.raw.length = 0;
    if (before) this.raw.push({ ...before, t: since });
  }
  async end(): Promise<RawFrame[]> {
    await this.cdp.send('Page.stopScreencast').catch(() => undefined);
    await this.cdp.detach().catch(() => undefined);
    return [...this.raw];
  }
}

/** The page's own frame clock, and where `part` is on it each frame it moves (CSS pixels). */
async function startOwnClock(page: Page, part: string | null): Promise<void> {
  await page.evaluate((selector) => {
    const g = globalThis as { neverBlankClock?: OwnClock & { stopped?: boolean } };
    const clock: OwnClock & { stopped?: boolean } = { frames: [], boxes: [] };
    g.neverBlankClock = clock;
    let last = '';
    const tick = () => {
      if (clock.stopped) return;
      const t = performance.timeOrigin + performance.now();
      clock.frames.push(t);
      if (selector !== null) {
        const r = document.querySelector(selector)?.getBoundingClientRect();
        const box =
          r && r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
        const key = JSON.stringify(box);
        if (key !== last) {
          last = key;
          clock.boxes.push({ t, box });
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, part);
}

async function stopOwnClock(page: Page): Promise<OwnClock> {
  return page
    .evaluate(() => {
      const g = globalThis as { neverBlankClock?: OwnClock & { stopped?: boolean } };
      const clock = g.neverBlankClock;
      if (!clock) return { frames: [], boxes: [] };
      clock.stopped = true;
      return { frames: clock.frames, boxes: clock.boxes };
    })
    .catch(() => ({ frames: [], boxes: [] }));
}

/** A frame's (or a part's) light: its mean, its commonest colour's share, and its light cell by cell (16 x 9). */
function lightOf(png: Buffer, cssWidth: number, box: OwnClock['boxes'][number]['box'] | undefined) {
  const { width, height, rgba } = decodePng(png);
  const scale = width / Math.max(1, cssWidth);
  const x0 = box ? Math.max(0, Math.floor(box.x * scale)) : 0;
  const y0 = box ? Math.max(0, Math.floor(box.y * scale)) : 0;
  const x1 = box ? Math.min(width, Math.ceil((box.x + box.width) * scale)) : width;
  const y1 = box ? Math.min(height, Math.ceil((box.y + box.height) * scale)) : height;
  const bins = new Map<number, number>();
  const cells = new Array<number>(16 * 9).fill(0);
  const cellN = new Array<number>(16 * 9).fill(0);
  const lights: number[] = [];
  let sum = 0;
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const o = (y * width + x) * 4;
      const r = rgba[o] ?? 0;
      const g = rgba[o + 1] ?? 0;
      const b = rgba[o + 2] ?? 0;
      const l = luminance(r, g, b);
      sum += l;
      lights.push(l);
      n++;
      const bin = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      bins.set(bin, (bins.get(bin) ?? 0) + 1);
      const c =
        Math.min(8, Math.floor(((y - y0) / Math.max(1, y1 - y0)) * 9)) * 16 +
        Math.min(15, Math.floor(((x - x0) / Math.max(1, x1 - x0)) * 16));
      cells[c] = (cells[c] ?? 0) + l;
      cellN[c] = (cellN[c] ?? 0) + 1;
    }
  const top = Math.max(0, ...bins.values());
  const mean = sum / Math.max(1, n);
  let lit = 0;
  for (const l of lights) if (l > mean + LIT) lit++;
  return {
    mean,
    lit: lit / Math.max(1, n),
    uniform: top / Math.max(1, n),
    cells: cells.map((v, i) => v / Math.max(1, cellN[i] ?? 0)),
  };
}

const apart = (a: readonly number[], b: readonly number[]) =>
  a.reduce((s, v, i) => s + Math.abs(v - (b[i] ?? 0)), 0) / Math.max(1, a.length);

/** Runs of frames with `bad`, each to the next frame without it (or `until`). */
export function spansOf<T extends { t: number }>(
  frames: readonly T[],
  bad: (f: T) => boolean,
  until: number,
): Span[] {
  const out: Span[] = [];
  let from = NaN;
  let count = 0;
  const close = (to: number) => {
    if (count > 0) out.push({ from, to, ms: Math.round(to - from), frames: count });
    count = 0;
  };
  for (const f of frames) {
    if (!bad(f)) close(f.t);
    else if (count++ === 0) from = f.t;
  }
  close(until);
  return out;
}

function judge(
  name: string,
  raw: readonly RawFrame[],
  clock: OwnClock,
  part: boolean,
  until: number,
): ScreenRecord {
  const boxAt = (t: number) => {
    let box: OwnClock['boxes'][number]['box'] | undefined;
    for (const b of clock.boxes) if (b.t <= t) box = b.box;
    // Before the first reading of where it is, where it was first read.
    return box === undefined ? clock.boxes[0]?.box : box;
  };
  // The first reading of where it is is no move.
  const moves = clock.boxes.slice(1).map((b) => b.t);
  const looked = raw.map((r) => {
    const box = part ? boxAt(r.t) : undefined;
    if (part && !box) return { t: r.t, absent: true as const, moved: false };
    const moved = moves.some((m) => Math.abs(m - r.t) <= MOVED_MS);
    return { t: r.t, absent: false as const, moved, ...lightOf(r.png, r.cssWidth, box) };
  });
  // A flicker: a run of up to MAX_FLICKER_FRAMES frames, each unlike the judged frames on either side of it, which are
  // alike (TRANSIENT): the screen came back to what it showed.
  const flickers = new Set<number>();
  const judged = (k: number) => {
    const f = looked[k];
    return f && !f.absent && !f.moved ? f : null;
  };
  for (let i = 1; i < looked.length - 1; i++) {
    const before = judged(i - 1);
    if (!before || !judged(i)) continue;
    for (let j = i; j < Math.min(looked.length - 1, i + MAX_FLICKER_FRAMES); j++) {
      const f = judged(j);
      const after = judged(j + 1);
      if (!f || apart(f.cells, before.cells) <= TRANSIENT) break;
      if (after && apart(after.cells, before.cells) <= TRANSIENT / 2) {
        for (let k = i; k <= j; k++) flickers.add(k);
        break;
      }
    }
  }
  const frames: Frame[] = looked.map((l, i) => {
    if (l.absent || l.moved)
      return {
        t: l.t,
        mean: NaN,
        uniform: NaN,
        lit: NaN,
        black: false,
        blank: false,
        transient: false,
        absent: l.absent,
        moved: l.moved,
      };
    const transient = flickers.has(i);
    const blank = l.uniform >= UNIFORM && Math.max(...l.cells) - Math.min(...l.cells) <= FLAT;
    return {
      t: l.t,
      mean: l.mean,
      uniform: l.uniform,
      lit: l.lit,
      black: blank && l.mean < BLACK,
      blank,
      transient,
      absent: false,
      moved: false,
    };
  });
  const gaps: Span[] = [];
  for (let i = 1; i < clock.frames.length; i++) {
    const a = clock.frames[i - 1] ?? 0;
    const b = clock.frames[i] ?? 0;
    if (b - a > GAP_MS) gaps.push({ from: a, to: b, ms: Math.round(b - a), frames: 0 });
  }
  return {
    name,
    frames,
    black: spansOf(frames, (f) => f.black, until),
    blank: spansOf(frames, (f) => f.blank, until),
    transient: spansOf(frames, (f) => f.transient, until),
    absent: spansOf(frames, (f) => f.absent, until),
    gaps,
    ownFrames: clock.frames.length,
  };
}

/** A screen as Main read it back: as drawn, black, one colour, or no picture held. */
export type Reading = 'shown' | 'black' | 'blank' | 'unreadable';

/**
 * Main reading every watched screen back, round after round, until stop(): each window's picture as the GPU holds it
 * (capturePage), or a part's box of it, made small and judged in Main as frames are here (BLACK, FLAT).
 */
function readBack(
  app: ElectronApplication,
  watched: readonly Watched[],
): { stop: () => Promise<{ t: number; screens: { state: Reading }[] }[]> } {
  const rounds: { t: number; screens: { state: Reading }[] }[] = [];
  const reading = { on: true };
  const targets = watched.map((w) => ({ url: w.page.url(), part: w.part ?? null }));
  const loop = (async () => {
    while (reading.on) {
      const round = await app.evaluate(
        async ({ BrowserWindow }, { targets, black, flat }) => {
          // On Main's own turn (tests/rules/e2e-tools/e2e-main-evaluate.test.ts).
          await new Promise<void>((resolve) => setImmediate(resolve));
          const lin = (v: number) => {
            const c = v / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          };
          const judge = async (target: { url: string; part: string | null }): Promise<{ state: Reading }> => {
            const w = BrowserWindow.getAllWindows().find(
              (b) => !b.isDestroyed() && b.webContents.getURL() === target.url,
            );
            if (!w || w.webContents.isCrashed()) return { state: 'unreadable' };
            let rect: Electron.Rectangle | undefined;
            if (target.part) {
              const box = (await w.webContents.executeJavaScript(
                `(() => { const r = document.querySelector(${JSON.stringify(target.part)})?.getBoundingClientRect(); return r && r.width > 2 && r.height > 2 ? { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) } : null; })()`,
              )) as Electron.Rectangle | null;
              if (!box) return { state: 'unreadable' };
              rect = box;
            }
            const image = await w.webContents.capturePage(rect);
            if (image.isEmpty()) return { state: 'unreadable' };
            const small = image.resize({ width: 32, height: 18 });
            const { width, height } = small.getSize();
            const bgra = small.toBitmap();
            let sum = 0;
            let low = Infinity;
            let high = -Infinity;
            for (let i = 0; i + 3 < bgra.length && i < width * height * 4; i += 4) {
              const l =
                0.2126 * lin(bgra[i + 2] ?? 0) + 0.7152 * lin(bgra[i + 1] ?? 0) + 0.0722 * lin(bgra[i] ?? 0);
              sum += l;
              low = Math.min(low, l);
              high = Math.max(high, l);
            }
            const mean = sum / Math.max(1, width * height);
            if (high - low > flat) return { state: 'shown' };
            return { state: mean < black ? 'black' : 'blank' };
          };
          const screens: { state: Reading }[] = [];
          for (const target of targets) screens.push(await judge(target));
          return { t: Date.now(), screens };
        },
        { targets, black: BLACK, flat: FLAT },
      );
      rounds.push(round);
    }
  })();
  return {
    stop: async () => {
      reading.on = false;
      await loop;
      return rounds;
    },
  };
}

/** Main's process events kept from now on (once per Main), and the GPU process's id now. */
async function mainWatch(app: ElectronApplication): Promise<number | null> {
  return app.evaluate(async ({ app: a }) => {
    // On Main's own turn (tests/rules/e2e-tools/e2e-main-evaluate.test.ts).
    await new Promise<void>((resolve) => setImmediate(resolve));
    const g = globalThis as { neverBlankProcesses?: NeverBlankReport['processes'] };
    if (!g.neverBlankProcesses) {
      const seen: NeverBlankReport['processes'] = [];
      g.neverBlankProcesses = seen;
      a.on('child-process-gone', (_e, d) => {
        seen.push({ t: Date.now(), event: 'child-process-gone', type: d.type, reason: d.reason });
      });
      a.on('render-process-gone', (_e, contents, d) => {
        seen.push({
          t: Date.now(),
          event: 'render-process-gone',
          type: 'renderer',
          reason: d.reason,
          url: contents.getURL(),
        });
      });
    }
    return a.getAppMetrics().find((m) => m.type === 'GPU')?.pid ?? null;
  });
}

async function mainEvents(app: ElectronApplication, since: number): Promise<NeverBlankReport['processes']> {
  return app.evaluate(async (_e, from) => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    const g = globalThis as { neverBlankProcesses?: NeverBlankReport['processes'] };
    return (g.neverBlankProcesses ?? []).filter((p) => p.t >= from);
  }, since);
}

/**
 * Record `watched` from now until stop(): every frame judged, each page's own frame clock, Main's process events, and
 * (with `chromiumLog`, the file chromiumLogArgs named) Chromium's GPU lines written meanwhile.
 */
export async function recordNeverBlank(
  app: ElectronApplication,
  watched: readonly Watched[],
  { chromiumLog, keepFrames, readback = false }: RecordOptions = {},
): Promise<Recording> {
  const logFrom = chromiumLog && existsSync(chromiumLog) ? readFileSync(chromiumLog, 'utf8').length : 0;
  const gpuBefore = await mainWatch(app);
  // One frame clock per page, following the parts of it watched (the first such part).
  const pages = [...new Set(watched.map((w) => w.page))];
  for (const page of pages)
    await startOwnClock(page, watched.find((w) => w.page === page && w.part)?.part ?? null);
  const casts = await Promise.all(watched.map((w) => Screencast.of(w.page)));
  // Each screen's frame as it is now (a screencast's first), so the recording starts from what it shows.
  await expect
    .poll(() => casts.every((c) => c.drawn), {
      timeout: 5000,
      message: 'every watched screen has drawn a frame',
    })
    .toBe(true);
  const since = Date.now();
  for (const cast of casts) cast.begin(since);
  const marks: NeverBlankReport['marks'] = [];
  const reading = readback ? readBack(app, watched) : null;
  return {
    mark: (label) => {
      const t = Date.now();
      marks.push({ label, t });
      return t;
    },
    stop: async () => {
      const until = Date.now();
      const raws = await Promise.all(casts.map((c) => c.end()));
      const readings = reading ? await reading.stop() : null;
      if (keepFrames) {
        mkdirSync(keepFrames, { recursive: true });
        raws.forEach((frames, i) => {
          for (const f of frames)
            writeFileSync(
              join(
                keepFrames,
                `${watched[i]?.name ?? String(i)}-${String(Math.round(f.t - since)).padStart(6, '0')}.png`,
              ),
              f.png,
            );
        });
      }
      const clocks = new Map<Page, OwnClock>();
      for (const page of pages) clocks.set(page, await stopOwnClock(page));
      const screens = watched.map((w, i) => {
        const screen = judge(
          w.name,
          (raws[i] ?? []).filter((f) => f.t <= until),
          clocks.get(w.page) ?? { frames: [], boxes: [] },
          w.part !== undefined,
          until,
        );
        const read = readings?.map((r) => ({ t: r.t, state: r.screens[i]?.state ?? 'unreadable' }));
        if (read)
          screen.readback = {
            samples: read.length,
            first: read[0]?.state ?? null,
            black: spansOf(read, (r) => r.state === 'black', until),
            blank: spansOf(read, (r) => r.state === 'black' || r.state === 'blank', until),
            unreadable: spansOf(read, (r) => r.state === 'unreadable', until),
          };
        return screen;
      });
      const gpuAfter = await mainWatch(app);
      const gpuLog =
        chromiumLog && existsSync(chromiumLog)
          ? readFileSync(chromiumLog, 'utf8')
              .slice(logFrom)
              .split('\n')
              .filter((l) => GPU_LINE.test(l))
          : [];
      return {
        since,
        until,
        marks,
        screens,
        processes: await mainEvents(app, since),
        gpuPid: { before: gpuBefore, after: gpuAfter },
        gpuLog,
      };
    },
  };
}

/** A screen's record by name. */
export function screenOf(report: NeverBlankReport, name: string): ScreenRecord {
  const found = report.screens.find((s) => s.name === name);
  if (!found) throw new Error(`no screen named ${name} was recorded`);
  return found;
}

/**
 * A screen's faults against what it showed as the recording started: black, or blank, when it was not then (a key
 * output keys nothing over the wallpaper: black is its picture), a flicker, a wait between its own frames.
 */
export function faultsOf(screen: ScreenRecord): {
  black: Span[];
  blank: Span[];
  transient: Span[];
  gaps: Span[];
  /** Read back from Main (`readback`): black or blank when its first reading was not, or unreadable. */
  readBack: Span[];
} {
  const first = screen.frames.find((f) => !f.absent);
  const read = screen.readback;
  // Black or blank from its first reading is what the screen shows, as for its frames.
  const startsBlank = read?.first === 'black' || read?.first === 'blank';
  return {
    black: first?.black ? [] : screen.black,
    blank: first?.blank ? [] : screen.blank,
    transient: screen.transient,
    gaps: screen.gaps,
    readBack: read ? [...(startsBlank ? [] : read.blank), ...read.unreadable] : [],
  };
}

/** A span's middle: where it is placed among the marks (a gap begins at the frame before what held the page). */
export const middleOf = (s: Span): number => (s.from + s.to) / 2;

/** The spans whose middle is from `from` until `to` (ms since the epoch, as marks are). */
export const spansIn = (spans: readonly Span[], from: number, to: number): Span[] =>
  spans.filter((s) => middleOf(s) >= from && middleOf(s) < to);

/** Times as ms after the recording's start, and each span's mark (the last mark at or before its middle). */
export function said(report: NeverBlankReport, spans: readonly Span[]): string[] {
  const markAt = (t: number) => [...report.marks].reverse().find((m) => m.t <= t)?.label ?? 'start';
  return spans.map(
    (s) =>
      `${String(Math.round(s.from - report.since))}-${String(Math.round(s.to - report.since))} ms (${String(s.ms)} ms, ${String(s.frames)} frames, after "${markAt(middleOf(s))}")`,
  );
}

/** One line per screen: its frames and every fault, for the test's output. */
export function summaryLines(report: NeverBlankReport): string[] {
  const lines = report.screens.map((s) => {
    const faults = (['black', 'blank', 'transient', 'absent', 'gaps'] as const)
      .filter((k) => s[k].length > 0)
      .map((k) => `${k}: ${said(report, s[k]).join('; ')}`);
    const read = s.readback;
    if (read)
      for (const k of ['blank', 'unreadable'] as const)
        if (read[k].length) faults.push(`read back ${k}: ${said(report, read[k]).join('; ')}`);
    const counted = `${String(s.frames.length)} frames, ${String(s.ownFrames)} own frames${read ? `, ${String(read.samples)} read back (first ${String(read.first)})` : ''}`;
    return `${s.name}: ${counted}${faults.length ? ` | ${faults.join(' | ')}` : ', no fault'}`;
  });
  lines.push(
    `GPU process ${String(report.gpuPid.before)} -> ${String(report.gpuPid.after)}; process events: ${JSON.stringify(report.processes)}`,
  );
  if (report.gpuLog.length)
    lines.push(`Chromium GPU log (${String(report.gpuLog.length)} lines):`, ...report.gpuLog.slice(0, 40));
  return lines;
}
