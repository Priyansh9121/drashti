import { execFile } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import type { OutputGlobals } from '../e2e/helpers/helpers';
import { topMb } from './growth';
import { type AllocatorSummary, summarizeTrace } from './heap';

/*
 * What the longest sabha measures every half minute (alpha.31, hard testing): of each process its memory as macOS counts
 * it (the footprint: what is pressed together or swapped out too, and what it holds on the graphics chip), its open
 * files; of each page its heap, nodes, listeners, audio nodes, canvases and picture bitmaps, its longest frame, and
 * where its videos and sounds are.
 */

const run = promisify(execFile);
const MB = 1024 ** 2;

// ---- in a page ---------------------------------------------------------------------------------------

export interface LongFrame {
  ms: number;
  /** When it began (the computer's clock), and which script took longest in it. */
  at: number;
  who: string;
  /** Of it: before the drawing began, and its styles, layout and paint. */
  before: number;
  styles: number;
}
interface Meter {
  canvases: Set<WeakRef<HTMLCanvasElement | OffscreenCanvas>>;
  bitmaps: Set<WeakRef<ImageBitmap>>;
  made: { canvases: number; bitmaps: number };
  long: LongFrame[];
}
type Metered = typeof globalThis & { a31Meter?: Meter };

/** What is counted in a page from now on. It draws nothing and asks for no frame: it must not be what it measures. */
export function installMeter(): void {
  const g = globalThis as Metered;
  if (g.a31Meter) return;
  const meter: Meter = {
    canvases: new Set(),
    bitmaps: new Set(),
    made: { canvases: 0, bitmaps: 0 },
    long: [],
  };
  g.a31Meter = meter;
  const goneCanvas = new FinalizationRegistry<WeakRef<HTMLCanvasElement | OffscreenCanvas>>((ref) => {
    meter.canvases.delete(ref);
  });
  const goneBitmap = new FinalizationRegistry<WeakRef<ImageBitmap>>((ref) => {
    meter.bitmaps.delete(ref);
  });
  const canvas = (c: HTMLCanvasElement | OffscreenCanvas) => {
    const ref = new WeakRef(c);
    meter.canvases.add(ref);
    meter.made.canvases++;
    goneCanvas.register(c, ref);
  };
  const bitmap = (b: ImageBitmap) => {
    const ref = new WeakRef(b);
    meter.bitmaps.add(ref);
    meter.made.bitmaps++;
    goneBitmap.register(b, ref);
    return b;
  };
  for (const c of document.querySelectorAll('canvas')) canvas(c);
  const proto = Document.prototype as unknown as Record<string, (...a: unknown[]) => Element>;
  for (const name of ['createElement', 'createElementNS']) {
    const make = proto[name];
    if (!make) continue;
    proto[name] = function (this: Document, ...a: unknown[]) {
      const el = make.apply(this, a);
      if (el instanceof HTMLCanvasElement) canvas(el);
      return el;
    };
  }
  if (typeof OffscreenCanvas === 'function')
    g.OffscreenCanvas = new Proxy(OffscreenCanvas, {
      construct: (own, a: [number, number]) => {
        const c = new own(...a);
        canvas(c);
        return c;
      },
    });
  const draw = g.createImageBitmap.bind(g) as (...a: unknown[]) => Promise<ImageBitmap>;
  g.createImageBitmap = (...a: unknown[]) => draw(...a).then(bitmap);
  if (typeof OffscreenCanvas === 'function') {
    const own = OffscreenCanvas.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on its canvas below
    const take = own.transferToImageBitmap;
    own.transferToImageBitmap = function (this: OffscreenCanvas) {
      return bitmap(take.call(this));
    };
  }
  interface Frame extends PerformanceEntry {
    renderStart: number;
    styleAndLayoutStart: number;
    scripts?: { duration: number; sourceURL: string; sourceFunctionName: string; invoker: string }[];
  }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as Frame[]) {
        const s = [...(e.scripts ?? [])].sort((a, b) => b.duration - a.duration)[0];
        meter.long.push({
          ms: Math.round(e.duration),
          at: performance.timeOrigin + e.startTime,
          who: s
            ? `${s.sourceFunctionName || s.invoker} ${s.sourceURL.split('/').at(-1) ?? ''} ${String(Math.round(s.duration))} ms`
            : 'no script',
          // Before it drew (scripts, collections), and its styles, layout and paint: 0 where it drew nothing.
          before: Math.round((e.renderStart || e.startTime + e.duration) - e.startTime),
          styles: e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0,
        });
        if (meter.long.length > 400) {
          meter.long.sort((a, b) => b.ms - a.ms);
          meter.long.length = 200;
        }
      }
    }).observe({ type: 'long-animation-frame', buffered: false });
  } catch {
    // Safari's has none.
  }
}

export interface PageReading {
  heapMb: number;
  nodes: number;
  listeners: number;
  documents: number;
  audioNodes: number;
  canvases: number;
  canvasMp: number;
  bitmaps: number;
  bitmapMp: number;
  /** Canvases and bitmaps made since the page was first counted. */
  made: { canvases: number; bitmaps: number };
  /** Main-thread seconds in all, for what the page works. */
  taskS: number;
  scriptS: number;
  styleS: number;
  layoutS: number;
  /** Its longest frames since the last reading, the longest first, and how many took over 100 ms. */
  long: LongFrame[];
  over100: number;
  late: number | null;
}

export async function readPage(page: Page, cdp: CDPSession): Promise<PageReading> {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = (name: string) => metrics.find((x) => x.name === name)?.value ?? 0;
  const own = await page.evaluate(() => {
    const g = globalThis as Metered & OutputGlobals;
    const meter = g.a31Meter;
    const late = g.drashtiLateFrames ?? null;
    if (!meter) return null;
    let canvases = 0;
    let canvasPx = 0;
    for (const ref of meter.canvases) {
      const c = ref.deref();
      if (!c || c.width * c.height === 0) continue;
      canvases++;
      canvasPx += c.width * c.height;
    }
    let bitmaps = 0;
    let bitmapPx = 0;
    for (const ref of meter.bitmaps) {
      const b = ref.deref();
      // A closed one has no size left.
      if (!b || b.width * b.height === 0) continue;
      bitmaps++;
      bitmapPx += b.width * b.height;
    }
    const long = meter.long.sort((a, b) => b.ms - a.ms);
    meter.long = [];
    return {
      canvases,
      canvasMp: canvasPx / 1e6,
      bitmaps,
      bitmapMp: bitmapPx / 1e6,
      made: { ...meter.made },
      over100: long.filter((l) => l.ms > 100).length,
      long: long.slice(0, 3),
      late,
    };
  });
  return {
    heapMb: m('JSHeapUsedSize') / MB,
    nodes: m('Nodes'),
    listeners: m('JSEventListeners'),
    documents: m('Documents'),
    audioNodes: m('AudioHandlers'),
    taskS: m('TaskDuration'),
    scriptS: m('ScriptDuration'),
    styleS: m('RecalcStyleDuration'),
    layoutS: m('LayoutDuration'),
    canvases: own?.canvases ?? 0,
    canvasMp: own?.canvasMp ?? 0,
    bitmaps: own?.bitmaps ?? 0,
    bitmapMp: own?.bitmapMp ?? 0,
    made: own?.made ?? { canvases: 0, bitmaps: 0 },
    long: own?.long ?? [],
    over100: own?.over100 ?? 0,
    late: own?.late ?? null,
  };
}

/** How hard the Mac itself is pressed: what waits for a processor, and what of the memory lies on the disk. */
export async function readMac(): Promise<{ load: number; swapGb: number }> {
  const { stdout } = await run('/usr/sbin/sysctl', ['-n', 'vm.swapusage']);
  return {
    load: Math.round(loadavg()[0] ?? 0),
    swapGb: Math.round(Number(/used = ([\d.]+)M/u.exec(stdout)?.[1] ?? 0) / 102.4) / 10,
  };
}

/** A second and a half of a page's frames: how many, the longest wait between two (ms), and of 100 the 95th. */
export const frames = (page: Page): Promise<{ count: number; longest: number; p95: number }> =>
  page.evaluate(
    () =>
      new Promise<{ count: number; longest: number; p95: number }>((done) => {
        const gaps: number[] = [];
        let was = 0;
        let from = 0;
        const tick = (t: number) => {
          if (from === 0) from = t;
          else gaps.push(t - was);
          was = t;
          if (t - from < 1500) requestAnimationFrame(tick);
          else {
            gaps.sort((a, b) => a - b);
            done({
              count: gaps.length,
              longest: Math.round(gaps.at(-1) ?? 0),
              p95: Math.round(gaps[Math.floor(gaps.length * 0.95)] ?? 0),
            });
          }
        };
        requestAnimationFrame(tick);
        // A page that draws no frame at all says so.
        setTimeout(() => {
          done({
            count: gaps.length,
            longest: Math.round(performance.now() - (was || performance.now())),
            p95: 0,
          });
        }, 4000);
      }),
  );

/** Where a file plays in a page: its place less the computer's clock (s), so two pages can be laid side by side. */
interface Place {
  id: string;
  off: number;
}
const places = (page: Page, kind: 'video' | 'audio'): Promise<Place[]> =>
  page.evaluate(async (kind) => {
    const seen = new Map<string, number[]>();
    for (let i = 0; i < 7; i++) {
      for (const el of document.querySelectorAll<HTMLMediaElement>(kind)) {
        const id = el.dataset['mediaId'] ?? /:([^@]+)@/u.exec(el.dataset['key'] ?? '')?.[1];
        if (!id || el.paused || el.ended || el.readyState < 3 || el.currentTime < 3) continue;
        const list = seen.get(id) ?? [];
        list.push(el.currentTime - Date.now() / 1000);
        seen.set(id, list);
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    return [...seen].map(([id, off]) => {
      off.sort((a, b) => a - b);
      return { id, off: off[Math.floor(off.length / 2)] ?? 0 };
    });
  }, kind);

/** How far a video's sound is behind its picture (ms; below zero, before it), or null where the two do not both play. */
export async function soundBehind(picture: Page, sound: Page): Promise<number | null> {
  const [seen, heard] = await Promise.all([places(picture, 'video'), places(sound, 'audio')]);
  for (const v of seen) {
    const a = heard.find((x) => x.id === v.id);
    if (a) return Math.round((v.off - a.off) * 1000);
  }
  return null;
}

// ---- of the processes --------------------------------------------------------------------------------

export interface ProcessReading {
  name: string;
  pid: number;
  /** What macOS holds against the process (its footprint, MB); elsewhere what Electron says is its own. */
  mb: number;
  /** What of it is in the computer's memory now. */
  residentMb: number;
  files: number;
  /** Of one core, since it was last asked (%). */
  cpu: number;
}

const PAGES = [
  'index',
  'output',
  'audio',
  'stream-sound',
  'stream',
  'pip',
  'tools',
  'slide-editor',
  'lower-thirds',
] as const;

/** Every process of the app by what it is: the window's page, its number where there are several. */
export async function readProcesses(app: ElectronApplication): Promise<ProcessReading[]> {
  const own = await app.evaluate(
    ({ app: a, webContents }, { pages, cores }) => {
      const names = new Map<number, string>();
      const count = new Map<string, number>();
      const all = webContents.getAllWebContents().sort((x, y) => x.id - y.id);
      for (const wc of all) {
        const url = wc.getURL();
        const page = pages.find((p) => url.includes(`${p}.html`)) ?? 'other';
        const n = (count.get(page) ?? 0) + 1;
        count.set(page, n);
        const pid = wc.getOSProcessId();
        const name = n > 1 || page === 'output' ? `${page} ${String(n)}` : page;
        names.set(pid, names.has(pid) ? `${names.get(pid) ?? ''}+${name}` : name);
      }
      return a.getAppMetrics().map((m) => ({
        pid: m.pid,
        name:
          m.type === 'Browser'
            ? 'main'
            : m.type === 'GPU'
              ? 'gpu'
              : m.type === 'Utility'
                ? `utility ${m.name ?? m.serviceName ?? ''}`
                : (names.get(m.pid) ?? 'spare window'),
        residentMb: m.memory.workingSetSize / 1024,
        privateMb: (m.memory.privateBytes ?? 0) / 1024,
        // Electron's is of the whole computer: of one core here.
        cpu: m.cpu.percentCPUUsage * cores,
      }));
    },
    { pages: PAGES, cores: cpus().length },
  );
  const [mem, files] = await Promise.all([
    footprints(own.map((p) => p.pid)),
    openFiles(own.map((p) => p.pid)),
  ]);
  return own.map((p) => ({
    name: p.name,
    pid: p.pid,
    mb: mem.get(p.pid) ?? (p.privateMb || p.residentMb),
    residentMb: p.residentMb,
    files: files.get(p.pid) ?? 0,
    cpu: p.cpu,
  }));
}

async function footprints(pids: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (process.platform !== 'darwin') return out;
  const { stdout } = await run('top', [
    '-l',
    '1',
    '-stats',
    'pid,mem',
    ...pids.flatMap((p) => ['-pid', String(p)]),
  ]);
  for (const line of stdout.split('\n')) {
    const [, pid, mem] = /^(\d+)\s+([\d.]+[BKMG])/u.exec(line.trim()) ?? [];
    if (pid && mem) out.set(Number(pid), topMb(mem));
  }
  return out;
}

async function openFiles(pids: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (process.platform === 'win32') return out;
  // It ends with 1 when one of them has just gone: what it said of the others stands.
  const stdout = await run('lsof', ['-n', '-P', '-b', '-w', '-F', 'pf', '-p', pids.join()], {
    maxBuffer: 32 * MB,
  }).then(
    (r) => r.stdout,
    (e: unknown) => (e as { stdout?: string }).stdout ?? '',
  );
  let pid = 0;
  for (const line of stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    // A number is an open file; "txt", "cwd" and the like are not.
    else if (/^f\d/u.test(line)) out.set(pid, (out.get(pid) ?? 0) + 1);
  }
  return out;
}

/** Of one process, what its memory is for, the largest first (macOS `footprint`), MB. */
export async function madeOf(pid: number): Promise<Record<string, number>> {
  if (process.platform !== 'darwin') return {};
  const { stdout } = await run('footprint', ['-p', String(pid)], { maxBuffer: 32 * MB }).catch(() => ({
    stdout: '',
  }));
  const out: Record<string, number> = {};
  for (const line of stdout.split('\n')) {
    // "  123 MB      0 B     0 B    45    IOSurface"
    const [, n, unit, name] =
      /^\s*([\d.]+)\s+(B|KB|MB|GB)\s+[\d.]+\s+(?:B|KB|MB|GB)\s+[\d.]+\s+(?:B|KB|MB|GB)\s+\d+\s+(.+)$/u.exec(
        line,
      ) ?? [];
    if (!n || !unit || !name) continue;
    const mb = Number(n) * ({ B: 1 / MB, KB: 1 / 1024, MB: 1, GB: 1024 }[unit] ?? 1);
    if (mb >= 1) out[name.trim()] = Math.round(mb * 10) / 10;
  }
  return out;
}

/** Chromium's own account of each process's memory, by its allocators, the graphics chip's textures too. */
export async function allocators(
  app: ElectronApplication,
  dir: string,
  label: string,
  hour: number,
  pids: Record<string, number>,
): Promise<Record<string, AllocatorSummary>> {
  const file = join(dir, `memory-${label}.trace.json`);
  try {
    await app.evaluate(async ({ contentTracing }, path) => {
      await contentTracing.startRecording({
        included_categories: ['disabled-by-default-memory-infra'],
        excluded_categories: ['*'],
        memory_dump_config: { triggers: [{ mode: 'detailed', periodic_interval_ms: 1500 }] },
      });
      await new Promise((resolve) => setTimeout(resolve, 9000));
      await contentTracing.stopRecording(path);
    }, file);
    interface Dumps {
      process_totals?: object;
      allocators?: Record<string, { attrs?: { size?: { value?: string } } }>;
    }
    /** Each process's whole table, of what takes a quarter of a megabyte: to name what holds a thing (A31_SOAK_KEEP=1). */
    const whole: Record<string, Record<string, number>> = {};
    const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as {
      traceEvents: { ph?: string; pid?: number; args?: { dumps?: Dumps } }[];
    };
    const out = Object.fromEntries(
      Object.entries(pids).map(([name, pid]) => {
        // On a busy computer the last dump comes in pieces, or not to its end: each half from the last that has it.
        const own = traceEvents.flatMap((e) => (e.ph === 'v' && e.pid === pid ? (e.args?.dumps ?? []) : []));
        const dumps = {
          process_totals: own.findLast((d) => d.process_totals)?.process_totals,
          allocators: own.findLast((d) => d.allocators)?.allocators,
        };
        whole[name] = Object.fromEntries(
          Object.entries(dumps.allocators ?? {})
            .map(([what, d]) => [what, Number.parseInt(d.attrs?.size?.value ?? '0', 16) / MB] as const)
            .filter(([, mb]) => mb >= 0.25),
        );
        const one = JSON.stringify([{ ph: 'v', pid, args: { dumps } }]);
        return [name, summarizeTrace(one, pid, label, hour * 60)];
      }),
    );
    if (process.env['A31_SOAK_KEEP'] === '1')
      writeFileSync(join(dir, `allocators-${label}.json`), JSON.stringify(whole));
    return out;
  } finally {
    rmSync(file, { force: true });
  }
}

/**
 * A page's heap as a file. Its own process writes it: sent through the test's line instead, one of 100 MB took half a
 * minute. V8 then keeps a table of everything it numbered, up to 290 MB in the operator window after two of them: that
 * is the test's memory, and turning the profiler on and off again drops it.
 */
export async function pageHeap(app: ElectronApplication, page: Page, file: string): Promise<void> {
  const window = await app.browserWindow(page);
  try {
    await window.evaluate((w: BrowserWindow, path) => w.webContents.takeHeapSnapshot(path), file);
  } finally {
    await window.dispose();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.disable');
    await cdp.detach();
  }
}

/**
 * Playwright's own line to a page writes down every load, its first 10 MB too (up to 100 MB a page: each song and each
 * video). That memory is the test's, not Drashti's: it is told to stop, and drops what it had. False where this
 * Playwright has another shape: the verdict says then that the pages carry it.
 */
export async function forgetLoads(page: Page): Promise<boolean> {
  interface Line {
    send: (method: string) => Promise<unknown>;
  }
  interface Inside {
    delegate?: { _mainFrameSession?: { _client?: Line } };
  }
  const { _connection } = page as unknown as { _connection?: { toImpl?: (page: Page) => Inside } };
  const line = _connection?.toImpl?.(page).delegate?._mainFrameSession?._client;
  await line?.send('Network.disable');
  return line !== undefined;
}

/** Chromium's own ERROR lines as they come (`[pid:date:ERROR:file.cc:line] words`), without the pid and the date. */
export function chromiumErrors(app: ElectronApplication, tell: (pid: number, words: string) => void): void {
  const { stderr } = app.process();
  let rest = '';
  stderr?.on('data', (piece: Buffer) => {
    const all = (rest + piece.toString()).split('\n');
    rest = all.pop() ?? '';
    for (const line of all) {
      const [, pid, words] = /\[(\d+):[^\]]*ERROR:([^\]]+\].*)$/u.exec(line) ?? [];
      if (pid !== undefined && words !== undefined) tell(Number(pid), words.trim());
    }
  });
}

/** Which page's process this is, or what else. */
export const pageOf = (app: ElectronApplication, pid: number): Promise<string> =>
  app.evaluate(({ app: a, webContents }, pid) => {
    const page = webContents.getAllWebContents().find((w) => w.getOSProcessId() === pid);
    return (
      page?.getURL().split('/').at(-1) ??
      a.getAppMetrics().find((m) => m.pid === pid)?.type ??
      'a process that has gone'
    );
  }, pid);
