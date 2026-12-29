import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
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
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slidesOf,
} from '../helpers/helpers';
import { makeSlides } from '../helpers/shows/placeholder-slides';

/*
 * alpha.33: the time of a scheduled backup comes in the middle of a sabha, and its drive has gone to sleep (a hard disk
 * spins up for some seconds, a network folder that has gone is waited for much longer). Whoever asks the drive first
 * waits for it: that was Main, and Next with it. And a backup made by hand onto a slow stick: the library's copy waits
 * for the stick at its end. The build here has a drive that answers Main late. By hand:
 *   DRASHTI_E2E_APP_DIR=<a build> ... playwright test -c tests/settings/strict.playwright.config.ts a33-recovery-drive
 */
const ASLEEP_MS = 6000;
const LIMIT_MS = 1000;
const PLAYLIST = 'Placeholder evening';
const WORDS = 'Placeholder sleepy';

type Told = typeof globalThis & {
  a33Asleep?: boolean;
  a33Slow?: boolean;
  a33Asked?: string[];
  a33Longest?: number;
  drashtiArtiClock?: (wallMs: number) => void;
};

const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-drive-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** The build, whose Main waits ASLEEP_MS for the first answer of "sleepy-drive" once it is asleep. */
function withSleepyDrive(build: string): string {
  const copy = join(dir, 'app');
  mkdirSync(copy);
  for (const name of readdirSync(build))
    if (name === 'out')
      cpSync(join(build, name), join(copy, name), { recursive: true, mode: constants.COPYFILE_FICLONE });
    else symlinkSync(join(build, name), join(copy, name));
  const main = join(copy, 'out', 'main', 'index.js');
  const asleep = `'use strict';
{
  const fs = require('node:fs');
  globalThis.a33Asked = [];
  for (const name of ['existsSync', 'statSync', 'lstatSync', 'statfsSync', 'accessSync', 'readdirSync']) {
    const real = fs[name];
    fs[name] = Object.assign((path, ...more) => {
      if (globalThis.a33Asleep && String(path).includes('sleepy-drive')) {
        globalThis.a33Asleep = false;
        globalThis.a33Asked.push(name);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${String(ASLEEP_MS)});
      }
      return real(path, ...more);
    }, real);
  }
  const Database = require('better-sqlite3');
  const { backup } = Database.prototype;
  Database.prototype.backup = async function (to, options) {
    const done = await backup.call(this, to, options);
    if (globalThis.a33Slow && String(to).includes('sleepy-drive')) {
      globalThis.a33Asked.push('backup');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${String(ASLEEP_MS)});
    }
    return done;
  };
}
`;
  writeFileSync(main, asleep + readFileSync(main, 'utf8'));
  return copy;
}

let app: ElectronApplication;
let win: Page;
let hall: Page;
const drive = join(dir, 'sleepy-drive');
const build = process.env['DRASHTI_E2E_APP_DIR'];
test.beforeAll(() => {
  mkdirSync(drive);
  process.env['DRASHTI_E2E_APP_DIR'] = withSleepyDrive(resolve(build ?? '.'));
});
test.afterAll(() => {
  if (build === undefined) delete process.env['DRASHTI_E2E_APP_DIR'];
  else process.env['DRASHTI_E2E_APP_DIR'] = build;
});
test.beforeEach(async () => {
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_ARTI_CLOCK: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  hall = await outputPage(app);
  await outputReady(hall);
  const slides = await makeSlides(
    win,
    WORDS,
    Array.from({ length: 30 }, (_, i) => ({ words: `Placeholder line ${String(i + 1)}` })),
    { kind: 'cut', durationMs: 0 },
  );
  // Opened, as an operator does: Next starts what is open in the middle, and that was the test slides of a new Drashti.
  await win.evaluate(
    async ({ list, presentationId }) => {
      const { playlists } = (globalThis as PageGlobals).drashti;
      const made = await playlists.create(list, null, false);
      if (!made.ok) throw new Error(made.message);
      const added = await playlists.addItems(made.ids[0] ?? '', null, [
        { kind: 'presentation', presentationId },
      ]);
      if (!added.ok) throw new Error(added.message);
    },
    { list: PLAYLIST, presentationId: slides },
  );
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, WORDS).nth(0).click();
  await expect(hall.getByText('Placeholder line 1', { exact: true })).toBeVisible();
  await app.evaluate(async () => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    const told = globalThis as Told;
    told.a33Longest = 0;
    let last = performance.now();
    setInterval(() => {
      const now = performance.now();
      told.a33Longest = Math.max(told.a33Longest ?? 0, now - last);
      last = now;
    }, 20);
  });
});
test.afterEach(async () => {
  await app.close();
});

/** Next, pressed at a singer's pace: how long each took to the hall, and whether Main itself waited for the drive. */
async function nextIsQuick(made: () => Promise<void>): Promise<void> {
  const next = win.getByTestId('show-next');
  const took: number[] = [];
  for (let n = 2; n <= 12; n++) {
    const pressed = Date.now();
    await next.click();
    await expect(hall.getByText(`Placeholder line ${String(n)}`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    took.push(Date.now() - pressed);
    await letTimePass(win, 250, 'a volunteer presses Next at a singer’s pace');
  }
  await made();
  const { longest, asked } = await app.evaluate(() => {
    const told = globalThis as Told;
    return { longest: Math.round(told.a33Longest ?? 0), asked: told.a33Asked ?? [] };
  });
  console.log(
    `Next to the hall, ms: ${took.join(' ')}; Main stood still for ${String(longest)} ms at most; Main waited for the drive in: ${asked.join(', ') || 'nothing'}`,
  );
  expect.soft(asked, 'Main itself waits for the drive').toEqual([]);
  expect.soft(longest, 'Main stood still, and Next with it, ms').toBeLessThan(LIMIT_MS);
  expect(Math.max(...took), 'the longest from Next to the hall, ms').toBeLessThan(LIMIT_MS);
}

test('Next is not held up by a scheduled backup whose drive is asleep, and the backup is made', async () => {
  test.setTimeout(3 * 60_000);
  const saved = await win.evaluate(
    (folder) =>
      (globalThis as PageGlobals).drashti.backups.save({
        enabled: true,
        folder,
        days: [0, 1, 2, 3, 4, 5, 6],
        time: '03:00',
        keep: 2,
        media: true,
      }),
    drive,
  );
  expect(saved).toMatchObject({ ok: true });
  // 03:00 comes, and the drive has gone to sleep.
  const three = new Date();
  three.setHours(27, 0, 1, 0);
  await app.evaluate(async (_electron, at) => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    const told = globalThis as Told;
    told.a33Asleep = true;
    setTimeout(() => told.drashtiArtiClock?.(at), 300);
  }, three.getTime());
  await nextIsQuick(async () => {
    const last = async () =>
      (await win.evaluate(() => (globalThis as PageGlobals).drashti.backups.view())).last ?? null;
    await expect.poll(last, { timeout: 60_000 }).toMatchObject({ outcome: 'done' });
  });
});

test('Next is not held up by a backup made by hand onto a slow stick, and the backup is made', async () => {
  test.setTimeout(3 * 60_000);
  await app.evaluate(({ dialog }, into) => {
    (globalThis as Told).a33Slow = true;
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
    dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
  }, drive);
  await chooseMenuItem(app, 'backup-library');
  await nextIsQuick(async () => {
    const made = () =>
      readdirSync(drive).filter((n) => n.startsWith('Drashti backup ') && !n.includes('not finished'));
    await expect.poll(made, { timeout: 60_000 }).toHaveLength(1);
  });
});
