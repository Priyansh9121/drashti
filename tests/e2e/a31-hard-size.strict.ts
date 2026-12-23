import { existsSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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
        await expect(win.getByTestId('open-playlist')).toContainText(name.trim());
        await expect(items).toHaveAttribute('data-count', String(ROWS_EACH));
        await expect(items.getByTestId('playlist-item').first()).toBeVisible();
      };
      took['a playlist opens'] = await cost(4, (n) => open(n % 2 ? 2 : 3));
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
        await expect(items).toHaveAttribute('data-count', String(count));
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

/*
 * What a playlist costs by its own length: 30, 100 and 300 rows, most of them presentations of 20 slides, all shown.
 * A31_PROFILE=1 also writes what the page's time went into.
 */
test('a playlist of 30, 100 and 300 rows: opened, a row moved, ten taken out and put back', async () => {
  test.setTimeout(1_800_000);
  try {
    await start(Math.min(...SHARES));
    const nodes = win.getByTestId('playlist-tree').getByTestId('playlist-node');
    const items = win.getByTestId('playlist-items');
    const told: string[] = [`yardstick ${(await yardstick()).toFixed(0)} ms`];
    const LENGTHS = [10, 30, 100, 300];
    /** Every presentation's slides are there: they come after the rows, some at a time. */
    const whole = () =>
      win.waitForFunction(
        () => {
          const list = document.querySelector('[data-testid="playlist-items"]');
          const rows = [...(list?.querySelectorAll('[data-item-row]') ?? [])];
          return rows.every(
            (row) =>
              row.querySelector('[data-testid="slide-thumb"]') !== null ||
              row.querySelector('[data-kind="presentation"]') === null,
          );
        },
        undefined,
        { polling: 100, timeout: 120_000 },
      );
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
      await expect(win.getByTestId('open-playlist')).toContainText(lists[i]?.name ?? '');
      await expect(items).toHaveAttribute('data-count', String(LENGTHS[i]));
      await expect(items.getByTestId('playlist-item').first()).toBeVisible();
      await whole();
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
    for (const i of [1, 2, 3]) {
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
          3,
          () => open(i),
          () => open(0),
        ),
      );
      if (process.env['A31_PROFILE']) told.push(await profiled(`opened ${String(length)}`, () => open(i)));
      else await open(i);
      told.push(`${String(length)} rows: ${String(await elements())} elements`);
      let last = length - 1;
      const move = async () => {
        const moved = rows[last--] ?? '';
        await ask('moveItems', id, [moved]);
        await expect
          .poll(() => items.locator('[data-item-row]').first().getAttribute('data-item-row'))
          .toBe(moved);
        await whole();
      };
      note('a row moved', await cost(3, move));
      if (process.env['A31_PROFILE']) told.push(await profiled(`moved ${String(length)}`, move));
      const ten = rows.slice(5, 15);
      const out = async () => {
        await ask('removeItems', id, ten);
        await expect(items).toHaveAttribute('data-count', String(length - 10));
        await whole();
      };
      const back = async () => {
        await ask('restoreItems', id, ten);
        await expect(items).toHaveAttribute('data-count', String(length));
        await whole();
      };
      note('ten rows taken out', await cost(3, out, back));
      await out();
      note('ten rows put back', await cost(3, back, out));
      if (process.env['A31_PROFILE']) told.push(await profiled(`put back ${String(length)}`, back));
      else await back();
    }
    told.push(`yardstick ${(await yardstick()).toFixed(0)} ms`);
    writeFileSync(join(OUT, 'playlist-lengths.txt'), `${told.join('\n')}\n`);
    // From 100 rows to 300: three times the work, and never nine.
    const grown = Object.entries(costs).filter(
      ([, [, hundred = 0, whole = 0]]) => whole > 40 && whole > Math.max(15, hundred) * 5,
    );
    expect(grown, 'grows with the square of the playlist').toEqual([]);
  } finally {
    await app.close();
  }
});
