import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  editorGroup,
  importAndGetIds,
  killApp,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slideEditorWindow,
  windowShowing,
} from './helpers';
import { alive } from './processes';

/*
 * alpha.31, sudden death: "Quit Drashti?" is only asked while a screen shows or the stream is on, so with nothing on the
 * screens a quit threw away changes not saved in the slide editor or the Lower Thirds studio without a word. Their own
 * question holds such a quit; with a show on, Quit Drashti takes them with it, as before.
 */
const NOTES = 'Placeholder notes not saved yet';

interface Open {
  app: ElectronApplication;
  win: Page;
  pid: number;
  library: string;
}
async function open(): Promise<Open> {
  const { app, userData } = await launchApp({ DRASHTI_NO_QUIT_CONFIRM: '0' });
  const win = await operatorPage(app);
  await operatorReady(win);
  return {
    app,
    win,
    pid: await app.evaluate(() => process.pid),
    library: join(userData, 'drashti.sqlite'),
  };
}
/** The slide editor open, with notes typed and not saved. */
async function typed({ app, win }: Open): Promise<Page> {
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-unsaved-')), 'Placeholder unsaved.txt');
  writeFileSync(file, 'Placeholder first slide\n\nPlaceholder second slide\n');
  await importAndGetIds(win, [file]);
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: /^Placeholder unsaved/u })
    .click();
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app);
  await editorGroup(ed, 'Slides');
  await editor.getByTestId('slides-notes').click();
  await ed.getByTestId('slides-notes-text').fill(NOTES);
  await expect(editor.getByTestId('save-slides')).toHaveText(/^Save/u);
  return ed;
}
const quit = (app: ElectronApplication) =>
  app.evaluate(({ app }) => {
    setImmediate(() => {
      app.quit();
    });
  });
const gone = (pid: number) =>
  expect.poll(() => alive(pid), { timeout: 20_000, message: 'Drashti quits' }).toBe(false);
/** The question's button that closes its window: the page can be gone before its click is answered. */
async function closes(page: Page, name: string): Promise<void> {
  const button = page.getByTestId('keep-changes').getByRole('button', { name });
  await button.click({ noWaitAfter: true }).catch(() => undefined);
  await expect.poll(() => page.isClosed(), { message: `${name} closes the window` }).toBe(true);
}
function notesSaved(library: string): unknown {
  const db = new Database(library, { readonly: true });
  try {
    return db.prepare('SELECT COUNT(*) FROM slides WHERE notes = ?').pluck().get(NOTES);
  } finally {
    db.close();
  }
}

test('nothing on the screens, slides changed and not saved: a quit asks, and nothing is thrown away without a word', async () => {
  const d = await open();
  try {
    const ed = await typed(d);
    const ask = ed.getByTestId('keep-changes');
    await quit(d.app);
    await expect(ask, 'the quit asks').toBeVisible();
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(ask).toHaveCount(0);
    // The operator window's own close, on Windows the usual way out: it stays, so the show can still be worked.
    await d.app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('index.html'))
        ?.close();
    });
    await expect(ask, 'the window’s close asks').toBeVisible();
    await expect(d.win.getByTestId('presentation-list'), 'the operator window stays').toBeVisible();
    await closes(ed, 'Save changes');
    expect(notesSaved(d.library)).toBe(1);
    expect(alive(d.pid), 'the quit that asked is over').toBe(true);
    await quit(d.app);
    await gone(d.pid);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

test('nothing on the screens, a lower third typed and not saved: a quit asks; thrown away, the next one goes', async () => {
  const d = await open();
  try {
    await d.win.evaluate(() => window.drashti.lowerThirds.studio({ make: true }));
    const studio = await windowShowing(
      d.app,
      (page) => page.url().includes('lower-thirds.html'),
      'the studio',
    );
    await studio.getByTestId('lower-third-line').first().fill('Placeholder name');
    await quit(d.app);
    await expect(studio.getByTestId('keep-changes'), 'the quit asks').toBeVisible();
    await closes(studio, 'Throw them away');
    expect(alive(d.pid), 'the quit that asked is over').toBe(true);
    await quit(d.app);
    await gone(d.pid);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

test('with a show on, Quit Drashti takes the slide editor with it, as before', async () => {
  const d = await open();
  try {
    await setUpScreen(d.win);
    await outputReady(await outputPage(d.app));
    await typed(d);
    await d.app.evaluate(({ dialog }) => {
      dialog.showMessageBoxSync = () => 1;
    });
    await quit(d.app);
    await gone(d.pid);
    expect(notesSaved(d.library)).toBe(0);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});
