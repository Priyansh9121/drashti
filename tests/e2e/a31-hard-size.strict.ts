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
import { type CDPSession, type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { openDatabase } from '../../src/main/db/database';
import { fillHardLibrary, hardSizes, ROWS_EACH } from '../../src/main/db/testing/hard-library';
import {
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';

/*
 * The operator window with a library larger than any mandir's (alpha.31, the hard size tests): 3,000 presentations of
 * 60,000 slides, 2,000 songs, 500 playlists of 300 rows, 200 timers and 500 messages, at a quarter, at half and whole.
 * For each action, three times, the least of: the work of the window's page and of the main process (processor time, so
 * a busy computer changes little) and the time by the clock. An action is judged by its work, and by how that grows from
 * half to the whole: what grows with the square of the library takes four times as long, not twice.
 *   node_modules/.bin/playwright test -c tests/a31.playwright.config.ts a31-hard-size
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
/** Drashti with a library of that size: how long until its playlists are there (ms). */
async function start(share: number): Promise<number> {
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
  ({ app } = await launchApp({}, userData));
  win = await operatorPage(app);
  await operatorReady(win);
  await expect(win.getByTestId('playlist-tree').getByTestId('playlist-node').first()).toBeVisible({
    timeout: 60_000,
  });
  const ready = performance.now() - from;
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

const figures = new Map<number, Record<string, Cost>>();
const held = new Map<number, Record<string, number>>();

test.describe.configure({ mode: 'serial' });
for (const share of SHARES)
  test(`the window with ${String(hardSizes(share).presentations)} presentations and ${String(hardSizes(share).playlists)} playlists of ${String(ROWS_EACH)} rows`, async () => {
    test.setTimeout(1_800_000);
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

      took['the timers open'] = await cost(
        3,
        async () => {
          await openSection(win, 'timers');
          await expect(win.getByTestId('timer-row').first()).toBeVisible();
        },
        () => openSection(win, 'audio'),
      );
      await openSection(win, 'timers');
      drawn['the timers'] = await elements();
      took['the messages open'] = await cost(
        3,
        async () => {
          await openSection(win, 'messages');
          await expect(win.getByTestId('message-row').first()).toBeVisible();
        },
        () => openSection(win, 'audio'),
      );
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

test('no action’s work grows with the square of the library', () => {
  const sizes = [...figures.keys()].sort((a, b) => a - b);
  test.skip(sizes.length < 2, 'one size alone was measured');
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
    const lists = await win.evaluate(async (lengths) => {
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
    }, LENGTHS);
    const open = async (i: number) => {
      await nodes.filter({ hasText: lists[i]?.name ?? '' }).click();
      await shows(LENGTHS[i] ?? 0, true, lists[i]?.name ?? '');
    };
    const ask = (what: 'moveItems' | 'removeItems' | 'restoreItems', id: string, rows: string[]) =>
      win.evaluate(
        async ({ what, id, rows }) => {
          const { playlists } = (globalThis as PageGlobals).drashti;
          const done = await (what === 'moveItems'
            ? playlists.moveItems(id, rows, 0)
            : playlists[what](rows));
          if (!done.ok) throw new Error(done.message);
        },
        { what, id, rows },
      );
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
      await say('opened', () => open(i));
      if (process.env['A31_PROFILE'] && length > 30) {
        await open(0);
        told.push(await profiled(`opened ${String(length)}`, () => open(i)));
      }
      const there = await elements();
      told.push(`${String(length)} rows: ${String(there)} elements`);
      // Every slide is there, or these figures are of a list half drawn.
      expect(there).toBeGreaterThan(length * 200);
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
      await say('a row moved', move);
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
      await say('a third taken out', out);
      await say('a third put back', back);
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
