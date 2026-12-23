import { expect, test } from '@playwright/test';
import {
  constants,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { ImportReport } from '../../src/shared/import';
import type { PageGlobals } from './helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slidesOf,
} from './helpers';
import { makeSlides } from './placeholder-slides';
import { PLAYLIST, setUpPlaceholderShow } from './placeholder-show';

/*
 * alpha.31: Next in a live sabha while big recordings come in from a slow stick and the operator tidies the playlist.
 * The import held the library's lock while it read the next file, so an edit stopped Main, and Next with it, for up to
 * 5 seconds. Here Next is pressed every second, and every press is timed from the click to the hall's first frame with
 * its slide. By hand:
 *   DRASHTI_E2E_APP_DIR=<a build> ... playwright test -c tests/a31.playwright.config.ts e2e/a31-slow-stick
 *   A31_STICK_MBPS=15   how fast the stick is read
 */
const MBPS = Number(process.env['A31_STICK_MBPS'] ?? '15');
/** The longest a press may take to the hall: the import's part of it is a third of a second. */
const LIMIT_MS = 1000;
const SLIDES = 150;
const LONG = 'Placeholder long kirtan';

const dir = mkdtempSync(join(tmpdir(), 'drashti-slow-stick-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** The build, whose import reads what is under "slow-stick" as slowly as such a stick is read. */
function onSlowStick(build: string): string {
  const copy = join(dir, 'app');
  mkdirSync(copy);
  for (const name of readdirSync(build))
    if (name === 'out')
      cpSync(join(build, name), join(copy, name), { recursive: true, mode: constants.COPYFILE_FICLONE });
    else symlinkSync(join(build, name), join(copy, name));
  const worker = join(copy, 'out', 'main', 'import-worker.js');
  const slowly = `'use strict';
{
  const fs = require('node:fs');
  const promises = require('node:fs/promises');
  const { Readable } = require('node:stream');
  const { setTimeout: pause } = require('node:timers/promises');
  const slow = (path) => String(path).includes('slow-stick/');
  const { createReadStream } = fs;
  const { copyFile } = promises;
  fs.createReadStream = (path, options) => {
    if (!slow(path)) return createReadStream(path, options);
    return Readable.from((async function* () {
      for await (const piece of createReadStream(path, { ...options, highWaterMark: 1024 * 1024 })) {
        yield piece;
        await pause(${String(Math.round(1000 / MBPS))}, undefined, { signal: options?.signal });
      }
    })());
  };
  // Another disk: nothing on it can be cloned.
  promises.copyFile = (from, to, mode) =>
    slow(from) ? Promise.reject(Object.assign(new Error('no clone'), { code: 'EXDEV' })) : copyFile(from, to, mode);
}
`;
  writeFileSync(worker, slowly + readFileSync(worker, 'utf8'));
  return copy;
}

/** A silent recording of 50 MB, unlike the others. */
function recording(n: number): Buffer {
  const bytes = 50 * 1024 * 1024 + n * 4;
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + bytes, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(48_000, 24);
  head.writeUInt32LE(192_000, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(bytes, 40);
  return Buffer.concat([head, Buffer.alloc(bytes)]);
}

type Told = typeof globalThis & {
  a31Report?: ImportReport | { failed: string } | null;
  a31Presses?: number[];
  a31Shown?: { slide: number; at: number }[];
  a31Edits?: { asked: number; failed: string[]; done: number; longest: number };
};

test('Next, pressed every second while a slow stick is brought in and the playlist is edited, is never late', async () => {
  test.setTimeout(6 * 60_000);
  const stick = join(dir, 'slow-stick');
  mkdirSync(stick);
  for (let i = 0; i < 5; i++)
    writeFileSync(join(stick, `song ${String(i)}.txt`), `[Verse 1]\nPlaceholder song ${String(i)}\n`);
  for (let i = 0; i < 6; i++) writeFileSync(join(stick, `recording ${String(i)}.wav`), recording(i));

  const build = process.env['DRASHTI_E2E_APP_DIR'];
  process.env['DRASHTI_E2E_APP_DIR'] = onSlowStick(resolve(build ?? '.'));
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await setUpPlaceholderShow(win);
    // A long kirtan in the playlist, gone along as in a sabha: its first slide clicked, then Next.
    const long = await makeSlides(
      win,
      LONG,
      Array.from({ length: SLIDES }, (_, i) => ({ words: `Placeholder line ${String(i + 1)}` })),
      { kind: 'cut', durationMs: 0 },
    );
    const header = await win.evaluate(
      async ({ name, long }) => {
        const { playlists } = (globalThis as PageGlobals).drashti;
        const list = (await playlists.tree()).find((p) => p.name === name)?.id ?? '';
        const added = await playlists.addItems(list, null, [{ kind: 'presentation', presentationId: long }]);
        if (!added.ok) throw new Error(added.message);
        return (await playlists.items(list)).find((i) => i.kind === 'header')?.id ?? '';
      },
      { name: PLAYLIST, long },
    );
    expect(header).not.toBe('');
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, LONG).nth(0).click();
    await expect(hall.getByText('Placeholder line 1', { exact: true })).toBeVisible();
    const next = win.getByTestId('show-next');
    await next.click();
    await expect(
      hall.getByText('Placeholder line 2', { exact: true }),
      'Next goes along the long kirtan before anything is measured',
    ).toBeVisible();

    // The hall says when each slide is first in one of its frames; the window, when Next was pressed.
    await hall.evaluate(() => {
      const shown: { slide: number; at: number }[] = [];
      (globalThis as Told).a31Shown = shown;
      const look = () => {
        const slides = [...document.body.textContent.matchAll(/Placeholder line (\d+)/gu)];
        const slide = Math.max(0, ...slides.map((m) => Number(m[1])));
        if (slide > (shown.at(-1)?.slide ?? 2)) shown.push({ slide, at: Date.now() });
        requestAnimationFrame(look);
      };
      look();
    });
    await win.evaluate(() => {
      const told = globalThis as Told;
      told.a31Presses = [];
      told.a31Edits = { asked: 0, failed: [], done: 0, longest: 0 };
      document.addEventListener(
        'click',
        (e) => {
          if ((e.target as Element).closest('[data-testid="show-next"]')) told.a31Presses?.push(Date.now());
        },
        { capture: true },
      );
    });

    await win.evaluate((path) => {
      const told = globalThis as Told;
      told.a31Report = null;
      const { library } = (globalThis as PageGlobals).drashti;
      void library
        .importPaths([path])
        .then(async (r) => (r.ok ? await library.getImportReport(r.run.id) : { failed: r.message }))
        .then((r) => {
          told.a31Report = r ?? { failed: 'no report' };
        });
    }, stick);
    let presses = 0;
    const began = Date.now();
    while (presses < SLIDES - 3 && (await win.evaluate(() => (globalThis as Told).a31Report === null))) {
      // An edit of the operator's own, as a header is renamed; not waited for, as nobody waits before Next.
      await win.evaluate((id) => {
        const edits = (globalThis as Told).a31Edits;
        if (!edits) return;
        const asked = performance.now();
        const label = `Placeholder part ${String(++edits.asked)}`;
        void (globalThis as PageGlobals).drashti.playlists.renameHeader(id, label).then(
          () => {
            edits.done++;
            edits.longest = Math.max(edits.longest, performance.now() - asked);
          },
          (e: unknown) => edits.failed.push(String(e)),
        );
      }, header);
      await next.click();
      presses++;
      await expect
        .poll(() => Date.now(), { intervals: [20], timeout: 30_000 })
        .toBeGreaterThanOrEqual(began + presses * 1000);
    }
    // The times are said whatever else went wrong.
    const softly = expect.configure({ soft: true });
    await softly(
      hall.getByText(`Placeholder line ${String(presses + 2)}`, { exact: true }),
      'the last press',
    ).toBeVisible({ timeout: 30_000 });
    await softly
      .poll(() => win.evaluate(() => (globalThis as Told).a31Report ?? null), { timeout: 3 * 60_000 })
      .toMatchObject({ status: 'done', totals: { failed: 0 } });
    await softly
      .poll(() => win.evaluate(() => (globalThis as Told).a31Edits?.done), { timeout: 30_000 })
      .toBe(presses);

    const pressed = await win.evaluate(() => (globalThis as Told).a31Presses ?? []);
    const shown = await hall.evaluate(() => (globalThis as Told).a31Shown ?? []);
    const edits = await win.evaluate(() => (globalThis as Told).a31Edits);
    // The n-th press (from 0) brings line n + 3; one the hall never drew, held up behind others, came with the next.
    const took = pressed.map((at, n) => (shown.find((s) => s.slide >= n + 3)?.at ?? Infinity) - at);
    const sorted = [...took].sort((a, b) => a - b);
    console.log(
      `press to hall, ms, ${String(took.length)} presses, one a second: ${took.join(' ')}\n` +
        `the middle one ${String(sorted[Math.floor(sorted.length / 2)])}, the longest ${String(sorted.at(-1))}; the longest edit ${String(Math.round(edits?.longest ?? 0))}`,
    );
    expect(took.length, 'the import was over before Next could be tried').toBeGreaterThan(15);
    softly(edits?.failed, 'edits refused').toEqual([]);
    expect(sorted.at(-1), 'the longest from Next to the hall, ms').toBeLessThan(LIMIT_MS);
  } finally {
    await app.close();
    if (build === undefined) delete process.env['DRASHTI_E2E_APP_DIR'];
    else process.env['DRASHTI_E2E_APP_DIR'] = build;
  }
});
