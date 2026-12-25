import { expect, type ElectronApplication, type Page, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRole } from '../../src/main/app/role';
import {
  chooseMenuItem,
  killApp,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
} from './helpers/helpers';
import { setUpPlaceholderShow } from './helpers/shows/placeholder-show';
import { alive } from './helpers/processes';

/*
 * alpha.31, sudden death: Use This Computer as a Node… and Restore Library… wrote what they do at the next start before
 * their quit, and a quit can be refused. The show then went on, but a crash after it was taken for a quit on purpose, so
 * nothing came back on the screens, and the computer came up as a node, or with an old library.
 */

/** Restarts are only written down, and every question is answered yes; `refuses`: each window stays open, once. */
async function asked(app: ElectronApplication, restarts: string, refuses: boolean, from = ''): Promise<void> {
  await app.evaluate(
    ({ app, BrowserWindow, dialog }, { restarts, refuses, from }) => {
      const { appendFileSync } = process.getBuiltinModule('node:fs');
      app.relaunch = () => {
        appendFileSync(restarts, 'restart\n');
      };
      dialog.showMessageBoxSync = () => 1;
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [from] });
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
      if (refuses)
        for (const window of BrowserWindow.getAllWindows())
          window.once('close', (event) => {
            event.preventDefault();
          });
    },
    { restarts, refuses, from },
  );
}
/** The library backed up as the operator does it, and the folder it is in. */
async function backedUp(app: ElectronApplication, win: Page): Promise<string> {
  const into = mkdtempSync(join(tmpdir(), 'drashti-restart-backup-'));
  await app.evaluate(({ dialog }, into) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
    dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: true });
  }, into);
  await chooseMenuItem(app, 'backup-library');
  await expect(win.getByRole('alert').filter({ hasText: 'Library backed up to' })).toBeVisible({
    timeout: 30_000,
  });
  return join(into, readdirSync(into)[0] ?? '');
}
const refused = 'Drashti did not restart: something in it was still at work.';

const ways = [
  ['Use This Computer as a Node…', 'use-as-node'],
  ['Restore Library…', 'restore-library'],
] as const;
for (const [what, menu] of ways)
  test(`${what}, its restart refused: the show goes on and is saved, and a crash later puts it back`, async () => {
    test.setTimeout(120_000);
    const restarts = join(mkdtempSync(join(tmpdir(), 'drashti-restarts-')), 'restarts.txt');
    appendFileSync(restarts, '');
    const { app, userData } = await launchApp({ DRASHTI_NO_QUIT_CONFIRM: '0' });
    const pid = await app.evaluate(() => process.pid);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      const { kirtanId } = await setUpPlaceholderShow(win, { video: false });
      const names = () =>
        win.evaluate(async () =>
          (await (globalThis as PageGlobals).drashti.library.listPresentations()).map((p) => p.name).sort(),
        );
      const goLive = (slideIndex: number) =>
        win.evaluate(
          ({ presentationId, slideIndex }) =>
            (globalThis as PageGlobals).drashti.engine.dispatch({
              type: 'goLive',
              presentationId,
              slideIndex,
            }),
          { presentationId: kirtanId, slideIndex },
        );
      expect(await goLive(0)).toMatchObject({ ok: true });
      const backup = await backedUp(app, win);
      // Changed since the backup: a restore at some later start would take it away.
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.library.newFromWords('Placeholder made since', 'Placeholder'),
      );
      const before = await names();

      await asked(app, restarts, true, backup);
      await chooseMenuItem(app, menu);
      // Soft up to the crash: what is lost after it is shown as well.
      await expect.soft(win.getByText(refused), 'the operator is told').toBeVisible({ timeout: 30_000 });
      expect.soft(readFileSync(restarts, 'utf8'), 'no restart waits for a later quit').toBe('');
      expect.soft(readRole(userData), 'no node at the next start').not.toBe('node');
      expect(await goLive(1), 'the show goes on').toMatchObject({ ok: true });
      await expect
        .poll(() => readFileSync(join(userData, 'live-state.json'), 'utf8'), {
          message: 'and is still saved',
          timeout: 10_000,
        })
        .toMatch(/"slideIndex":\s*1/u);
      process.kill(pid, 'SIGKILL');
      await expect.poll(() => alive(pid)).toBe(false);

      const again = await relaunchApp(userData);
      const back = await operatorPage(again.app);
      await operatorReady(back);
      const after = await back.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        return {
          slide: (await d.engine.snapshot()).state.layers.slide?.slideIndex ?? null,
          names: (await d.library.listPresentations()).map((p) => p.name).sort(),
        };
      });
      expect(after, 'after a crash: the slide it was on, and the library as it was').toEqual({
        slide: 1,
        names: before,
      });
      await again.app.close();
    } finally {
      if (alive(pid)) await killApp(app);
    }
  });

test('Use This Computer as a Node…, not refused: Drashti quits, restarts once, and is a node', async () => {
  const restarts = join(mkdtempSync(join(tmpdir(), 'drashti-restarts-')), 'restarts.txt');
  const { app, userData } = await launchApp();
  const pid = await app.evaluate(() => process.pid);
  await operatorReady(await operatorPage(app));
  await asked(app, restarts, false);
  await chooseMenuItem(app, 'use-as-node');
  await expect.poll(() => alive(pid), { message: 'Drashti quits', timeout: 30_000 }).toBe(false);
  expect(readFileSync(restarts, 'utf8')).toBe('restart\n');
  expect(readRole(userData)).toBe('node');
});

for (const [[what, menu], saved] of ways.flatMap((way) => [[way, true] as const, [way, false] as const]))
  test(`${what} while a change waits for the library: ${saved ? 'it is saved first, then Drashti restarts once' : 'it cannot be saved, so Drashti stays, says so, and restarts at no later quit'}`, async () => {
    test.setTimeout(120_000);
    const restarts = join(mkdtempSync(join(tmpdir(), 'drashti-restarts-')), 'restarts.txt');
    appendFileSync(restarts, '');
    const { app, userData } = await launchApp();
    const pid = await app.evaluate(() => process.pid);
    const win = await operatorPage(app);
    await operatorReady(win);
    await asked(app, restarts, false, await backedUp(app, win));
    const other = new Database(join(userData, 'drashti.sqlite'));
    const kept = () => other.prepare("SELECT 1 FROM messages WHERE name = 'Placeholder Waiting'").get();
    try {
      other.exec('BEGIN IMMEDIATE');
      await win.evaluate(() => {
        const { messages } = (globalThis as PageGlobals).drashti;
        void messages.create({ name: 'Placeholder Waiting', template: 'Placeholder', fields: {} });
      });
      await chooseMenuItem(app, menu);
      await expect(win.getByTestId('task-progress')).toContainText('Saving…');
      if (!saved) {
        await expect(win.getByText(refused)).toBeVisible({ timeout: 30_000 });
        expect(alive(pid)).toBe(true);
      }
      other.exec('ROLLBACK');
      if (!saved)
        await app.evaluate(({ app }) => {
          app.quit();
        });
      await expect.poll(() => alive(pid), { message: 'Drashti quits', timeout: 30_000 }).toBe(false);
      expect(Boolean(kept())).toBe(saved);
      expect(readFileSync(restarts, 'utf8')).toBe(saved ? 'restart\n' : '');
      const next = [readRole(userData) === 'node', existsSync(join(userData, 'restore-request.json'))];
      expect(next, 'what the next start does').toEqual([
        saved && menu === 'use-as-node',
        saved && menu === 'restore-library',
      ]);
    } finally {
      other.close();
      if (alive(pid)) await killApp(app);
    }
  });
