import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chooseMenuItem,
  editorGroup,
  holdStill,
  importAndGetIds,
  killApp,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slideEditorWindow,
  windowShowing,
  type PageGlobals,
} from './helpers/helpers';
import { alive } from './helpers/processes';
import { makeTestVideo } from './helpers/shows/test-media';

/*
 * alpha.31, sudden death: "Quit Drashti?" is only asked while a screen shows or the stream is on, so with nothing on the
 * screens a quit threw away changes not saved in the slide editor or the Lower Thirds studio, or in the operator window's
 * own dialogs (words in New presentation, a stage layout, a Picture in Picture layout, a file's markers), without a word. Their own question holds such a quit, which goes on by itself once they are saved or
 * thrown away; with a show on, Quit Drashti takes them with it, as before.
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
/** The Lower Thirds studio open, with a name typed and not saved. */
async function typedName({ app, win }: Open): Promise<Page> {
  await win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.studio({ make: true }));
  const studio = await windowShowing(app, (page) => page.url().includes('lower-thirds.html'), 'the studio');
  await studio.getByTestId('lower-third-line').first().fill('Placeholder name');
  return studio;
}
/** New presentation open in the operator window, with a name and words typed and no slides made. */
async function typedWords({ win }: Open): Promise<void> {
  await openLibrary(win);
  await win.getByTestId('library-tools').getByRole('button', { name: 'New…' }).click();
  const words = win.getByTestId('words-editor');
  await words.getByRole('textbox', { name: 'Name' }).fill('Placeholder new words');
  await words.getByTestId('words-text').fill(NOTES);
}
const quit = (app: ElectronApplication) =>
  app.evaluate(({ app }) => {
    setImmediate(() => {
      app.quit();
    });
  });
/** The operator window's own X. */
const closeOperator = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('index.html'))
      ?.close();
  });
const gone = (pid: number) =>
  expect.poll(() => alive(pid), { timeout: 20_000, message: 'Drashti quits' }).toBe(false);
/** The question's button that closes its window: the page can be gone before its click is answered. */
async function closes(page: Page, name: string): Promise<void> {
  const button = page.getByTestId('keep-changes').getByRole('button', { name });
  await button.click({ noWaitAfter: true }).catch(() => undefined);
  await expect.poll(() => page.isClosed(), { message: `${name} closes the window` }).toBe(true);
}
function counted(library: string, sql: string, value: string): unknown {
  const db = new Database(library, { readonly: true });
  try {
    return db.prepare(sql).pluck().get(value);
  } finally {
    db.close();
  }
}
const notesSaved = (library: string) =>
  counted(library, 'SELECT COUNT(*) FROM slides WHERE notes = ?', NOTES);
const presentationsNamed = (library: string, name: string) =>
  counted(library, 'SELECT COUNT(*) FROM presentations WHERE name = ?', name);
/** "Quit Drashti?" writes down in a file what it says and offers, and is answered with its button number `answer`. */
async function answerQuit(app: ElectronApplication, answer: number): Promise<() => string[]> {
  const said = join(mkdtempSync(join(tmpdir(), 'drashti-unsaved-')), 'said.txt');
  await app.evaluate(
    ({ dialog }, { said, answer }) => {
      dialog.showMessageBoxSync = (...args: unknown[]) => {
        const { detail, buttons } = args.at(-1) as { detail?: string; buttons?: string[] };
        process.getBuiltinModule('node:fs').writeFileSync(said, [detail, ...(buttons ?? [])].join('\n'));
        return answer;
      };
    },
    { said, answer },
  );
  return () => (existsSync(said) ? readFileSync(said, 'utf8').split('\n') : []);
}

test('Use This Computer as a Node… and Restore Library… with slides not saved: said and gone to, nothing asked or thrown away', async () => {
  const d = await open();
  try {
    const ed = await typed(d);
    const asked = join(mkdtempSync(join(tmpdir(), 'drashti-unsaved-')), 'asked.txt');
    await d.app.evaluate(({ dialog }, asked) => {
      const { appendFileSync } = process.getBuiltinModule('node:fs');
      dialog.showMessageBoxSync = () => {
        appendFileSync(asked, 'asked\n');
        return 0;
      };
      dialog.showOpenDialog = () => {
        appendFileSync(asked, 'asked\n');
        return Promise.resolve({ canceled: true, filePaths: [] });
      };
    }, asked);
    for (const item of ['use-as-node', 'restore-library']) {
      await chooseMenuItem(d.app, item);
      await expect(d.win.getByText('The slide editor has changes that are not saved.'), item).toBeVisible();
      expect(existsSync(asked), `${item} asks nothing yet`).toBe(false);
    }
    await expect(ed.getByTestId('slides-notes-text')).toHaveValue(NOTES);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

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
    await closeOperator(d.app);
    await expect(ask, 'the window’s close asks').toBeVisible();
    await expect(d.win.getByTestId('presentation-list'), 'the operator window stays').toBeVisible();
    await closes(ed, 'Save changes');
    await gone(d.pid);
    expect(notesSaved(d.library)).toBe(1);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

test('slides and a lower third changed and not saved: one quit asks about each in turn, and then goes', async () => {
  const d = await open();
  try {
    const ed = await typed(d);
    const studio = await typedName(d);
    await quit(d.app);
    await expect(ed.getByTestId('keep-changes'), 'the quit asks about the slides').toBeVisible();
    await expect(studio.getByTestId('keep-changes'), 'one question at a time').toHaveCount(0);
    await closes(ed, 'Throw them away');
    await expect(studio.getByTestId('keep-changes'), 'then about the lower third').toBeVisible();
    await closes(studio, 'Throw them away');
    await gone(d.pid);
    expect(notesSaved(d.library)).toBe(0);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

test('a show begun while the question stands: once answered, the quit from before the show is over', async () => {
  const d = await open();
  try {
    const ed = await typed(d);
    await quit(d.app);
    await expect(ed.getByTestId('keep-changes'), 'the quit asks').toBeVisible();
    await setUpScreen(d.win);
    await outputReady(await outputPage(d.app));
    const asked = join(mkdtempSync(join(tmpdir(), 'drashti-unsaved-')), 'asked.txt');
    await d.app.evaluate(({ dialog }, asked) => {
      dialog.showMessageBoxSync = () => {
        process.getBuiltinModule('node:fs').writeFileSync(asked, 'asked');
        return 0;
      };
    }, asked);
    await closes(ed, 'Throw them away');
    // Main has heard that its window closed, and has done what it does after that.
    await expect
      .poll(() =>
        d.app.evaluate(
          ({ BrowserWindow }) =>
            new Promise<boolean>((resolve) => {
              const open = BrowserWindow.getAllWindows().some((w) =>
                w.webContents.getURL().includes('slide-editor.html'),
              );
              setImmediate(() => setImmediate(() => resolve(open)));
            }),
        ),
      )
      .toBe(false);
    expect(existsSync(asked), 'no "Quit Drashti?" over the running show').toBe(false);
    expect(alive(d.pid), 'Drashti stays').toBe(true);
    await outputReady(await outputPage(d.app));
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

for (const [what, type] of [
  ['the slide editor', typed],
  ['the Lower Thirds studio', typedName],
] as const) {
  test(`${what} kept open after a quit asked: closed later by itself, it quits nothing`, async () => {
    const d = await open();
    try {
      const page = await type(d);
      const ask = page.getByTestId('keep-changes');
      await quit(d.app);
      await ask.getByRole('button', { name: 'Keep editing' }).click();
      await expect(ask).toHaveCount(0);
      await d.app.evaluate(({ BrowserWindow }, url) => {
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL() === url)
          ?.close();
      }, page.url());
      await closes(page, 'Throw them away');
      await holdStill(() => alive(d.pid), 2000, 'Drashti runs on');
      await quit(d.app);
      await gone(d.pid);
    } finally {
      if (alive(d.pid)) await killApp(d.app);
    }
  });

  test(`${what} hangs with changes not saved: Drashti still quits, at the latest the quit after the first`, async () => {
    test.setTimeout(120_000);
    const d = await open();
    try {
      const page = await type(d);
      void page
        .evaluate(() => {
          const until = Date.now() + 100_000;
          while (Date.now() < until);
        })
        .catch(() => undefined);
      await quit(d.app);
      let times = 1;
      await expect
        .poll(
          async () => {
            if (!alive(d.pid)) return false;
            times += 1;
            await quit(d.app).catch(() => undefined);
            return alive(d.pid);
          },
          { message: 'Quit pressed every 3 s: Drashti quits', timeout: 60_000, intervals: [3000] },
        )
        .toBe(false);
      console.log(`${what} hangs: gone with quit ${String(times)}`);
    } finally {
      if (alive(d.pid)) await killApp(d.app);
    }
  });
}

test('with a show on, Quit Drashti takes the slide editor with it, unless its question’s Go to the slide editor is pressed', async () => {
  const d = await open();
  try {
    await setUpScreen(d.win);
    await outputReady(await outputPage(d.app));
    const ed = await typed(d);
    const said = await answerQuit(d.app, 2);
    await quit(d.app);
    await expect
      .poll(said)
      .toEqual([
        expect.stringContaining(
          'The slide editor has changes that are not saved: quitting throws them away.',
        ),
        'Keep showing',
        'Quit Drashti',
        'Go to the slide editor',
      ]);
    await expect(ed.getByTestId('slides-notes-text'), 'gone to, as it was').toHaveValue(NOTES);
    expect(alive(d.pid), 'and Drashti stays').toBe(true);
    await answerQuit(d.app, 1);
    await quit(d.app);
    await gone(d.pid);
    expect(notesSaved(d.library)).toBe(0);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

test('words in New presentation, not made into slides: a quit asks, Keep editing calls it off, and Save changes goes on with it', async () => {
  const d = await open();
  try {
    await typedWords(d);
    const words = d.win.getByTestId('words-text');
    const ask = d.win.getByTestId('keep-changes');
    await quit(d.app);
    await expect(ask, 'the quit asks').toBeVisible();
    await ask.getByRole('button', { name: 'Keep editing' }).click();
    await expect(ask).toHaveCount(0);
    await expect(words).toHaveValue(NOTES);
    await holdStill(() => alive(d.pid), 1000, 'Drashti runs on');
    await closeOperator(d.app);
    await expect(ask, 'the window’s own close asks too').toBeVisible();
    await ask
      .getByRole('button', { name: 'Save changes' })
      .click({ noWaitAfter: true })
      .catch(() => undefined);
    await gone(d.pid);
    expect(presentationsNamed(d.library, 'Placeholder new words')).toBe(1);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

test('words in New presentation with a show on: Quit Drashti? names them and goes to them; thrown away, a quit asks nothing', async () => {
  const d = await open();
  try {
    await setUpScreen(d.win);
    await outputReady(await outputPage(d.app));
    await typedWords(d);
    const said = await answerQuit(d.app, 2);
    await quit(d.app);
    await expect
      .poll(said)
      .toEqual([
        expect.stringContaining(
          'The New presentation window has changes that are not saved: quitting throws them away.',
        ),
        'Keep showing',
        'Quit Drashti',
        'Go to the New presentation window',
      ]);
    await expect(d.win.getByTestId('words-text')).toHaveValue(NOTES);
    await d.win.getByTestId('words-editor').getByRole('button', { name: 'Cancel' }).click();
    await d.win.getByTestId('keep-changes').getByRole('button', { name: 'Throw them away' }).click();
    await expect(d.win.getByTestId('words-editor')).toHaveCount(0);
    await holdStill(() => alive(d.pid), 1000, 'Drashti runs on');
    const plain = await answerQuit(d.app, 1);
    await quit(d.app);
    await gone(d.pid);
    expect(plain()).toEqual([expect.not.stringContaining('not saved'), 'Keep showing', 'Quit Drashti']);
    expect(presentationsNamed(d.library, 'Placeholder new words')).toBe(0);
  } finally {
    if (alive(d.pid)) await killApp(d.app);
  }
});

test('a stage layout, a Picture in Picture layout and a file’s markers not saved: a quit asks about each, and goes on once it is saved or thrown away', async () => {
  test.setTimeout(180_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-unsaved-'));
  const dialogs: { name: string; change: (win: Page) => Promise<void>; kept: string }[] = [
    {
      name: 'stage layout',
      change: async (win) => {
        await openSection(win, 'stage');
        await win.getByTestId('stage-edit-layout').click();
        const editor = win.getByTestId('stage-layout-editor');
        await editor.getByTestId('stage-layout-new').click();
        await editor.getByTestId('stage-layout-name').fill('Placeholder kept');
      },
      kept: "SELECT COUNT(*) FROM stage_layouts WHERE name LIKE '%' || ? || '%'",
    },
    {
      name: 'Picture in Picture layout',
      change: async (win) => {
        await win.evaluate(() => (globalThis as PageGlobals).drashti.pip.openLayoutEditor(null));
        const editor = win.getByTestId('pip-layout-editor');
        await editor.getByTestId('pip-layout-duplicate').click();
        await editor.getByTestId('pip-layout-name').fill('Placeholder kept');
      },
      kept: "SELECT COUNT(*) FROM app_meta WHERE key = 'setting.pip.layouts' AND value LIKE '%' || ? || '%'",
    },
    {
      name: 'markers',
      change: async (win) => {
        const video = await makeTestVideo(win, join(dir, 'Placeholder unsaved clip.webm'), {
          seconds: 3,
          hue: 120,
          tone: 300,
        });
        await importAndGetIds(win, [video]);
        await openLibrary(win);
        await win.getByRole('tab', { name: 'Media' }).click();
        await win.getByTestId('media-markers').first().click();
        const dialog = win.getByTestId('markers-dialog');
        await dialog.getByTestId('marker-name').fill('Placeholder kept');
        await dialog.getByTestId('marker-add').click();
      },
      kept: "SELECT COUNT(*) FROM media WHERE markers LIKE '%' || ? || '%'",
    },
  ];
  for (const { name, change, kept } of dialogs)
    for (const [press, saved] of [
      ['Save changes', 1],
      ['Throw them away', 0],
    ] as const)
      await test.step(`${name}: ${press}`, async () => {
        const d = await open();
        try {
          await change(d.win);
          const ask = d.win.getByTestId('keep-changes');
          await quit(d.app);
          await expect(ask, 'the quit asks').toBeVisible();
          await ask.getByRole('button', { name: 'Keep editing' }).click();
          await expect(ask).toHaveCount(0);
          await holdStill(() => alive(d.pid), 1000, 'Drashti runs on');
          await quit(d.app);
          await expect(ask, 'the next quit asks again').toBeVisible();
          await ask
            .getByRole('button', { name: press })
            .click({ noWaitAfter: true })
            .catch(() => undefined);
          await gone(d.pid);
          expect(counted(d.library, kept, 'Placeholder kept')).toBe(saved);
        } finally {
          if (alive(d.pid)) await killApp(d.app);
        }
      });
});
