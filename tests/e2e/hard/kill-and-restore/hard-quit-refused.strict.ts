import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sourceFixture } from '../../decks/deck-edit-fixtures';
import {
  closePlaylistIfOpen,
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
  slidesOf,
} from '../../helpers/helpers';
import { logText } from '../../helpers/log-lines';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../../helpers/shows/placeholder-show';
import { alive } from '../../helpers/processes';

/*
 * alpha.31, sudden death, the other side of a quit's last deadline (quit-deadline.ts): a quit that is refused, or that
 * simply does not happen, must never end a Drashti that runs a sabha. So with the real deadline (30 s), every way a quit
 * is taken back, and also with nobody told of it: 40 s later Drashti runs, its hall shows what it showed, and it quits.
 */
const PAST_IT_S = 41;

interface Live {
  app: ElectronApplication;
  win: Page;
  userData: string;
  pid: number;
}
async function live(env: Record<string, string> = {}): Promise<Live> {
  const { app, userData } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', ...env });
  const win = await operatorPage(app);
  await operatorReady(win);
  return { app, win, userData, pid: await app.evaluate(() => process.pid) };
}
async function show(l: Live): Promise<void> {
  await setUpScreen(l.win);
  await outputReady(await outputPage(l.app));
  await setUpPlaceholderShow(l.win, { video: false });
  await l.win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(l.win, KIRTAN).nth(1).click();
  await showsStill(l, 'before any quit');
}
/** The hall's window is open and shows the show's slide. */
async function showsStill(l: Live, when: string): Promise<void> {
  await expect
    .poll(async () => (await (await outputPage(l.app)).getByTestId('output-root').innerText()).length, {
      message: `the hall shows nothing ${when}`,
      timeout: 15_000,
    })
    .toBeGreaterThan(5);
}
/** Drashti's own clock goes on past the deadline: it runs, and answers. */
async function runsPastIt(l: Live, how: string): Promise<void> {
  const from = await l.app.evaluate(() => process.uptime());
  await expect
    .poll(async () => (alive(l.pid) ? l.app.evaluate(() => process.uptime()) : -1), {
      timeout: 90_000,
      intervals: [2000],
      message: `${how}: Drashti was gone, or stood still, within ${String(PAST_IT_S)} s of a quit that did not happen`,
    })
    .toBeGreaterThan(from + PAST_IT_S);
}
const quits = ({ userData }: Live) => logText(userData).split('Quitting').length - 1;
/** Quit for good at the end: a refused quit must never leave one that cannot quit. */
async function quitsAtLast(l: Live): Promise<void> {
  await l.app.evaluate(({ app }) => {
    setImmediate(() => {
      app.quit();
    });
  });
  await expect
    .poll(() => alive(l.pid), { timeout: 20_000, message: 'after the refused quits Drashti no longer quits' })
    .toBe(false);
}
/** Every window refuses to close, once; `told` false: Drashti's own look at the refusal finds none (as if one got by). */
async function refusedByWindows(l: Live, told: boolean, times = 1): Promise<void> {
  await l.app.evaluate(
    ({ app, BrowserWindow }, { told, times }) => {
      for (let n = 0; n < times; n++) {
        for (const window of BrowserWindow.getAllWindows())
          window.prependOnceListener('close', (event: { preventDefault: () => void }) => {
            event.preventDefault();
            if (!told) Object.defineProperty(event, 'defaultPrevented', { get: () => false });
          });
        app.quit();
      }
    },
    { told, times },
  );
}

// eslint-disable-next-line no-empty-pattern -- Playwright reads the first argument's pattern: nothing of it is needed
test.afterEach(({}, info) => {
  console.log(
    `${info.title}: ${info.status ?? 'no end'} after ${String(Math.round(info.duration / 1000))} s`,
  );
});

test('refused by its windows, told and untold, once and five times at once: 40 s later the show is on', async () => {
  test.setTimeout(420_000);
  const l = await live();
  try {
    await show(l);
    await refusedByWindows(l, true);
    await runsPastIt(l, 'refused by a window');
    await showsStill(l, 'after a refused quit');
    await refusedByWindows(l, true, 5);
    await runsPastIt(l, 'five quits at once, each refused');
    await showsStill(l, 'after five refused quits');
    const before = quits(l);
    await refusedByWindows(l, false);
    await runsPastIt(l, 'refused, and Drashti never told');
    expect(quits(l), 'the refusal that nobody told of').toBe(before + 1);
    // Still "Quitting" for Drashti: it was indeed not told.
    await refusedByWindows(l, false, 3);
    expect(quits(l), 'Drashti thinks that quit is still under way').toBe(before + 1);
    await runsPastIt(l, 'three more, never told');
    await quitsAtLast(l);
  } finally {
    if (alive(l.pid)) await killApp(l.app);
  }
});

test('refused by a page (beforeunload), and by a listener of the quit itself: 40 s later the show is on', async () => {
  test.setTimeout(300_000);
  const l = await live();
  try {
    await show(l);
    const pages = [l.win, await outputPage(l.app)];
    for (const page of pages) {
      // The test's own hand on such a question: Electron asks its own way (will-prevent-unload), and shows none.
      page.on('dialog', (asked) => {
        asked.dismiss().catch(() => undefined);
      });
      await page.evaluate(() => {
        addEventListener('beforeunload', (event) => {
          if ((globalThis as { leave?: boolean }).leave !== true) event.preventDefault();
        });
      });
    }
    await l.app.evaluate(({ app, BrowserWindow }) => {
      const seen = globalThis as { refusals?: number };
      seen.refusals = 0;
      for (const window of BrowserWindow.getAllWindows())
        window.webContents.on('will-prevent-unload', () => {
          seen.refusals = (seen.refusals ?? 0) + 1;
        });
      app.quit();
    });
    await expect
      .poll(() => l.app.evaluate(() => (globalThis as { refusals?: number }).refusals), {
        message: 'no page refused the quit: the test did not do what it says',
      })
      .toBeGreaterThan(0);
    await runsPastIt(l, 'refused by a page');
    await showsStill(l, 'after a page refused the quit');
    await l.app.evaluate(({ app }) => {
      app.once('before-quit', (event) => {
        event.preventDefault();
      });
      app.quit();
    });
    await runsPastIt(l, 'refused by a later listener of the quit');
    await showsStill(l, 'after a listener refused the quit');
    for (const page of [l.win, await outputPage(l.app)])
      await page.evaluate(() => {
        (globalThis as { leave?: boolean }).leave = true;
      });
    await quitsAtLast(l);
  } finally {
    if (alive(l.pid)) await killApp(l.app);
  }
});

test('"Quit Drashti?" stands open for 40 s right after a quit that was refused: Drashti waits for the answer, and the show is on', async () => {
  test.setTimeout(240_000);
  const l = await live({ DRASHTI_NO_QUIT_CONFIRM: '0' });
  try {
    await show(l);
    const answers = (answer: number, ms: number) =>
      l.app.evaluate(
        ({ dialog }, { answer, ms }) => {
          const seen = globalThis as { asked?: number };
          seen.asked = 0;
          // As the system holds it: nothing else of the main thread runs until it is answered.
          dialog.showMessageBoxSync = () => {
            seen.asked = (seen.asked ?? 0) + 1;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
            return answer;
          };
        },
        { answer, ms },
      );
    await answers(1, 0);
    await refusedByWindows(l, true);
    await answers(0, PAST_IT_S * 1000);
    await l.app.evaluate(({ app }) => {
      app.quit();
    });
    expect(await l.app.evaluate(() => (globalThis as { asked?: number }).asked), 'it was asked').toBe(1);
    await runsPastIt(l, 'the question answered after 41 s with Keep showing');
    await showsStill(l, 'after the question');
    await answers(1, 0);
    await quitsAtLast(l);
  } finally {
    if (alive(l.pid)) await killApp(l.app);
  }
});

test('the computer sleeps for 40 s in the middle of a quit that was refused: awake, the show is on', async () => {
  test.skip(process.platform === 'win32', 'Windows cannot stop a process from outside this way');
  test.setTimeout(240_000);
  const l = await live();
  try {
    await show(l);
    await refusedByWindows(l, false);
    process.kill(l.pid, 'SIGSTOP');
    const slept = Date.now();
    await expect
      .poll(() => Date.now() - slept, { timeout: 60_000, intervals: [1000] })
      .toBeGreaterThan(PAST_IT_S * 1000);
    process.kill(l.pid, 'SIGCONT');
    await runsPastIt(l, 'slept in the middle');
    await showsStill(l, 'after the sleep');
    await quitsAtLast(l);
  } finally {
    if (alive(l.pid)) await killApp(l.app);
  }
});

test('"Save changes?" of the slide editor stands open for 40 s, and Quit is pressed again: Drashti waits for the answer', async () => {
  test.setTimeout(300_000);
  const l = await live({ DRASHTI_NO_QUIT_CONFIRM: '0' });
  try {
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-hard-refused-')), 'Placeholder unsaved.txt');
    writeFileSync(file, 'Placeholder first slide\n\nPlaceholder second slide\n');
    await importAndGetIds(l.win, [file]);
    await openLibrary(l.win);
    await l.win
      .getByTestId('presentation-list')
      .getByRole('button', { name: /^Placeholder unsaved/u })
      .click();
    await l.win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(l.app);
    await editorGroup(ed, 'Slides');
    await editor.getByTestId('slides-notes').click();
    await ed.getByTestId('slides-notes-text').fill('Placeholder notes not saved yet');
    await expect(editor.getByTestId('save-slides')).toHaveText(/^Save/u);
    for (const time of ['first', 'second']) {
      await l.app.evaluate(({ app }) => {
        app.quit();
      });
      await expect(ed.getByTestId('keep-changes'), `the ${time} quit asks`).toBeVisible();
      await runsPastIt(l, `the ${time} quit's question stands open`);
      await expect(ed.getByTestId('keep-changes'), `the ${time} quit's question still stands`).toBeVisible();
    }
    await ed
      .getByTestId('keep-changes')
      .getByRole('button', { name: 'Throw them away' })
      .click({ noWaitAfter: true })
      .catch(() => undefined);
    await expect
      .poll(() => alive(l.pid), { timeout: 20_000, message: 'answered, the quit goes on' })
      .toBe(false);
  } finally {
    if (alive(l.pid)) await killApp(l.app);
  }
});

test('the source stop refuses the quit, as its reader never goes: 40 s later Drashti runs, and a later quit goes', async () => {
  test.setTimeout(300_000);
  const l = await live({ DRASHTI_TEST_DECK_CONVERTER: '1' });
  try {
    await show(l);
    const fixture = sourceFixture(false);
    await importAndGetIds(l.win, [fixture.file]);
    // The reader of an imported slide's source: begun, never answers, never goes.
    await l.app.evaluate(({ utilityProcess }) => {
      const { EventEmitter } = process.getBuiltinModule('node:events');
      const fork = utilityProcess.fork.bind(utilityProcess);
      const seen = globalThis as { readers?: number };
      seen.readers = 0;
      utilityProcess.fork = (path, args, options) => {
        if (options?.serviceName !== 'Drashti document preparation') return fork(path, args, options);
        seen.readers = (seen.readers ?? 0) + 1;
        const child = Object.assign(new EventEmitter(), {
          postMessage: () => undefined,
          kill: () => true,
          stdout: null,
          stderr: null,
          pid: undefined,
        });
        setImmediate(() => child.emit('spawn'));
        return child;
      };
    });
    await closePlaylistIfOpen(l.win);
    await openLibrary(l.win);
    await l.win
      .getByTestId('presentation-list')
      .getByTestId('presentation-row')
      .filter({ hasText: fixture.name })
      .click();
    await l.win.getByTestId('edit-slides').click();
    await expect
      .poll(() => l.app.evaluate(() => (globalThis as { readers?: number }).readers), {
        message: 'no reader of the source was begun',
      })
      .toBeGreaterThan(0);
    await l.app.evaluate(({ app }) => {
      app.quit();
    });
    await expect
      .poll(() => logText(l.userData), { timeout: 20_000, message: 'the source stop did not refuse' })
      .toContain('Source preparation did not confirm shutdown');
    await runsPastIt(l, 'refused by the source stop');
    await showsStill(l, 'after the source stop refused the quit');
    await quitsAtLast(l);
  } finally {
    if (alive(l.pid)) await killApp(l.app);
  }
});
