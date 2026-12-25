import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { CDPSession } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  chooseMenuItem,
  closeLibrary,
  closePlaylistIfOpen,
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
 * How responsive the operator window is over an operator's own steps (the owner's item 7, renderer half): measured,
 * never judged. A library of a few hundred kirtans and one long one is imported, then each step is done as an
 * operator does it while the window's own work is counted: the main thread's long tasks and long animation frames
 * (with the scripts in them), each input's time to its next frame (Event Timing), React's commits and how many
 * components each drew (and which), and Chromium's own script, style and layout time and counts (CDP
 * Performance.getMetrics); the busiest steps also keep a sampled CPU profile's top functions. Each step's row is
 * printed and the whole table attached (responsiveness.json), so a change can be compared on the same steps.
 *
 * Only when asked, so it never slows the suite:
 *   DRASHTI_RESPONSIVENESS=1 node_modules/.bin/playwright test tests/e2e/operator-window/responsiveness.spec.ts
 * or a CI quick check naming tests/e2e/operator-window/responsiveness.spec.ts.
 */

const asked =
  process.env['DRASHTI_RESPONSIVENESS'] === '1' ||
  (process.env['SPECS'] ?? '').includes('responsiveness.spec.ts');
test.skip(!asked, 'Only when asked: DRASHTI_RESPONSIVENESS=1, or named in a CI quick check');

/** How many ordinary kirtans the library gets, and how many come in later while the long one is open. */
const SONGS = 400;
const LATER_SONGS = 60;
/** How many more come in while the playlist is open. */
const LATER_IN_PLAYLIST = 60;
/** The long kirtan's verses (three slides each, a chorus after each): about 240 rows. */
const LONG_VERSES = 60;
const LONG_NAME = '0 Placeholder Long Kirtan';
const SIZE = { width: 1280, height: 800 } as const;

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
    for (const k of ['long', 'loaf', 'events', 'inputs', 'lives']) (m[k] as unknown[]).length = 0;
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
      if (profiler) {
        const { profile } = (await profiler.send('Profiler.stop')) as {
          profile: { nodes: ProfileNode[]; samples?: number[]; timeDeltas?: number[] };
        };
        top = profileTop(profile);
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

async function liveRowIs(win: Page, index: number): Promise<void> {
  await expect(
    win.getByTestId('slide-list').locator(`[data-testid="slide-thumb"][data-index="${String(index)}"]`),
  ).toHaveAttribute('aria-current', 'true');
}

/** The operator's Audio level moved as a drag moves it, each step waited for: the engine's levels alone change. */
async function moveLevels(win: Page): Promise<void> {
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    for (let i = 0; i < 40; i++) await d.sound.setLevel('audio', 0.5 + (i % 10) / 40);
    await d.sound.setLevel('audio', 1);
  });
}

async function reloadOperator(win: Page): Promise<number> {
  const t0 = Date.now();
  await win.reload();
  await operatorReady(win);
  return Date.now() - t0;
}

test('the operator window over an operator’s steps, with a library of several hundred kirtans: measured', async () => {
  test.setTimeout(30 * 60_000);
  const testInfo = test.info();
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, SIZE);
    await closePlaylistIfOpen(win);
    await app.context().addInitScript(instrument);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-e2e-responsive-'));
    const longPath = join(dir, `${LONG_NAME}.txt`);
    writeFileSync(longPath, song(LONG_NAME, LONG_VERSES));
    const songs = writeSongs(dir, 1, SONGS);
    const later = writeSongs(dir, SONGS + 1, LATER_SONGS);
    const laterInPlaylist = writeSongs(dir, SONGS + LATER_SONGS + 1, LATER_IN_PLAYLIST);

    // The window loaded again with the counts in place (the placeholders' small library).
    const smallReloadMs = await reloadOperator(win);
    const cdp = await app
      .context()
      .newCDPSession(win)
      .catch(() => null);
    await cdp?.send('Performance.enable').catch(() => undefined);
    const rec = new Recorder(win, cdp, testInfo);
    const hooked = await win.evaluate(() => '__dm' in window);
    console.log(
      `RESPONSIVENESS-SETUP hooked=${String(hooked)} cdp=${String(cdp !== null)} smallReloadMs=${String(smallReloadMs)}`,
    );

    let ids: string[] = [];
    await rec.step(
      `import ${String(SONGS + 1)} kirtans (one of ${String(LONG_VERSES * 4 + 1)} rows), the first placeholder open`,
      async () => {
        ids = await importAndGetIds(win, [longPath, ...songs]);
      },
      { profile: true },
    );
    const count = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.library.listPresentations()).length,
    );
    console.log(`RESPONSIVENESS-SETUP presentations=${String(count)}`);

    let bigReloadMs = 0;
    await rec.step('operator window loaded again with the big library, to its status line', async () => {
      bigReloadMs = await reloadOperator(win);
    });
    await sizeOperatorWindow(app, win, SIZE);
    await closePlaylistIfOpen(win);

    const sheet = win.getByTestId('library-sheet');
    await rec.step('open the library', async () => {
      await openLibrary(win);
    });
    const list = sheet.getByTestId('presentation-list');
    await rec.step(
      'scroll the presentation list to its end and back, by the wheel',
      async () => {
        await list.hover();
        for (let i = 0; i < 40; i++) await win.mouse.wheel(0, 600);
        for (let i = 0; i < 40; i++) await win.mouse.wheel(0, -600);
      },
      { profile: true },
    );

    const rows = sheet.getByTestId('presentation-row');
    await rec.step(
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
    await rec.step(
      'type a search, letter by letter',
      async () => {
        await search.click();
        await search.pressSequentially('placeholder song 03', { delay: 60 });
        await expect(sheet.getByTestId('search-hit').first()).toBeVisible();
      },
      { profile: true },
    );
    await rec.step('clear the search', async () => {
      await search.fill('');
      await expect(sheet.getByTestId('search-results')).toHaveCount(0);
    });

    await rec.step(
      'open the long kirtan (about 240 rows)',
      async () => {
        await rows.filter({ hasText: LONG_NAME }).first().click();
        await expect(win.getByTestId('slide-grid')).toHaveAttribute('aria-label', `Slides of ${LONG_NAME}`);
        await expect(win.getByTestId('slide-thumb').first()).toBeVisible();
      },
      { profile: true },
    );
    await closeLibrary(win);

    const slideRows = win.getByTestId('slide-list').getByTestId('slide-thumb');
    await rec.step(
      'click 30 slides one after another (each until it is live)',
      async () => {
        for (let i = 0; i < 30; i++) {
          await slideRows.nth(i).click();
          await liveRowIs(win, i);
        }
      },
      { profile: true },
    );
    await rec.step(
      'Next 30 times (each until the next is live)',
      async () => {
        const next = win.getByTestId('show-next');
        for (let i = 30; i < 60; i++) {
          await next.click();
          await liveRowIs(win, i);
        }
      },
      { profile: true },
    );
    // The same at other moments: the loop above presses as soon as the last is live, so always at about the same
    // point of the screens' frames; here each press waits 0 to 33 ms first (two frames, spread evenly), as an
    // operator's own presses fall. The wait is before the press, so it is not in the click-to-LIVE time.
    await rec.step(
      'Next 30 times, each 0–33 ms after the last was live',
      async () => {
        const next = win.getByTestId('show-next');
        for (let i = 60; i < 90; i++) {
          await letTimePass(win, ((i - 60) * 7) % 34, 'the next press at another point of the frame');
          await next.click();
          await liveRowIs(win, i);
        }
      },
      { profile: true },
    );
    await rec.step(
      `import ${String(LATER_SONGS)} kirtans more while the long kirtan is open and Next goes on`,
      async () => {
        const importing = importAndGetIds(win, later);
        const next = win.getByTestId('show-next');
        let i = 90;
        const importDone = { yes: false };
        void importing.then(() => {
          importDone.yes = true;
        });
        while (!importDone.yes && i < 200) {
          await next.click();
          await liveRowIs(win, i);
          i += 1;
        }
        await importing;
      },
      { profile: true },
    );

    await rec.step(
      'the Audio level moved 40 times with the long kirtan open (engine changes that change nothing on the screens)',
      async () => {
        await moveLevels(win);
      },
      { profile: true },
    );

    // A sabha's playlist: twenty kirtans, every slide a row under its name.
    const playlistId = await win.evaluate(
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
        return id;
      },
      ids.slice(1, 21),
    );
    const panel = win.getByTestId('open-playlist');
    await rec.step(
      'open a playlist of 20 kirtans',
      async () => {
        await win
          .getByTestId('playlist-node')
          .filter({ hasText: 'Placeholder responsive sabha' })
          .first()
          .click();
        await expect(win.getByTestId('playlist-title')).toHaveText('Placeholder responsive sabha');
        await expect(panel.getByTestId('playlist-item')).toHaveCount(20);
        await expect(panel.getByTestId('slide-thumb').first()).toBeVisible();
      },
      { profile: true },
    );
    const liveInPlaylist = () =>
      panel
        .locator('[data-testid="slide-thumb"][aria-current="true"]')
        .evaluateAll((rows) =>
          rows
            .map(
              (r) =>
                `${r.closest('[data-slide-row]')?.getAttribute('data-slide-row') ?? ''}/${r.getAttribute('data-index') ?? ''}`,
            )
            .join(','),
        );
    await panel.getByTestId('slide-thumb').first().click();
    await expect.poll(liveInPlaylist).not.toBe('');
    await rec.step(
      'Next 30 times in the playlist (each until the next row is live)',
      async () => {
        const next = win.getByTestId('show-next');
        for (let i = 0; i < 30; i++) {
          const was = await liveInPlaylist();
          await next.click();
          await expect.poll(liveInPlaylist).not.toBe(was);
        }
      },
      { profile: true },
    );
    await rec.step(
      'the Audio level moved 40 times with the playlist open',
      async () => {
        await moveLevels(win);
      },
      { profile: true },
    );
    // The library changes every 2 s while an import goes on: the open playlist's items and kirtans are read again.
    await rec.step(
      `import ${String(LATER_IN_PLAYLIST)} kirtans more while the playlist is open`,
      async () => {
        await importAndGetIds(win, laterInPlaylist);
      },
      { profile: true },
    );
    await rec.step(
      'Find in playlist: type a few letters, letter by letter',
      async () => {
        await panel.getByRole('button', { name: 'Find in playlist', exact: true }).click();
        const find = panel.getByRole('textbox', { name: 'Find in playlist', exact: true });
        await find.pressSequentially('verse 3, slide 2', { delay: 60 });
        await expect(panel.getByTestId('playlist-find-count')).toBeVisible();
        await find.press('Escape');
      },
      { profile: true },
    );
    console.log(`RESPONSIVENESS-SETUP playlist=${playlistId}`);

    await rec.step('Help on and off three times', async () => {
      const help = win.getByTestId('help-toggle');
      for (let i = 0; i < 3; i++) {
        await help.click();
        await expect(help).toHaveAttribute('aria-pressed', 'true');
        await help.click();
        await expect(help).toHaveAttribute('aria-pressed', 'false');
      }
    });
    await rec.step('Chat open and shut twice', async () => {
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
    await rec.step('Set Up Screens (settings) open and closed', async () => {
      await chooseMenuItem(app, 'set-up-screens');
      await expect(win.getByRole('dialog')).toBeVisible();
      await win.getByRole('button', { name: 'Close the setup', exact: true }).click();
      await expect(win.getByRole('dialog')).toHaveCount(0);
    });
    await rec.step('Keyboard shortcuts open and closed', async () => {
      await chooseMenuItem(app, 'keyboard-shortcuts');
      await expect(win.getByTestId('keys-sheet')).toBeVisible();
      await win.getByRole('button', { name: 'Close the list of keys', exact: true }).click();
      await expect(win.getByTestId('keys-sheet')).toHaveCount(0);
    });

    // Edit Video (a short clip made here), when this checkout has the tests' FFmpeg.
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
        'testsrc2=s=320x180:r=25:d=4',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-threads:v',
        '1',
        clip,
      ]);
      expect(made.status).toBe(0);
      await importAndGetIds(win, [clip]);
      await openLibrary(win);
      await win.getByTestId('library-tab-media').click();
      const clipRow = win.getByTestId('media-item').filter({ hasText: 'Placeholder responsive clip' });
      await expect(clipRow).toBeVisible();
      await rec.step(
        'Edit Video open and closed',
        async () => {
          await clipRow.click({ button: 'right' });
          await win.getByRole('menuitem', { name: 'Edit Video…', exact: true }).click();
          const dialog = win.getByTestId('edit-video');
          await expect(dialog).toBeVisible();
          await expect(dialog.locator('video').first()).toBeVisible();
          await dialog.getByRole('button', { name: 'Close', exact: true }).first().click();
          await expect(dialog).toHaveCount(0);
        },
        { profile: true },
      );
      await closeLibrary(win);
    } else console.log('RESPONSIVENESS-SETUP no FFmpeg here: Edit Video not measured');

    await rec.step(
      'narrow and widen the window: 1280 × 800 to 1180, 1100, 1024 wide, 1024 × 645, and back',
      async () => {
        for (const size of [
          { width: 1180, height: SIZE.height },
          { width: 1100, height: SIZE.height },
          { width: 1024, height: SIZE.height },
          { width: 1024, height: 645 },
          SIZE,
        ])
          await sizeOperatorWindow(app, win, size);
      },
      { profile: true },
    );

    await rec.step(
      'to Simple Mode and back to Pro Mode',
      async () => {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
        await expect(win.getByTestId('simple-mode')).toBeVisible();
        await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
        await expect(win.getByTestId('simple-mode')).toHaveCount(0);
        await expect(win.getByTestId('show-next')).toBeVisible();
      },
      { profile: true },
    );

    await rec.attach({
      presentations: count,
      smallReloadMs,
      bigReloadMs,
      hooked,
      cdp: cdp !== null,
      size: SIZE,
    });
    console.log('RESPONSIVENESS table');
    for (const r of rec.rows)
      console.log(
        `| ${r.step} | ${String(r.wallMs)} | ${String(r.commits)} | ${String(r.componentsDrawn)} | ${String(r.longTasks)} / ${String(r.longTaskMs)} / ${String(r.longestTaskMs)} | ${String(r.loafBlockingMs)} | ${String(r.worstInputMs)} | ${String(r.liveLatencyMedianMs)} / ${String(r.liveLatencyMaxMs)} | ${String(r.scriptMs)} | ${String(r.layoutMs)} / ${String(r.layouts)} | ${String(r.styleMs)} |`,
      );
  } finally {
    await app.close();
  }
});
