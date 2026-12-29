import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import type { monitorEventLoopDelay } from 'node:perf_hooks';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ImportReport } from '../../../src/shared/library/import';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slidesOf,
} from '../helpers/helpers';
import { makeSlides } from '../helpers/shows/placeholder-slides';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * alpha.33: files brought in at their worst while the hall is live: 1,500 pictures joining a followed folder at once,
 * with Next pressed every second; a followed folder that will not open; names and links no computer agrees on; Cancel
 * at a moment of its own, again and again. After each, the library holds what it should, and nothing half is left.
 *   A33_FILES=1500   how many join the followed folder
 */
const FILES = Number(process.env['A33_FILES'] ?? '1500');
/** The longest Main may stand still, and a press may take to the hall, on a busy Mac (as in slow-stick). */
const LIMIT_MS = 1000;
const LONG = 'Placeholder long kirtan';

const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-importing-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A picture of one pixel, its bytes its own. */
const picture = (own: string) =>
  Buffer.concat([
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    ),
    Buffer.from(own),
  ]);

interface Hall {
  app: ElectronApplication;
  win: Page;
  hall: Page;
  userData: string;
  temp: string;
}

async function withHall(name: string, use: (h: Hall) => Promise<void>): Promise<void> {
  const temp = join(dir, `temp-${name}`);
  mkdirSync(temp);
  const { app, userData } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
    DRASHTI_TEST_SMART_SCAN_MS: '1000',
    DRASHTI_TEST_SMART_SETTLE_MS: '500',
    TMPDIR: temp,
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await setUpPlaceholderShow(win);
    const long = await makeSlides(
      win,
      LONG,
      Array.from({ length: 200 }, (_, i) => ({ words: `Placeholder line ${String(i + 1)}` })),
      { kind: 'cut', durationMs: 0 },
    );
    await win.evaluate(
      async ({ list, id }) => {
        const { playlists } = (globalThis as PageGlobals).drashti;
        const at = (await playlists.tree()).find((p) => p.name === list)?.id ?? '';
        const added = await playlists.addItems(at, null, [{ kind: 'presentation', presentationId: id }]);
        if (!added.ok) throw new Error(added.message);
      },
      { list: PLAYLIST, id: long },
    );
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, LONG).nth(0).click();
    await expect(hall.getByText('Placeholder line 1', { exact: true })).toBeVisible();
    await use({ app, win, hall, userData, temp });
    const left = readdirSync(temp).filter((n) => /^drashti-(?!e2e|show)/u.test(n));
    expect(left, 'left in the temporary folder').toEqual([]);
    const media = join(userData, 'Media');
    expect(
      existsSync(media) ? readdirSync(media).filter((n) => n.startsWith('.importing')) : [],
      'half a copy left in the media folder',
    ).toEqual([]);
  } finally {
    await app.close();
  }
}

const views = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.playlists.smartViews());
const rowsOf = (win: Page, id: string) =>
  win.evaluate((list) => (globalThis as PageGlobals).drashti.playlists.items(list), id);
const mediaOf = (win: Page) =>
  win.evaluate(() =>
    (globalThis as PageGlobals).drashti.library.listMedia().then((m) => m.map((x) => x.name)),
  );

async function follow(win: Page, folder: string): Promise<string> {
  const id = await win.evaluate(async (path) => {
    const made = await (globalThis as PageGlobals).drashti.playlists.createSmartFrom([path]);
    return made.made[0] ?? '';
  }, folder);
  expect(id).not.toBe('');
  return id;
}

type MainTold = typeof globalThis & { a33Delay?: ReturnType<typeof monitorEventLoopDelay> };

test('Next, pressed every second as a folder of pictures joins a followed folder’s playlist, is never late', async () => {
  test.setTimeout(12 * 60_000);
  const folder = join(dir, 'Followed');
  const coming = join(dir, 'coming');
  mkdirSync(folder);
  writeFileSync(join(folder, 'Opening.png'), picture('opening'));
  for (let i = 0; i < FILES; i++) {
    const part = join(coming, `Week ${String(i % 12)}`);
    mkdirSync(part, { recursive: true });
    writeFileSync(join(part, `Placeholder ${String(i)}.png`), picture(String(i)));
  }
  await withHall('joins', async ({ app, win, hall }) => {
    const id = await follow(win, folder);
    await expect.poll(async () => (await rowsOf(win, id)).length, { timeout: 60_000 }).toBe(1);
    await app.evaluate(() => {
      const delay = process.getBuiltinModule('node:perf_hooks').monitorEventLoopDelay({ resolution: 20 });
      delay.enable();
      (globalThis as MainTold).a33Delay = delay;
    });
    for (const part of readdirSync(coming)) renameSync(join(coming, part), join(folder, part));
    const next = win.getByTestId('show-next');
    const took: number[] = [];
    const until = Date.now() + 8 * 60_000;
    let after = 0;
    // Two presses more once all have joined.
    while (after < 3 && took.length < 195 && Date.now() < until) {
      const began = Date.now();
      await next.click();
      await expect(
        hall.getByText(`Placeholder line ${String(took.length + 2)}`, { exact: true }),
      ).toBeVisible({ timeout: 30_000 });
      took.push(Date.now() - began);
      const joined = (await rowsOf(win, id)).length;
      if (joined >= FILES + 13) after++;
      // Slower towards the end of the slides, never out of them.
      const pause = took.length < 120 ? 1000 : 4000;
      await expect
        .poll(() => Date.now(), { intervals: [50], timeout: 30_000 })
        .toBeGreaterThan(began + pause);
    }
    const main = Math.round((await app.evaluate(() => (globalThis as MainTold).a33Delay?.max ?? 0)) / 1e6);
    const sorted = [...took].sort((a, b) => a - b);
    console.log(
      `${String(FILES)} pictures joining: ${String(took.length)} presses, the middle one ${String(sorted[took.length >> 1])} ms, the longest ${String(sorted.at(-1))} ms; Main stood still ${String(main)} ms at most`,
    );
    const rows = await rowsOf(win, id);
    expect(rows.filter((r) => r.kind === 'media')).toHaveLength(FILES + 1);
    expect(rows.filter((r) => r.kind === 'header')).toHaveLength(12);
    expect.soft(main, 'Main stood still, and Next with it, ms').toBeLessThan(LIMIT_MS);
    expect(sorted.at(-1), 'the longest press').toBeLessThan(LIMIT_MS);
  });
});

test('a followed folder that will not open keeps its items, with none to remove as missing', async () => {
  test.skip(process.platform === 'win32', 'a folder is closed by its mode: not on Windows');
  test.setTimeout(4 * 60_000);
  const folder = join(dir, 'Closed');
  mkdirSync(join(folder, 'Week 1'), { recursive: true });
  writeFileSync(join(folder, 'Opening.png'), picture('closed opening'));
  writeFileSync(join(folder, 'Week 1', 'Inside.png'), picture('closed inside'));
  await withHall('closed', async ({ win }) => {
    const id = await follow(win, folder);
    await expect.poll(async () => (await rowsOf(win, id)).length, { timeout: 60_000 }).toBe(3);
    const before = await rowsOf(win, id);
    const view = async () => (await views(win)).find((v) => v.playlistId === id);
    try {
      chmodSync(folder, 0o111);
      await expect.poll(async () => (await view())?.state, { timeout: 20_000 }).toBe('folder-gone');
      expect((await view())?.missing).toBe(0);
      expect(await rowsOf(win, id)).toEqual(before);
    } finally {
      chmodSync(folder, 0o755);
    }
    await expect.poll(async () => (await view())?.state, { timeout: 20_000 }).toBe('following');
    try {
      chmodSync(join(folder, 'Week 1'), 0);
      writeFileSync(join(folder, 'Later.png'), picture('closed later'));
      await expect.poll(async () => (await rowsOf(win, id)).length, { timeout: 30_000 }).toBe(4);
      expect((await view())?.missing).toBe(0);
    } finally {
      chmodSync(join(folder, 'Week 1'), 0o755);
    }
  });
});

test('names, links and twins no computer agrees on: each in once, or said in words; Cancel, again and again, leaves nothing half', async () => {
  test.skip(process.platform === 'win32', 'names Windows would refuse');
  test.setTimeout(8 * 60_000);
  const folder = join(dir, 'Odd');
  mkdirSync(folder);
  const long = `${'ક'.repeat(82)}12345.png`;
  const good = [
    long,
    'Placeholder 🙏🏽🎉.png',
    'નમૂનો ચિત્ર.png',
    'צילום לדוגמה.png',
    'Dots...png',
    ' leading and  double .png',
    "it's #1 100% & more?.png",
    'Namūnā'.normalize('NFD') + '.png',
  ];
  for (const name of good) writeFileSync(join(folder, name), picture(name));
  writeFileSync(join(folder, 'Same again.png'), picture(good[1] ?? ''));
  writeFileSync(join(folder, 'Trailing dot.png.'), picture('dot'));
  writeFileSync(join(folder, 'Trailing space.png '), picture('space'));
  writeFileSync(join(folder, 'Closed.png'), picture('closed'));
  chmodSync(join(folder, 'Closed.png'), 0);
  symlinkSync(folder, join(folder, 'Round again'));
  symlinkSync(join(folder, 'Loop.png'), join(folder, 'Loop.png'));
  symlinkSync(join(dir, 'nowhere.png'), join(folder, 'Gone.png'));
  await withHall('odd', async ({ win }) => {
    const had = new Set(await mediaOf(win));
    const bring = (path: string, cancelAfter: number | null) =>
      win.evaluate(
        async ({ from, after }) => {
          const { library } = (globalThis as PageGlobals).drashti;
          const off = library.onImportProgress((p) => {
            if (after !== null && p.phase === 'importing' && p.done >= after)
              void library.cancelImport(p.runId);
          });
          try {
            const r = await library.importPaths([from]);
            return r.ok ? await library.getImportReport(r.run.id) : { failed: r.message };
          } finally {
            off();
          }
        },
        { from: path, after: cancelAfter },
      );
    const report = (await bring(folder, null)) as ImportReport;
    const names = (await mediaOf(win)).filter((n) => !had.has(n));
    expect(names.map((n) => n.normalize('NFC')).sort()).toEqual(good.map((n) => n.normalize('NFC')).sort());
    const outcome = (name: string) =>
      report.items.find((i) => i.sourcePath.normalize('NFC') === join(folder, name).normalize('NFC'));
    for (const name of good) expect(outcome(name)?.outcome, name).toBe('imported');
    expect(outcome('Same again.png')?.outcome).toBe('skipped');
    for (const name of ['Trailing dot.png.', 'Trailing space.png ', 'Closed.png', 'Loop.png', 'Gone.png'])
      expect(outcome(name)?.message, name).toMatch(/\w+ \w+/u);
    expect(new Set(report.items.map((i) => i.sourcePath)).size, 'each told once').toBe(report.items.length);
    console.log(report.items.map((i) => `${i.outcome}: ${i.name ?? ''}: ${i.message ?? ''}`).join('\n'));

    // Cancel at another file each time: what the report calls in is in, and the rest is not.
    for (const [round, after] of [0, 1, 3, 17, 40, 59].entries()) {
      const some = join(dir, `Cancelled ${String(round)}`);
      mkdirSync(some);
      for (let i = 0; i < 60; i++) {
        const name = `C${String(round)} ${String(i)}`;
        if (i % 2 === 0) writeFileSync(join(some, `${name}.png`), picture(name));
        else writeFileSync(join(some, `${name}.txt`), `[Verse 1]\nPlaceholder ${name}\n`);
      }
      const cut = (await bring(some, after)) as ImportReport;
      const told = cut.items.filter((i) => i.outcome === 'imported').map((i) => i.name ?? '');
      const held = await win.evaluate(
        async (of) => {
          const { library } = (globalThis as PageGlobals).drashti;
          const [media, texts] = await Promise.all([library.listMedia(), library.listPresentations()]);
          return [...media, ...texts].map((x) => x.name).filter((n) => n.startsWith(of));
        },
        `C${String(round)} `,
      );
      expect(held.sort(), `cancelled after ${String(after)}`).toEqual(told.sort());
      console.log(`Cancel after ${String(after)}: ${cut.status}, ${String(told.length)} in`);
      // Brought in again, all of it is there, once each.
      const copy = join(dir, `Again ${String(round)}`);
      cpSync(some, copy, { recursive: true });
      const whole = (await bring(copy, null)) as ImportReport;
      expect(whole.totals.failed).toBe(0);
      expect(whole.totals.imported).toBe(60 - told.length);
    }
  });
  chmodSync(join(folder, 'Closed.png'), 0o644);
});
