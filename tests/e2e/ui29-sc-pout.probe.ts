import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import type { PageGlobals } from './helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from './helpers';
import { drawPicture, goLive, makeSlides, plain, setMovement } from './placeholder-slides';
import { makeTestVideo } from './test-media';

/*
 * sc-pout (alpha.29): what the AUDIENCE output costs, per state, on a slow computer's stand-in (this Mac is Apple
 * Silicon: Chromium composites in software, --disable-gpu-compositing, Drashti draws as without a graphics chip,
 * DRASHTI_TEST_GPU_COMPOSITING=disabled_software, and the output's
 * renderer is held at 4x CPU throttling by CDP for the traced window). Five states: (a) a still slide, (b) a lower
 * third on air with its loop running, (c) a slide transition, (d) a background video playing, (e) nothing up: the
 * chosen wallpaper (two pictures going round) between its fades, and (f) b's lower third under Black-out. For each,
 * two windows: unthrottled and untraced, the
 * CPU of the output's renderer, the GPU process and the main process (Electron's own counters; DevTools' throttling
 * spins the throttled thread, so CPU is never read under it); then at 4x, a Chromium trace: the output renderer's main
 * thread split by kind (script, style and layout, paint, GC), its frame callbacks, its main-thread frames and the
 * frames its compositor drew. Then, for two seconds, who asks for frames (each requestAnimationFrame's caller).
 * Figures only: it asserts nothing about them. Placeholder words, generated pictures and a generated video only.
 * DRASHTI_POUT_OUT: the folder for the figures; DRASHTI_POUT_LABEL: the build; DRASHTI_POUT_LT: b's, f's and g's
 * lower-third motion (plate-breath when left out; particles-gl moves the most overlay nodes). Later states (sc-pout's
 * second round): (g) b's lower third under the Wallpaper, (h) a message with a stopped timer in it, (i) that timer
 * running. DRASHTI_POUT_CHIP=1: Chromium and Drashti draw with this computer's graphics chip instead (a Max lower
 * third's GPU volumes draw then; which version drew is written with the figures).
 */

const WINDOW_MS = 6000;
/** DRASHTI_POUT_STATES: only these states measured (their letters, a comma list); left out, all. */
const ONLY = (process.env['DRASHTI_POUT_STATES'] ?? '')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
/** DRASHTI_POUT_PROFILE: states whose traced window is also CPU-profiled (their letters): the top functions by self time. */
const PROFILED = (process.env['DRASHTI_POUT_PROFILE'] ?? '')
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean);
const wanted = (state: string) => ONLY.length === 0 || ONLY.some((x) => state.startsWith(x));
const SETTLE_MS = 2500;
const FADE_MS = 4000;
const THROTTLE = 4;
/** DRASHTI_POUT_LT: the lower third's motion in states b and f. */
const LT_MOTION = process.env['DRASHTI_POUT_LT'] ?? 'plate-breath';
/** DRASHTI_POUT_CHIP=1: drawn with the graphics chip (no stand-in for a computer without one). */
const CHIP = process.env['DRASHTI_POUT_CHIP'] === '1';

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

interface CpuRow {
  pid: number;
  type: string;
  urls: string;
  seconds: number | null;
}

const cpuNow = (app: ElectronApplication): Promise<CpuRow[]> =>
  app.evaluate(({ app: a, webContents }) => {
    const owners = new Map<number, string[]>();
    for (const w of webContents.getAllWebContents()) {
      const pid = w.getOSProcessId();
      const url = w
        .getURL()
        .replace(/^.*\//u, '')
        .replace(/[?#].*$/u, '');
      owners.set(pid, [...(owners.get(pid) ?? []), url]);
    }
    return a.getAppMetrics().map((m) => ({
      pid: m.pid,
      type: m.type,
      urls: (owners.get(m.pid) ?? [m.serviceName ?? m.name ?? '']).join('+'),
      seconds: m.cpu.cumulativeCPUUsage ?? null,
    }));
  });

/** The output window's renderer process id. */
const outputPid = (app: ElectronApplication): Promise<number> =>
  app.evaluate(({ webContents }) => {
    const w = webContents
      .getAllWebContents()
      .find(
        (c) =>
          c.getURL().includes('output.html') && !/[?&](identify|stagePreview|liveCopy)=/u.test(c.getURL()),
      );
    return w?.getOSProcessId() ?? -1;
  });

/** Percent of one core each kind of process used over the window. */
function cpuOver(before: CpuRow[], after: CpuRow[], wallMs: number, outPid: number) {
  const pct = (pred: (r: CpuRow) => boolean) => {
    let s = 0;
    for (const a of after) {
      if (!pred(a)) continue;
      const b = before.find((x) => x.pid === a.pid);
      if (a.seconds !== null && b?.seconds != null) s += a.seconds - b.seconds;
    }
    return Math.round((s / (wallMs / 1000)) * 1000) / 10;
  };
  return {
    output: pct((r) => r.pid === outPid),
    gpu: pct((r) => r.type === 'GPU'),
    browser: pct((r) => r.type === 'Browser'),
    all: pct(() => true),
  };
}

const CATEGORIES = [
  'toplevel',
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
  'v8',
  'blink',
  'cc',
];

async function startTrace(app: ElectronApplication): Promise<void> {
  await app.evaluate(async ({ contentTracing }, categories) => {
    await contentTracing.startRecording({ included_categories: categories, excluded_categories: ['*'] });
  }, CATEGORIES);
}

async function stopTrace(app: ElectronApplication, file: string): Promise<void> {
  await app.evaluate(async ({ contentTracing }, file) => {
    await contentTracing.stopRecording(file);
  }, file);
}

interface TraceEvent {
  name: string;
  cat: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  args?: Record<string, unknown> & { name?: string };
}

const SCRIPT = new Set([
  'FunctionCall',
  'EvaluateScript',
  'V8.Execute',
  'TimerFire',
  'FireAnimationFrame',
  'EventDispatch',
  'RunMicrotasks',
  'v8.callFunction',
  'v8.run',
  'V8.RunMicrotasks',
  'FireIdleCallback',
  'XHRReadyStateChange',
  'v8.compile',
  'v8.compileModule',
  'V8.CompileCode',
]);
const LAYOUT = new Set([
  'Layout',
  'UpdateLayoutTree',
  'RecalculateStyles',
  'UpdateLayoutTree::UpdateStyleAndLayoutTree',
]);
const PAINT = new Set([
  'Paint',
  'PrePaint',
  'Layerize',
  'UpdateLayer',
  'UpdateLayerTree',
  'PaintImage',
  'Commit',
  'CompositeLayers',
  'Decode Image',
  'ImageDecodeTask',
]);
const isGc = (name: string) =>
  name === 'MinorGC' ||
  name === 'MajorGC' ||
  name.startsWith('V8.GC') ||
  name.startsWith('BlinkGC') ||
  name === 'V8.ScavengeTask' ||
  name === 'CppGC.AtomicPause';

const pctl = (xs: number[], p: number) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/** The output renderer's main thread over the window, split by kind (self times), and its frames. */
function readTrace(file: string, pid: number, wallMs: number) {
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents?: TraceEvent[] } | TraceEvent[];
  const events = Array.isArray(raw) ? raw : (raw.traceEvents ?? []);
  const threads = new Map<number, string>();
  for (const e of events)
    if (e.ph === 'M' && e.name === 'thread_name' && e.pid === pid) threads.set(e.tid, e.args?.name ?? '');
  const mainTid = [...threads.entries()].find(([, n]) => n === 'CrRendererMain')?.[0] ?? -1;
  const compositorTid = [...threads.entries()].find(([, n]) => n === 'Compositor')?.[0] ?? -1;
  const mine = events.filter((e) => e.pid === pid);
  // Self time per event on the main thread: complete events nest by time.
  const main = mine
    .filter((e) => e.tid === mainTid && e.ph === 'X' && typeof e.dur === 'number')
    .sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0));
  const self = new Map<string, number>();
  const stack: { end: number; name: string; child: number; dur: number }[] = [];
  const close = (upTo: number) => {
    while (stack.length > 0 && (stack.at(-1)?.end ?? 0) <= upTo) {
      const done = stack.pop();
      if (!done) break;
      self.set(done.name, (self.get(done.name) ?? 0) + Math.max(0, done.dur - done.child));
    }
  };
  let busy = 0;
  for (const e of main) {
    close(e.ts);
    const dur = e.dur ?? 0;
    const parent = stack.at(-1);
    if (parent) parent.child += dur;
    else busy += dur;
    stack.push({ end: e.ts + dur, name: e.name, child: 0, dur });
  }
  close(Number.POSITIVE_INFINITY);
  let script = 0;
  let layout = 0;
  let paint = 0;
  let gc = 0;
  for (const [name, us] of self) {
    if (SCRIPT.has(name)) script += us;
    else if (LAYOUT.has(name)) layout += us;
    else if (PAINT.has(name)) paint += us;
    else if (isGc(name)) gc += us;
  }
  let gcCount = 0;
  let gcAllUs = 0;
  for (const e of mine)
    if (
      e.ph === 'X' &&
      (e.name === 'MinorGC' ||
        e.name === 'MajorGC' ||
        e.name === 'V8.GC_SCAVENGER' ||
        e.name === 'V8.GC_MARK_COMPACTOR')
    ) {
      gcCount++;
      gcAllUs += e.dur ?? 0;
    }
  const count = (name: string, tid?: number) =>
    mine.filter((e) => e.name === name && (tid === undefined || e.tid === tid)).length;
  const drawTimes = mine
    .filter((e) => e.name === 'DrawFrame' || (e.name === 'Graphics.Pipeline.DrawAndSwap' && e.ph === 'b'))
    .map((e) => e.ts / 1000)
    .sort((a, b) => a - b);
  const gaps = drawTimes.slice(1).map((t, i) => t - (drawTimes[i] ?? t));
  let raster = 0;
  for (const e of mine) if (e.ph === 'X' && e.name === 'RasterTask') raster += e.dur ?? 0;
  const perSec = (n: number) => r1(n / (wallMs / 1000));
  const ms = (us: number) => r1(us / 1000 / (wallMs / 1000));
  // The names that took most of the main thread, for the report's reading.
  const top = [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([n, us]) => `${n} ${String(ms(us))}`);
  return {
    mainBusyMsPerSec: ms(busy),
    scriptMsPerSec: ms(script),
    layoutMsPerSec: ms(layout),
    paintMsPerSec: ms(paint),
    gcMsPerSec: ms(gc),
    gcEvents: gcCount,
    gcMsAll: r1(gcAllUs / 1000),
    rasterMsPerSec: ms(raster),
    rafPerSec: perSec(count('FireAnimationFrame', mainTid)),
    mainFramesPerSec: perSec(count('BeginMainThreadFrame') + count('BeginMainFrame', mainTid)),
    beginFramesPerSec: perSec(count('BeginFrame', compositorTid)),
    drawnPerSec: perSec(drawTimes.length),
    frameGapP50: r1(pctl(gaps, 0.5)),
    frameGapP95: r1(pctl(gaps, 0.95)),
    frameGapMax: r1(pctl(gaps, 1)),
    top,
  };
}

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number };
}

/** A CPU profile's functions by self time (ms), the top ones, each with where it is in the bundle. */
function topFunctions(profile: { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] }) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  const samples = profile.samples ?? [];
  const deltas = profile.timeDeltas ?? [];
  for (let i = 0; i < samples.length; i++) {
    const node = byId.get(samples[i] ?? -1);
    if (!node) continue;
    const f = node.callFrame;
    const where = f.url.replace(/^.*\//u, '');
    const key = `${f.functionName || '(anonymous)'} ${where}:${String(f.lineNumber + 1)}:${String(f.columnNumber + 1)}`;
    self.set(key, (self.get(key) ?? 0) + (deltas[i + 1] ?? deltas[i] ?? 0) / 1000);
  }
  return [...self.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 25)
    .map(([k, ms]) => `${r1(ms)} ms ${k}`);
}

/** Who asks the output for frames over `ms`: each requestAnimationFrame's caller and its callback's start. */
async function frameAskers(page: Page, ms: number): Promise<[string, number][]> {
  type Asked = typeof globalThis & {
    poutAsked?: { real: typeof requestAnimationFrame; seen: Map<string, number> };
  };
  await page.evaluate(() => {
    const g = globalThis as Asked;
    const real = g.requestAnimationFrame.bind(g);
    const seen = new Map<string, number>();
    g.poutAsked = { real, seen };
    g.requestAnimationFrame = (cb: FrameRequestCallback) => {
      const line =
        (new Error().stack ?? '')
          .split('\n')[2]
          ?.trim()
          .replace(/^.*\/assets\//u, '') ?? '?';
      const key = `${line} :: ${String(cb).slice(0, 80)}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
      return real(cb);
    };
  });
  await letTimePass(page, ms, 'every frame request is counted over this window');
  return page.evaluate(() => {
    const g = globalThis as Asked;
    const asked = g.poutAsked;
    if (!asked) return [];
    g.requestAnimationFrame = asked.real;
    delete g.poutAsked;
    return [...asked.seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  });
}

interface StateFigures {
  state: string;
  /** The video state's players: their decoders as Chromium's media log names them. */
  decoders?: Record<string, unknown>[];
  /** Engine revisions the output painted over the window (each one a React render of the scene). */
  revs: number;
  /** Unthrottled, untraced. */
  cpu: ReturnType<typeof cpuOver>;
  /** At 4x and traced (the throttled renderer's figure is mostly DevTools' own spinning: for reference only). */
  cpuThrottledTraced: ReturnType<typeof cpuOver>;
  /** At 4x. */
  trace: ReturnType<typeof readTrace>;
  askers: [string, number][];
  wallMs: number;
  /** The traced window's top functions by self time (DRASHTI_POUT_PROFILE). */
  profile?: string[];
}

test('sc-pout: the audience output, per state, at 4x CPU throttling without a graphics chip (figures only)', async () => {
  test.setTimeout(300_000);
  const label = process.env['DRASHTI_POUT_LABEL'] ?? 'now';
  const out = process.env['DRASHTI_POUT_OUT'] ?? mkdtempSync(join(tmpdir(), 'drashti-pout-'));
  mkdirSync(out, { recursive: true });
  const media = mkdtempSync(join(tmpdir(), 'drashti-pout-media-'));
  // Chromium itself composites and rasters in software (--disable-gpu-compositing), and Drashti takes its own paths
  // for a computer without a chip (the test switch only says how Chromium draws; it changes nothing in Chromium).
  const { app } = CHIP
    ? await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' })
    : await launchApp(
        { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software' },
        undefined,
        {},
        ['--disable-gpu-compositing'],
      );
  /** What was seen beside the figures (which version of a Max lower third drew). */
  const notes: Record<string, string | null> = {};
  const figures: StateFigures[] = [];
  let cdp: CDPSession | null = null;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setMovement(app, 'bold');
    const presentation = await makeSlides(
      win,
      'Placeholder pout',
      [
        { words: 'Placeholder words for the first slide', background: '#203040' },
        { words: 'Placeholder words for the second slide', background: '#402818' },
      ],
      { kind: 'dissolve', durationMs: FADE_MS },
    );
    const video = await makeTestVideo(win, join(media, 'Placeholder video.mp4'), {
      seconds: 30,
      width: 1920,
      height: 1080,
      fps: 30,
      h264: true,
    });
    const [videoId = '', wallA = '', wallB = ''] = await importAndGetIds(win, [
      video,
      await drawPicture(win, join(media, 'Placeholder wall a.png'), plain('60,90,140'), {
        width: 1920,
        height: 1080,
      }),
      await drawPicture(win, join(media, 'Placeholder wall b.png'), plain('140,90,60'), {
        width: 1920,
        height: 1080,
      }),
    ]);
    expect(videoId).not.toBe('');
    // The wallpaper shown with nothing up: two pictures, a minute each (none of its fades in the window).
    await win.evaluate(
      async ({ wallA, wallB }) => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.wallpapers.add([wallA], null);
        if (!made.ok) throw new Error(made.message);
        const id = made.ids[0] ?? '';
        const more = await d.wallpapers.add([wallB], id);
        if (!more.ok) throw new Error(more.message);
        const timed = await d.wallpapers.setTiming(id, { secondsEach: 60, fadeMs: 2000 });
        if (!timed.ok) throw new Error(timed.message);
        const chose = await d.wallpapers.choose(id);
        if (!chose.ok) throw new Error(chose.message);
      },
      { wallA, wallB },
    );
    await setUpScreen(win);
    const screen = await outputPage(app);
    await outputReady(screen);
    await expect(screen.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
    // How Chromium really draws (its own status, not the test switch's): software compositing expected.
    const gpu = await app.evaluate(({ app: a }) => a.getGPUFeatureStatus());
    console.log(`POUT ${label} gpu ${JSON.stringify(gpu)}`);
    const pid = await outputPid(app);
    expect(pid).toBeGreaterThan(0);
    cdp = await screen.context().newCDPSession(screen);
    // The decoders the output's players use (hardware or not), as Chromium's media log says them.
    const decoders = new Map<string, Record<string, unknown>>();
    cdp.on('Media.playerPropertiesChanged', (e) => {
      const p = decoders.get(e.playerId) ?? {};
      for (const { name, value } of e.properties)
        if (/Decoder|Hardware|Platform|kVideoTracks|kFramerate/u.test(name)) p[name] = value;
      decoders.set(e.playerId, p);
    });
    await cdp.send('Media.enable');

    const throttle = (rate: number) => cdp?.send('Emulation.setCPUThrottlingRate', { rate });
    const painted = () =>
      screen.evaluate(() => (globalThis as { drashtiPaintLog?: unknown[] }).drashtiPaintLog?.length ?? 0);
    /**
     * Two windows per state. First unthrottled and untraced, for CPU: DevTools' throttling makes the throttled thread
     * spin (rate-1)/rate of the time whatever it does, and tracing costs CPU in every process. Then at 4x and traced,
     * for what each frame costs on a slow computer. `during(round)` starts what is measured in each (round 0, 1).
     */
    const measure = async (state: string, during?: (round: number) => Promise<void>, wallMs = WINDOW_MS) => {
      if (!wanted(state)) {
        if (during) await during(0);
        return;
      }
      const revs0 = await painted();
      const cpu0 = await cpuNow(app);
      const t0 = Date.now();
      if (during) await during(0);
      await letTimePass(win, Math.max(0, wallMs - (Date.now() - t0)), `the ${state} CPU window is measured`);
      const cpu1 = await cpuNow(app);
      const wall = Date.now() - t0;
      const revs = (await painted()) - revs0;
      if (during) await letTimePass(win, SETTLE_MS, 'what the first window started ends before the second');
      const file = join(out, `${label}-${state}.trace.json`);
      await throttle(THROTTLE);
      await startTrace(app);
      const profiled = PROFILED.some((x) => state.startsWith(x)) && cdp !== null;
      if (profiled) {
        await cdp?.send('Profiler.enable');
        await cdp?.send('Profiler.setSamplingInterval', { interval: 200 });
        await cdp?.send('Profiler.start');
      }
      const cpu2 = await cpuNow(app);
      const t2 = Date.now();
      if (during) await during(1);
      await letTimePass(
        win,
        Math.max(0, wallMs - (Date.now() - t2)),
        `the ${state} trace window is measured`,
      );
      const cpu3 = await cpuNow(app);
      const wall2 = Date.now() - t2;
      const profile = profiled
        ? topFunctions((await cdp?.send('Profiler.stop'))?.profile ?? { nodes: [] })
        : undefined;
      await stopTrace(app, file);
      await throttle(1);
      const trace = readTrace(file, pid, wall2);
      rmSync(file, { force: true });
      const askers = await frameAskers(screen, 2000);
      const row: StateFigures = {
        state,
        ...(state.startsWith('d') ? { decoders: [...decoders.values()] } : {}),
        revs,
        cpu: cpuOver(cpu0, cpu1, wall, pid),
        cpuThrottledTraced: cpuOver(cpu2, cpu3, wall2, pid),
        trace,
        askers,
        wallMs: wall,
        ...(profile ? { profile } : {}),
      };
      figures.push(row);
      console.log(`POUT ${label} ${JSON.stringify(row)}`);
    };

    // (a) A still slide.
    expect((await goLive(win, presentation, 0)).ok).toBe(true);
    await expect(screen.locator('[data-layer="slide"]').first()).toContainText('first slide');
    await letTimePass(win, SETTLE_MS, 'the slide settles (its entrance and the late frame reports) first');
    await measure('a-idle-slide');

    if (wanted('b') || wanted('f') || wanted('g')) {
      // (b) A lower third on air with its loop running (plate-breath: a 12 s on-air loop), over the still slide.
      const lowerThird = {
        ...lowerThirdInputSchema.parse({
          lines: ['Placeholder name', 'Placeholder role'],
          look: DEFAULT_LOWER_THIRD_LOOK,
          where: 'hall',
          animation: LT_MOTION,
        }),
        id: 'pout-lt',
      };
      expect((await dispatch(win, { type: 'showLowerThird', lowerThird })).ok).toBe(true);
      await expect(screen.getByTestId('lower-third-layer')).toHaveCount(1);
      await letTimePass(win, SETTLE_MS, 'the lower third comes in and lands before its loop is measured');
      notes['volume'] = await screen
        .locator('[data-lt29-max-volume]')
        .first()
        .getAttribute('data-lt29-max-volume', { timeout: 1000 })
        .catch(() => null);
      console.log(`POUT ${label} lower third ${LT_MOTION}: Max volume ${String(notes['volume'])}`);
      await measure('b-lower-third-loop');
      if (wanted('f')) {
        // (f) The same lower third, still on air, under Black-out: nobody sees it.
        expect((await dispatch(win, { type: 'setBlackout', on: true })).ok).toBe(true);
        await expect(screen.getByTestId('blackout')).toHaveCount(1);
        await letTimePass(win, SETTLE_MS, 'Black-out is up before it is measured');
        await measure('f-lower-third-under-blackout');
        expect((await dispatch(win, { type: 'setBlackout', on: false })).ok).toBe(true);
        await expect(screen.getByTestId('blackout')).toHaveCount(0);
      }
      if (wanted('g')) {
        // (g) The same lower third, still on air, under the Wallpaper: nobody sees it either.
        expect((await dispatch(win, { type: 'setWallpaper', on: true })).ok).toBe(true);
        await expect(screen.getByTestId('wallpaper')).toHaveCount(1);
        await letTimePass(win, SETTLE_MS, 'the Wallpaper is up before it is measured');
        await measure('g-lower-third-under-wallpaper');
        expect((await dispatch(win, { type: 'setWallpaper', on: false })).ok).toBe(true);
        await expect(screen.getByTestId('wallpaper')).toHaveCount(0);
      }
      expect((await dispatch(win, { type: 'hideLowerThird' })).ok).toBe(true);
      await expect(screen.getByTestId('lower-third-layer')).toHaveCount(0, { timeout: 10_000 });
      await letTimePass(win, SETTLE_MS, 'the lower third has gone');
    }

    // (c) A slide transition: the 4 s dissolve to the second slide, measured over its length.
    await measure(
      'c-transition',
      async (round) => {
        // To the second slide, then back to the first: a 4 s dissolve in each window.
        expect((await goLive(win, presentation, round === 0 ? 1 : 0)).ok).toBe(true);
      },
      FADE_MS,
    );
    await letTimePass(win, SETTLE_MS, 'the transition ends');

    if (wanted('h') || wanted('i')) {
      // (h) A message with a countdown in it, stopped: what it shows never changes by itself. (i) The same, running.
      const timerId = await win.evaluate(async () => {
        const made = await (globalThis as PageGlobals).drashti.timers.create({
          name: 'Placeholder pout timer',
          kind: 'countdown',
          durationMs: 300_000,
          targetTime: null,
          allowsOverrun: false,
        });
        if (!made.ok) throw new Error(made.message);
        return made.id;
      });
      const message = {
        id: 'pout-timer-message',
        text: 'Placeholder starts in [timer]',
        parts: [
          { kind: 'text', text: 'Placeholder starts in ' },
          { kind: 'timer', timerId },
        ],
      };
      expect((await dispatch(win, { type: 'showMessage', message })).ok).toBe(true);
      await expect(screen.locator(`[data-timer="${timerId}"]`).first()).toHaveText('5:00');
      await letTimePass(win, SETTLE_MS, 'the message comes in before it is measured');
      await measure('h-message-stopped-timer');
      if (wanted('i')) {
        expect((await dispatch(win, { type: 'startTimer', timerId })).ok).toBe(true);
        await expect(screen.locator(`[data-timer="${timerId}"]`).first()).not.toHaveText('5:00', {
          timeout: 5000,
        });
        await measure('i-message-running-timer');
      }
      expect((await dispatch(win, { type: 'hideMessage', messageId: message.id })).ok).toBe(true);
      await letTimePass(win, SETTLE_MS, 'the message has gone');
    }

    if (wanted('d')) {
      // (d) A 1080p H.264 background video playing, under the slide.
      expect(
        (
          await dispatch(win, {
            type: 'setBackground',
            background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
          })
        ).ok,
      ).toBe(true);
      await expect
        .poll(
          () =>
            screen.evaluate(() => {
              const v = document.querySelector<HTMLVideoElement>('[data-layer="background"] video');
              return !!v && v.readyState >= 2 && !v.paused && v.currentTime > 0.2;
            }),
          { timeout: 30_000 },
        )
        .toBe(true);
      await letTimePass(win, SETTLE_MS, 'the video plays a moment before it is measured');
      await measure('d-video');
    }

    // (e) Nothing up: the chosen wallpaper, between its fades.
    expect((await dispatch(win, { type: 'clearAll' })).ok).toBe(true);
    await expect(screen.getByTestId('scene').first()).toHaveAttribute('data-nothing-up', 'wallpaper', {
      timeout: 15_000,
    });
    await expect(screen.locator('[data-layer="background"] video')).toHaveCount(0, { timeout: 15_000 });
    await letTimePass(win, SETTLE_MS, 'what was up has gone and the wallpaper is drawn');
    await measure('e-wallpaper');
    writeFileSync(
      join(out, `${label}.json`),
      JSON.stringify({ label, throttle: THROTTLE, gpu, chip: CHIP, notes, figures }, null, 1),
    );
  } finally {
    await cdp?.detach().catch(() => undefined);
    await app.close();
    rmSync(media, { recursive: true, force: true });
  }
});
