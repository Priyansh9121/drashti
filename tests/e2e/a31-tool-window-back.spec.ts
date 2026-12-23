import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { ToolWindowKind } from '../../src/shared/tool-windows';
import {
  holdStill,
  launchApp,
  needsRealScreen,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { setUpPlaceholderShow } from './placeholder-show';

/*
 * alpha.31: a Messages, Timers or Picture in Picture window, or the window for Zoom, whose process dies is loaded again
 * by itself, on the page it had (src/main/watchdog.ts). Until then it stood there blank, or black in Zoom, until it was
 * closed by hand. The hall is as it was meanwhile.
 */

type Kind = ToolWindowKind | 'zoom';
const KINDS = ['messages', 'timers', 'pip', 'zoom'] as const satisfies readonly Kind[];
const NAMED: Readonly<Record<Kind, string>> = {
  messages: 'the Messages window',
  timers: 'the Timers window',
  pip: 'the Picture in Picture window',
  zoom: 'the window for Zoom',
};
const PAGE: Readonly<Record<Kind, string>> = {
  messages: 'tools.html?tool=messages',
  timers: 'tools.html?tool=timers',
  pip: 'pip.html',
  zoom: 'zoom.html',
};
const NONE = { windows: 0, pid: 0, shows: '' };

/** In the page: its words; in the window for Zoom 'a picture' once a frame of it is there that is not black. */
const LOOK = `(() => {
  const v = document.querySelector('[data-testid="zoom-picture"]');
  if (!v) return document.body.innerText.trim();
  if (v.videoWidth === 0) return '';
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 18;
  const g = c.getContext('2d');
  g.drawImage(v, 0, 0, 32, 18);
  return g.getImageData(0, 0, 32, 18).data.some((n, i) => i % 4 < 3 && n > 40) ? 'a picture' : '';
})()`;

/** The kind's one window as Main has it: its process, and what its page shows, once it is there: words, or a picture. */
const windowOf = (app: ElectronApplication, kind: Kind) =>
  app.evaluate(
    async ({ BrowserWindow }, [page, look]) => {
      const found = BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes(page));
      const [win] = found;
      if (!win || found.length > 1 || win.webContents.isCrashed() || win.webContents.isLoading())
        return { windows: found.length, pid: 0, shows: '' };
      const pid = win.webContents.getOSProcessId();
      // A page that dies as it is asked never answers: its death does.
      const shows = await new Promise<string | null>((resolve) => {
        const gone = () => {
          resolve(null);
        };
        win.webContents.once('render-process-gone', gone);
        void win.webContents
          .executeJavaScript(look)
          .then(String, () => null)
          .then((said) => {
            win.webContents.off('render-process-gone', gone);
            resolve(said);
          });
      });
      return shows === null ? { windows: 1, pid: 0, shows: '' } : { windows: 1, pid, shows };
    },
    [PAGE[kind], LOOK] as const,
  );

async function open(app: ElectronApplication, win: Page, kind: Kind) {
  await win.evaluate(async (tool) => {
    const d = (globalThis as PageGlobals).drashti;
    await (tool === 'zoom' ? d.zoom.open() : d.tools.open(tool, null));
  }, kind);
  // All of it: the same at two looks, half a second apart.
  let last = '';
  await expect
    .poll(
      async () => {
        const { shows } = await windowOf(app, kind);
        const whole = shows !== '' && shows === last;
        last = shows;
        return whole;
      },
      { message: `${kind} opens`, timeout: 30_000, intervals: [500] },
    )
    .toBe(true);
  return windowOf(app, kind);
}

/** Its process ended from outside, and what it showed there again, in the same one window, by a new process. */
async function diesAndIsBack(app: ElectronApplication, kind: Kind, was: { pid: number; shows: string }) {
  process.kill(was.pid, 'SIGKILL');
  await expect
    .poll(
      async () => {
        const { windows, pid, shows } = await windowOf(app, kind);
        return { windows, another: pid !== 0 && pid !== was.pid, shows };
      },
      { message: `${kind} is back`, timeout: 30_000 },
    )
    .toEqual({ windows: 1, another: true, shows: was.shows });
}

/** A show with a slide up, the operator window in front. */
async function sabha(): Promise<{ app: ElectronApplication; win: Page; slideUp: () => Promise<number> }> {
  // The stream's picture, which the window for Zoom shows, opens no real camera here (zoom-window.spec.ts).
  const { app } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const { kirtanId } = await setUpPlaceholderShow(win);
  const up = await win.evaluate(
    (presentationId) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'goLive', presentationId, slideIndex: 0 }),
    kirtanId,
  );
  expect(up).toMatchObject({ ok: true });
  const slideUp = () =>
    win.evaluate(
      async () =>
        (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slideIndex ?? -1,
    );
  return { app, win, slideUp };
}

for (const kind of KINDS)
  test(`${NAMED[kind]} whose process dies is back by itself, and closed while it waits for that it stays closed`, async () => {
    test.setTimeout(120_000);
    const { app, win, slideUp } = await sabha();
    const up = await slideUp();
    await diesAndIsBack(app, kind, await open(app, win, kind));
    // Closed after its second death, when it waits a second: no window of it comes.
    process.kill((await windowOf(app, kind)).pid, 'SIGKILL');
    await expect.poll(async () => (await windowOf(app, kind)).pid).toBe(0);
    await app.evaluate(({ BrowserWindow }, page) => {
      for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().includes(page)) w.close();
    }, PAGE[kind]);
    await expect.poll(() => windowOf(app, kind)).toEqual(NONE);
    await holdStill(async () => (await windowOf(app, kind)).windows === 0, 2500, `${kind} stays closed`);
    expect(await slideUp(), 'the hall').toBe(up);
    await app.close();
  });

// A capture gives a frame only when its page paints, and a still picture is not painted again: one just begun on it had no
// frame at all (the stream's own, October: program/capture.ts, wantFrame). The fake camera above always moves.
test('the window for Zoom is back with its picture though the picture stands still: a slide over a colour, no camera', async () => {
  test.setTimeout(120_000);
  const { app, win } = await sabha();
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.stream.setLayout('slides');
    await d.engine.dispatch({ type: 'setBackground', background: { kind: 'color', color: '#2e8b57' } });
  });
  const was = await open(app, win, 'zoom');
  /** The frames its picture has had. */
  const frames = () =>
    app.evaluate(
      async ({ BrowserWindow }, page) =>
        Number(
          await BrowserWindow.getAllWindows()
            .find((w) => w.webContents.getURL().includes(page))
            ?.webContents.executeJavaScript(
              `document.querySelector('[data-testid="zoom-picture"]').getVideoPlaybackQuality().totalVideoFrames`,
            ),
        ),
      PAGE.zoom,
    );
  let last = -1;
  await expect
    .poll(
      async () => {
        const now = await frames();
        const still = now === last;
        last = now;
        return still;
      },
      { message: 'the picture stands still for 3 s', timeout: 40_000, intervals: [3000] },
    )
    .toBe(true);
  await diesAndIsBack(app, 'zoom', was);
  await app.close();
});

// Only where Drashti is really in front: a quiet run's windows are never it, so there this would pass whatever happens.
test('each comes back behind the operator window, which keeps the keyboard: Space stays Next', async () => {
  needsRealScreen();
  test.setTimeout(180_000);
  const { app, win, slideUp } = await sabha();
  /** Where a key pressed now goes: the window in front, and the page that has the keyboard. */
  const keyboard = () =>
    app.evaluate(({ BrowserWindow, webContents }) => {
      const page = (url: string | undefined) => /([\w-]+)\.html/u.exec(url ?? '')?.[1] ?? 'none';
      return `${page(BrowserWindow.getFocusedWindow()?.webContents.getURL())}, ${page(webContents.getFocusedWebContents()?.getURL())}`;
    });
  for (const kind of KINDS) {
    const was = await open(app, win, kind);
    // Just opened it is in front itself: this look sees who has the keyboard.
    const own = kind === 'pip' || kind === 'zoom' ? kind : 'tools';
    await expect.poll(keyboard, { message: `${kind} opened` }).toBe(`${own}, ${own}`);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('index.html'))
        ?.focus();
    });
    await expect.poll(keyboard, { message: 'the operator window in front' }).toBe('index, index');
    await diesAndIsBack(app, kind, was);
    await holdStill(
      async () => (await keyboard()) === 'index, index',
      1500,
      `${kind} is back behind the operator window`,
    );
    const before = await slideUp();
    // To the page that has the keyboard, not to the operator's by name (as Playwright's own key would go).
    await app.evaluate(({ webContents }) => {
      const page = webContents.getFocusedWebContents();
      page?.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
      page?.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
    });
    await expect.poll(slideUp, { message: `Next with ${kind} back` }).not.toBe(before);
  }
  await app.close();
});
