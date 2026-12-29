import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { makeTestPdf } from '../../../src/main/import/testing/make-pdf';
import { makeTestPptx } from '../../../src/main/import/testing/make-pptx';
import {
  closeLibrary,
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { oldComputer } from '../helpers/old-computer';
import { makeClip } from '../helpers/seeing/hall-looks';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Deleting, putting back, adding, moving and importing, as a hand feels them (alpha.33; the owner, 29 Dec 2026, of a
 * 2019 iMac: "opening and closing anything lags, deleting, importing evry slow"). In a window as large and as fine as
 * that iMac's, a processor three times slower, each of Main's files reached in 10 ms the first time and each flush to
 * the disk taking 40, with its library: 500 pictures and 6 presentations, 302 of them in one playlist.
 *
 * For each action, from its press (ms):
 *   answer    the next frame painted after it
 *   shown     the list has what was asked, painted
 *   free      the last long piece of the window's work is over: the next press is answered at once from here
 *   task      the longest of them, `added` the nodes put into the page
 *   settled   the last showpiece (dust, confetti) has left
 * and in Main: `sql` statements, `commits`, `flushes` waited for, `hashed` (MB on its own thread), `held` its longest
 * turn, `asked` what the windows asked of it (times, KB answered), `told` what it sent them.
 * One line each in A31_OUT. A33_ONLY=delete,import takes those; A33_JUDGE=1 judges what holds on any computer.
 */
const COMPUTER = process.env['A31_PC'] ?? 'cdp3,disk10';
const ONLY = process.env['A33_ONLY']?.split(',') ?? ['delete', 'change', 'import'];
const OUT = process.env['A31_OUT'];
const FLUSH_MS = 40;
const [PHOTOS, SMALL, IN_LIST, PAGES] = [120, 380, 300, 67];

/** Run in Main before Drashti's own code: what it asks of the library and the disk, counted. */
const COUNTED = `
const { createRequire, syncBuiltinESMExports } = require('node:module');
const g = globalThis;
const seen = (g.a33 = { on: false, sql: 0, sqlMs: 0, commits: 0, flushes: 0, hashed: 0, hashMs: 0, held: 0, by: {} });
const Database = createRequire(process.env.A33_APP + '/package.json')('better-sqlite3');
let proto = null;
const wrap = (p) => {
  proto = p;
  for (const name of ['run', 'get', 'all']) {
    const real = p[name];
    p[name] = function (...args) {
      if (!seen.on) return real.apply(this, args);
      const alone = name === 'run' && !this.database.inTransaction;
      const from = performance.now();
      try { return real.apply(this, args); }
      finally {
        const ms = performance.now() - from;
        seen.sql++; seen.sqlMs += ms;
        if (/^\\s*commit/i.test(this.source) || (alone && !/^\\s*(begin|savepoint|release|rollback)/i.test(this.source))) seen.commits++;
        const key = this.source.replace(/\\s+/g, ' ').trim().slice(0, 70);
        const one = (seen.by[key] ??= [0, 0]);
        one[0]++; one[1] += ms;
      }
    };
  }
};
const prepare = Database.prototype.prepare;
Database.prototype.prepare = function (...args) {
  const made = prepare.apply(this, args);
  if (!proto) wrap(Object.getPrototypeOf(made));
  return made;
};
const cell = new Int32Array(new SharedArrayBuffer(4));
const FLUSH = Number(process.env.A33_FLUSH_MS);
const fs = require('node:fs');
const sync = fs.fsyncSync;
fs.fsyncSync = (fd) => { sync(fd); if (seen.on) seen.flushes++; Atomics.wait(cell, 0, 0, FLUSH); };
const { Hash } = require('node:crypto');
const update = Hash.prototype.update;
Hash.prototype.update = function (data, ...rest) {
  if (!seen.on) return update.call(this, data, ...rest);
  const from = performance.now();
  const made = update.call(this, data, ...rest);
  seen.hashMs += performance.now() - from;
  seen.hashed += data.length ?? 0;
  return made;
};
syncBuiltinESMExports();
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  if (seen.on) seen.held = Math.max(seen.held, now - last - 5);
  last = now;
}, 5).unref();
`;

interface Main {
  on: boolean;
  sql: number;
  sqlMs: number;
  commits: number;
  flushes: number;
  hashed: number;
  hashMs: number;
  held: number;
  by: Record<string, [times: number, ms: number]>;
  asked: Record<string, [times: number, bytes: number, ms: number]>;
  told: Record<string, [times: number, bytes: number]>;
  began: number;
  /** What was asked and told, in its order (ms from the press on), the first 60. */
  flow: string[];
}
type MainGlobals = typeof globalThis & { a33: Main };

/** What the windows ask of Main, and what it tells them. */
const listen = (app: ElectronApplication) =>
  app.evaluate(({ ipcMain, webContents }) => {
    const watch = (globalThis as MainGlobals).a33;
    Object.assign(watch, { asked: {}, told: {}, flow: [], began: 0 });
    const note = (what: string) => {
      if (watch.flow.length < 60)
        watch.flow.push(`${String(Math.round(performance.now() - watch.began))} ${what}`);
    };
    const { serialize } = process.getBuiltinModule('node:v8');
    const size = (what: unknown) => {
      try {
        return serialize(what).byteLength;
      } catch {
        return 0;
      }
    };
    type Handler = (...args: unknown[]) => unknown;
    const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, Handler> })._invokeHandlers;
    for (const [channel, real] of handlers)
      handlers.set(channel, (...args) => {
        if (!watch.on) return real(...args);
        const from = performance.now();
        note(channel);
        const made = real(...args);
        const one = (watch.asked[channel] ??= [0, 0, 0]);
        one[0] += 1;
        one[2] += performance.now() - from;
        void Promise.resolve(made).then(
          (answer) => (one[1] += size(answer)),
          () => undefined,
        );
        return made;
      });
    const page = webContents.getAllWebContents().find((w) => !w.isDestroyed());
    if (!page) throw new Error('no window');
    const frames = Object.getPrototypeOf(page.mainFrame) as { send: Handler };
    const { send } = frames;
    frames.send = function (this: unknown, ...args: unknown[]) {
      if (watch.on) {
        const { phase } = (args[1] ?? {}) as { phase?: string };
        note(`> ${String(args[0])}${phase === undefined ? '' : ` ${phase}`}`);
        const one = (watch.told[String(args[0])] ??= [0, 0]);
        one[0] += 1;
        one[1] += size(args.slice(1));
      }
      return send.apply(this, args);
    };
  });
const mainBegins = (app: ElectronApplication) =>
  app.evaluate(() => {
    Object.assign((globalThis as MainGlobals).a33, {
      on: true,
      sql: 0,
      sqlMs: 0,
      commits: 0,
      flushes: 0,
      hashed: 0,
      hashMs: 0,
      held: 0,
      by: {},
      asked: {},
      told: {},
      began: performance.now(),
      flow: [],
    });
  });
const mainEnds = (app: ElectronApplication) =>
  app.evaluate(() => {
    const watch = (globalThis as MainGlobals).a33;
    watch.on = false;
    return watch;
  });

/** What the page shows once it is done: the `nth` of these has these words, or any is there. */
interface Wanted {
  sel: string;
  nth?: number;
  words?: string;
  gone?: true;
}
interface Seen {
  pressed: number;
  answer: number;
  shown: number;
  settled: number;
  tasks: [from: number, ms: number][];
  added: number;
  on: boolean;
}
type Watch = typeof globalThis & { a33page?: Seen };

const pageBegins = (win: Page, wanted: Wanted, atOnce: boolean) =>
  win.evaluate(
    ({ wanted, atOnce }) => {
      const seen: Seen = { pressed: 0, answer: 0, shown: 0, settled: 0, tasks: [], added: 0, on: true };
      (globalThis as Watch).a33page = seen;
      const painted = (then: () => void) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = then;
        port2.postMessage(null);
      };
      const press = () => {
        if (seen.pressed > 0) return;
        seen.pressed = performance.now();
        requestAnimationFrame(() => {
          painted(() => (seen.answer = performance.now() - seen.pressed));
        });
      };
      if (atOnce) press();
      else
        for (const kind of ['pointerdown', 'keydown'])
          addEventListener(kind, press, { capture: true, once: true });
      new PerformanceObserver((list, own) => {
        if (!seen.on) own.disconnect();
        else for (const { startTime, duration } of list.getEntries()) seen.tasks.push([startTime, duration]);
      }).observe({ type: 'longtask' });
      const changes = new MutationObserver((list) => {
        if (seen.pressed > 0)
          for (const { addedNodes } of list)
            for (const node of addedNodes)
              seen.added += node instanceof Element ? 1 + node.getElementsByTagName('*').length : 1;
      });
      changes.observe(document.body, { childList: true, subtree: true });
      const done = () => {
        const all = [...document.querySelectorAll(wanted.sel)];
        if (wanted.gone) return all.length === 0;
        const one = all[wanted.nth ?? 0];
        return one?.textContent.includes(wanted.words ?? '') ?? false;
      };
      const step = () => {
        if (!seen.on) {
          changes.disconnect();
          return;
        }
        if (seen.pressed > 0) {
          if (seen.shown === 0 && done()) {
            seen.shown = -1;
            painted(() => (seen.shown = performance.now() - seen.pressed));
          }
          if (document.querySelector('[data-showpiece]')) seen.settled = performance.now() - seen.pressed;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    { wanted, atOnce },
  );
const pageEnds = (win: Page): Promise<Seen> =>
  win.evaluate(() => {
    const seen = (globalThis as Watch).a33page;
    if (!seen) throw new Error('nothing was watched');
    seen.on = false;
    return seen;
  });

test('a hand deletes, puts back, adds, moves and imports on an older iMac', async () => {
  test.setTimeout(900_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-everyday-'));
  const counted = join(dir, 'counted.cjs');
  writeFileSync(counted, COUNTED);
  const pictures = (what: string, count: number, size: string, ext: string, seed: number): string[] => {
    const made = spawnSync(testFfmpeg() ?? 'ffmpeg', [
      ...[
        '-y',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        `testsrc2=s=${size}:r=30,noise=alls=24:allf=t:all_seed=${String(seed)}`,
      ],
      ...['-frames:v', String(count), '-q:v', '5', join(dir, `Placeholder ${what} %03d.${ext}`)],
    ]);
    if (made.status !== 0) throw new Error(made.stderr.toString());
    return Array.from({ length: count }, (_, i) =>
      join(dir, `Placeholder ${what} ${String(i + 1).padStart(3, '0')}.${ext}`),
    );
  };
  const old = oldComputer(COMPUTER);
  const { app } = await launchApp(
    {
      ...old.env,
      A33_APP: resolve(process.env['DRASHTI_E2E_APP_DIR'] ?? '.'),
      A33_FLUSH_MS: String(FLUSH_MS),
      DRASHTI_TEST_MOTION_AT_START: 'lively',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      DRASHTI_TEST_BRISK: '1',
      DRASHTI_TEST_NO_TEST_SLIDES: '1',
      DRASHTI_TEST_NO_CONVERTER: '1',
    },
    undefined,
    {},
    ['-r', counted, ...old.args, '--force-device-scale-factor=2'],
  );
  const wrong: string[] = [];
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await app.evaluate(({ BrowserWindow }) => {
      const page = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'));
      (page ?? BrowserWindow.getAllWindows()[0])?.setContentSize(2048, 1152);
    });
    const files = [
      ...pictures('small', SMALL, '160x90', 'png', 1),
      ...pictures('photo', PHOTOS, '2560x1440', 'jpg', 2),
    ];
    const media = await importAndGetIds(win, files);
    expect(media.filter((id) => id === '')).toEqual([]);
    await win.evaluate(
      async ({ media }) => {
        const d = (globalThis as PageGlobals).drashti;
        const decks: string[] = [];
        for (let i = 1; i <= 6; i++) {
          const made = await d.library.newFromWords(
            `Placeholder deck ${String(i)}`,
            Array.from({ length: 60 }, (_, k) => `Placeholder ${String(i)} ${String(k + 1)}`).join('\n\n'),
          );
          if (!made.ok) throw new Error(made.message);
          decks.push(made.id);
        }
        const list = async (name: string, items: Parameters<typeof d.playlists.addItems>[2]) => {
          const made = await d.playlists.create(name, null, false);
          if (!made.ok) throw new Error(made.message);
          const added = await d.playlists.addItems(made.ids[0] ?? '', null, items);
          if (!added.ok) throw new Error(added.message);
        };
        await list('Placeholder long', [
          ...media.map((mediaId) => ({ kind: 'media' as const, mediaId })),
          ...decks.slice(0, 2).map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        ]);
        await list(
          'Placeholder short',
          decks.slice(2, 4).map((presentationId) => ({ kind: 'presentation' as const, presentationId })),
        );
      },
      { media: media.slice(SMALL + PHOTOS - IN_LIST) },
    );
    const nodes = win.getByTestId('playlist-node');
    const long = nodes.filter({ hasText: 'Placeholder long' });
    const listOf = (count: number): Wanted => ({
      sel: `[data-testid="playlist-items"][data-count="${String(count)}"]`,
    });
    const WHOLE = IN_LIST + 2;
    await long.click();
    await expect(win.locator(listOf(WHOLE).sel)).toHaveCount(1);
    await letTimePass(win, 12_000, 'the start and the pictures brought in are over');
    await listen(app);
    await old.slow(app);
    await letTimePass(win, 2000, 'the slowed computer at rest');
    console.log(
      JSON.stringify(
        await win.evaluate(() => [
          innerWidth,
          innerHeight,
          devicePixelRatio,
          Object.entries(document.documentElement.dataset),
        ]),
      ),
    );

    const act = async (
      what: string,
      wanted: Wanted,
      go: () => Promise<unknown>,
      atOnce = false,
      most = 30_000,
    ) => {
      await letTimePass(win, 900, 'a hand between two things');
      await mainBegins(app);
      await pageBegins(win, wanted, atOnce);
      await go();
      await win.waitForFunction(() => ((globalThis as Watch).a33page?.shown ?? 0) > 0, null, {
        timeout: most,
      });
      await letTimePass(win, 2500, 'what follows it');
      const { pressed, tasks, answer, shown, settled, added } = await pageEnds(win);
      const main = await mainEnds(app);
      const mine = tasks.filter(([from, ms]) => from + ms > pressed);
      const round = (n: number) => Math.round(n);
      const line = {
        build: process.env['A31_BUILD'] ?? 'this',
        what,
        ...{ answer: round(answer), shown: round(shown), settled: round(settled), added },
        free: round(Math.max(answer, ...mine.map(([from, ms]) => from + ms - pressed))),
        task: round(Math.max(0, ...mine.map(([, ms]) => ms))),
        work: round(mine.reduce((sum, [, ms]) => sum + ms, 0)),
        ...{ sql: main.sql, sqlMs: round(main.sqlMs), commits: main.commits, flushes: main.flushes },
        ...{ hashedMB: round(main.hashed / 1e6), hashMs: round(main.hashMs), held: round(main.held) },
        asked: Object.fromEntries(
          Object.entries(main.asked).map(([k, [n, bytes, ms]]) => [
            k,
            `${String(n)}x ${String(round(bytes / 1000))}KB ${String(round(ms))}ms`,
          ]),
        ),
        told: Object.fromEntries(
          Object.entries(main.told).map(([k, [n, bytes]]) => [
            k,
            `${String(n)}x ${String(round(bytes / 1000))}KB`,
          ]),
        ),
        flow: main.flow,
        by: Object.entries(main.by)
          .sort((a, b) => b[1][1] - a[1][1])
          .slice(0, 5)
          .map(([k, [n, ms]]) => `${String(n)}x ${String(round(ms))}ms ${k}`),
      };
      console.log(JSON.stringify(line));
      if (OUT) appendFileSync(join(OUT, 'everyday.jsonl'), `${JSON.stringify(line)}\n`);
      return line;
    };
    const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
    const undo = () => win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' }).click();
    // Never by a plain click, which puts a row up: the keyboard on it, or Shift from the first to the last.
    const some = async (list: ReturnType<Page['getByTestId']>, count: number) => {
      if (count === 1) {
        await list.first().focus();
        return;
      }
      for (const at of [0, count - 1]) await list.nth(at).click({ modifiers: ['Shift'] });
    };

    if (ONLY.includes('delete')) {
      await rows.nth(2).focus();
      const twice = await act('two rows out, one straight after the other', listOf(WHOLE - 2), async () => {
        await win.keyboard.press('Delete');
        await rows.nth(6).focus();
        await win.keyboard.press('Delete');
      });
      expect(twice.shown).toBeGreaterThan(0);
      await undo();
      await undo();
      await expect(win.locator(listOf(WHOLE).sel)).toHaveCount(1);
      for (const count of [1, 1, 20, 300]) {
        await some(rows, count);
        await act(`${String(count)} out of the playlist`, listOf(WHOLE - count), () =>
          win.keyboard.press('Delete'),
        );
        await act(`Undo of ${String(count)} out of the playlist`, listOf(WHOLE), undo);
      }
      await openLibrary(win);
      await win.getByTestId('library-tab-media').click();
      const kept = (count: number): Wanted => ({
        sel: `[data-testid="media-list"][data-count="${String(count)}"]`,
      });
      const ALL = SMALL + PHOTOS;
      const items = win.getByTestId('media-item');
      await expect(win.locator(kept(ALL).sel)).toHaveCount(1);
      // "Placeholder photo" comes first by name: all of them are in the playlist, so the question is asked.
      for (const count of [1, 20, 300]) {
        await win.getByTestId('media-list').evaluate((el) => el.scrollTo(0, 0));
        await items.first().click();
        if (count > 1) {
          await win.getByTestId('media-list').evaluate((el, n) => {
            el.scrollTo(0, (el.scrollHeight * n) / 500);
          }, count - 5);
          await win
            .locator(`[aria-posinset="${String(count)}"] [data-testid="media-item"]`)
            .click({ modifiers: ['Shift'] });
        }
        await win.keyboard.press('Delete');
        const asks = win.getByTestId('media-remove-confirm');
        await expect(asks).toBeVisible();
        await act(`${String(count)} out of the library`, kept(ALL - count), () =>
          asks.getByRole('button', { name: 'Delete' }).click(),
        );
        await act(`Undo of ${String(count)} out of the library`, kept(ALL), undo);
      }
      await closeLibrary(win);
      const short = nodes.filter({ hasText: 'Placeholder short' });
      await short.click({ button: 'right' });
      await win.getByRole('menuitem', { name: /^Delete/u }).click();
      const asks = win.getByTestId('remove-confirm');
      const left = await nodes.count();
      await act(
        'a playlist deleted',
        { sel: `[data-testid="undo-removal"]`, words: 'Placeholder short' },
        () => asks.getByRole('button', { name: /^(Delete|Remove)/u }).click(),
      );
      await expect(nodes).toHaveCount(left - 1);
      await undo();
      await expect(nodes).toHaveCount(left);
      await long.click();
      await expect(win.locator(listOf(WHOLE).sel)).toHaveCount(1);
    }

    if (ONLY.includes('change')) {
      const name = (await rows.nth(1).textContent())?.match(/Placeholder \w+ \d+/u)?.[0] ?? '';
      await rows.nth(1).focus();
      await act(
        'a row moved a place down',
        { sel: '[data-testid="open-playlist"] [data-testid="playlist-item"]', nth: 2, words: name },
        () => win.keyboard.press('Alt+ArrowDown'),
      );
      await act(
        'Undo of a row moved',
        { sel: '[data-testid="open-playlist"] [data-testid="playlist-item"]', nth: 1, words: name },
        undo,
      );
      await long.click({ button: 'right' });
      await win.getByRole('menuitem', { name: 'Rename…' }).click();
      await win.getByTestId('rename-field').fill('Placeholder longer');
      await act(
        'a playlist renamed',
        { sel: '[data-testid="playlist-title"]', words: 'Placeholder longer' },
        () => win.keyboard.press('Enter'),
      );
      await openLibrary(win);
      await win.getByTestId('library-tab-presentations').click();
      const deck = win.getByTestId('presentation-row').filter({ hasText: 'Placeholder deck 5' });
      await deck.click();
      await act('a presentation added to the playlist', listOf(WHOLE + 1), () =>
        deck.locator('..').getByTestId('add-to-playlist').first().click(),
      );
      await closeLibrary(win);
      await undo();
      await expect(win.locator(listOf(WHOLE).sel)).toHaveCount(1);
      await act(
        'an edit saved',
        {
          sel: '[data-testid="open-playlist"] [data-testid="slide-line"], [data-testid="open-playlist"] [data-testid="slide-label"]',
          words: '',
        },
        () =>
          win.evaluate(async () => {
            const { library } = (globalThis as PageGlobals).drashti;
            const id =
              (await library.listPresentations()).find((p) => p.name === 'Placeholder deck 1')?.id ?? '';
            const opened = await library.slidesForEdit(id);
            if (!opened.ok) throw new Error(opened.message);
            const words = opened.doc.groups[0]?.slides[0]?.elements.find((e) => e.kind === 'text');
            if (!words) throw new Error('no words');
            words.text = 'Placeholder edited';
            const saved = await library.saveSlides(id, opened.doc, opened.stamp);
            if (!saved.ok) throw new Error(saved.message);
          }),
        true,
      );
    }

    if (ONLY.includes('import')) {
      const bring = async (what: string, paths: string[], more: number) => {
        await app.evaluate(({ dialog }, paths) => {
          dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: paths });
        }, paths);
        const now = Number(await win.getByTestId('playlist-items').getAttribute('data-count'));
        await act(
          what,
          listOf(now + more),
          async () => {
            await win.getByTestId('playlist-add-files').click();
            const choice = win.getByRole('menuitem', { name: /files/iu }).first();
            await choice.click({ timeout: 700 }).catch(() => undefined);
          },
          false,
          120_000,
        );
      };
      const fresh = pictures('new', 63, '2560x1440', 'jpg', 3);
      await bring('one picture brought in', fresh.slice(0, 1), 1);
      await bring('another picture brought in', fresh.slice(1, 2), 1);
      const pdf = join(dir, 'Placeholder pages.pdf');
      writeFileSync(
        pdf,
        makeTestPdf(
          Array.from({ length: PAGES }, (_, i) => ({
            ...{ width: 960, height: 540, color: [3 * i, 60, 120] as [number, number, number] },
            text: `Placeholder ${String(i + 1)}`,
          })),
        ),
      );
      await bring(`a PDF of ${String(PAGES)} pages brought in`, [pdf], 1);
      const deck = join(dir, 'Placeholder talk.pptx');
      writeFileSync(
        deck,
        makeTestPptx(
          Array.from({ length: PAGES }, (_, i) => ({
            ...{ color: '203864', text: `Placeholder ${String(i + 1)}`, notes: '' },
          })),
        ),
      );
      await bring(`a deck of ${String(PAGES)} slides brought in`, [deck], 1);
      await bring('one video brought in', [makeClip(join(dir, 'Placeholder film.mp4'), 'h264', 8)], 1);
      await bring('50 pictures brought in', fresh.slice(2, 52), 50);
      const folder = join(dir, 'Placeholder folder');
      mkdirSync(folder);
      for (const [i, file] of fresh.slice(52, 62).entries())
        cpSync(file, join(folder, `Placeholder in ${String(i)}.jpg`));
      await act(
        'a folder of 10 pictures brought in',
        { sel: '[data-testid="media-list"], body' },
        () =>
          win.evaluate(async (folder) => {
            const made = await (globalThis as PageGlobals).drashti.library.importPaths([folder]);
            if (!made.ok) throw new Error(made.message);
          }, folder),
        true,
        120_000,
      );
    }
    expect(wrong).toEqual([]);
  } finally {
    await app.close();
    await old.end();
  }
});
