import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import type { ToolWindowKind } from '../../../src/shared/controls/tool-windows';
import {
  chooseMenuItem,
  holdStill,
  launchApp,
  needsRealScreen,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slidesOf,
  windowShowing,
} from '../helpers/helpers';
import { logText } from '../helpers/log-lines';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * alpha.31: a Messages, Timers or Picture in Picture window, or the window for Zoom, whose process dies is loaded again
 * by itself, on the page it had (src/main/app/selftest/watchdog.ts). Until then it stood there blank, or black in Zoom, until it was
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
const PAGE: Readonly<Record<Kind | 'accessList', string>> = {
  messages: 'tools.html?tool=messages',
  timers: 'tools.html?tool=timers',
  pip: 'pip.html',
  zoom: 'zoom.html',
  accessList: 'access-list.html',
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
const windowOf = (app: ElectronApplication, kind: keyof typeof PAGE) =>
  app.evaluate(
    async ({ BrowserWindow }, [page, look]) => {
      // One whose page is gone, on its way out itself, has no address to ask for: it counts until it has gone.
      const pageGone = (w: Electron.BrowserWindow) => w.webContents.isDestroyed();
      const found = BrowserWindow.getAllWindows().filter(
        (w) => pageGone(w) || w.webContents.getURL().includes(page),
      );
      const [win] = found;
      if (
        !win ||
        found.length > 1 ||
        pageGone(win) ||
        win.webContents.isCrashed() ||
        win.webContents.isLoading()
      )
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
  return whole(app, kind);
}

/**
 * All of the window is there: the same at two looks, half a second apart. Never ended before: Playwright still asks a
 * new page things of its own, and an answer that comes after its process ended stops the test ("Assertion error").
 */
async function whole(app: ElectronApplication, kind: keyof typeof PAGE) {
  let last = '';
  await expect
    .poll(
      async () => {
        const { shows } = await windowOf(app, kind);
        const same = shows !== '' && shows === last;
        last = shows;
        return same;
      },
      { message: `${kind} opens`, timeout: 30_000, intervals: [500] },
    )
    .toBe(true);
  // However busy the computer: a page answers in turn, so what Playwright asked it before this is answered too. One
  // that has died already is asked nothing more.
  const page = await windowShowing(app, (p) => p.url().includes(PAGE[kind]), kind);
  await page.evaluate(() => true).catch(() => undefined);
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
async function sabha(): Promise<{
  app: ElectronApplication;
  win: Page;
  userData: string;
  slideUp: () => Promise<number>;
}> {
  // The stream's picture, which the window for Zoom shows, opens no real camera here (zoom-window.spec.ts).
  const { app, userData } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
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
  return { app, win, userData, slideUp };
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
      for (const w of BrowserWindow.getAllWindows())
        if (!w.webContents.isDestroyed() && w.webContents.getURL().includes(page)) w.close();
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
  const { app, win } = await sabha();
  // Up from its row, as an operator puts it up. Put up past the window, another presentation stays chosen in the middle,
  // and Next starts that one, at its first slide (actions.ts, nextOpens).
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
  await slidesOf(win, KIRTAN).nth(0).click();
  const upNow = (slide: number, message: string) =>
    expect(win.getByTestId('live-text'), message).toContainText(`${KIRTAN} · slide ${String(slide)} of 5`);
  await upNow(1, 'the first slide');
  /** Where a key pressed now goes: the window in front, and the page that has the keyboard. */
  const keyboard = () =>
    app.evaluate(({ BrowserWindow, webContents }) => {
      const page = (url: string | undefined) => /([\w-]+)\.html/u.exec(url ?? '')?.[1] ?? 'none';
      return `${page(BrowserWindow.getFocusedWindow()?.webContents.getURL())}, ${page(webContents.getFocusedWebContents()?.getURL())}`;
    });
  for (const [i, kind] of KINDS.entries()) {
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
    // To the page that has the keyboard, not to the operator's by name (as Playwright's own key would go).
    await app.evaluate(({ webContents }) => {
      const page = webContents.getFocusedWebContents();
      page?.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
      page?.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
    });
    await upNow(i + 2, `Next with ${kind} back`);
  }
  await app.close();
});

test('a Messages window that keeps dying: said once, given up on, and its button opens it at once', async () => {
  test.setTimeout(180_000);
  const { app, win, userData, slideUp } = await sabha();
  const up = await slideUp();
  await open(app, win, 'messages');
  const messages = () => windowOf(app, 'messages');
  for (let death = 1; death <= 6; death++) {
    await expect.poll(async () => (await messages()).pid, { timeout: 30_000 }).not.toBe(0);
    process.kill((await messages()).pid, 'SIGKILL');
    if (death === 1)
      await expect(
        win.getByText('Anything typed in it and not saved is gone.'),
        'what was typed is said to be gone',
      ).toBeVisible();
  }
  await expect
    .poll(() => logText(userData), { message: 'given up on' })
    .toMatch(/Watchdog: Messages window gave-up/u);
  expect(await messages(), 'empty, and one').toEqual({ windows: 1, pid: 0, shows: '' });
  await open(app, win, 'messages');
  expect(await slideUp(), 'the hall').toBe(up);
  await app.close();
});

test('the window for Zoom whose picture is refused once asks for it again', async () => {
  test.setTimeout(120_000);
  const { app, win } = await sabha();
  await open(app, win, 'zoom');
  const zoom = await windowShowing(app, (page) => page.url().includes(PAGE.zoom), 'the window for Zoom');
  await zoom.addInitScript(() => {
    const devices = navigator.mediaDevices;
    const real = devices.getDisplayMedia.bind(devices);
    let asked = 0;
    // Its page asks twice as it is made (StrictMode, in development only): refused for its first half second.
    const until = Date.now() + 500;
    devices.getDisplayMedia = (options) => {
      asked += 1;
      document.documentElement.dataset['asked'] = String(asked);
      return Date.now() < until || asked === 1
        ? Promise.reject(new DOMException('Placeholder refusal', 'NotReadableError'))
        : real(options);
    };
  });
  await zoom.reload();
  await expect(zoom.locator('html'), 'refused once at least').toHaveAttribute('data-asked', /^[1-9]/u);
  await expect
    .poll(async () => (await windowOf(app, 'zoom')).shows, {
      message: 'the picture is there',
      timeout: 20_000,
    })
    .toBe('a picture');
  await app.close();
});

test('the owner’s Access List whose process dies is back by itself with its list, and says what is gone', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({}, undefined, { as: 'owner' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await chooseMenuItem(app, 'access-list');
  const list = async () => (await windowOf(app, 'accessList')).shows;
  await expect.poll(list, { message: 'its list is there', timeout: 30_000 }).toMatch(/Gmail/u);
  const { pid } = await whole(app, 'accessList');
  process.kill(pid, 'SIGKILL');
  await expect(
    win.getByText('The Access List window stopped by itself. Drashti opens it again;'),
  ).toBeVisible();
  await expect.poll(list, { message: 'its list is back', timeout: 30_000 }).toMatch(/Gmail/u);
  expect((await windowOf(app, 'accessList')).pid).not.toBe(pid);
  await app.close();
});
