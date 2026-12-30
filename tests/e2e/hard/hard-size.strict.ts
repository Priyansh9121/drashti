import {
  existsSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { type CDPSession, type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { openDatabase } from '../../../src/main/db/base/database';
import { fillHardLibrary, hardSizes, ROWS_EACH } from '../../../src/main/db/testing/hard-library';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type OutputGlobals,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { chooseView } from '../helpers/seeing/playlist-view';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * The operator window with a library larger than any mandir's (alpha.31, the hard size tests): 3,000 presentations of
 * 60,000 slides, 2,000 songs, 500 playlists of 300 rows, 200 timers and 500 messages, at a quarter, at half and whole.
 * For each action, three times, the least of: the work of the window's page and of the main process (processor time, so
 * a busy computer changes little) and the time by the clock. An action is judged by its work, and by how that grows from
 * half to the whole: what grows with the square of the library takes four times as long, not twice.
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts hard-size
 * A31_SHARES=0.25,0.5,1 takes other sizes; A31_DATA=<folder> keeps the filled libraries (lib-<share>.sqlite) for the
 * next run; A31_OUT=<folder> keeps the figures. Placeholder words only.
 */

const SHARES = (process.env['A31_SHARES'] ?? '0.25,0.5,1').split(',').map(Number);
const DATA = process.env['A31_DATA'] ?? mkdtempSync(join(tmpdir(), 'a31-hard-size-'));
const OUT = process.env['A31_OUT'] ?? DATA;
for (const dir of [DATA, OUT]) mkdirSync(dir, { recursive: true });

/** The most work (ms of the processor) an action may take at the whole size: the page's, and the main process's. */
const LIMITS: Record<string, { page: number; main: number }> = {
  'the library opens': { page: 500, main: 400 },
  'a key of a search': { page: 150, main: 120 },
  'the library scrolled, a turn of the wheel': { page: 40, main: 30 },
  'a playlist opens': { page: 700, main: 300 },
  'a playlist scrolled, a turn of the wheel': { page: 60, main: 30 },
  'a row moved from the end to the start': { page: 400, main: 300 },
  'a hundred rows taken out': { page: 500, main: 300 },
  'a hundred rows put back': { page: 500, main: 300 },
  'a playlist deleted': { page: 400, main: 300 },
  'a playlist put back': { page: 400, main: 300 },
  'the timers open': { page: 700, main: 300 },
  'the messages open': { page: 900, main: 300 },
};
/** The parts of a list a window may hold: what is in view and a little round it, never the whole of it. */
const MOST_ELEMENTS = 12_000;

interface Cost {
  page: number;
  main: number;
  clock: number;
}

let app: ElectronApplication;
let win: Page;
let cdp: CDPSession;

const work = async () => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const main = await app.evaluate(() => {
    const { user, system } = process.cpuUsage();
    return (user + system) / 1000;
  });
  return { page: (metrics.find((m) => m.name === 'TaskDuration')?.value ?? 0) * 1000, main };
};
/** Two frames drawn, one after the other: what was asked for is on the screen. */
const painted = () =>
  win.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
async function cost(
  times: number,
  action: (n: number) => Promise<void>,
  back?: () => Promise<void>,
): Promise<Cost> {
  let least: Cost | null = null;
  for (let n = 0; n < times; n++) {
    await painted();
    const before = await work();
    const from = performance.now();
    await action(n);
    await painted();
    const after = await work();
    const one = {
      page: after.page - before.page,
      main: after.main - before.main,
      clock: performance.now() - from,
    };
    least = least
      ? {
          page: Math.min(least.page, one.page),
          main: Math.min(least.main, one.main),
          clock: Math.min(least.clock, one.clock),
        }
      : one;
    await back?.();
  }
  if (!least) throw new Error('nothing was measured');
  return least;
}
/** For a build that has not ui/lists/far-rows.ts yet: the same put into its window, to be measured before it is built. */
async function tryFarRows(): Promise<void> {
  const made = await build({
    stdin: {
      contents: `import { followFarRows } from ${JSON.stringify(join(process.cwd(), 'src/renderer/src/ui/lists/far-rows.ts'))};
let was = ''; let list = null; let stop;
const look = () => {
  const now = document.querySelector('[data-testid="playlist-items"]');
  const layout = now?.closest('[data-playlist-layout]')?.getAttribute('data-playlist-layout') ?? '';
  if (now !== list || layout !== was) {
    stop?.(); list = now; was = layout; stop = now ? followFarRows(now, 'data-item-row') : undefined;
  }
  requestAnimationFrame(look);
};
look();`,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    write: false,
    outdir: DATA,
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  });
  const js = made.outputFiles[0]?.text ?? '';
  if (!js) throw new Error('far-rows was not bundled');
  await win.evaluate(js);
}
/** Drashti with a library of that size: how long until its playlists are there (ms). */
async function start(share: number, env: Record<string, string> = {}): Promise<number> {
  const file = join(DATA, `lib-${String(share)}.sqlite`);
  if (!existsSync(file)) {
    const db = openDatabase(file);
    fillHardLibrary(db, share);
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
  }
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-size-'));
  copyFileSync(file, join(userData, 'drashti.sqlite'));
  const from = performance.now();
  ({ app } = await launchApp(env, userData));
  win = await operatorPage(app);
  await operatorReady(win);
  await expect(win.getByTestId('playlist-tree').getByTestId('playlist-node').first()).toBeVisible({
    timeout: 60_000,
  });
  const ready = performance.now() - from;
  if (process.env['A31_FAR']) await tryFarRows();
  cdp = await win.context().newCDPSession(win);
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  return ready;
}
const elements = () => win.evaluate(() => document.querySelectorAll('*').length);
/**
 * The open playlist (named `name`) has `count` rows and shows them: the first at least, or (`whole`) every one with
 * every slide under it, which come after the rows, some at a time. Never an expect() in what is measured: at each look
 * that finds it not yet so, Playwright reads the whole window through as a screen reader would, a second and more of
 * the page's own time with a list of 100,000 elements.
 */
const shows = (count: number, whole: boolean, name = '') =>
  win.waitForFunction(
    ({ count, whole, name }) => {
      const list = document.querySelector<HTMLElement>('[data-testid="playlist-items"]');
      if (list?.dataset['count'] !== String(count)) return false;
      if (!(document.querySelector('[data-testid="open-playlist"]')?.textContent ?? '').includes(name))
        return false;
      const rows = list.querySelectorAll('[data-item-row]');
      if (!whole) return rows.length > 0;
      // Read through only once nothing more came since the look before: 300 rows of slides are work for the page too.
      // The slides are counted, not all that is in them: a slide's small picture is drawn near sight alone (alpha.33),
      // so while the live slide moves on under Next, those come and go without an end.
      const kept = globalThis as unknown as { held31?: number };
      const before = kept.held31;
      kept.held31 = list.querySelectorAll('[data-testid="slide-thumb"]').length;
      if (kept.held31 !== before) return false;
      return (
        rows.length === count &&
        [...rows].every((row) => {
          const said = /(\d+) slides?/u.exec(
            row.querySelector('[data-testid="item-what"]')?.textContent ?? '',
          );
          return row.querySelectorAll('[data-testid="slide-thumb"]').length >= Number(said?.[1] ?? 0);
        })
      );
    },
    { count, whole, name },
    { polling: 100, timeout: 120_000 },
  );

/**
 * A press of a tool's button until the first of its rows is there. By the mouse at the place it has now, and waited for
 * by the page itself, once a frame: a locator's click and an expect() look through the whole window several times, about
 * half of what was measured here with a list of 120,000 elements beside it.
 */
async function toolPressed(tool: 'timers' | 'messages', row: string): Promise<() => Promise<void>> {
  const box = await win.getByTestId(`tool-rail-${tool}`).boundingBox();
  if (!box) throw new Error(`the button of ${tool} is not in sight`);
  return async () => {
    await win.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await win.waitForFunction(
      ({ tool, row }) => document.querySelector(`[data-tool-body="${tool}"] [data-testid="${row}"]`),
      { tool, row },
      { polling: 'raf' },
    );
  };
}

const figures = new Map<number, Record<string, Cost>>();
const held = new Map<number, Record<string, number>>();

/** One library's window, measured whole: what is over its limits is said, and the next one is measured all the same. */
const measured = (share: number) =>
  test.step(`${String(hardSizes(share).presentations)} presentations and ${String(hardSizes(share).playlists)} playlists of ${String(ROWS_EACH)} rows`, async () => {
    try {
      const ready = await start(share);
      const tree = win.getByTestId('playlist-tree');
      const nodes = tree.getByTestId('playlist-node');
      const took: Record<string, Cost> = {};
      const drawn: Record<string, number> = { 'at the start': await elements() };

      const sheet = win.getByTestId('library-sheet');
      const rows = sheet.getByTestId('presentation-row');
      took['the library opens'] = await cost(
        3,
        async () => {
          await openLibrary(win);
          await expect(rows.first()).toBeVisible();
        },
        async () => {
          await win.getByTestId('library-close').click();
          await expect(sheet).toHaveCount(0);
        },
      );
      await openLibrary(win);
      await expect(rows.first()).toBeVisible();
      const turn = async (testId: string) => {
        const box = await win.getByTestId(testId).boundingBox();
        if (!box) throw new Error(`${testId} is not there to scroll`);
        await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        const all = await cost(3, async (n) => {
          for (let i = 0; i < 20; i++) {
            await win.mouse.wheel(0, n % 2 ? -900 : 900);
            await painted();
          }
        });
        return { page: all.page / 20, main: all.main / 20, clock: all.clock / 20 };
      };
      took['the library scrolled, a turn of the wheel'] = await turn('presentation-list');
      drawn['the library'] = await elements();
      const search = win.getByTestId('library-search');
      const hits = sheet.getByTestId('search-hit');
      // The last presentation there is, found by its number: one hit, whatever the size.
      const last = String(hardSizes(share).presentations - 1).padStart(5, '0');
      const typed = await cost(
        3,
        async () => {
          await search.pressSequentially(last);
          await expect(hits).toHaveCount(1);
          await expect(hits).toContainText(last);
        },
        async () => {
          await search.fill('');
          await expect.poll(() => rows.count()).toBeGreaterThan(5);
        },
      );
      took['a key of a search'] = { page: typed.page / 5, main: typed.main / 5, clock: typed.clock / 5 };
      await win.getByTestId('library-close').click();
      await expect(sheet).toHaveCount(0);

      const items = win.getByTestId('playlist-items');
      const open = async (n: number) => {
        const node = nodes.nth(n);
        const name = (await node.getByTestId('playlist-node-name').textContent()) ?? '';
        await node.click();
        await shows(ROWS_EACH, false, name.trim());
      };
      took['a playlist opens'] = await cost(4, (n) => open(n % 2 ? 2 : 3));
      await shows(ROWS_EACH, true);
      took['a playlist scrolled, a turn of the wheel'] = await turn('playlist-items');
      drawn['a playlist open'] = await elements();
      await items.evaluate((el) => {
        el.scrollTop = 0;
      });
      /** The rows of the open playlist, as Drashti has them. */
      const openId = await win.evaluate(
        async (name) => {
          const flat = (
            all: { id: string; name: string; children?: unknown }[],
          ): { id: string; name: string }[] =>
            all.flatMap((n) => [n, ...flat((n.children as typeof all | undefined) ?? [])]);
          const tree = await (globalThis as PageGlobals).drashti.playlists.tree();
          return (
            flat(tree as unknown as { id: string; name: string }[]).find((n) => name.includes(n.name))?.id ??
            ''
          );
        },
        (await win.getByTestId('open-playlist').textContent()) ?? '',
      );
      expect(openId).not.toBe('');
      const ids = () =>
        win.evaluate(
          async (id) =>
            (await (globalThis as PageGlobals).drashti.playlists.items(id)).map((i) => ({
              id: i.id,
              label: 'name' in i && typeof i.name === 'string' ? i.name : '',
            })),
          openId,
        );
      const firstRow = () => items.locator('[data-item-row]').first().getAttribute('data-item-row');
      took['a row moved from the end to the start'] = await cost(3, async () => {
        const moved = (await ids()).at(-1)?.id ?? '';
        await win.evaluate(
          async ({ openId, moved }) => {
            const done = await (globalThis as PageGlobals).drashti.playlists.moveItems(openId, [moved], 0);
            if (!done.ok) throw new Error(done.message);
          },
          { openId, moved },
        );
        await expect.poll(firstRow).toBe(moved);
      });
      const some = (await ids()).slice(50, 150).map((i) => i.id);
      const change = (what: 'removeItems' | 'restoreItems', count: number) => async () => {
        await win.evaluate(
          async ({ what, some }) => {
            const done = await (globalThis as PageGlobals).drashti.playlists[what](some);
            if (!done.ok) throw new Error(done.message);
          },
          { what, some },
        );
        await shows(count, true);
      };
      const out = change('removeItems', ROWS_EACH - 100);
      const back = change('restoreItems', ROWS_EACH);
      took['a hundred rows taken out'] = await cost(3, out, back);
      await out();
      took['a hundred rows put back'] = await cost(3, back, out);
      await back();

      const gone = await nodes.nth(5).getByTestId('playlist-node-name').textContent();
      const goneId = await win.evaluate(
        async (name) => {
          const tree = await (globalThis as PageGlobals).drashti.playlists.tree();
          return (tree as unknown as { id: string; name: string }[]).find((n) => n.name === name)?.id ?? '';
        },
        (gone ?? '').trim(),
      );
      expect(goneId).not.toBe('');
      const named = tree.getByText((gone ?? '').trim(), { exact: true });
      const list = (what: 'remove' | 'restore', there: number) => async () => {
        await win.evaluate(
          async ({ what, goneId }) => {
            const done = await (globalThis as PageGlobals).drashti.playlists[what]([goneId]);
            if (!done.ok) throw new Error(done.message);
          },
          { what, goneId },
        );
        await expect(named).toHaveCount(there);
      };
      took['a playlist deleted'] = await cost(3, list('remove', 0), list('restore', 1));
      await list('remove', 0)();
      took['a playlist put back'] = await cost(3, list('restore', 1), list('remove', 0));
      await list('restore', 1)();

      const toAudio = () => openSection(win, 'audio');
      await toAudio();
      took['the timers open'] = await cost(3, await toolPressed('timers', 'timer-row'), toAudio);
      await openSection(win, 'timers');
      drawn['the timers'] = await elements();
      took['the messages open'] = await cost(3, await toolPressed('messages', 'message-row'), toAudio);
      await openSection(win, 'messages');
      drawn['the messages'] = await elements();

      figures.set(share, took);
      held.set(share, drawn);
      const line = (name: string, c: Cost) =>
        `${name}: page ${c.page.toFixed(1)} ms, main ${c.main.toFixed(1)} ms, clock ${c.clock.toFixed(0)} ms`;
      writeFileSync(
        join(OUT, `window-${String(share)}.txt`),
        [
          `ready ${ready.toFixed(0)} ms after its start`,
          ...Object.entries(took).map(([name, c]) => line(name, c)),
          ...Object.entries(drawn).map(([name, n]) => `${name}: ${String(n)} elements`),
          '',
        ].join('\n'),
      );
      await win.screenshot({ path: join(OUT, `window-${String(share)}.png`) });
      const over = Object.entries(took).flatMap(([name, c]) => {
        const most = LIMITS[name];
        return !most || c.page > most.page || c.main > most.main ? [line(name, c)] : [];
      });
      expect.soft(over, 'more work than its limit').toEqual([]);
      expect
        .soft(
          Object.entries(drawn).filter(([, n]) => n > MOST_ELEMENTS),
          'a list drawn whole, not what is in view of it',
        )
        .toEqual([]);
    } finally {
      await app.close();
    }
  });

test('a library of each size: every action within its limit, and none whose work grows with the square', async () => {
  test.setTimeout(1_800_000 * SHARES.length);
  for (const share of SHARES) await measured(share);
  const sizes = [...figures.keys()].sort((a, b) => a - b);
  if (sizes.length < 2) return; // One size alone was asked for.
  const [small = 0, large = 0] = sizes.slice(-2);
  const times = large / small;
  // Between what grows with the size and what grows with its square; under 40 ms the measuring itself is as much.
  const most = times * Math.sqrt(times);
  const grown = Object.entries(figures.get(large) ?? {}).flatMap(([name, now]) => {
    const was = figures.get(small)?.[name];
    return (['page', 'main'] as const).flatMap((where) =>
      was && now[where] > 40 && now[where] > Math.max(15, was[where]) * most
        ? [
            `${name}, ${where}: ${was[where].toFixed(1)} ms at ${String(small)}, ${now[where].toFixed(1)} ms at ${String(large)}`,
          ]
        : [],
    );
  });
  expect(grown).toEqual([]);
});

/** A piece of work that is always the same (ms of the page's processor time): how slow this computer is just now. */
async function yardstick(): Promise<number> {
  const { page } = await cost(3, () =>
    win.evaluate(() => {
      let n = 0;
      for (let i = 0; i < 60_000_000; i++) n = (n * 31 + i) | 0;
      document.documentElement.dataset['yardstick'] = String(n);
    }),
  );
  return page;
}
/** What the page did in `action`, by function: the dearest by their own time, and by all they called (ms). */
async function profiled(name: string, action: () => Promise<void>): Promise<string> {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  await action();
  await painted();
  const { profile } = await cdp.send('Profiler.stop');
  writeFileSync(join(OUT, `${name}.cpuprofile`), JSON.stringify(profile));
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
  const own = new Map<number, number>();
  (profile.samples ?? []).forEach((id, i) =>
    own.set(id, (own.get(id) ?? 0) + (profile.timeDeltas?.[i] ?? 0) / 1000),
  );
  const said = (id: number) => {
    const { functionName, url, lineNumber } = nodes.get(id)?.callFrame ?? {
      functionName: '',
      url: '',
      lineNumber: 0,
    };
    return `${functionName || '(no name)'} ${url.split('/').at(-1) ?? ''}:${String(lineNumber + 1)}`;
  };
  const [self, whole] = [new Map<string, number>(), new Map<string, number>()];
  const add = (to: Map<string, number>, key: string, ms: number) => to.set(key, (to.get(key) ?? 0) + ms);
  const walk = (id: number, above: ReadonlySet<string>): number => {
    const key = said(id);
    const mine = own.get(id) ?? 0;
    const inside = above.has(key) ? above : new Set([...above, key]);
    const all = mine + (nodes.get(id)?.children ?? []).reduce((sum, child) => sum + walk(child, inside), 0);
    add(self, key, mine);
    if (!above.has(key)) add(whole, key, all);
    return all;
  };
  const [root] = profile.nodes;
  if (root) walk(root.id, new Set());
  const top = (of: Map<string, number>) =>
    [...of]
      .filter(([key]) => !/^\((?:root|idle|program)\)/u.test(key))
      .sort(([, a], [, b]) => b - a)
      .slice(0, 25)
      .map(([key, ms]) => `  ${ms.toFixed(0)} ${key}`)
      .join('\n');
  return `${name}\n their own:\n${top(self)}\n with all they call:\n${top(whole)}\n`;
}

interface TimelineEvent {
  name: string;
  ph: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  args?: { name?: string };
}
/** What the browser itself did on the page's main thread in `action`, by its own steps, each without those in it (ms). */
async function timeline(name: string, action: () => Promise<void>): Promise<string> {
  await painted();
  await app.evaluate(({ contentTracing }) =>
    contentTracing.startRecording({
      included_categories: [
        'devtools.timeline',
        'disabled-by-default-devtools.timeline',
        'blink',
        'cc',
        'v8',
        'disabled-by-default-v8.gc',
        'blink_gc',
        'toplevel',
        'accessibility',
      ],
      excluded_categories: ['*'],
    }),
  );
  await action();
  await painted();
  const file = await app.evaluate(({ contentTracing }) => contentTracing.stopRecording());
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: TimelineEvent[] };
  rmSync(file, { force: true });
  const page = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((w) => w.webContents.getOSProcessId()),
  );
  const mains = traceEvents.filter(
    (e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain',
  );
  const lines = mains
    .filter((m) => page.includes(m.pid))
    .map((m) => {
      const own = new Map<string, number>();
      const open: { name: string; end: number }[] = [];
      let all = 0;
      for (const e of traceEvents
        .filter((e) => e.ph === 'X' && e.pid === m.pid && e.tid === m.tid)
        .sort((a, b) => a.ts - b.ts || (b.dur ?? 0) - (a.dur ?? 0))) {
        const ms = (e.dur ?? 0) / 1000;
        while (open.length > 0 && (open.at(-1)?.end ?? 0) <= e.ts) open.pop();
        const above = open.at(-1);
        if (above) own.set(above.name, (own.get(above.name) ?? 0) - ms);
        else all += ms;
        own.set(e.name, (own.get(e.name) ?? 0) + ms);
        open.push({ name: e.name, end: e.ts + (e.dur ?? 0) });
      }
      return { all, own };
    })
    .sort((a, b) => b.all - a.all);
  const [most] = lines;
  const top = [...(most?.own ?? [])]
    .sort(([, a], [, b]) => b - a)
    .slice(0, 22)
    .map(([key, ms]) => `  ${ms.toFixed(0)} ${key}`);
  return `${name}, the browser's own steps, ${(most?.all ?? 0).toFixed(0)} ms in all\n${top.join('\n')}\n`;
}

/** The page's standstills of 50 ms and more in `action` (ms), the longest first: how long a press may wait for it. */
async function standstills(action: () => Promise<void>): Promise<number[]> {
  await painted();
  await win.evaluate(() => {
    const kept = globalThis as unknown as { long31?: number[]; longs31?: PerformanceObserver };
    kept.longs31?.disconnect();
    const long = (kept.long31 = [] as number[]);
    kept.longs31 = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) long.push(entry.duration);
    });
    kept.longs31.observe({ type: 'longtask' });
  });
  await action();
  await painted();
  // Told of in a task of its own, after the last of them.
  await painted();
  const all = await win.evaluate(() => (globalThis as unknown as { long31?: number[] }).long31 ?? []);
  return all.sort((a, b) => b - a);
}

/** How often the page worked out styles and laid itself out in `action`, and how long that and its scripts took (ms). */
async function drawnAgain(action: () => Promise<void>): Promise<string> {
  const read = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    return (name: string) => metrics.find((m) => m.name === name)?.value ?? 0;
  };
  await painted();
  const before = await read();
  const long = await standstills(action);
  const after = await read();
  const more = (name: string) => after(name) - before(name);
  const ms = (name: string) => `${(more(name) * 1000).toFixed(0)} ms`;
  return (
    `layouts ${String(more('LayoutCount'))} (${ms('LayoutDuration')}), ` +
    `styles ${String(more('RecalcStyleCount'))} (${ms('RecalcStyleDuration')}), ` +
    `scripts ${ms('ScriptDuration')}, all ${ms('TaskDuration')}; ` +
    `standstills over 100 ms: ${String(long.filter((t) => t > 100).length)}, the longest ${long
      .slice(0, 4)
      .map((t) => t.toFixed(0))
      .join(', ')} ms`
  );
}

/** The first playlists cut to these lengths: what each is, and its rows. */
const cutTo = (lengths: number[]) =>
  win.evaluate(async (lengths) => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const tree = (await playlists.tree()) as unknown as { id: string; name: string }[];
    const made: { id: string; name: string; rows: string[] }[] = [];
    for (const [i, length] of lengths.entries()) {
      const { id, name } = tree[i] ?? { id: '', name: '' };
      const all = (await playlists.items(id)).map((item) => item.id);
      if (all.length > length) {
        const done = await playlists.removeItems(all.slice(length));
        if (!done.ok) throw new Error(done.message);
      }
      made.push({ id, name, rows: all.slice(0, length) });
    }
    return made;
  }, lengths);
/** Rows of a playlist brought to its start, taken out or put back, as the window asks Main for it. */
const ask = (what: 'moveItems' | 'removeItems' | 'restoreItems', id: string, rows: string[]) =>
  win.evaluate(
    async ({ what, id, rows }) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const done = await (what === 'moveItems' ? playlists.moveItems(id, rows, 0) : playlists[what](rows));
      if (!done.ok) throw new Error(done.message);
    },
    { what, id, rows },
  );

/*
 * What a playlist costs by its own length: 30, 100 and 300 rows, most of them presentations of 20 slides, all shown.
 * A31_PROFILE=1 also writes what the page's time went into.
 */
test('a playlist of 30, 100 and 300 rows: opened, a row moved, a third taken out and put back', async () => {
  test.setTimeout(1_800_000);
  try {
    await start(Math.min(...SHARES));
    const nodes = win.getByTestId('playlist-tree').getByTestId('playlist-node');
    const items = win.getByTestId('playlist-items');
    const told: string[] = [`yardstick ${(await yardstick()).toFixed(0)} ms`];
    const LENGTHS = [3, ...(process.env['A31_LENGTHS'] ?? '30,100,300').split(',').map(Number)];
    const lists = await cutTo(LENGTHS);
    const open = async (i: number) => {
      await nodes.filter({ hasText: lists[i]?.name ?? '' }).click();
      await shows(LENGTHS[i] ?? 0, true, lists[i]?.name ?? '');
    };
    const costs: Record<string, number[]> = {};
    for (const i of LENGTHS.keys()) {
      if (i === 0) continue;
      const { id = '', rows = [] } = lists[i] ?? {};
      const length = rows.length;
      const note = (what: string, c: Cost) => {
        (costs[what] ??= []).push(c.page);
        told.push(
          `${what}, ${String(length)} rows: page ${c.page.toFixed(1)} ms, main ${c.main.toFixed(1)} ms, clock ${c.clock.toFixed(0)} ms`,
        );
      };
      await open(0);
      note(
        'opened',
        await cost(
          2,
          () => open(i),
          () => open(0),
        ),
      );
      const say = async (what: string, action: () => Promise<void>) =>
        told.push(`  ${what}, ${String(length)} rows: ${await drawnAgain(action)}`);
      const TIMES = Number(process.env['A31_TIMES'] ?? '1');
      for (let n = 0; n < TIMES; n++) {
        if (n > 0) await open(0);
        await say('opened', () => open(i));
      }
      if (process.env['A31_PROFILE'] && length > 30) {
        await open(0);
        told.push(await profiled(`opened ${String(length)}`, () => open(i)));
      }
      const there = await elements();
      told.push(`${String(length)} rows: ${String(there)} elements`);
      // Every slide is there, or these figures are of a list half drawn. (Counted among all elements until alpha.33 drew
      // a slide's small picture near sight alone.)
      const slides = await win.evaluate(
        async (id) =>
          (await (globalThis as PageGlobals).drashti.playlists.items(id)).reduce(
            (sum, item) => sum + (item.kind === 'presentation' ? (item.slideCount ?? 0) : 0),
            0,
          ),
        id,
      );
      expect(slides).toBeGreaterThan(length * 5);
      expect(await items.getByTestId('slide-thumb').count()).toBeGreaterThanOrEqual(slides);
      let last = length - 1;
      const move = async () => {
        const moved = rows[last--] ?? '';
        await ask('moveItems', id, [moved]);
        await expect
          .poll(() => items.locator('[data-item-row]').first().getAttribute('data-item-row'))
          .toBe(moved);
        await shows(length, true);
      };
      note('a row moved', await cost(2, move));
      for (let n = 0; n < TIMES; n++) await say('a row moved', move);
      if (process.env['A31_PROFILE'] && length > 30)
        told.push(await profiled(`moved ${String(length)}`, move));
      const third = rows.slice(5, 5 + Math.round(length / 3));
      const out = async () => {
        await ask('removeItems', id, third);
        await shows(length - third.length, true);
      };
      const back = async () => {
        await ask('restoreItems', id, third);
        await shows(length, true);
      };
      note('a third taken out', await cost(1, out));
      note('a third put back', await cost(1, back));
      if (process.env['A31_PROFILE'] && length > 30) {
        told.push(await profiled(`taken out ${String(length)}`, out));
        await back();
        told.push(await timeline(`taken out ${String(length)}`, out));
        told.push(await timeline(`put back ${String(length)}`, back));
        told.push(await timeline(`moved ${String(length)}`, move));
        await open(0);
        told.push(await timeline(`opened ${String(length)}`, () => open(i)));
      }
      for (let n = 0; n < TIMES; n++) {
        await say('a third taken out', out);
        await say('a third put back', back);
      }
      if (process.env['A31_PROFILE'] && length > 30) {
        await out();
        told.push(await profiled(`put back ${String(length)}`, back));
      }
      // Written as it goes: what is known by then is kept if a later step fails.
      writeFileSync(join(OUT, 'playlist-lengths.txt'), `${told.join('\n')}\n`);
    }
    told.push(`yardstick ${(await yardstick()).toFixed(0)} ms`);
    writeFileSync(join(OUT, 'playlist-lengths.txt'), `${told.join('\n')}\n`);
    // From 100 rows to 300: three times the work, and never nine.
    const at = (length: number) => LENGTHS.indexOf(length) - 1;
    const grown = Object.entries(costs).filter(
      ([, all]) => (all[at(300)] ?? 0) > 40 && (all[at(300)] ?? 0) > Math.max(15, all[at(100)] ?? 0) * 5,
    );
    expect(grown, 'grows with the square of the playlist').toEqual([]);
  } finally {
    await app.close();
  }
});

interface Traced {
  name: string;
  args: {
    elementCount?: number;
    data?: Record<string, unknown>;
  };
}
/**
 * How many elements the page worked out the style of in `action`, all told and at each time, and the rules that asked
 * for it (Chromium's own account of what it threw away, and for which part of which selector).
 */
async function restyled(
  action: () => Promise<void>,
): Promise<{ all: number; each: number[]; why: string[] }> {
  await painted();
  await app.evaluate(({ contentTracing }) =>
    contentTracing.startRecording({
      included_categories: [
        'devtools.timeline',
        'disabled-by-default-devtools.timeline',
        'disabled-by-default-devtools.timeline.invalidationTracking',
      ],
      excluded_categories: ['*'],
    }),
  );
  await action();
  await painted();
  const file = await app.evaluate(({ contentTracing }) => contentTracing.stopRecording());
  const { traceEvents } = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: Traced[] };
  rmSync(file, { force: true });
  const each = traceEvents
    .filter((e) => e.name === 'UpdateLayoutTree' && (e.args.elementCount ?? 0) > 0)
    .map((e) => e.args.elementCount ?? 0);
  const asked = new Map<string, number>();
  for (const e of traceEvents) {
    if (!e.name.endsWith('InvalidationTracking') || e.name.startsWith('Layout')) continue;
    const {
      reason,
      extraData,
      selectorPart,
      changedAttribute,
      changedClass,
      subtree,
      nodeName,
      invalidationList,
    } = e.args.data ?? {};
    const lists = Array.isArray(invalidationList)
      ? (invalidationList as { classes?: string[]; attributes?: string[]; tagNames?: string[] }[])
          .map((s) => JSON.stringify(s))
          .join(' ')
          .slice(0, 200)
      : '';
    const said = [
      reason,
      extraData,
      selectorPart,
      changedAttribute,
      changedClass,
      subtree && 'its whole subtree',
      lists,
    ]
      .filter((x) => x !== undefined && x !== '' && x !== false && x !== null)
      .map(String)
      .join(' | ');
    const key = `${e.name.replace('InvalidationTracking', '')}: ${said} on ${String(nodeName)
      .replace(/id='[^']*'/u, '')
      .slice(0, 60)}`;
    asked.set(key, (asked.get(key) ?? 0) + 1);
  }
  const why = [...asked]
    .sort(([, a], [, b]) => b - a)
    .slice(0, 40)
    .map(([key, n]) => `    ${String(n)} ${key}`);
  return { all: each.reduce((sum, n) => sum + n, 0), each, why };
}

/*
 * What a playlist's row, moved, asks the page to style: the slides whose number changed with it, and never all there is
 * in the list. By count, so the same on any computer.
 */
test('a row moved in a playlist of 30 styles the numbers under it, not the whole list', async () => {
  test.setTimeout(600_000);
  try {
    await start(Math.min(...SHARES));
    const { id, name, rows } = await win.evaluate(async () => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const [first] = (await playlists.tree()) as unknown as { id: string; name: string }[];
      if (!first) throw new Error('no playlist');
      const all = (await playlists.items(first.id)).map((item) => item.id);
      const done = await playlists.removeItems(all.slice(30));
      if (!done.ok) throw new Error(done.message);
      return { id: first.id, name: first.name, rows: all.slice(0, 30) };
    });
    const ask = (what: 'moveItems' | 'removeItems' | 'restoreItems', asked: string[]) =>
      win.evaluate(
        async ({ what, id, asked }) => {
          const { playlists } = (globalThis as PageGlobals).drashti;
          const done = await (what === 'moveItems'
            ? playlists.moveItems(id, asked, 0)
            : playlists[what](asked));
          if (!done.ok) throw new Error(done.message);
        },
        { what, id, asked },
      );
    const told: string[] = [];
    const tell = async (what: string, action: () => Promise<void>) => {
      const { all, each, why } = await restyled(action);
      told.push(`${what}: ${String(all)} styled, ${each.join(' ')}`, ...why);
      writeFileSync(join(OUT, 'restyled.txt'), `${told.join('\n')}\n`);
      return all;
    };
    const nodes = win.getByTestId('playlist-tree').getByTestId('playlist-node');
    await tell('opened', async () => {
      await nodes.filter({ hasText: name }).click();
      await shows(30, true, name);
    });
    const [there, slides] = [await elements(), await win.getByTestId('slide-thumb').count()];
    told.push(`${String(there)} elements, ${String(slides)} slides`);
    const last = rows.at(-1) ?? '';
    const moved = await tell('a row moved from the end to the start', async () => {
      await ask('moveItems', [last]);
      await win.waitForFunction(
        (last) => document.querySelector('[data-item-row]')?.getAttribute('data-item-row') === last,
        last,
      );
    });
    const ten = rows.slice(5, 15);
    await tell('ten rows taken out', async () => {
      await ask('removeItems', ten);
      await shows(20, true);
    });
    await tell('ten rows put back', async () => {
      await ask('restoreItems', ten);
      await shows(30, true);
    });
    expect(slides).toBeGreaterThan(400);
    expect(moved, `styled as a row moved over ${String(slides)} slides`).toBeLessThan(slides * 3);
  } finally {
    await app.close();
  }
});

/** What is seen of a long list at each frame: where the row under watch is drawn, how far it is wound, what has the keys. */
interface Seen {
  readonly at: number;
  readonly top: number | null;
  readonly under: string;
  readonly keys: string;
  readonly picture: boolean;
}

/*
 * While the hand is on a long list and many rows come back into it: the row that is live does not move under the mouse,
 * the keyboard stays where it was, and Next is answered between two turns of drawing.
 */
test('rows put back above the live one: nothing moves under the hand, and Next is answered meanwhile', async () => {
  test.setTimeout(900_000);
  try {
    await start(Math.min(...SHARES));
    const COUNT = Number(process.env['A31_ROWS'] ?? '300');
    const list = await win.evaluate(async (count) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const [first] = (await playlists.tree()) as unknown as { id: string; name: string }[];
      if (!first) throw new Error('no playlist');
      const all = await playlists.items(first.id);
      if (all.length > count) {
        const done = await playlists.removeItems(all.slice(count).map((item) => item.id));
        if (!done.ok) throw new Error(done.message);
      }
      const rows = all.slice(0, count).map(({ id, kind }) => ({ id, kind }));
      return { id: first.id, name: first.name, rows };
    }, COUNT);
    const ask = (what: 'moveItems' | 'removeItems' | 'restoreItems', asked: string[]) =>
      win.evaluate(
        async ({ what, id, asked }) => {
          const { playlists } = (globalThis as PageGlobals).drashti;
          const done = await (what === 'moveItems'
            ? playlists.moveItems(id, asked, 0)
            : playlists[what](asked));
          if (!done.ok) throw new Error(done.message);
        },
        { what, id: list.id, asked },
      );
    await win
      .getByTestId('playlist-tree')
      .getByTestId('playlist-node')
      .filter({ hasText: list.name })
      .click();
    await shows(COUNT, true, list.name);
    const told: string[] = [];
    const tell = (line: string) => {
      told.push(line);
      writeFileSync(join(OUT, 'under-the-hand.txt'), `${told.join('\n')}\n`);
    };

    // A slide in the middle of the list goes live by a click, and the mouse stays on it.
    const middle = list.rows.findIndex(({ kind }, i) => i > COUNT / 2 && kind === 'presentation');
    const watched = list.rows[middle]?.id ?? '';
    const slide = win.locator(`[data-item-row="${watched}"] [data-testid="slide-thumb"]`).nth(3);
    await slide.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const box = await slide.boundingBox();
    if (!box) throw new Error('the slide is not in sight');
    await win.mouse.move(box.x + 60, box.y + box.height / 2);
    await win.mouse.click(box.x + 60, box.y + box.height / 2);
    await win.waitForFunction(
      (id) =>
        document
          .querySelector(`[data-item-row="${id}"] [data-testid="slide-thumb"][aria-current]`)
          ?.getAttribute('data-index') === '3',
      watched,
    );
    /** Looks at the row at each frame until told to stop; what is under the mouse, too. */
    const watch = (selector: string) =>
      win.evaluate(
        ({ selector, x, y }) => {
          const kept = globalThis as unknown as { seen31?: Seen[]; stop31?: boolean };
          const seen: Seen[] = (kept.seen31 = []);
          kept.stop31 = false;
          const look = () => {
            const row = document.querySelector<HTMLElement>(selector);
            const under = document.elementFromPoint(x, y);
            const keys = document.activeElement;
            seen.push({
              at: performance.now(),
              top: row ? row.getBoundingClientRect().top : null,
              under: `${under?.closest('[data-item-row]')?.getAttribute('data-item-row') ?? ''} ${under?.closest('[data-index]')?.getAttribute('data-index') ?? ''}`,
              keys: `${keys?.closest('[data-item-row]')?.getAttribute('data-item-row') ?? keys?.tagName ?? ''} ${keys?.getAttribute('data-testid') ?? ''}`,
              picture: (row?.querySelector('[data-item-preview]')?.childElementCount ?? 0) > 0,
            });
            if (!kept.stop31) requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        },
        { selector, x: box.x + 60, y: box.y + box.height / 2 },
      );
    const seen = () =>
      win.evaluate(() => {
        const kept = globalThis as unknown as { seen31?: Seen[]; stop31?: boolean };
        kept.stop31 = true;
        return kept.seen31 ?? [];
      });
    const summary = (all: Seen[]) => {
      const places = [...new Set(all.map((s) => (s.top === null ? 'gone' : s.top.toFixed(0))))];
      const last = all.at(-1);
      const gaps = all
        .slice(1)
        .map((s, i) => s.at - (all[i]?.at ?? 0))
        .sort((a, b) => b - a);
      return (
        `${String(all.length)} frames, the longest wait for one ${(gaps[0] ?? 0).toFixed(0)} ms; ` +
        `its top ${places.slice(0, 12).join(' ')}; under the mouse ${[...new Set(all.map((s) => s.under))].slice(0, 6).join(', ')}; ` +
        `the keys at ${[...new Set(all.map((s) => s.keys))].slice(0, 6).join(', ')}; ends at ${String(last?.top?.toFixed(0))}`
      );
    };

    const above = list.rows.slice(5, 5 + Math.round(COUNT / 3)).map(({ id }) => id);
    const onLive = `[data-item-row="${watched}"] [data-testid="slide-thumb"][data-index="3"]`;
    await watch(onLive);
    await ask('removeItems', above);
    await shows(COUNT - above.length, true);
    tell(`${String(above.length)} rows above the live one taken out: ${summary(await seen())}`);
    await watch(onLive);
    await ask('restoreItems', above);
    await shows(COUNT, true);
    const still = await seen();
    tell(`put back: ${summary(still)}`);

    // Next, again and again, while they come back once more: how long each press waited for the page.
    await ask('removeItems', above);
    await shows(COUNT - above.length, true);
    await win.evaluate(() => {
      const kept = globalThis as unknown as { waited31?: number[] };
      const waited = (kept.waited31 = [] as number[]);
      document.addEventListener(
        'keydown',
        (e) => {
          const from = e.timeStamp;
          requestAnimationFrame(() => waited.push(performance.now() - from));
        },
        true,
      );
    });
    let coming = true;
    const all = (async () => {
      await ask('restoreItems', above);
      await shows(COUNT, true);
      coming = false;
    })();
    // Written by the loop above: eslint cannot see it change.
    const going = () => coming;
    while (going()) await win.keyboard.press('ArrowRight');
    await all;
    const waited = await win.evaluate(
      () => (globalThis as unknown as { waited31?: number[] }).waited31 ?? [],
    );
    waited.sort((a, b) => b - a);
    tell(
      `Next pressed ${String(waited.length)} times meanwhile: from the press to the next frame at most ${waited
        .slice(0, 5)
        .map((t) => t.toFixed(0))
        .join(', ')} ms`,
    );

    // The keyboard, on a row the mouse is not on: up a place by Alt and the arrow, and brought from the end by Undo.
    // Only once the last of those presses is on the page: the list follows the live slide with each.
    let up = '';
    await expect
      .poll(async () => {
        const was = up;
        up = await win.evaluate(async () => {
          const { live } = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state;
          const row = document.querySelector('[data-testid="slide-thumb"][aria-current]');
          return `${JSON.stringify(live)} ${row?.getAttribute('data-slide-id') ?? ''} ${String(row?.getBoundingClientRect().top)}`;
        });
        return up === was;
      })
      .toBe(true);
    await win.mouse.move(2, 2);
    const near = list.rows[middle + 3]?.id ?? '';
    const name = (id: string) => win.locator(`[data-item-row="${id}"] [data-testid="playlist-item"]`);
    await name(near).evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.focus();
    });
    await watch(`[data-item-row="${near}"] [data-testid="playlist-item"]`);
    await win.keyboard.press('Alt+ArrowUp');
    await win.waitForFunction(
      ({ near, was }) =>
        document.querySelector(`[data-item-row="${near}"]`)?.getAttribute('data-item-index') ===
        String(was - 1),
      { near, was: middle + 3 },
    );
    await painted();
    const lifted = await seen();
    tell(`Alt+Up: ${summary(lifted)}`);
    const keysAt = () =>
      win.evaluate(
        () => document.activeElement?.closest('[data-item-row]')?.getAttribute('data-item-row') ?? '',
      );
    expect(await keysAt(), 'the keyboard after Alt+Up').toBe(near);
    const inPlace = lifted.map((s) => s.top ?? NaN);
    expect(
      Math.max(...inPlace) - Math.min(...inPlace),
      'the row moved by Alt+Up went elsewhere in the window (px)',
    ).toBeLessThan(2);

    const last = list.rows.at(-1)?.id ?? '';
    await name(last).evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      el.focus();
    });
    await watch(`[data-item-row="${last}"] [data-testid="playlist-item"]`);
    await ask('moveItems', [last]);
    await win.waitForFunction(
      (last) => document.querySelector('[data-item-row]')?.getAttribute('data-item-row') === last,
      last,
    );
    await painted();
    tell(`the last row, with the keyboard on it, brought to the start: ${summary(await seen())}`);
    expect(await keysAt(), 'the keyboard on a row brought to the start').toBe(last);

    // From the end to the start by the mouse: the list is wound to its start with the row in the hand.
    const dragged = list.rows.at(-2)?.id ?? '';
    await name(dragged).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const from = await name(dragged).boundingBox();
    if (!from) throw new Error('the row to drag is not in sight');
    const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
    await win.mouse.move(x, y);
    await win.mouse.down();
    await win.mouse.move(x + 6, y + 6, { steps: 3 });
    await win.mouse.move(x + 14, y + 14, { steps: 3 });
    await win.getByTestId('playlist-items').evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
    const first = await name(last).boundingBox();
    if (!first) throw new Error('the first row is not in sight');
    await win.mouse.move(first.x + first.width / 2, first.y + 4, { steps: 8 });
    await watch(`[data-item-row="${dragged}"]`);
    await win.screenshot({ path: join(OUT, 'drag 0 in the hand.png') });
    await win.mouse.up();
    for (let i = 1; i <= 6; i++) await win.screenshot({ path: join(OUT, `drag ${String(i)}.png`) });
    await win.waitForFunction(
      (dragged) => document.querySelector('[data-item-row]')?.getAttribute('data-item-row') === dragged,
      dragged,
    );
    await win.screenshot({ path: join(OUT, 'drag 7 there.png') });
    const drag = await seen();
    tell(`dragged from the end to the start: ${summary(drag)}`);
    tell(`its picture was missing in ${String(drag.filter((s) => !s.picture).length)} frames`);

    const tops = still.flatMap((s) => (s.top === null ? [] : [s.top]));
    expect(Math.max(...tops) - Math.min(...tops), 'the live row moved under the mouse (px)').toBeLessThan(2);
    expect(waited.length).toBeGreaterThan(3);
    expect(drag.filter((s) => !s.picture)).toEqual([]);
  } finally {
    await app.close();
  }
});

test('rows out of sight keep their place in every view, and Find, the keyboard and a screen reader reach them', async () => {
  test.setTimeout(600_000);
  try {
    await start(Math.min(...SHARES));
    const COUNT = 60;
    const { name, last } = await win.evaluate(async (count) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const [first] = (await playlists.tree()) as unknown as { id: string; name: string }[];
      if (!first) throw new Error('no playlist');
      const all = await playlists.items(first.id);
      const done = await playlists.removeItems(all.slice(count).map((item) => item.id));
      if (!done.ok) throw new Error(done.message);
      const last = all.slice(0, count).findLast(({ kind }) => kind === 'presentation');
      return { name: first.name, last: last?.id ?? '' };
    }, COUNT);
    await win.getByTestId('playlist-tree').getByTestId('playlist-node').filter({ hasText: name }).click();
    await shows(COUNT, true, name);
    const open = win.getByTestId('open-playlist');
    const list = win.getByTestId('playlist-items');
    /** The rows left out, once they are the ones out of sight; and each row's place with them and with none left out. */
    const places = async () => {
      await win.waitForFunction(() => {
        const list = document.querySelector('[data-testid="playlist-items"]');
        const pane = list?.getBoundingClientRect();
        if (!list || !pane) return false;
        return [...list.querySelectorAll('[data-item-row]')].every((row) => {
          const at = row.getBoundingClientRect();
          const away = Math.max(pane.top - at.bottom, at.top - pane.bottom);
          return away < pane.height + 1 || at.height <= 160 || row.hasAttribute('data-far');
        });
      });
      return list.evaluate((list) => {
        const all = [...list.querySelectorAll<HTMLElement>('[data-item-row]')];
        const tops = () => [...all.map((row) => row.offsetTop), list.scrollHeight];
        const left = all.filter((row) => row.hasAttribute('data-far'));
        const before = tops();
        for (const row of left) row.style.contain = 'none';
        const whole = tops();
        for (const row of left) row.style.contain = 'strict';
        return { left: left.length, moved: before.filter((top, i) => Math.abs(top - (whole[i] ?? 0)) > 1) };
      });
    };
    const inSight = (row: ReturnType<typeof win.locator>) =>
      row.evaluate((el) => {
        const pane = el.closest('[data-testid="playlist-items"]')?.getBoundingClientRect();
        const at = el.getBoundingClientRect();
        return pane !== undefined && at.top >= pane.top - 1 && at.bottom <= pane.bottom + 1;
      });
    /** What a screen reader has of the slides: their names, in order. */
    const heard = async () => {
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      return nodes
        .filter((node) => !node.ignored && node.role?.value === 'button')
        .map((node) => String(node.name?.value))
        .filter((name) => name.includes('Placeholder line'));
    };
    /** None left out for a moment, and those again. */
    const unfar = (none: boolean) =>
      list.evaluate((list, none) => {
        for (const row of list.querySelectorAll<HTMLElement>('[data-far]'))
          row.style.contain = none ? 'none' : 'strict';
      }, none);
    const deck = win.locator(`[data-item-row="${last}"]`);
    const slide = deck.getByTestId('slide-thumb').nth(4);
    /** The one slide, as the browser tells a screen reader of it when asked for it alone. */
    const ofSlide = async () => {
      const { result } = await cdp.send('Runtime.evaluate', {
        expression: `document.querySelectorAll('[data-item-row="${last}"] [data-testid="slide-thumb"]')[4]`,
      });
      const { nodes } = await cdp.send('Accessibility.getPartialAXTree', {
        ...(result.objectId === undefined ? {} : { objectId: result.objectId }),
        fetchRelatives: false,
      });
      return nodes;
    };
    for (const view of ['list', 'grid', 'cards'] as const) {
      if (view !== 'list') await chooseView(open, view);
      await list.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
      const { left, moved } = await places();
      expect(left, `${view}: rows left out`).toBeGreaterThan(COUNT / 2);
      expect(moved, `${view}: rows elsewhere than with none left out`).toEqual([]);

      const spoken = await heard();
      await unfar(true);
      const spokenWhole = await heard();
      await unfar(false);
      writeFileSync(
        join(OUT, `heard, ${view}.json`),
        JSON.stringify({ spoken, spokenWhole, slide: await ofSlide() }, null, 1),
      );
      expect(spokenWhole.length, `${view}: a screen reader's slides`).toBeGreaterThan(COUNT * 5);
      expect(spoken, `${view}: a screen reader's rows, with those out of sight left out`).toEqual(
        spokenWhole,
      );

      await slide.focus();
      await expect(slide, `${view}: the keyboard on it`).toBeFocused();
      expect(await inSight(slide), `${view}: focused, it is in sight`).toBe(true);
      await list.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
      await places();

      const words = (await slide.getByTestId('slide-line').textContent()) ?? '';
      await open.getByRole('button', { name: 'Find in playlist', exact: true }).click();
      const find = open.getByRole('textbox', { name: 'Find in playlist', exact: true });
      await find.fill(words);
      await expect(slide, `${view}: found`).toHaveAttribute('data-found', 'true');
      await painted();
      expect(await inSight(slide), `${view}: found, it is in sight`).toBe(true);
      await win.screenshot({ path: join(OUT, `found, ${view}.png`) });
      await find.press('Escape');
    }
  } finally {
    await app.close();
  }
});

/** What an operator may press at any moment, in an order in which each changes the hall. */
const PRESSES = [
  ['Next', 'ArrowRight'],
  ['Back', 'ArrowLeft'],
  ['Black-out', 'b'],
  ['Black-out off', 'b'],
  ['Clear all', 'F1'],
  ['Next after Clear all', 'ArrowRight'],
] as const;
/** From a press to the hall's frame with it, and the longest the window may stand still (ms). */
const ANSWERED = 200;
/** One hold as 100 of 300 rows go or one is dropped at the start of 300: longer than any sabha's playlist. */
const ONE_HOLD = 700;
/** The hall's film, of 30 frames a second: no two of them further apart (ms), whatever the operator's window does. */
const FILM_GAP = 120;

test('60, 100 and 300 rows: a press reaches the hall and the film there goes on while rows come and go', async () => {
  test.setTimeout(1_800_000);
  try {
    await start(Math.min(...SHARES), { DRASHTI_WINDOWED_OUTPUTS: '1' });
    await setUpScreen(win, 'Main Hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    const file = join(mkdtempSync(join(tmpdir(), 'a31-hard-size-film-')), 'Placeholder film.mp4');
    const film = { seconds: 60, width: 640, height: 360, fps: 30, h264: true };
    const [mediaId = ''] = await importAndGetIds(win, [await makeTestVideo(hall, file, film)]);
    const LENGTHS = (process.env['A31_LENGTHS'] ?? '60,100,300').split(',').map(Number);
    const lists = await cutTo(LENGTHS);
    const told: string[] = [];
    const over: string[] = [];
    const tell = (line: string) => {
      told.push(line);
      writeFileSync(join(OUT, 'at-any-moment.txt'), `${told.join('\n')}\n`);
    };
    const top = (all: number[]) =>
      [...all]
        .sort((a, b) => b - a)
        .slice(0, 5)
        .map((ms) => ms.toFixed(0))
        .join(', ');

    /** The longest between two of the film's frames in the hall while `action` runs, and how often the show changed. */
    const filmed = async (action: () => Promise<unknown>) => {
      await hall.evaluate(() => {
        const kept = globalThis as unknown as { film31?: { gaps: number[]; stop: boolean; rev: number } };
        const seen = { gaps: [] as number[], stop: false, rev: 0 };
        seen.rev = (globalThis as OutputGlobals).drashtiPaintLog?.at(-1)?.rev ?? 0;
        kept.film31 = seen;
        const video = document.querySelector('video');
        if (!video) throw new Error('no film in the hall');
        let last = 0;
        const look = (now: number) => {
          if (last > 0) seen.gaps.push(now - last);
          last = now;
          if (!seen.stop) video.requestVideoFrameCallback(look);
        };
        video.requestVideoFrameCallback(look);
      });
      await action();
      return hall.evaluate(() => {
        const seen = (globalThis as unknown as { film31: { gaps: number[]; stop: boolean; rev: number } })
          .film31;
        seen.stop = true;
        const now = (globalThis as OutputGlobals).drashtiPaintLog?.at(-1)?.rev ?? 0;
        return { gaps: seen.gaps, revs: now - seen.rev };
      });
    };
    /** From a key's press to the hall's first frame of a later state of the show (ms). */
    const pressed = async (key: string): Promise<number> => {
      const was = await hall.evaluate(() => (globalThis as OutputGlobals).drashtiPaintLog?.at(-1)?.rev ?? 0);
      const from = Date.now();
      await win.keyboard.press(key);
      const seen = await hall.waitForFunction(
        (was) => (globalThis as OutputGlobals).drashtiPaintLog?.find((p) => p.rev > was)?.wallAt,
        was,
        { timeout: 20_000 },
      );
      return Number(await seen.jsonValue()) - from;
    };
    const filmOn = async () => {
      await win.evaluate(async (mediaId) => {
        await (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
        });
      }, mediaId);
      await hall.waitForFunction(() => {
        const video = document.querySelector('video');
        return video !== null && !video.paused && video.currentTime > 0.5;
      });
    };

    for (const { id, name, rows } of lists) {
      const count = rows.length;
      const third = rows.slice(5, 5 + Math.round(count / 3));
      await win.getByTestId('playlist-tree').getByTestId('playlist-node').filter({ hasText: name }).click();
      await shows(count, true, name);
      const slide = win
        .locator(`[data-item-row="${rows[Math.floor(count / 2) + 2] ?? ''}"] [data-testid="slide-thumb"]`)
        .nth(3);
      await slide.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await slide.click();
      await expect(slide).toHaveAttribute('aria-current', 'true');
      // A deck stands first from now on, for the next to be dropped before.
      let end = count - 1;
      await ask('moveItems', id, [rows[end] ?? '']);
      const names = (row: string) => win.locator(`[data-item-row="${row}"] [data-testid="playlist-item"]`);
      const isFirst = (row: string) =>
        win.waitForFunction(
          (row) => document.querySelector('[data-item-row]')?.getAttribute('data-item-row') === row,
          row,
        );
      await isFirst(rows[end] ?? '');
      /** `begun`: from now on a key reaches the page, which none does while a row is in the hand. */
      const ACTIONS: [name: string, hold: number, go: (begun?: () => void) => Promise<void>][] = [
        [
          `${String(third.length)} rows taken out`,
          count > 100 ? ONE_HOLD : ANSWERED,
          async (begun) => {
            begun?.();
            await ask('removeItems', id, third);
            await shows(count - third.length, true, name);
          },
        ],
        [
          'they come back',
          ANSWERED,
          async (begun) => {
            begun?.();
            await ask('restoreItems', id, third);
            await shows(count, true, name);
          },
        ],
        [
          'a row dropped at the start',
          count > 100 ? ONE_HOLD : ANSWERED,
          async (begun) => {
            await win.mouse.up();
            begun?.();
            await isFirst(rows[end] ?? '');
            await painted();
          },
        ],
      ];
      /** The row that `end` counts down to, taken from the end of the list to its start by the mouse, and held there. */
      const lift = async () => {
        end -= 1;
        const row = names(rows[end] ?? '');
        await row.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const from = await row.boundingBox();
        if (!from) throw new Error('the row to drag is not in sight');
        const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
        await win.mouse.move(x, y);
        await win.mouse.down();
        await win.mouse.move(x + 6, y + 6, { steps: 3 });
        await win.mouse.move(x + 14, y + 14, { steps: 3 });
        await win
          .getByTestId('playlist-items')
          .evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }));
        const first = await win
          .locator('[data-item-row] [data-testid="playlist-item"]')
          .first()
          .boundingBox();
        if (!first) throw new Error('the first row is not in sight');
        await win.mouse.move(first.x + first.width / 2, first.y + 4, { steps: 8 });
      };
      const said = (what: string, ms: number, most: number) => {
        if (ms > most) over.push(`${String(count)} rows, ${what}: ${ms.toFixed(0)} ms, not ${String(most)}`);
      };
      for (let round = 1; round <= 3; round++) {
        // Left alone: how long the window stands still, and whether the hall's film goes on.
        await filmOn();
        const from = await hall.evaluate(() => performance.now());
        const rest = await filmed(() =>
          hall.waitForFunction((from) => performance.now() - from > 2000, from),
        );
        if (round === 1)
          tell(
            `${String(count)} rows, at rest: between two of the film's frames ${top(rest.gaps)} ms; the show changed ${String(rest.revs)} times`,
          );
        for (const [what, hold, go] of ACTIONS) {
          if (what.includes('dropped')) await lift();
          let long: number[] = [];
          const { gaps, revs } = await filmed(async () => {
            long = await standstills(go);
          });
          tell(
            `${String(count)} rows, ${what}: the window stood ${top(long)} ms; between two of the film's frames ${top(gaps)} ms (${String(gaps.length)} of them); the show changed ${String(revs)} times`,
          );
          said(`${what}: the window stood still`, long[0] ?? 0, hold);
          said(`${what}: the hall's film stood`, Math.max(0, ...gaps), FILM_GAP);
          expect(gaps.length, 'frames of the film').toBeGreaterThan(3);
        }
        // The same with an operator who presses all the time, one press after the other's answer.
        for (const [what, hold, go] of ACTIONS) {
          if (what.includes('dropped')) await lift();
          const traced = process.env['A31_TRACE'] === '1' && what === 'they come back';
          if (traced)
            await app.evaluate(({ contentTracing }) =>
              contentTracing.startRecording({
                included_categories: [
                  'toplevel',
                  'devtools.timeline',
                  'v8',
                  'blink.user_timing',
                  'mojom',
                  'ipc',
                ],
              }),
            );
          let going = true;
          let done = Promise.resolve();
          await new Promise<void>((begun) => {
            done = go(begun).finally(() => {
              going = false;
            });
          });
          const isGoing = () => going;
          const waits: [name: string, ms: number][] = [];
          for (let n = 0; isGoing() || n % PRESSES.length !== 0; n++) {
            const [name, key] = PRESSES[n % PRESSES.length] ?? PRESSES[0];
            waits.push([name, await pressed(key)]);
          }
          await done;
          if (traced)
            await app.evaluate(
              ({ contentTracing }, to) => contentTracing.stopRecording(to),
              join(OUT, `back ${String(count)} round ${String(round)}.trace.json`),
            );
          const slow = waits.filter(([, ms]) => ms > ANSWERED).sort(([, a], [, b]) => b - a);
          tell(
            `${String(count)} rows, ${what}, ${String(waits.length)} presses: to the hall ${top(waits.map(([, ms]) => ms))} ms${slow.map(([name, ms]) => `; ${name} ${ms.toFixed(0)}`).join('')}`,
          );
          // Of a hold that is allowed one press may wait for its end, no other.
          for (const [n, [name, ms]] of slow.entries())
            said(`${what}: ${name} pressed`, ms, n === 0 ? hold : ANSWERED);
        }
      }
    }
    expect(over, 'over the limits').toEqual([]);
  } finally {
    await app.close();
  }
});

/** What one of the page's watchers of changes did: how often it was called, how often it searched, and through how much. */
interface Watcher {
  calls: number;
  searches: number;
  elements: number;
  boxes: number;
}
type WatchersGlobals = typeof globalThis & { watchers31?: Record<string, Watcher> };

/** Every MutationObserver of the page counts what it (and the frame it asks for) searches through. */
function countWatchers(): void {
  const all: Record<string, Watcher> = {};
  (globalThis as WatchersGlobals).watchers31 = all;
  let now: string | null = null;
  const as = <A extends unknown[]>(key: string | null, work: (...given: A) => unknown) =>
    function (this: unknown, ...given: A) {
      const before = now;
      now = key;
      try {
        return work.apply(this, given);
      } finally {
        now = before;
      }
    };
  const of = (key: string) => (all[key] ??= { calls: 0, searches: 0, elements: 0, boxes: 0 });
  const Native = globalThis.MutationObserver;
  globalThis.MutationObserver = class extends Native {
    constructor(heard: MutationCallback) {
      const from = (new Error().stack ?? '').split('\n')[2]?.replace(/^.*\/(?=[^/]+$)/u, '') ?? '';
      const key = `${from} ${heard.toString().replace(/\s+/gu, ' ').slice(0, 90)}`;
      super(
        as(key, function (this: unknown, records: MutationRecord[], observer: MutationObserver) {
          of(key).calls++;
          heard.call(observer, records, observer);
        }),
      );
    }
  };
  const frame = globalThis.requestAnimationFrame.bind(globalThis);
  globalThis.requestAnimationFrame = (draw) => frame(now === null ? draw : as(now, draw));
  for (const kind of [Document.prototype, Element.prototype] as { querySelectorAll: unknown }[]) {
    const search = kind.querySelectorAll as (this: ParentNode, asked: string) => NodeListOf<Element>;
    kind.querySelectorAll = function (this: Document | Element, asked: string) {
      if (now !== null) {
        const one = of(now);
        one.searches++;
        one.elements += this.getElementsByTagName('*').length;
      }
      return search.call(this, asked);
    };
  }
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own element below
  const box = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    if (now !== null) of(now).boxes++;
    return box.call(this);
  };
}

/*
 * What watches the window for changes is asked at every one of them, in every window: none may look through the whole
 * window for it (ui/lists/scroll-edges.ts did, at every few rows a playlist drew).
 */
test('no watcher of the window searches the whole of it at each change', async () => {
  test.setTimeout(600_000);
  try {
    await start(Math.min(...SHARES));
    const lengths = [30, 100];
    const names = await win.evaluate(async (lengths) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const tree = (await playlists.tree()) as unknown as { id: string; name: string }[];
      const names: string[] = [];
      for (const [i, length] of lengths.entries()) {
        const one = tree[i];
        if (!one) throw new Error('no playlist');
        const items = await playlists.items(one.id);
        const done = await playlists.removeItems(items.slice(length).map((item) => item.id));
        if (!done.ok) throw new Error(done.message);
        names.push(one.name);
      }
      return names;
    }, lengths);
    await app.context().addInitScript(countWatchers);
    await win.reload();
    await operatorReady(win);
    const told: string[] = [];
    const worst: { what: string; watcher: string; elements: number; window: number }[] = [];
    const say = async (what: string, action: () => Promise<void>) => {
      await painted();
      await win.evaluate(() => {
        const all = (globalThis as WatchersGlobals).watchers31 ?? {};
        for (const key of Object.keys(all)) Reflect.deleteProperty(all, key);
      });
      await action();
      await painted();
      const [all, held] = await win.evaluate(
        () =>
          [
            (globalThis as WatchersGlobals).watchers31 ?? {},
            document.getElementsByTagName('*').length,
          ] as const,
      );
      told.push(`${what} (${String(held)} elements in the window)`);
      for (const [watcher, { calls, searches, elements, boxes }] of Object.entries(all).sort(
        ([, a], [, b]) => b.elements - a.elements || b.boxes - a.boxes || b.calls - a.calls,
      )) {
        if (searches + boxes > 0 || calls > 20)
          told.push(
            `  called ${String(calls)}, searched ${String(searches)} times through ${String(elements)}, boxes ${String(boxes)}: ${watcher}`,
          );
        worst.push({ what, watcher, elements, window: held });
      }
      writeFileSync(join(OUT, 'watchers.txt'), `${told.join('\n')}\n`);
    };
    for (const [i, length] of lengths.entries()) {
      const rows = `${String(length)} rows`;
      await say(`a playlist of ${rows} opened`, async () => {
        await win
          .getByTestId('playlist-tree')
          .getByTestId('playlist-node')
          .filter({ hasText: names[i] ?? '' })
          .first()
          .click();
        await shows(length, true, names[i]);
      });
      const slides = win.locator('[data-item-row] [data-testid="slide-thumb"]');
      await say(`a slide clicked, ${rows}`, async () => {
        await slides.nth(0).click();
        await win.waitForFunction(() => document.querySelector('[data-testid="slide-thumb"][aria-current]'));
      });
      for (const n of [1, 2])
        await say(`Next, the ${n === 1 ? 'first' : 'second'} time, ${rows}`, async () => {
          await win.keyboard.press('ArrowRight');
          await win.waitForFunction(
            (n) =>
              document
                .querySelector('[data-testid="slide-thumb"][aria-current]')
                ?.getAttribute('data-index') === String(n),
            n,
          );
        });
      if (i === 0) await say(`the timers opened, ${rows}`, () => openSection(win, 'timers'));
    }
    // Only a list that opens is new as a whole; what a Next, a click or a tool changes is a few parts of the window.
    const whole = worst.filter(
      ({ what, elements, window }) => !what.startsWith('a playlist') && elements >= window / 2,
    );
    expect(whole, 'a watcher searched the whole window for a small change').toEqual([]);
  } finally {
    await app.close();
  }
});
