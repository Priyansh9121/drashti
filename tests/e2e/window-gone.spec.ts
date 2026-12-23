import { expect, test, type ElectronApplication } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEditor } from './deck-edit-fixtures';
import {
  importAndGetIds,
  launchApp,
  onEditorSlide,
  operatorPage,
  operatorReady,
  type PageGlobals,
  windowShowing,
} from './helpers';

/*
 * alpha.31, sudden death: the process of one of the operator's own windows goes (no memory left, a fault). The window
 * stood there blank; with changes not saved, not even its X closed it, and Edit slides only brought the blank one back.
 * Asked of the main process: Playwright cannot stay with a page whose process has gone.
 */

/** The window with this page: how many there are, and what `selector` says in it ('' while it cannot be asked). */
const look = (app: ElectronApplication, page: string, selector: string) =>
  app.evaluate(
    async ({ BrowserWindow }, { page, selector }) => {
      const windows = BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes(page));
      const contents = windows[0]?.webContents;
      const said =
        !contents || contents.isCrashed() || contents.isLoading()
          ? ''
          : ((await contents
              .executeJavaScript(`String(document.querySelectorAll(${JSON.stringify(selector)}).length)`)
              .catch(() => '')) as string);
      return { windows: windows.length, said };
    },
    { page, selector },
  );
/** Its process goes; what says whether its page has loaded again since. */
const goes = async (app: ElectronApplication, page: string) => {
  await app.evaluate(({ BrowserWindow }, page) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(page));
    if (!window) throw new Error(`no window of ${page}`);
    const g = globalThis as { a31Loaded?: boolean };
    g.a31Loaded = false;
    window.webContents.once('did-finish-load', () => {
      g.a31Loaded = true;
    });
    window.webContents.forcefullyCrashRenderer();
  }, page);
  return () => app.evaluate(() => (globalThis as { a31Loaded?: boolean }).a31Loaded);
};
const pressX = (app: ElectronApplication, page: string) =>
  app.evaluate(({ BrowserWindow }, page) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes(page))
      ?.close();
  }, page);

test('the slide editor’s process gone, with a change not saved: it opens again as the slides were saved, says so, and its X closes it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-gone-')), 'Placeholder Gone Kirtan.txt');
  writeFileSync(file, 'Placeholder line one\n\nPlaceholder line two\n');
  await importAndGetIds(win, [file]);
  const { ed, editor } = await openEditor(app, win, 'Placeholder Gone Kirtan');
  const box = '[data-testid="editor-slide"] [data-element]';
  await expect(editor.locator(box)).toHaveCount(1);
  const middle = await onEditorSlide(ed, 960, 540);
  await ed.mouse.click(middle.x, middle.y);
  await expect(editor.getByTestId('editor-status')).toContainText('Text box');
  await ed.keyboard.press('Delete');
  await expect(editor.locator(box)).toHaveCount(0);

  const loaded = await goes(app, 'slide-editor.html');
  await expect.poll(loaded, { message: 'the editor opens again by itself', timeout: 20_000 }).toBe(true);
  await expect
    .poll(() => look(app, 'slide-editor.html', box), {
      message: 'the slide is as it was saved',
      timeout: 20_000,
    })
    .toEqual({ windows: 1, said: '1' });
  await expect(
    win.getByText('The slide editor stopped by itself and opens again. What was not saved in it is gone.'),
  ).toBeVisible();
  await pressX(app, 'slide-editor.html');
  await expect
    .poll(async () => (await look(app, 'slide-editor.html', box)).windows, { message: 'its X closes it' })
    .toBe(0);
  await app.close();
});

test('the Lower Thirds studio’s process gone, with a change not saved: it opens again, says so, and its X closes it', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.studio(null));
  const studio = await windowShowing(app, (p) => p.url().includes('lower-thirds.html'), 'the studio');
  const line = studio.getByTestId('lower-third-line').first();
  await line.fill('Placeholder words not saved');
  await expect(line).toHaveValue('Placeholder words not saved');

  const loaded = await goes(app, 'lower-thirds.html');
  await expect.poll(loaded, { message: 'the studio opens again by itself', timeout: 20_000 }).toBe(true);
  await expect
    .poll(() => look(app, 'lower-thirds.html', '[data-testid="lt-studio"]'), {
      message: 'the studio can be used again',
      timeout: 20_000,
    })
    .toEqual({ windows: 1, said: '1' });
  await expect(
    win.getByText(
      'The Lower Thirds studio stopped by itself and opens again. What was not saved in it is gone.',
    ),
  ).toBeVisible();
  await pressX(app, 'lower-thirds.html');
  await expect
    .poll(async () => (await look(app, 'lower-thirds.html', 'body')).windows, { message: 'its X closes it' })
    .toBe(0);
  await app.close();
});
