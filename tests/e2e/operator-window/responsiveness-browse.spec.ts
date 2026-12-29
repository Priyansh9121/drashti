import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { CDPSession } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  chooseMenuItem,
  closeLibrary,
  closePlaylistIfOpen,
  dropFiles,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * How responsive the operator window is over the browsing steps of the owner's item 7 (its second renderer half; the
 * live steps are responsiveness.spec.ts): a library of a few hundred kirtans browsed, searched and scrolled, kirtans
 * dragged over and dropped on it, Help and Chat, the settings windows, Edit Video's own controls, and Simple Mode and
 * its playlists. Measured, never judged, as responsiveness.spec.ts measures (its counting is copied here so each spec
 * stands alone): the main thread's long tasks and long animation frames, each input's time to its next frame, React's
 * commits and the components each drew (by name), and Chromium's script, style and layout time and counts. The busiest
 * steps also keep a sampled CPU profile: its top functions by their own time, and for the top few the calls that led
 * to them (so a forced layout is traced to the code that asked for it).
 *
 * Only when asked, so it never slows the suite:
 *   DRASHTI_RESPONSIVENESS=1 node_modules/.bin/playwright test tests/e2e/operator-window/responsiveness-browse.spec.ts
 * or a CI quick check naming tests/e2e/operator-window/responsiveness-browse.spec.ts.
 */

const asked =
  process.env['DRASHTI_RESPONSIVENESS'] === '1' ||
  (process.env['SPECS'] ?? '').includes('responsiveness-browse.spec.ts');
test.skip(!asked, 'Only when asked: DRASHTI_RESPONSIVENESS=1, or named in a CI quick check');

/** How many ordinary kirtans the library gets, and how many are dropped on it later. */
const SONGS = 400;
const DROPPED = 40;
/** The long kirtan's verses (three slides each, a chorus after each): about 240 rows. */
const LONG_VERSES = 60;
const LONG_NAME = '0 Placeholder Long Kirtan';
const SIZE = { width: 1280, height: 800 } as const;
/** A step that could not be done is kept here (and fails the test at its end), so the other steps are still measured. */
const missed: string[] = [];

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

function writeSongs(dir: string, from: number, count: number): string[] {
  const paths: string[] = [];
  for (let i = from; i < from + count; i++) {
    const title = `Placeholder Song ${String(i).padStart(4, '0')}`;
    const path = join(dir, `${title}.txt`);
    writeFileSync(path, song(title, 4));
    paths.push(path);
  }
  return paths;
}

/*
 * What the operator window keeps of its own work, put in before its page's scripts run (React finds the hook as it
 * starts). Plain JavaScript in the page: the counts only, nothing changed in how the page behaves.
 */
function instrument(): void {
  if (!location.pathname.endsWith('/index.html')) return;
  interface Fiber {
    tag: number;
    flags: number;
    type: unknown;
    alternate: Fiber | null;
    child: Fiber | null;
    sibling: Fiber | null;
  }
  interface Script {
    invoker: string;
    fn: string;
    url: string;
    duration: number;
  }
  const m = {
    commits: 0,
    rendered: 0,
    mounted: 0,
    maxRendered: 0,
    byName: new Map<string, number>(),
    long: [] as { start: number; duration: number }[],
    loaf: [] as { start: number; duration: number; blocking: number; scripts: Script[] }[],
    events: [] as { name: string; start: number; duration: number; delay: number; handlers: number }[],
    inputs: [] as number[],
    lives: [] as { at: number; frame: number }[],
    fonts: [] as string[],
  };
  Object.defineProperty(window, '__dm', { value: m, configurable: true });
  const nameOf = (type: unknown): string => {
    if (typeof type === 'function') {
      const f = type as { displayName?: string; name?: string };
      const name = f.displayName ?? f.name ?? '';
      return name === '' ? '(anonymous)' : name;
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
      let n = 0;
      const stack: Fiber[] = [root.current];
      for (let f = stack.pop(); f; f = stack.pop()) {
        const was = f.alternate;
        if (components.has(f.tag) && (!was || (f.flags & 1) === 1)) {
          n += 1;
          if (!was) m.mounted += 1;
          const name = nameOf(f.type);
          m.byName.set(name, (m.byName.get(name) ?? 0) + 1);
        }
        // A subtree React did not visit keeps its children: nothing under it drew.
        if (was?.child === f.child) continue;
        for (let c = f.child; c; c = c.sibling) stack.push(c);
      }
      m.rendered += n;
      m.maxRendered = Math.max(m.maxRendered, n);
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
  const observe = (
    type: string,
    take: (e: PerformanceEntry) => void,
    extra: Record<string, unknown> = {},
  ) => {
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) take(e);
      }).observe({ type, buffered: true, ...extra });
    } catch {
      // Not in this Chromium.
    }
  };
  observe('longtask', (e) => m.long.push({ start: e.startTime, duration: e.duration }));
  // A font that finished loading (every measured text box draws and measures again at one: SlideView's useShrinkToFit).
  document.fonts.addEventListener('loadingdone', (e) => {
    for (const f of e.fontfaces) m.fonts.push(`${f.family} ${f.weight} ${f.style}`);
  });
  observe('long-animation-frame', (e) => {
    const f = e as PerformanceEntry & {
      blockingDuration: number;
      scripts: {
        invoker: string;
        sourceFunctionName: string;
        sourceURL: string;
        duration: number;
      }[];
    };
    m.loaf.push({
      start: f.startTime,
      duration: f.duration,
      blocking: f.blockingDuration,
      scripts: f.scripts.map((s) => ({
        invoker: s.invoker,
        fn: s.sourceFunctionName,
        url: s.sourceURL.split('/').pop() ?? '',
        duration: s.duration,
      })),
    });
  });
  observe(
    'event',
    (e) => {
      const t = e as PerformanceEntry & { processingStart: number; processingEnd: number };
      m.events.push({
        name: e.name,
        start: e.startTime,
        duration: e.duration,
        delay: t.processingStart - e.startTime,
        handlers: t.processingEnd - t.processingStart,
      });
    },
    { durationThreshold: 16 },
  );
  for (const kind of ['pointerdown', 'keydown'])
    addEventListener(
      kind,
      (e) => {
        if (e.isTrusted) m.inputs.push(e.timeStamp);
      },
      true,
    );
  // A slide row turning live: when the page saw it, and the frame after.
  new MutationObserver((records) => {
    for (const r of records) {
      const el = r.target as Element;
      if (el.getAttribute('aria-current') === 'true' && el.getAttribute('data-testid') === 'slide-thumb') {
        const at = performance.now();
        requestAnimationFrame((frame) => m.lives.push({ at, frame }));
      }
    }
  }).observe(document, { attributes: true, attributeFilter: ['aria-current'], subtree: true });
}

interface StepRow {
  step: string;
  wallMs: number;
  commits: number | null;
  componentsDrawn: number | null;
  mostInOneCommit: number | null;
  mounted: number | null;
  topComponents: string;
  longTasks: number;
  longTaskMs: number;
  longestTaskMs: number;
  loafCount: number;
  loafBlockingMs: number;
  loafTopScripts: string;
  inputs: number;
  fontsLoaded: string;
  slowInputs: number;
  worstInputMs: number;
  inputP90Ms: number;
  liveLatencyMedianMs: number | null;
  liveLatencyMaxMs: number | null;
  scriptMs: number | null;
  layoutMs: number | null;
  styleMs: number | null;
  layouts: number | null;
  styleRecalcs: number | null;
  taskMs: number | null;
  profileTop?: string;
  profileCallers?: string;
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

/** The page's counts back to nothing, so a step's own are read after it. */
async function resetCounts(win: Page): Promise<void> {
  await win.evaluate(() => {
    const m = (window as unknown as { __dm?: Record<string, unknown> }).__dm;
    if (!m) return;
    m['commits'] = 0;
    m['rendered'] = 0;
    m['mounted'] = 0;
    m['maxRendered'] = 0;
    (m['byName'] as Map<string, number>).clear();
    for (const k of ['long', 'loaf', 'events', 'inputs', 'lives', 'fonts']) (m[k] as unknown[]).length = 0;
  });
}

/** Wait until the window has had two idle moments in a row: the step's own work is done. */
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

interface PageCounts {
  hooked: boolean;
  commits: number;
  rendered: number;
  mounted: number;
  maxRendered: number;
  byName: [string, number][];
  long: { start: number; duration: number }[];
  loaf: {
    start: number;
    duration: number;
    blocking: number;
    scripts: { invoker: string; fn: string; url: string; duration: number }[];
  }[];
  events: { name: string; start: number; duration: number; delay: number; handlers: number }[];
  inputs: number[];
  lives: { at: number; frame: number }[];
  fonts: string[];
}

async function readCounts(win: Page): Promise<PageCounts | null> {
  return win.evaluate(() => {
    const m = (window as unknown as { __dm?: Record<string, unknown> }).__dm;
    if (!m) return null;
    return {
      hooked: true,
      commits: m['commits'] as number,
      rendered: m['rendered'] as number,
      mounted: m['mounted'] as number,
      maxRendered: m['maxRendered'] as number,
      byName: [...(m['byName'] as Map<string, number>).entries()],
      long: m['long'] as PageCounts['long'],
      loaf: m['loaf'] as PageCounts['loaf'],
      events: m['events'] as PageCounts['events'],
      inputs: m['inputs'] as number[],
      lives: m['lives'] as PageCounts['lives'],
      fonts: m['fonts'] as string[],
    } satisfies PageCounts;
  });
}

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)] ?? null;
};
const pct = (xs: number[], p: number): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))] ?? 0;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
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
    .slice(0, 12)
    .map(([k, us]) => `${k} ${r1(us / 1000)}ms`)
    .join('; ');
}

/**
 * For the few functions with the most time of their own, the chains of calls that led to them (up to eight frames up,
 * the commonest three each): a forced layout (getBoundingClientRect, clientWidth…) traced to the code that asked.
 */
function profileCallers(profile: {
  nodes: ProfileNode[];
  samples?: number[];
  timeDeltas?: number[];
}): string {
  const self = new Map<number, number>();
  const samples = profile.samples ?? [];
  const deltas = profile.timeDeltas ?? [];
  for (let i = 0; i < samples.length; i++) {
    const id = samples[i] ?? 0;
    self.set(id, (self.get(id) ?? 0) + (deltas[i + 1] ?? deltas[i] ?? 0));
  }
  const parent = new Map<number, number>();
  const byId = new Map<number, ProfileNode>();
  for (const n of profile.nodes) {
    byId.set(n.id, n);
    for (const c of n.children ?? []) parent.set(c, n.id);
  }
  const label = (n: ProfileNode) =>
    `${n.callFrame.functionName || '(anonymous)'} ${basename(n.callFrame.url) || '-'}:${String(n.callFrame.lineNumber + 1)}`;
  const skip = (k: string) =>
    k.startsWith('(idle)') || k.startsWith('(program)') || k.startsWith('(garbage') || k.startsWith('(root)');
  const byFn = new Map<string, number>();
  for (const n of profile.nodes) {
    const us = self.get(n.id) ?? 0;
    if (us > 0 && !skip(label(n))) byFn.set(label(n), (byFn.get(label(n)) ?? 0) + us);
  }
  const top = [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const out: string[] = [];
  for (const [fn, total] of top) {
    const chains = new Map<string, number>();
    for (const n of profile.nodes) {
      const us = self.get(n.id) ?? 0;
      if (us === 0 || label(n) !== fn) continue;
      const frames: string[] = [];
      for (let p = parent.get(n.id); p !== undefined && frames.length < 8; p = parent.get(p)) {
        const at = byId.get(p);
        if (!at || skip(label(at))) break;
        frames.push(label(at));
      }
      const key = frames.join(' < ');
      chains.set(key, (chains.get(key) ?? 0) + us);
    }
    const best = [...chains.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, us]) => `${r1(us / 1000)}ms ← ${k}`);
    out.push(`[${fn} ${r1(total / 1000)}ms] ${best.join(' | ')}`);
  }
  return out.join(' ;; ');
}

class Recorder {
  readonly rows: StepRow[] = [];
  constructor(
    private readonly win: Page,
    private readonly cdp: CDPSession | null,
    private readonly info: TestInfo,
  ) {}

  async step(name: string, run: () => Promise<void>, opts: { profile?: boolean } = {}): Promise<void> {
    await test.step(`measure: ${name}`, async () => {
      await settle(this.win);
      await resetCounts(this.win);
      const before = await metrics(this.cdp);
      const profiler = opts.profile === true ? this.cdp : null;
      if (profiler) {
        await profiler.send('Profiler.enable');
        await profiler.send('Profiler.setSamplingInterval', { interval: 250 });
        await profiler.send('Profiler.start');
      }
      const t0 = Date.now();
      await run();
      await settle(this.win);
      const wallMs = Date.now() - t0;
      let top: string | undefined;
      let callers: string | undefined;
      if (profiler) {
        const { profile } = (await profiler.send('Profiler.stop')) as {
          profile: { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] };
        };
        top = profileTop(profile);
        callers = profileCallers(profile);
      }
      const after = await metrics(this.cdp);
      const c = await readCounts(this.win);
      const d = (k: keyof Metrics, scale = 1) =>
        after[k] !== undefined && before[k] !== undefined
          ? r1(((after[k] ?? 0) - (before[k] ?? 0)) * scale)
          : null;
      const events = c?.events ?? [];
      const durations = events.map((e) => e.duration);
      // Each live row: from the input before it to the frame after it turned live.
      const inputs = c?.inputs ?? [];
      const latencies = (c?.lives ?? [])
        .map((l) => {
          const input = inputs.filter((i) => i <= l.at).at(-1);
          return input === undefined ? null : l.frame - input;
        })
        .filter((x): x is number => x !== null);
      const scripts = new Map<string, number>();
      for (const f of c?.loaf ?? [])
        for (const s of f.scripts) {
          const key = `${s.invoker} ${s.fn ? `${s.fn}@` : ''}${s.url}`;
          scripts.set(key, (scripts.get(key) ?? 0) + s.duration);
        }
      const row: StepRow = {
        step: name,
        wallMs,
        commits: c ? c.commits : null,
        componentsDrawn: c ? c.rendered : null,
        mostInOneCommit: c ? c.maxRendered : null,
        mounted: c ? c.mounted : null,
        topComponents: (c?.byName ?? [])
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([k, n]) => `${k}×${String(n)}`)
          .join(' '),
        longTasks: c?.long.length ?? 0,
        longTaskMs: r1((c?.long ?? []).reduce((s, l) => s + l.duration, 0)),
        longestTaskMs: r1(Math.max(0, ...(c?.long ?? []).map((l) => l.duration))),
        loafCount: c?.loaf.length ?? 0,
        loafBlockingMs: r1((c?.loaf ?? []).reduce((s, l) => s + l.blocking, 0)),
        loafTopScripts: [...scripts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([k, ms]) => `${k} ${r1(ms)}ms`)
          .join('; '),
        inputs: inputs.length,
        fontsLoaded: (c?.fonts ?? []).join('; '),
        slowInputs: durations.filter((x) => x > 100).length,
        worstInputMs: r1(Math.max(0, ...durations)),
        inputP90Ms: r1(pct(durations, 0.9)),
        liveLatencyMedianMs: latencies.length ? r1(median(latencies) ?? 0) : null,
        liveLatencyMaxMs: latencies.length ? r1(Math.max(...latencies)) : null,
        scriptMs: d('ScriptDuration', 1000),
        layoutMs: d('LayoutDuration', 1000),
        styleMs: d('RecalcStyleDuration', 1000),
        layouts: d('LayoutCount'),
        styleRecalcs: d('RecalcStyleCount'),
        taskMs: d('TaskDuration', 1000),
        ...(top !== undefined ? { profileTop: top } : {}),
        ...(callers !== undefined ? { profileCallers: callers } : {}),
      };
      this.rows.push(row);
      console.log(`RESPONSIVENESS ${JSON.stringify(row)}`);
    });
  }

  async attach(extra: Record<string, unknown>): Promise<void> {
    await this.info.attach('responsiveness.json', {
      body: JSON.stringify({ ...extra, rows: this.rows }, null, 2),
      contentType: 'application/json',
    });
  }
}

interface TraceEvent {
  name: string;
  dur?: number;
  args?: { selector_stats?: { selector_timings?: SelectorTiming[] } };
}
interface SelectorTiming {
  selector: string;
  elapsed: number;
  match_attempts: number;
  match_count: number;
}

/**
 * Chromium's own trace of `run`, with its CSS selector statistics (the category DevTools' "Enable CSS selector stats"
 * turns on): how long style and layout took and how often, and the selectors that took the most time to match. Slow
 * in itself, so it is its own step, never one of the measured ones.
 */
async function traceStyles(cdp: CDPSession, run: () => Promise<void>): Promise<string> {
  const events: TraceEvent[] = [];
  const collect = (e: { value: unknown[] }) => {
    events.push(...(e.value as TraceEvent[]));
  };
  cdp.on('Tracing.dataCollected', collect);
  const done = new Promise<void>((resolve) => {
    cdp.once('Tracing.tracingComplete', () => {
      resolve();
    });
  });
  await cdp.send('Tracing.start', {
    traceConfig: {
      includedCategories: [
        'devtools.timeline',
        'disabled-by-default-devtools.timeline',
        'disabled-by-default-blink.debug',
      ],
    },
    transferMode: 'ReportEvents',
  });
  try {
    await run();
  } finally {
    await cdp.send('Tracing.end');
    await done;
    cdp.off('Tracing.dataCollected', collect);
  }
  const sum = (name: string) => {
    const xs = events.filter((e) => e.name === name);
    return `${name} ${String(xs.length)}× ${String(r1(xs.reduce((t, e) => t + (e.dur ?? 0), 0) / 1000))}ms`;
  };
  const bySelector = new Map<string, { us: number; attempts: number; matches: number }>();
  for (const e of events)
    for (const t of e.args?.selector_stats?.selector_timings ?? []) {
      const was = bySelector.get(t.selector) ?? { us: 0, attempts: 0, matches: 0 };
      bySelector.set(t.selector, {
        us: was.us + t.elapsed,
        attempts: was.attempts + t.match_attempts,
        matches: was.matches + t.match_count,
      });
    }
  const top = [...bySelector.entries()]
    .sort((a, b) => b[1].us - a[1].us)
    .slice(0, 15)
    .map(([sel, v]) => `${String(r1(v.us / 1000))}ms ${String(v.attempts)}/${String(v.matches)} ${sel}`);
  return [sum('UpdateLayoutTree'), sum('Layout'), sum('RecalcStyle'), ...top].join(' ;; ');
}

/** A step done and measured; one that cannot be done is kept (failing the test at its end) and the others go on. */
async function tryStep(
  rec: Recorder,
  win: Page,
  name: string,
  run: () => Promise<void>,
  opts: { profile?: boolean } = {},
): Promise<boolean> {
  try {
    await rec.step(name, run, opts);
    return true;
  } catch (e) {
    missed.push(`${name}: ${(e instanceof Error ? e.message : String(e)).split('\n')[0] ?? ''}`);
    console.log(`RESPONSIVENESS-MISSED ${name}`);
    // Whatever it left open is shut, so the next step starts from the window as it was.
    for (let i = 0; i < 3; i++) await win.keyboard.press('Escape').catch(() => undefined);
    return false;
  }
}

/** Files from disk as a drag from the desktop holds them (as helpers' dropFiles makes them). */
async function dragData(win: Page, paths: string[]) {
  await win.evaluate(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.id = 'e2e-drag-source';
    input.style.display = 'none';
    document.body.appendChild(input);
  });
  await win.setInputFiles('#e2e-drag-source', paths);
  return win.evaluateHandle(() => {
    const input = document.getElementById('e2e-drag-source') as HTMLInputElement;
    const dt = new DataTransfer();
    for (const file of Array.from(input.files ?? [])) dt.items.add(file);
    input.remove();
    return dt;
  });
}

async function listCount(list: Locator): Promise<number> {
  return Number((await list.getAttribute('data-count')) ?? '0');
}

/** The open playlist's live rows, as "<row>/<slide>" (empty with none live). */
function liveIn(panel: Locator): Promise<string> {
  return panel
    .locator('[data-testid="slide-thumb"][aria-current="true"]')
    .evaluateAll((rows) =>
      rows
        .map(
          (r) =>
            `${r.closest('[data-slide-row]')?.getAttribute('data-slide-row') ?? ''}/${r.getAttribute('data-index') ?? ''}`,
        )
        .join(','),
    );
}

async function toMode(win: Page, mode: 'simple' | 'pro'): Promise<void> {
  await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
  if (mode === 'simple') await expect(win.getByTestId('simple-mode')).toBeVisible();
  else {
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    await expect(win.getByTestId('show-next')).toBeVisible();
  }
}

test('the operator window browsing a library of several hundred kirtans, its windows and Simple Mode: measured', async () => {
  test.setTimeout(30 * 60_000);
  const testInfo = test.info();
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await closePlaylistIfOpen(win);
    await app.context().addInitScript(instrument);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-e2e-responsive2-'));
    const longPath = join(dir, `${LONG_NAME}.txt`);
    writeFileSync(longPath, song(LONG_NAME, LONG_VERSES));
    const songs = writeSongs(dir, 1, SONGS);
    const dropDir = join(dir, 'dropped');
    mkdirSync(dropDir);
    const dropped = writeSongs(dropDir, SONGS + 1, DROPPED);

    // The big library first (its import is measured in responsiveness.spec.ts), then the window loaded again with it
    // and the counts in place.
    const ids = await importAndGetIds(win, [longPath, ...songs]);
    const t0 = Date.now();
    await win.reload();
    await operatorReady(win);
    const bigReloadMs = Date.now() - t0;
    await sizeOperatorWindow(app, win, SIZE);
    await closePlaylistIfOpen(win);
    const cdp = await app
      .context()
      .newCDPSession(win)
      .catch(() => null);
    await cdp?.send('Performance.enable').catch(() => undefined);
    const rec = new Recorder(win, cdp, testInfo);
    const hooked = await win.evaluate(() => '__dm' in window);
    const count = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations()).length,
    );
    console.log(
      `RESPONSIVENESS-SETUP hooked=${String(hooked)} cdp=${String(cdp !== null)} presentations=${String(count)} bigReloadMs=${String(bigReloadMs)}`,
    );

    // —— The library: open, scrolled, chosen from, searched, Help, kirtans dragged over and dropped on it.
    const sheet = win.getByTestId('library-sheet');
    await tryStep(rec, win, 'open the library', async () => {
      await openLibrary(win);
    });
    const list = sheet.getByTestId('presentation-list');
    await tryStep(
      rec,
      win,
      'scroll the presentation list to its end and back, by the wheel',
      async () => {
        await list.hover();
        for (let i = 0; i < 40; i++) await win.mouse.wheel(0, 600);
        for (let i = 0; i < 40; i++) await win.mouse.wheel(0, -600);
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'scroll the presentation list by its scroll bar: 12 jumps down and back',
      async () => {
        for (const to of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 11, 9, 7, 5, 3, 1, 0])
          await list.evaluate((ul, at) => {
            ul.scrollTop = (ul.scrollHeight - ul.clientHeight) * (at / 12);
          }, to);
      },
      { profile: true },
    );
    const rows = sheet.getByTestId('presentation-row');
    await tryStep(
      rec,
      win,
      'choose ten presentations one after another',
      async () => {
        const grid = win.getByTestId('slide-grid');
        for (let i = 1; i <= 10; i++) {
          const row = rows.nth(i);
          const was = await grid.getAttribute('data-presentation-id');
          await row.click();
          await expect(row).toHaveAttribute('aria-current', 'true');
          await expect.poll(() => grid.getAttribute('data-presentation-id')).not.toBe(was);
          await expect(grid).not.toHaveAttribute('aria-busy', 'true');
        }
      },
      { profile: true },
    );
    const search = sheet.getByTestId('library-search');
    await tryStep(
      rec,
      win,
      'type a search, letter by letter',
      async () => {
        await search.click();
        await search.pressSequentially('placeholder song 03', { delay: 60 });
        await expect(sheet.getByTestId('search-hit').first()).toBeVisible();
      },
      { profile: true },
    );
    await tryStep(rec, win, 'clear the search', async () => {
      await search.fill('');
      await expect(sheet.getByTestId('search-results')).toHaveCount(0);
    });
    await tryStep(
      rec,
      win,
      'open the long kirtan (about 240 rows) from the library',
      async () => {
        await rows.filter({ hasText: LONG_NAME }).first().click();
        await expect(win.getByTestId('slide-grid')).toHaveAttribute('aria-label', `Slides of ${LONG_NAME}`);
        await expect(win.getByTestId('slide-thumb').first()).toBeVisible();
      },
      { profile: true },
    );
    const help = win.getByTestId('help-toggle');
    await tryStep(
      rec,
      win,
      'Help on and off three times, the library and the long kirtan open',
      async () => {
        for (let i = 0; i < 3; i++) {
          await help.click();
          await expect(help).toHaveAttribute('aria-pressed', 'true');
          await help.click();
          await expect(help).toHaveAttribute('aria-pressed', 'false');
        }
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'kirtans dragged over the library (20 moves) and away',
      async () => {
        const data = await dragData(win, dropped.slice(0, 5));
        const box = await list.boundingBox();
        const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
        const y = (box?.y ?? 0) + 10;
        await list.dispatchEvent('dragenter', { dataTransfer: data, clientX: x, clientY: y });
        for (let i = 0; i < 20; i++)
          await list.dispatchEvent('dragover', { dataTransfer: data, clientX: x, clientY: y + i * 12 });
        await expect(win.getByTestId('drop-overlay')).toBeVisible();
        await list.dispatchEvent('dragleave', { dataTransfer: data, clientX: x, clientY: y });
        await expect(win.getByTestId('drop-overlay')).toHaveCount(0);
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      `${String(DROPPED)} kirtans dropped on the library, until all are listed`,
      async () => {
        const before = await listCount(list);
        await dropFiles(win, win.getByTestId('library-drop'), dropped);
        await expect.poll(() => listCount(list), { timeout: 120_000 }).toBe(before + DROPPED);
      },
      { profile: true },
    );
    await closeLibrary(win).catch(() => undefined);

    // —— Chat, the settings windows and Help's own windows, open and shut.
    await tryStep(rec, win, 'Chat open and shut twice', async () => {
      const toggle = win.getByTestId('tool-rail-chat');
      const contents = win.getByTestId('chat-contents');
      for (let i = 0; i < 2; i++) {
        await selectLiveTool(win, 'chat');
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(contents).toBeVisible();
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(contents).toBeHidden();
      }
    });
    await tryStep(
      rec,
      win,
      'Set Up Screens (settings) open and closed',
      async () => {
        await chooseMenuItem(app, 'set-up-screens');
        await expect(win.getByRole('dialog')).toBeVisible();
        await win.getByRole('button', { name: 'Close the setup', exact: true }).click();
        await expect(win.getByRole('dialog')).toHaveCount(0);
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'Simple Mode Features (settings) open and closed',
      async () => {
        await chooseMenuItem(app, 'simple-features');
        const dialog = win.getByTestId('simple-features-dialog');
        await expect(dialog).toBeVisible();
        await dialog.getByRole('button', { name: 'Done' }).click();
        await expect(dialog).toHaveCount(0);
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'Drashti Manual (Help) open and closed',
      async () => {
        await chooseMenuItem(app, 'manual');
        const manual = win.getByTestId('manual');
        await expect(manual).toBeVisible();
        await expect(manual.getByRole('searchbox', { name: 'Search the manual' })).toBeFocused();
        await win.keyboard.press('Escape');
        await expect(manual).toBeHidden();
      },
      { profile: true },
    );
    await tryStep(rec, win, 'Keyboard shortcuts open and closed', async () => {
      await chooseMenuItem(app, 'keyboard-shortcuts');
      await expect(win.getByTestId('keys-sheet')).toBeVisible();
      await win.getByRole('button', { name: 'Close the list of keys', exact: true }).click();
      await expect(win.getByTestId('keys-sheet')).toHaveCount(0);
    });

    // —— Edit Video's own controls (a short clip made here), when this checkout has the tests' FFmpeg.
    const ffmpeg = testFfmpeg();
    if (ffmpeg) {
      const clip = join(dir, 'Placeholder responsive clip.mp4');
      const made = spawnSync(ffmpeg, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=s=320x180:r=25:d=8',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=8',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-threads:v',
        '1',
        '-c:a',
        'aac',
        '-shortest',
        clip,
      ]);
      expect(made.status).toBe(0);
      await importAndGetIds(win, [clip]);
      await openLibrary(win);
      await win.getByTestId('library-tab-media').click();
      const clipRow = win.getByTestId('media-item').filter({ hasText: 'Placeholder responsive clip' });
      await expect(clipRow).toBeVisible();
      const dialog = win.getByTestId('edit-video');
      const opened = await tryStep(
        rec,
        win,
        'Edit Video opened, until its preview has the video',
        async () => {
          await clipRow.click({ button: 'right' });
          await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
          await expect(dialog).toBeVisible();
          await expect(dialog.getByRole('slider').first()).toBeEnabled();
        },
        { profile: true },
      );
      if (opened) {
        await dialog.getByRole('button', { name: 'Picture', exact: true }).click();
        await tryStep(
          rec,
          win,
          'Edit Video: Move along the video, dragged across and back (60 moves)',
          async () => {
            const slider = dialog.getByRole('slider').first();
            const box = await slider.boundingBox();
            if (!box) throw new Error('No Move along the video');
            const y = box.y + box.height / 2;
            await win.mouse.move(box.x + 2, y);
            await win.mouse.down();
            for (let i = 1; i <= 30; i++) await win.mouse.move(box.x + 2 + ((box.width - 4) * i) / 30, y);
            for (let i = 29; i >= 0; i--) await win.mouse.move(box.x + 2 + ((box.width - 4) * i) / 30, y);
            await win.mouse.up();
          },
          { profile: true },
        );
        await tryStep(
          rec,
          win,
          'Edit Video: the preview played for 2 s and paused',
          async () => {
            const play = dialog.getByRole('button', { name: /^(?:Play|Pause) the preview$/u });
            await play.click();
            await letTimePass(win, 2000, 'the preview plays meanwhile');
            await play.click();
          },
          { profile: true },
        );
        await tryStep(
          rec,
          win,
          'Edit Video: each section in turn, and back to Trim',
          async () => {
            for (const s of ['Picture', 'Sound', 'Speed and fades', 'Export', 'Trim']) {
              await dialog.getByRole('button', { name: s, exact: true }).click();
              await expect(dialog.getByRole('button', { name: s, exact: true })).toHaveAttribute(
                'aria-pressed',
                'true',
              );
            }
          },
          { profile: true },
        );
        await tryStep(rec, win, 'Edit Video closed', async () => {
          await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
          await expect(dialog).toHaveCount(0);
        });
      }
      await closeLibrary(win).catch(() => undefined);
    } else console.log('RESPONSIVENESS-SETUP no FFmpeg here: Edit Video not measured');

    // —— Simple Mode: there and back, its playlists and Next, and there and back again.
    await win.evaluate(
      async (kirtans) => {
        const d = (globalThis as PageGlobals).drashti;
        const made = await d.playlists.create('Placeholder responsive sabha', null, false);
        if (!made.ok) throw new Error(made.message);
        const id = made.ids[0] ?? '';
        const added = await d.playlists.addItems(
          id,
          null,
          kirtans.map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        );
        if (!added.ok) throw new Error(added.message);
        const small = await d.playlists.create('Placeholder responsive small', null, false);
        if (!small.ok) throw new Error(small.message);
        const smallAdded = await d.playlists.addItems(
          small.ids[0] ?? '',
          null,
          kirtans.slice(0, 3).map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        );
        if (!smallAdded.ok) throw new Error(smallAdded.message);
      },
      ids.slice(1, 21),
    );
    await tryStep(
      rec,
      win,
      'to Simple Mode (no playlist open)',
      async () => {
        await toMode(win, 'simple');
      },
      { profile: true },
    );
    const panel = win.getByTestId('open-playlist');
    const openPlaylist = async (name: string, items: number) => {
      await win.getByTestId('playlist-node').filter({ hasText: name }).first().click();
      await expect(win.getByTestId('playlist-title')).toHaveText(name);
      await expect(panel.getByTestId('playlist-item')).toHaveCount(items);
      await expect(panel.getByTestId('slide-thumb').first()).toBeVisible();
    };
    await tryStep(
      rec,
      win,
      'Simple Mode: open a playlist of 20 kirtans',
      async () => {
        await openPlaylist('Placeholder responsive sabha', 20);
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'Simple Mode: Next 15 times (each until the next row is live)',
      async () => {
        const next = win.getByTestId('show-next');
        for (let i = 0; i < 15; i++) {
          const was = await liveIn(panel);
          await next.click();
          await expect.poll(() => liveIn(panel)).not.toBe(was);
        }
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'Simple Mode: another playlist (3 kirtans) and back to the 20',
      async () => {
        await openPlaylist('Placeholder responsive small', 3);
        await openPlaylist('Placeholder responsive sabha', 20);
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'back to Pro Mode (the playlist of 20 open)',
      async () => {
        await toMode(win, 'pro');
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'to Simple Mode again (the playlist of 20 open)',
      async () => {
        await toMode(win, 'simple');
      },
      { profile: true },
    );
    await tryStep(
      rec,
      win,
      'back to Pro Mode again',
      async () => {
        await toMode(win, 'pro');
      },
      { profile: true },
    );

    // Not a measured step: Chromium's trace of the same switch both ways, for where its style time goes.
    let traced = '';
    if (cdp)
      try {
        traced = await traceStyles(cdp, async () => {
          await toMode(win, 'simple');
          await toMode(win, 'pro');
        });
        console.log(`RESPONSIVENESS-TRACE Simple Mode and back: ${traced}`);
      } catch (e) {
        missed.push(`trace: ${(e instanceof Error ? e.message : String(e)).split('\n')[0] ?? ''}`);
      }

    await rec.attach({
      presentations: count,
      bigReloadMs,
      hooked,
      cdp: cdp !== null,
      size: SIZE,
      missed,
      traced,
    });
    console.log('RESPONSIVENESS table');
    for (const r of rec.rows)
      console.log(
        `| ${r.step} | ${String(r.wallMs)} | ${String(r.commits)} | ${String(r.componentsDrawn)} | ${String(r.longTasks)} / ${String(r.longTaskMs)} / ${String(r.longestTaskMs)} | ${String(r.loafBlockingMs)} | ${String(r.worstInputMs)} | ${String(r.scriptMs)} | ${String(r.layoutMs)} / ${String(r.layouts)} | ${String(r.styleMs)} |`,
      );
    // Every step was done (a step that could not be is named here, after the others were measured).
    expect(missed).toEqual([]);
  } finally {
    await app.close();
  }
});
