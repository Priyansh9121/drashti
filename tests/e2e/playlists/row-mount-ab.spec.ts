import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  closePlaylistIfOpen,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
} from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The first mount of a long kirtan's rows, today's slide row against alpha.25's, in ONE window on ONE runner
 * (alpha.27; lead-decisions 2 Dec 20:22/20:23, reports/n-mount.md). responsive-ui gave each row a shell that keeps its
 * handlers and a memoised body (playlists/rows/SlideRow.tsx); on Windows its first mount of the ~240-row kirtan measured
 * 66–75 ms of long task on the old code and 83–158 ms on the new, each side on other jobs, so other runners. Here a
 * test switch (DRASHTI_TEST_ROW_PATH, never in an installed Drashti; playlists/rows/row-path-test.ts) has the window draw
 * rows as today ('kept') or as alpha.25 did ('plain', one component per row), and the long kirtan is opened from the
 * library again and again, the two rows alternating, so the runner's speed falls on both alike. responsive-ui's
 * keepSame takes no part in a first mount (library/undo/first-mount-keep-same.test.ts): the row is all that differs.
 *
 * Two phases (alpha.27 R01, reports/n-a27-firstmount.md §1), each one warm-up pair and then PAIRS pairs:
 * - fresh window (the measure the verdict reads): the window is loaded again before each mount, drawing even its
 *   first rows in the path asked, so each is the long kirtan's first mount in a new page, as in the evidence;
 * - same window: the long kirtan opened again and again in one page, its code warm.
 *
 * Measured, never judged: each mount's longest long task (the evidence's own measure), its long animation frame
 * (render, style and layout), Chromium's script, layout and style time (CDP), and React's commits and the components
 * mounted, by name. Each phase's summary also gives the reading by the rule fixed before any run (`verdict`); the
 * spec never fails on it. Checks of the instrument only: every mount shows all of the kirtan's rows, the switch took
 * (today's row mounts a shell and a body per row, alpha.25's one component), and a page loaded again drew its first
 * rows in the path asked; else the comparison is void.
 *
 * Only when asked, so it never slows the suite:
 *   DRASHTI_ROW_MOUNT_AB=1 node_modules/.bin/playwright test tests/e2e/playlists/row-mount-ab.spec.ts
 * or a CI quick check naming tests/e2e/playlists/row-mount-ab.spec.ts.
 */

const asked =
  process.env['DRASHTI_ROW_MOUNT_AB'] === '1' ||
  (process.env['SPECS'] ?? '').includes('row-mount-ab.spec.ts');
test.skip(!asked, 'Only when asked: DRASHTI_ROW_MOUNT_AB=1, or named in a CI quick check');

/** The long kirtan of responsiveness.spec.ts, word for word: 60 verses of three slides, a chorus after each. */
const LONG_VERSES = 60;
/**
 * Named after the short one: a window loaded again shows the list's first presentation by itself
 * (library-store.ts loadLibrary), which must be the short one, so that the long kirtan's first mount is the click.
 */
const LONG_NAME = '1 Placeholder Long Kirtan';
const LONG_ROWS = 1 + LONG_VERSES * 4;
/** The one shown between mounts: a short kirtan. */
const SHORT_VERSES = 4;
const SHORT_NAME = '0 Placeholder Short Kirtan';
const SHORT_ROWS = 1 + SHORT_VERSES * 4;
/**
 * Shown just before the short kirtan once the path is switched in one window, so that its rows are drawn again in the
 * new path before the timed click (one verse; imported after the fresh phase, named after the other two).
 */
const SPACER_VERSES = 1;
const SPACER_NAME = '2 Placeholder Spacer';
const SPACER_ROWS = 1 + SPACER_VERSES * 4;
/** Measured pairs in each phase (each pair both rows, its order turned each time), after one warm-up pair. */
const PAIRS = 16;
/** Where the switch finds the path for a page loaded again (playlists/rows/row-path-test.ts FIRST_PATH_KEY). */
const FIRST_PATH_KEY = 'drashtiTestRowPathFirst';
/**
 * The rule fixed before any run (reports/n-a27-firstmount.md §1): a cost under one frame at 60 Hz is none worth a
 * change, and a job noisier than the noise the rule was simulated for reads OPEN.
 */
const BAR_MS = 16;
const NOISE_MS = 40;
const SIZE = { width: 1280, height: 800 } as const;

type Path = 'kept' | 'plain';
type Setting = 'fresh window' | 'same window';
const OTHER: Record<Path, Path> = { kept: 'plain', plain: 'kept' };
/**
 * The components each row mounts, by their functions' names (SlideRow.tsx): what tells the switch took. The build
 * may add a number to a name its own module also binds (Rollup gave `function SlideRow2` and `function SlideRowBody2`
 * beside `let SlideRow` and `const SlideRowBody`), so a name counts with or without one.
 */
const ROW_PARTS = ['SlideRow', 'SlideRowBody', 'SlideRowPlain'] as const;
type RowPart = (typeof ROW_PARTS)[number];
const partOf = (name: string): string => name.replace(/\d+$/u, '');
const partsFor = (path: Path, rows: number): Record<RowPart, number> =>
  path === 'kept'
    ? { SlideRow: rows, SlideRowBody: rows, SlideRowPlain: 0 }
    : { SlideRow: 0, SlideRowBody: 0, SlideRowPlain: rows };

function song(title: string, verses: number): string {
  const lines = ['[Chorus]', `${title} chorus`, 'Placeholder chorus line two', ''];
  for (let v = 1; v <= verses; v++) {
    lines.push(`[Verse ${String(v)}]`);
    for (let s = 1; s <= 3; s++)
      lines.push(`${title}, verse ${String(v)}, slide ${String(s)}`, 'Placeholder line two', '');
    lines.push('[Chorus]', '');
  }
  return lines.join('\n');
}

/*
 * What the operator window keeps of its own work, put in before its page's scripts run (React finds the hook as it
 * starts). Plain JavaScript in the page: counts only, nothing changed in how the page behaves.
 */
function instrument(): void {
  if (!location.pathname.endsWith('/index.html')) return;
  interface Fiber {
    tag: number;
    type: unknown;
    alternate: Fiber | null;
    child: Fiber | null;
    sibling: Fiber | null;
  }
  const m = {
    commits: 0,
    mounted: 0,
    mountedByName: new Map<string, number>(),
    long: [] as { start: number; duration: number }[],
    loaf: [] as {
      start: number;
      duration: number;
      blocking: number;
      render: number;
      styleLayout: number;
      script: number;
    }[],
  };
  Object.defineProperty(window, '__rm', { value: m, configurable: true });
  const nameOf = (type: unknown): string => {
    if (typeof type === 'function') {
      const f = type as { displayName?: string; name?: string };
      return f.displayName ?? f.name ?? '(anonymous)';
    }
    if (type && typeof type === 'object') {
      const o = type as { displayName?: string; type?: unknown; render?: unknown };
      if (o.displayName) return o.displayName;
      if (o.type) return nameOf(o.type);
      if (o.render) return nameOf(o.render);
    }
    return '(other)';
  };
  // Function, class, forwardRef and simple memo components: the fibers that run a component's own code.
  const components = new Set([0, 1, 11, 15]);
  const hook = {
    supportsFiber: true,
    isDisabled: false,
    renderers: new Map<number, unknown>(),
    inject(renderer: unknown) {
      const id = hook.renderers.size + 1;
      hook.renderers.set(id, renderer);
      return id;
    },
    onCommitFiberRoot(_id: number, root: { current: Fiber }) {
      m.commits += 1;
      const stack: Fiber[] = [root.current];
      for (let f = stack.pop(); f; f = stack.pop()) {
        const was = f.alternate;
        if (components.has(f.tag) && !was) {
          m.mounted += 1;
          const name = nameOf(f.type);
          m.mountedByName.set(name, (m.mountedByName.get(name) ?? 0) + 1);
        }
        // A subtree React did not visit keeps its children: nothing under it was mounted.
        if (was?.child === f.child) continue;
        for (let c = f.child; c; c = c.sibling) stack.push(c);
      }
    },
    onPostCommitFiberRoot() {
      // Counted at the commit.
    },
    onCommitFiberUnmount() {
      // Not counted.
    },
    checkDCE() {
      // Not checked.
    },
    setStrictMode() {
      // Not followed.
    },
  };
  Object.defineProperty(window, '__REACT_DEVTOOLS_GLOBAL_HOOK__', { value: hook, configurable: true });
  const observe = (type: string, take: (e: PerformanceEntry) => void) => {
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) take(e);
      }).observe({ type, buffered: true });
    } catch {
      // Not in this Chromium.
    }
  };
  observe('longtask', (e) => m.long.push({ start: e.startTime, duration: e.duration }));
  observe('long-animation-frame', (e) => {
    const f = e as PerformanceEntry & {
      blockingDuration: number;
      renderStart: number;
      styleAndLayoutStart: number;
      scripts: { duration: number }[];
    };
    const end = f.startTime + f.duration;
    m.loaf.push({
      start: f.startTime,
      duration: f.duration,
      blocking: f.blockingDuration,
      render: f.renderStart > 0 ? end - f.renderStart : 0,
      styleLayout: f.styleAndLayoutStart > 0 ? end - f.styleAndLayoutStart : 0,
      script: f.scripts.reduce((s, x) => s + x.duration, 0),
    });
  });
}

interface PageCounts {
  commits: number;
  mounted: number;
  mountedByName: [string, number][];
  long: { start: number; duration: number }[];
  loaf: {
    start: number;
    duration: number;
    blocking: number;
    render: number;
    styleLayout: number;
    script: number;
  }[];
}

async function resetCounts(win: Page): Promise<void> {
  await win.evaluate(() => {
    const m = (window as unknown as { __rm?: Record<string, unknown> }).__rm;
    if (!m) return;
    m['commits'] = 0;
    m['mounted'] = 0;
    (m['mountedByName'] as Map<string, number>).clear();
    for (const k of ['long', 'loaf']) (m[k] as unknown[]).length = 0;
  });
}

async function readCounts(win: Page): Promise<PageCounts> {
  const c = await win.evaluate(() => {
    const m = (window as unknown as { __rm?: Record<string, unknown> }).__rm;
    if (!m) return null;
    return {
      commits: m['commits'] as number,
      mounted: m['mounted'] as number,
      mountedByName: [...(m['mountedByName'] as Map<string, number>).entries()],
      long: m['long'] as PageCounts['long'],
      loaf: m['loaf'] as PageCounts['loaf'],
    } satisfies PageCounts;
  });
  if (!c) throw new Error('The operator window has no counts: the init script did not run');
  return c;
}

/** The row components mounted since the counts were last zeroed, by part (a build's number dropped from a name). */
function rowPartsOf(c: PageCounts): Record<RowPart, number> {
  const byPart = new Map<string, number>();
  for (const [name, n] of c.mountedByName) byPart.set(partOf(name), (byPart.get(partOf(name)) ?? 0) + n);
  return Object.fromEntries(ROW_PARTS.map((part) => [part, byPart.get(part) ?? 0])) as Record<
    RowPart,
    number
  >;
}

/** Wait until the window has had three idle moments, each with a frame after it: the step's own work is done. */
async function settle(win: Page): Promise<void> {
  await win.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const idle = (n: number) => {
          if (n === 0) {
            resolve();
            return;
          }
          requestIdleCallback(
            () => {
              requestAnimationFrame(() => {
                idle(n - 1);
              });
            },
            { timeout: 3000 },
          );
        };
        idle(3);
      }),
  );
}

const METRICS = [
  'ScriptDuration',
  'LayoutDuration',
  'RecalcStyleDuration',
  'LayoutCount',
  'RecalcStyleCount',
  'TaskDuration',
] as const;
type Metrics = Partial<Record<(typeof METRICS)[number], number>>;

async function metrics(cdp: CDPSession | null): Promise<Metrics> {
  if (!cdp) return {};
  try {
    const r = await cdp.send('Performance.getMetrics');
    const out: Metrics = {};
    for (const x of r.metrics)
      if ((METRICS as readonly string[]).includes(x.name)) out[x.name as keyof Metrics] = x.value;
    return out;
  } catch {
    return {};
  }
}

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
}

/** The sampled profile's functions by their own time, the top few. */
function profileTop(profile: { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] }): string {
  const self = new Map<number, number>();
  const samples = profile.samples ?? [];
  const deltas = profile.timeDeltas ?? [];
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i] ?? 0;
    self.set(id, (self.get(id) ?? 0) + (deltas[i + 1] ?? deltas[i] ?? 0));
  }
  const byFn = new Map<string, number>();
  for (const n of profile.nodes) {
    const us = self.get(n.id) ?? 0;
    if (us === 0) continue;
    const f = n.callFrame;
    const key = `${f.functionName || '(anonymous)'} ${basename(f.url) || '-'}:${String(f.lineNumber + 1)}`;
    byFn.set(key, (byFn.get(key) ?? 0) + us);
  }
  return [...byFn.entries()]
    .filter(([k]) => !k.startsWith('(idle)') && !k.startsWith('(program)') && !k.startsWith('(garbage'))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([k, us]) => `${k} ${r1(us / 1000)}ms`)
    .join('; ');
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const median = (xs: readonly number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return r1(s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2);
};

/** The exact two-sided sign test: how likely so lopsided a split of n untied pairs is by chance. */
function signP(up: number, down: number): number {
  const n = up + down;
  if (n === 0) return 1;
  let choose = 1;
  let tail = 0;
  for (let k = 0; k <= Math.min(up, down); k++) {
    tail += choose;
    choose = (choose * (n - k)) / (k + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}

/** The binomial's lower tail P(X < k) for n fair coins. */
function below(n: number, k: number): number {
  let choose = 1;
  let tail = 0;
  for (let i = 0; i < k; i++) {
    tail += choose;
    choose = (choose * (n - i)) / (i + 1);
  }
  return tail / 2 ** n;
}

/**
 * The rank k of the distribution-free bounds [d(k), d(n+1−k)] for the median of n pair differences: the largest
 * with at least 95% cover (16 pairs: k = 4, 97.9%); 0 when n is too small for any.
 */
function boundRank(n: number): number {
  let k = 0;
  for (let j = 1; j <= Math.floor(n / 2); j++) if (1 - 2 * below(n, j) >= 0.95) k = j;
  return k;
}

/** A path's noise: its median absolute deviation, scaled to a normal SD (× 1.4826). */
function noiseOf(xs: readonly number[]): number | null {
  const m = median(xs);
  if (m === null) return null;
  const mad = median(xs.map((x) => Math.abs(x - m)));
  return mad === null ? null : r1(mad * 1.4826);
}

/**
 * The reading fixed before any run (reports/n-a27-firstmount.md §1), of one job's pair differences (kept − plain).
 * COST when the lower bound is above nothing and the median at least BAR_MS; NO COST when the upper bound is under
 * BAR_MS; else OPEN, as is a job noisier than NOISE_MS. A pair is floored when either of its mounts recorded no long
 * task (or no long frame, for those measures): Chromium reports them only from 50 ms, and the spec records 0, so the
 * pair's difference is not known. A floored pair counts against both readings, as if it went the way that defeats
 * each (review3 S1): it never makes a COST or a NO COST, and with k of them (4 of 16) neither can be read: OPEN.
 */
function verdictOf(
  diffs: readonly number[],
  floored: readonly boolean[],
  noise: number,
): {
  verdict: 'COST' | 'NO COST' | 'OPEN';
  lower: number | null;
  upper: number | null;
  cover: number | null;
  /** The median COST is read on: each floored pair at its lowest (null when that is unknown). */
  costMedian: number | null;
  flooredPairs: number;
} {
  const n = diffs.length;
  const k = boundRank(n);
  const flooredPairs = floored.filter(Boolean).length;
  if (k === 0)
    return { verdict: 'OPEN', lower: null, upper: null, cover: null, costMedian: null, flooredPairs };
  // Each floored pair at its worst for the reading: lowest for COST, highest for NO COST.
  const low = diffs.map((d, i) => (floored[i] ? -Infinity : d)).sort((a, b) => a - b);
  const high = diffs.map((d, i) => (floored[i] ? Infinity : d)).sort((a, b) => a - b);
  const lower = low[k - 1] ?? -Infinity;
  const upper = high[n - k] ?? Infinity;
  const cover = Math.round((1 - 2 * below(n, k)) * 1000) / 1000;
  const mid = median(low) ?? -Infinity;
  let verdict: 'COST' | 'NO COST' | 'OPEN' = 'OPEN';
  if (noise <= NOISE_MS && lower > 0 && mid >= BAR_MS) verdict = 'COST';
  else if (noise <= NOISE_MS && upper < BAR_MS) verdict = 'NO COST';
  return {
    verdict,
    lower: Number.isFinite(lower) ? lower : null,
    upper: Number.isFinite(upper) ? upper : null,
    cover,
    costMedian: Number.isFinite(mid) ? mid : null,
    flooredPairs,
  };
}

interface Mount {
  setting: Setting;
  phase: 'warm-up' | 'measured' | 'profiled';
  pair: number;
  path: Path;
  /** Its place in the job's mounts (0 the first). */
  seq: number;
  wallMs: number;
  longTasks: number;
  longTaskMs: number;
  longestTaskMs: number;
  loafMs: number;
  loafBlockingMs: number;
  loafRenderMs: number;
  loafStyleLayoutMs: number;
  loafScriptMs: number;
  scriptMs: number | null;
  layoutMs: number | null;
  styleMs: number | null;
  taskMs: number | null;
  layouts: number | null;
  styleRecalcs: number | null;
  commits: number;
  mounted: number;
  rowParts: Record<string, number>;
  profileTop?: string;
}

/** The measures compared pair by pair (the first, the evidence's own). */
const MEASURES = [
  'longestTaskMs',
  'longTaskMs',
  'loafMs',
  'loafRenderMs',
  'loafStyleLayoutMs',
  'loafScriptMs',
  'scriptMs',
  'layoutMs',
  'styleMs',
  'taskMs',
  'wallMs',
] as const;

/**
 * The measures with Chromium's 50 ms floor, and how a mount shows it recorded nothing (no long task, or no long frame):
 * a pair floored on either side reads neither way (verdictOf). The others (CDP's, wall time) have no floor.
 */
const FLOORED: Partial<Record<(typeof MEASURES)[number], (m: Mount) => boolean>> = {
  longestTaskMs: (m) => m.longTasks === 0,
  longTaskMs: (m) => m.longTasks === 0,
  loafMs: (m) => m.loafMs === 0,
  loafRenderMs: (m) => m.loafMs === 0,
  loafStyleLayoutMs: (m) => m.loafMs === 0,
  loafScriptMs: (m) => m.loafMs === 0,
};

test('the first mount of a long kirtan’s rows, today’s row against alpha.25’s, alternating on one runner: measured', async () => {
  test.setTimeout(20 * 60_000);
  const testInfo = test.info();
  const { app } = await launchApp({ DRASHTI_TEST_ROW_PATH: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await app.context().addInitScript(instrument);
    // Loaded again so the counts are in before React starts (the page keeps its rowPathTest=1).
    await win.reload();
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await closePlaylistIfOpen(win);
    const setUp = await win.evaluate(() => ({
      hooked: '__rm' in window,
      switchIn: typeof (globalThis as { drashtiTestRowPath?: unknown }).drashtiTestRowPath === 'function',
    }));
    expect(setUp, 'the counts and the test switch are in the operator window').toEqual({
      hooked: true,
      switchIn: true,
    });
    const cdp = await app
      .context()
      .newCDPSession(win)
      .catch(() => null);
    await cdp?.send('Performance.enable').catch(() => undefined);

    const dir = mkdtempSync(join(tmpdir(), 'drashti-e2e-row-mount-'));
    const longPath = join(dir, `${LONG_NAME}.txt`);
    const shortPath = join(dir, `${SHORT_NAME}.txt`);
    writeFileSync(longPath, song(LONG_NAME, LONG_VERSES));
    writeFileSync(shortPath, song(SHORT_NAME, SHORT_VERSES));
    const ids = await importAndGetIds(win, [longPath, shortPath]);
    expect(ids.every((id) => id !== '')).toBe(true);

    const sheet = await openLibrary(win);
    const rows = sheet.getByTestId('presentation-row');
    const grid = win.getByTestId('slide-grid');
    const thumbs = win.getByTestId('slide-list').getByTestId('slide-thumb');
    const show = async (name: string, count: number) => {
      await rows.filter({ hasText: name }).first().click();
      await expect(grid).toHaveAttribute('aria-label', `Slides of ${name}`);
      await expect(grid).not.toHaveAttribute('aria-busy', 'true');
      await expect(thumbs).toHaveCount(count);
      await expect(thumbs.first()).toBeVisible();
    };
    await show(SHORT_NAME, SHORT_ROWS);

    const mounts: Mount[] = [];
    /** The path the short kirtan's rows on screen were drawn in: the page's own as it loads, then each mount's. */
    let drawnIn: Path = 'kept';
    /** Time the long kirtan's rows mounting in `path`, the short kirtan shown before; then the short one again. */
    const measureLong = async (setting: Setting, path: Path, phase: Mount['phase'], pair: number) => {
      await test.step(`${setting}, ${phase} ${String(pair)}: the long kirtan's rows mounted, ${path}`, async () => {
        const now = await win.evaluate(
          (p) =>
            (globalThis as unknown as { drashtiTestRowPath: (p: string) => string }).drashtiTestRowPath(p),
          path,
        );
        expect(now).toBe(path);
        if (drawnIn !== path) {
          // Rows already drawn stay as they are until they go (SlideRow.tsx setRowPath): the short kirtan's would be
          // drawn again in this path by the timed click, inside its window (CI 47055697445: 258 = 241 + 17 at the same
          // window's first switch). So they are drawn again here first, the spacer shown between: the timed click
          // stays the one from the short kirtan to the long one.
          await show(SPACER_NAME, SPACER_ROWS);
          await settle(win);
          await resetCounts(win);
          await show(SHORT_NAME, SHORT_ROWS);
          const parts = rowPartsOf(await readCounts(win));
          const own = path === 'kept' ? parts.SlideRowBody : parts.SlideRowPlain;
          const other = path === 'kept' ? parts.SlideRowPlain : parts.SlideRow + parts.SlideRowBody;
          // The instrument's own check: the short kirtan's rows drawn again in the path asked, none in the other.
          expect(
            { own: own >= SHORT_ROWS, other },
            `${path}: the short kirtan's rows drawn again after the switch`,
          ).toEqual({ own: true, other: 0 });
          drawnIn = path;
        }
        await settle(win);
        await resetCounts(win);
        const before = await metrics(cdp);
        const profiler = phase === 'profiled' ? cdp : null;
        if (profiler) {
          await profiler.send('Profiler.enable');
          await profiler.send('Profiler.setSamplingInterval', { interval: 250 });
          await profiler.send('Profiler.start');
        }
        const t0 = Date.now();
        await show(LONG_NAME, LONG_ROWS);
        await settle(win);
        const wallMs = Date.now() - t0;
        let top: string | undefined;
        if (profiler) {
          const { profile } = (await profiler.send('Profiler.stop')) as {
            profile: { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] };
          };
          top = profileTop(profile);
        }
        const after = await metrics(cdp);
        const c = await readCounts(win);
        const d = (k: keyof Metrics, scale = 1) =>
          after[k] !== undefined && before[k] !== undefined
            ? r1(((after[k] ?? 0) - (before[k] ?? 0)) * scale)
            : null;
        const rowParts = rowPartsOf(c);
        const frame = [...c.loaf].sort((a, b) => b.duration - a.duration)[0];
        const mount: Mount = {
          setting,
          phase,
          pair,
          path,
          seq: mounts.length,
          wallMs,
          longTasks: c.long.length,
          longTaskMs: r1(c.long.reduce((s, l) => s + l.duration, 0)),
          longestTaskMs: r1(Math.max(0, ...c.long.map((l) => l.duration))),
          loafMs: r1(frame?.duration ?? 0),
          loafBlockingMs: r1(frame?.blocking ?? 0),
          loafRenderMs: r1(frame?.render ?? 0),
          loafStyleLayoutMs: r1(frame?.styleLayout ?? 0),
          loafScriptMs: r1(frame?.script ?? 0),
          scriptMs: d('ScriptDuration', 1000),
          layoutMs: d('LayoutDuration', 1000),
          styleMs: d('RecalcStyleDuration', 1000),
          taskMs: d('TaskDuration', 1000),
          layouts: d('LayoutCount'),
          styleRecalcs: d('RecalcStyleCount'),
          commits: c.commits,
          mounted: c.mounted,
          rowParts,
          ...(top !== undefined ? { profileTop: top } : {}),
        };
        mounts.push(mount);
        console.log(`ROW-MOUNT-AB ${JSON.stringify(mount)}`);
        // The instrument's own check: the row asked for is the row mounted, one for each of the kirtan's rows.
        expect(rowParts, `${path}: the row components mounted`).toEqual(partsFor(path, LONG_ROWS));
        // Back to the short kirtan: the long one's rows go (not measured).
        await show(SHORT_NAME, SHORT_ROWS);
        drawnIn = path;
      });
    };

    /**
     * The long kirtan's first mount in a page loaded again: the path left for the page draws even its first rows, so
     * nothing of the other path ran in it; then the same timing as in one window.
     */
    const freshLong = async (path: Path, phase: Mount['phase'], pair: number) => {
      await test.step(`fresh window, ${phase} ${String(pair)}: the window loaded again, its rows ${path}`, async () => {
        await win.evaluate(
          ([key, p]) => {
            sessionStorage.setItem(key, p);
          },
          [FIRST_PATH_KEY, path] as const,
        );
        await win.reload();
        await operatorReady(win);
        await cdp?.send('Performance.enable').catch(() => undefined);
        await closePlaylistIfOpen(win);
        await openLibrary(win);
        // The list's first, shown by itself, or chosen here: the short kirtan, in the page's own path either way.
        await show(SHORT_NAME, SHORT_ROWS);
        drawnIn = path;
        const parts = rowPartsOf(await readCounts(win));
        const own = path === 'kept' ? parts.SlideRowBody : parts.SlideRowPlain;
        const other = path === 'kept' ? parts.SlideRowPlain : parts.SlideRow + parts.SlideRowBody;
        // The instrument's own check: the page drew its first rows in the path asked, and none in the other.
        expect({ own: own >= SHORT_ROWS, other }, `${path}: the rows the page drew as it loaded`).toEqual({
          own: true,
          other: 0,
        });
      });
      await measureLong('fresh window', path, phase, pair);
    };
    const sameLong = (path: Path, phase: Mount['phase'], pair: number) =>
      measureLong('same window', path, phase, pair);
    /** Each pair's first path, turned each time, so neither path always goes first and a drift falls on both. */
    const firstOf = (pair: number): Path => (pair % 2 === 1 ? 'plain' : 'kept');

    for (const run of [freshLong, sameLong]) {
      if (run === sameLong) {
        // The spacer comes into the library only now: the fresh phase's setup stays as it was (two presentations), and
        // only the same window switches with rows shown.
        const spacerPath = join(dir, `${SPACER_NAME}.txt`);
        writeFileSync(spacerPath, song(SPACER_NAME, SPACER_VERSES));
        const spacer = await importAndGetIds(win, [spacerPath]);
        expect(spacer.every((id) => id !== '')).toBe(true);
      }
      await run('plain', 'warm-up', 0);
      await run('kept', 'warm-up', 0);
      for (let pair = 1; pair <= PAIRS; pair++) {
        await run(firstOf(pair), 'measured', pair);
        await run(OTHER[firstOf(pair)], 'measured', pair);
      }
    }
    await sameLong('plain', 'profiled', PAIRS + 1);
    await sameLong('kept', 'profiled', PAIRS + 1);

    const summaries = (['fresh window', 'same window'] as const).map((setting) => summarise(setting, mounts));
    for (const summary of summaries) console.log(`ROW-MOUNT-AB-SUMMARY ${JSON.stringify(summary)}`);
    console.log(
      'ROW-MOUNT-AB table: | seq | window | phase | pair | path | longest task | long tasks | LoAF (style+layout) | script | layout | style | wall |',
    );
    for (const m of mounts)
      console.log(
        `| ${String(m.seq)} | ${m.setting} | ${m.phase} | ${String(m.pair)} | ${m.path} | ${String(m.longestTaskMs)} | ${String(m.longTaskMs)} | ${String(m.loafMs)} (${String(m.loafStyleLayoutMs)}) | ${String(m.scriptMs)} | ${String(m.layoutMs)} | ${String(m.styleMs)} | ${String(m.wallMs)} |`,
      );
    await testInfo.attach('row-mount-ab.json', {
      body: JSON.stringify({ summaries, mounts }, null, 2),
      contentType: 'application/json',
    });
  } finally {
    await app.close();
  }
});

/** One phase's pairs, measure by measure: both paths, the differences (kept − plain), the noise and the reading. */
function summarise(setting: Setting, mounts: readonly Mount[]): Record<string, unknown> {
  const measured = mounts.filter((m) => m.setting === setting && m.phase === 'measured');
  const summary: Record<string, unknown> = {
    setting,
    platform: process.platform,
    pairs: PAIRS,
    rows: LONG_ROWS,
    reading:
      'diffs are kept − plain per pair (ms); keptHigher/plainHigher count the pairs; signP is the exact two-sided sign test; ' +
      'lower/upper bound the median diff (distribution-free, `cover` its cover); noise is the larger path MAD × 1.4826; ' +
      'counts, diffMedian and noise are over pairs not floored',
    rule: `COST: lower > 0 and costMedian ≥ ${String(BAR_MS)} ms; NO COST: upper < ${String(BAR_MS)} ms; else OPEN, as is noise over ${String(NOISE_MS)} ms. A pair with no long task (or frame) on either side is floored (Chromium reports them from 50 ms): it counts against both readings, so 4 or more floored pairs read OPEN. The verdict is the evidence's measure's (longestTaskMs); the fresh window's decides, the same window's explains. crossCheck: CDP taskMs, which has no floor`,
  };
  for (const measure of MEASURES) {
    const diffs: number[] = [];
    const kept: number[] = [];
    const plain: number[] = [];
    const floored: boolean[] = [];
    const isFloored = FLOORED[measure];
    for (let pair = 1; pair <= PAIRS; pair++) {
      const km = measured.find((m) => m.pair === pair && m.path === 'kept');
      const pm = measured.find((m) => m.pair === pair && m.path === 'plain');
      const k = km?.[measure];
      const p = pm?.[measure];
      if (!km || !pm || typeof k !== 'number' || typeof p !== 'number') continue;
      kept.push(k);
      plain.push(p);
      diffs.push(r1(k - p));
      floored.push(isFloored ? isFloored(km) || isFloored(pm) : false);
    }
    // The counts, the plain median and the noise are of the pairs whose values are known (none floored).
    const known = (xs: readonly number[]) => xs.filter((_, i) => floored[i] !== true);
    const up = known(diffs).filter((x) => x > 0).length;
    const down = known(diffs).filter((x) => x < 0).length;
    const noise = Math.max(noiseOf(known(kept)) ?? 0, noiseOf(known(plain)) ?? 0);
    const reading = verdictOf(diffs, floored, noise);
    if (measure === 'longestTaskMs') {
      summary['verdict'] = reading.verdict;
      summary['flooredPairs'] = reading.flooredPairs;
    }
    if (measure === 'taskMs') summary['crossCheck'] = { taskMs: reading.verdict };
    summary[measure] = {
      keptMedian: median(kept),
      plainMedian: median(plain),
      diffMedian: median(known(diffs)),
      keptHigher: up,
      plainHigher: down,
      ties: known(diffs).length - up - down,
      signP: Math.round(signP(up, down) * 10_000) / 10_000,
      noise,
      ...reading,
      kept,
      plain,
      diffs,
    };
  }
  return summary;
}
