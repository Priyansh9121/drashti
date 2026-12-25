import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import Database from 'better-sqlite3';
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { indexesAnewAtStart } from '../../../src/main/db/library/background-rebuild';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import { applyPendingRestore, holdRestore, requestRestore } from '../../../src/main/library/backup/backup';
import { readPages } from '../../../src/main/library/pdf/pages';
import {
  chooseMenuItem,
  importAndGetIds,
  killApp,
  killMainOnly,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  type PageGlobals,
  relaunchApp,
  setUpScreen,
  windowShowing,
} from '../helpers/helpers';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * A library a failing disk has damaged (alpha.31, sudden death): Drashti says so in plain words and goes. Never a
 * Drashti that runs with no window and no word, which nobody can see and which holds the place of the next start; so
 * with the library put back, the next start opens. Placeholder words only.
 */
/** An error box is no window a test can find: what it says goes into a file instead. */
function boxesInto(file: string): string[] {
  const hook = join(mkdtempSync(join(tmpdir(), 'drashti-boxes-')), 'boxes.cjs');
  writeFileSync(
    hook,
    `const { dialog } = require('electron');
     const said = (title, text) => require('node:fs').appendFileSync(${JSON.stringify(file)}, title + '\\n' + text + '\\n');
     Object.defineProperty(dialog, 'showErrorBox', { get: () => said, set: () => undefined });`,
  );
  return ['-r', hook];
}

/** The first page of `table` full of zeros: SQLite opens the library, and fails at that table's first read. */
function zeroTable(library: string, table: string): void {
  const db = new Database(library, { readonly: true });
  const page = db.prepare('SELECT rootpage FROM sqlite_master WHERE name = ?').pluck().get(table) as number;
  const size = db.pragma('page_size', { simple: true }) as number;
  db.close();
  const bytes = readFileSync(library);
  bytes.fill(0, (page - 1) * size, page * size);
  writeFileSync(library, bytes);
}

/** Starts Drashti with that library: it says what is wrong, in plain words, and goes. */
async function saysAndGoes(
  userData: string,
  why = 'The library file is damaged',
  title = 'Drashti cannot open its library',
  env: Record<string, string> = {},
): Promise<void> {
  const said = join(mkdtempSync(join(tmpdir(), 'drashti-said-')), 'said.txt');
  // One that goes at once may be gone before Playwright has it.
  const child = await relaunchApp(userData, env, {}, boxesInto(said)).then(
    ({ app }) => app.process(),
    (error: unknown) => {
      if (!/has been closed|Process failed to launch/u.test(String(error))) throw error;
      return null;
    },
  );
  if (child)
    await expect
      .poll(() => child.exitCode !== null || child.signalCode !== null, {
        timeout: 30_000,
        message: 'Drashti runs on with a library it cannot read',
      })
      .toBe(true);
  const words = existsSync(said) ? readFileSync(said, 'utf8') : '';
  expect(words, 'what it said before it went').toContain(title);
  expect(words).toContain(why);
  expect(words).not.toMatch(/SQLITE|EACCES|malformed/u);
}

/** The good library put back in the damaged one's place, as an admin would. */
function putBack(good: string, library: string): void {
  for (const journal of ['-wal', '-shm']) rmSync(`${library}${journal}`, { force: true });
  copyFileSync(good, library);
}

const SPOILED: [string, (library: string) => void][] = [
  ['no library at all any more', (library) => writeFileSync(library, 'Placeholder rubbish '.repeat(500))],
  ['nothing in it any more', (library) => writeFileSync(library, '')],
  ['one page of it, which opens and fails at a later read', (library) => zeroTable(library, 'timers')],
];

for (const [what, spoil] of SPOILED)
  test(`a damaged library (${what}): Drashti says so and goes, and opens again once it is put back`, async () => {
    test.setTimeout(180_000);
    const first = await launchApp();
    await operatorReady(await operatorPage(first.app));
    await first.app.close();
    const library = join(first.userData, 'drashti.sqlite');
    const good = join(mkdtempSync(join(tmpdir(), 'drashti-good-library-')), 'drashti.sqlite');
    copyFileSync(library, good);
    spoil(library);

    await saysAndGoes(first.userData);
    putBack(good, library);
    const again = await relaunchApp(first.userData);
    await operatorReady(await operatorPage(again.app));
    await again.app.close();
  });

/** 250 MB more in it, for what a start does to it to last. */
function large(db: Database.Database): void {
  db.exec(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 250)
     INSERT INTO app_meta (key, value) SELECT 'placeholder.' || i, randomblob(1000000) FROM n`,
  );
}
const RESTORING = 'Putting your backup back.';
/** A folder with a backup of that library in it, a large one. */
function largeBackup(library: string): string {
  const backup = join(mkdtempSync(join(tmpdir(), 'drashti-large-')), 'Placeholder backup');
  mkdirSync(backup);
  copyFileSync(library, join(backup, 'drashti.sqlite'));
  const db = new Database(join(backup, 'drashti.sqlite'));
  const schema = db.pragma('user_version', { simple: true }) as number;
  large(db);
  db.close();
  const note = { app: '1.0.0', schema, createdAt: new Date().toISOString(), media: false };
  writeFileSync(join(backup, 'backup.json'), JSON.stringify(note));
  return backup;
}
/** Whether that library is the large backup's. */
function isTheBackups(library: string): boolean {
  const db = new Database(library, { readonly: true });
  const found = db.prepare("SELECT count(*) FROM app_meta WHERE key LIKE 'placeholder.%'").pluck().get();
  db.close();
  return found === 250;
}
/** The small window that says what is done to the library before Drashti opens, alone there. */
async function opening(app: ElectronApplication, words: string): Promise<Page> {
  const page = await windowShowing(app, (p) => p.url().includes('lock.html'), 'small');
  await expect(page.getByTestId('opening').locator('p').first()).toHaveText(words);
  expect(app.windows(), 'nothing else is open yet').toHaveLength(1);
  return page;
}
const IN_ORDER = 'Putting your library in order.';

/** A large library with one free page too many counted, as a check found it: every later write could fail. */
function miscounted(library: string): void {
  const db = new Database(library);
  large(db);
  db.exec("DELETE FROM app_meta WHERE key LIKE 'placeholder.1%'");
  indexesAnewAtStart(db);
  db.close();
  const file = openSync(library, 'r+');
  const free = Buffer.alloc(4);
  readSync(file, free, 0, 4, 36);
  free.writeUInt32BE(free.readUInt32BE(0) + 1);
  writeSync(file, free, 0, 4, 36);
  closeSync(file);
}

test('after a crash, with a library to be put in order first: a small window says so, and then the show comes back; closed meanwhile, nothing is lost', async () => {
  test.setTimeout(180_000);
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await operatorReady(win);
  const { kirtanId } = await setUpPlaceholderShow(win);
  await win.evaluate(
    (presentationId) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goLive', presentationId, slideIndex: 1 }),
    kirtanId,
  );
  await expect
    .poll(() => readFileSync(join(first.userData, 'live-state.json'), 'utf8'))
    .toMatch(/"slideIndex":\s*1/u);
  await killApp(first.app);
  const library = join(first.userData, 'drashti.sqlite');
  miscounted(library);
  expect(readPages(library)).toBe('indexes');

  const closed = await relaunchApp(first.userData);
  const gone = closed.app.waitForEvent('close');
  await (await opening(closed.app, IN_ORDER)).close();
  await gone;
  expect(readPages(library), 'as it was').toBe('indexes');

  const again = await relaunchApp(first.userData);
  const small = await opening(again.app, IN_ORDER);
  const back = await operatorPage(again.app);
  await operatorReady(back);
  await expect.poll(() => small.isClosed()).toBe(true);
  expect(
    await back.evaluate(
      async () =>
        (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slideIndex ?? null,
    ),
    'the show is back',
  ).toBe(1);
  await again.app.close();
  expect(readPages(library)).toBe('whole');
});

test('a restore: a small window says so and stays to its end, though closed or Drashti quit; killed in the middle, the next start has one whole library', async () => {
  test.setTimeout(180_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const library = join(first.userData, 'drashti.sqlite');
  const backup = largeBackup(library);
  const restored = () => isTheBackups(library);

  /** The restore's own process waits for this turn, so the small window stands until it is let go of. */
  const held = () => {
    const letGo = holdRestore(first.userData, 0);
    expect(letGo).not.toBeNull();
    return () => letGo?.();
  };

  let begins = held();
  requestRestore(first.userData, backup);
  const once = await relaunchApp(first.userData);
  const small = await opening(once.app, RESTORING);
  await once.app.evaluate(({ app, BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) window.close();
    app.quit();
  });
  await expect(small.getByTestId('opening'), 'it stays').toBeVisible();
  begins();
  const win = await operatorPage(once.app);
  await operatorReady(win);
  await expect(win.getByText('Library restored from “Placeholder backup”')).toBeVisible();
  await expect.poll(() => small.isClosed()).toBe(true);
  await once.app.close();
  expect(restored()).toBe(true);

  begins = held();
  requestRestore(first.userData, backup);
  const killed = await relaunchApp(first.userData);
  await opening(killed.app, RESTORING);
  begins();
  await expect
    .poll(() => existsSync(join(first.userData, 'restore-request.json')), { intervals: [10] })
    .toBe(false);
  await killApp(killed.app);
  const again = await relaunchApp(first.userData);
  await operatorReady(await operatorPage(again.app));
  await again.app.close();
  expect(restored(), 'both are the backup’s here').toBe(true);
  expect(readPages(library)).toBe('whole');

  // Quit pressed again as Drashti opens, its window not there yet: the restore is over, so it goes (Reading 49).
  begins = held();
  requestRestore(first.userData, backup);
  const left = await relaunchApp(first.userData);
  await opening(left.app, RESTORING);
  const gone = left.app.waitForEvent('close');
  await left.app.evaluate(({ app }) => {
    app.quit();
    app.once('browser-window-created', () => {
      setImmediate(() => {
        app.quit();
      });
    });
  });
  begins();
  await gone;
  expect(restored()).toBe(true);
});

// The restore is done by a process of its own: were it to go on by itself, it would put the backup in place under the
// next Drashti, which has the library open.
test('a restore, and Drashti’s main process alone dies in the middle: what did the restore ends with it, and the next start has one whole library, which nothing changes under it', async () => {
  test.setTimeout(180_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const library = join(first.userData, 'drashti.sqlite');
  requestRestore(first.userData, largeBackup(library));
  const dies = await relaunchApp(first.userData);
  let restoring = 0;
  const works = () => {
    try {
      return process.kill(restoring, 0);
    } catch {
      return false;
    }
  };
  const copying = join(first.userData, 'restore-copying.json');
  // Asked of Drashti itself: on a busy computer the restore is over before its small window is seen.
  await killMainOnly(dies.app, async () => {
    const begun = async () => {
      restoring = await dies.app.evaluate(
        ({ app }) => app.getAppMetrics().find((p) => p.name === 'Drashti backup')?.pid ?? 0,
      );
      return restoring > 0 && existsSync(copying);
    };
    await expect
      .poll(begun, {
        message: 'the restore goes on, in a process of its own',
        timeout: 30_000,
        intervals: [5],
      })
      .toBe(true);
  });
  expect(works() || existsSync(copying), 'it was in the middle').toBe(true);
  console.log(`The restore's own process, once its Drashti is dead: ${works() ? 'still there' : 'gone'}`);

  const next = await relaunchApp(first.userData);
  const win = await operatorPage(next.app);
  await operatorReady(win);
  expect.soft(works(), 'the dead Drashti’s restore still works on the library this one has open').toBe(false);
  const said = win.getByText(/Library restored from “Placeholder backup”|The library was not restored/u);
  await expect(said.first(), 'what came of the restore is said').toBeVisible();
  const restored = ((await said.first().textContent()) ?? '').includes('Library restored');
  // Had it gone on, to its end under this Drashti.
  await expect.poll(works, { timeout: 90_000 }).toBe(false);
  const made = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.library.newFromWords(
      'Placeholder song made since',
      'Placeholder words',
    ),
  );
  expect(made.ok).toBe(true);
  await next.app.close();
  expect(readPages(library)).toBe('whole');
  expect(isTheBackups(library), 'the library is the one that was said').toBe(restored);
  const db = new Database(library, { readonly: true });
  const since = db.prepare("SELECT count(*) FROM presentations WHERE name = 'Placeholder song made since'");
  expect(since.pluck().get(), 'a song made since is in it').toBe(1);
  db.close();
});

test('a damaged backup that was tried, and stops the start: the library from before is back at the next one', async () => {
  test.setTimeout(180_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const library = join(first.userData, 'drashti.sqlite');
  const backup = join(mkdtempSync(join(tmpdir(), 'drashti-tried-')), 'Placeholder backup');
  mkdirSync(backup);
  copyFileSync(library, join(backup, 'drashti.sqlite'));
  const db = new Database(library);
  const schema = db.pragma('user_version', { simple: true }) as number;
  db.exec("INSERT INTO app_meta (key, value) VALUES ('placeholder.before', '1')");
  db.close();
  zeroTable(join(backup, 'drashti.sqlite'), 'timers');
  const note = { app: '1.0.0', schema, createdAt: new Date().toISOString(), media: false };
  writeFileSync(join(backup, 'backup.json'), JSON.stringify(note));
  requestRestore(first.userData, backup, true);

  await saysAndGoes(
    first.userData,
    'it put back the library from before the restore',
    'The backup could not be used',
  );
  const again = await relaunchApp(first.userData);
  await operatorReady(await operatorPage(again.app));
  await again.app.close();
  const back = new Database(library, { readonly: true });
  expect(back.prepare("SELECT value FROM app_meta WHERE key = 'placeholder.before'").pluck().get()).toBe('1');
  back.close();
});

test('a restored library that another program holds: it stays, and the next start is still the restoring one', async () => {
  test.setTimeout(180_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  const library = join(first.userData, 'drashti.sqlite');
  const backup = join(mkdtempSync(join(tmpdir(), 'drashti-held-')), 'Placeholder backup');
  mkdirSync(backup);
  copyFileSync(library, join(backup, 'drashti.sqlite'));
  // A phone paired when the backup was made, and removed since: never let in again.
  const old = new Database(join(backup, 'drashti.sqlite'));
  old.exec(
    `INSERT INTO network_devices (id, name, kind, token_hash, poster, paired_at)
     VALUES ('placeholder-phone', 'Placeholder phone', 'remote', '${'0'.repeat(64)}', 0, 0)`,
  );
  const schema = old.pragma('user_version', { simple: true }) as number;
  old.close();
  const note = { app: '1.0.0', schema, createdAt: new Date().toISOString(), media: false };
  writeFileSync(join(backup, 'backup.json'), JSON.stringify(note));
  requestRestore(first.userData, backup);
  expect(applyPendingRestore(first.userData, { schema, app: '1.0.0', now: new Date() })).toMatchObject({
    restored: true,
  });

  const other = new Database(library);
  other.exec('BEGIN EXCLUSIVE');
  await saysAndGoes(first.userData, 'Another program is using the library file');
  other.exec('ROLLBACK');
  const phones = other.prepare('SELECT count(*) FROM network_devices').pluck();
  expect(phones.get(), 'the restored library is still the one in use').toBe(1);
  other.close();

  const again = await relaunchApp(first.userData);
  const win = await operatorPage(again.app);
  await expect(win.getByText('Library restored from “Placeholder backup”')).toBeVisible({ timeout: 30_000 });
  await again.app.close();
  const after = new Database(library, { readonly: true });
  expect(after.prepare('SELECT count(*) FROM network_devices').pluck().get(), 'removed stays removed').toBe(
    0,
  );
  after.close();
  expect(readdirSync(first.userData), 'the restore is over').not.toContain('library-from-before.json');
});

test('damaged where no start looks: Back Up Library… makes no backup of it and says so, and copies it only for its repair', async () => {
  test.setTimeout(180_000);
  const first = await launchApp();
  await operatorReady(await operatorPage(first.app));
  await first.app.close();
  zeroTable(join(first.userData, 'drashti.sqlite'), 'import_issues');

  const again = await relaunchApp(first.userData);
  const win = await operatorPage(again.app);
  await operatorReady(win);
  const into = mkdtempSync(join(tmpdir(), 'drashti-damaged-backups-'));
  await again.app.evaluate(({ dialog }, folder) => {
    const boxes: string[] = [];
    (globalThis as unknown as { boxes: string[] }).boxes = boxes;
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
    dialog.showMessageBox = (...args: unknown[]) => {
      const { message, detail = '' } = args.at(-1) as { message: string; detail?: string };
      boxes.push(`${message}\n${detail}`);
      return Promise.resolve({ response: 0, checkboxChecked: false });
    };
  }, into);
  await chooseMenuItem(again.app, 'backup-library');
  await expect(win.getByRole('alert').filter({ hasText: 'for its repair only' })).toBeVisible({
    timeout: 30_000,
  });
  const boxes = await again.app.evaluate(() => (globalThis as unknown as { boxes: string[] }).boxes);
  expect(boxes).toHaveLength(2);
  expect(boxes[1]).toContain('The library file is damaged, so nothing was backed up');
  const [copy = '', ...more] = readdirSync(into);
  expect(copy).toMatch(/^Drashti damaged library /u);
  expect(more, 'and no backup').toEqual([]);
  expect(readdirSync(join(into, copy))).toEqual(['drashti.sqlite']);
  await again.app.close();
});

const LOCKED: [string, (dir: string, to: 'locked' | 'open') => void, [why: string, title?: string]][] = [
  [
    'library',
    (dir, to) => chmodSync(join(dir, 'drashti.sqlite'), to === 'locked' ? 0o444 : 0o644),
    ['does not let Drashti open its own library file'],
  ],
  [
    'data folder',
    (dir, to) => chmodSync(dir, to === 'locked' ? 0o555 : 0o755),
    ['does not let Drashti write to its own folder', 'Drashti could not start'],
  ],
];

for (const [what, set, says] of LOCKED)
  test(`a ${what} that Drashti may not write to: it says so and goes, and opens once it may`, async () => {
    test.skip(process.platform === 'win32', 'Windows keeps no such modes');
    test.setTimeout(180_000);
    const first = await launchApp();
    await operatorReady(await operatorPage(first.app));
    await first.app.close();
    set(first.userData, 'locked');
    try {
      await saysAndGoes(first.userData, ...says);
    } finally {
      set(first.userData, 'open');
    }
    const again = await relaunchApp(first.userData);
    await operatorReady(await operatorPage(again.app));
    await again.app.close();
  });

test('the drive with the library is not connected: Drashti says to connect it and goes, and makes nothing in its place', async () => {
  test.skip(process.platform === 'linux', 'its drives have no place of their own');
  const drive =
    process.platform === 'win32'
      ? Array.from('ZYXWVUTSRQPONMLKJIHGFED', (letter) => `${letter}:\\`).find((root) => !existsSync(root))
      : '/Volumes/Placeholder gone';
  if (drive === undefined) throw new Error('Every drive letter is in use here.');
  const DRASHTI_USER_DATA_DIR = join(drive, 'Drashti');
  await saysAndGoes(
    mkdtempSync(join(tmpdir(), 'drashti-e2e-')),
    'The drive with your library is not connected. Connect it, then open Drashti again.',
    'Drashti could not start',
    { DRASHTI_USER_DATA_DIR },
  );
  expect(existsSync(drive), 'nothing made where the library should be').toBe(false);
});

test('a data folder that cannot be written, with nothing in it yet: Drashti says so and goes', async () => {
  test.skip(process.platform === 'win32', 'Windows keeps no such modes');
  const locked = mkdtempSync(join(tmpdir(), 'drashti-locked-'));
  chmodSync(locked, 0o555);
  try {
    for (const [DRASHTI_USER_DATA_DIR, why] of [
      [locked, 'does not let Drashti write to its own folder'],
      [join(locked, 'Drashti'), 'Drashti cannot write in its folder.'],
    ] as const)
      await saysAndGoes(mkdtempSync(join(tmpdir(), 'drashti-e2e-')), why, 'Drashti could not start', {
        DRASHTI_USER_DATA_DIR,
      });
  } finally {
    chmodSync(locked, 0o755);
  }
});

test('a crash, then a start that stops in the middle: once the library is back, so is the show', async () => {
  test.setTimeout(180_000);
  const first = await launchApp();
  const win = await operatorPage(first.app);
  const show = join(mkdtempSync(join(tmpdir(), 'drashti-damaged-show-')), 'Placeholder Damaged.pro6');
  const words = { rtf: cocoaRtf([['Placeholder slide of before', 80, [255, 255, 255]]]) };
  writeFileSync(
    show,
    pp6Presentation({
      uuid: 'E2E-DAMAGED',
      groups: [{ name: 'Verse', slides: [{ text: [words] }] }],
    }),
  );
  const [presentationId = ''] = await importAndGetIds(win, [show]);
  await setUpScreen(win);
  await outputPage(first.app);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    presentationId,
  );
  await expect
    .poll(() => {
      const file = join(first.userData, 'live-state.json');
      return existsSync(file) && readFileSync(file, 'utf8').includes(presentationId);
    })
    .toBe(true);
  await killApp(first.app);

  const library = join(first.userData, 'drashti.sqlite');
  const db = new Database(library);
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.close();
  const good = join(mkdtempSync(join(tmpdir(), 'drashti-good-library-')), 'drashti.sqlite');
  copyFileSync(library, good);
  // Read late in the start, when all that a quit does is already set up: the start that fails is no quit on purpose.
  zeroTable(library, 'lower_thirds');
  await saysAndGoes(first.userData);

  putBack(good, library);
  const again = await relaunchApp(first.userData);
  const output = await outputPage(again.app);
  await expect(
    output.locator('[data-layer="slide"]'),
    'the start that failed was taken for a quit on purpose: the show did not come back',
  ).toContainText('Placeholder slide of before');
  await again.app.close();
});
