import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  answerAgain,
  approvedToken,
  closedWatch,
  newStandIn,
  PLACEHOLDER_PERSON,
  revoke,
} from '../helpers/access';
import { launchApp, lockPage, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

/*
 * The lock window goes as the operator window first shows (alpha.31, src/main/access/lock-goes.ts), so there is never a
 * moment with nothing on the screen; and in that moment it is only looked at: whatever its page still asks is refused.
 * The operator window is held from showing here (a test switch), so the moment lasts as long as the lock allows it.
 */
const HELD = { DRASHTI_TEST_SHOW_OPERATOR: 'test' };

type List = Awaited<ReturnType<typeof launchApp>>['access'];

/** A computer let in with its token, its operator window made and not shown: the lock window still stands. */
async function letInHeld(
  env: Record<string, string> = {},
): Promise<{ app: ElectronApplication; lock: Page; win: Page; list: List }> {
  const { app, access: list } = await launchApp({ ...HELD, ...env }, undefined, { as: 'locked' });
  const lock = await lockPage(app);
  await expect(lock.getByTestId('access-lock')).toHaveAttribute('data-phase', 'locked');
  const token = approvedToken(list, PLACEHOLDER_PERSON);
  await lock.getByTestId('access-have-token').click();
  await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
  await lock.getByTestId('access-token').fill(token);
  await lock.getByTestId('access-redeem').click();
  return { app, lock, win: await operatorPage(app), list };
}

/** The windows there are now, by their page, and whether each is on the screen. */
const windowsOf = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow: windows }) =>
    windows
      .getAllWindows()
      .filter((w) => /(?:lock|index)\.html/u.test(w.webContents.getURL()))
      .map((w) => ({
        page: w.webContents.getURL().includes('lock.html') ? 'lock' : 'operator',
        shown: w.isVisible(),
      }))
      .sort((a, b) => a.page.localeCompare(b.page)),
  );
const show = async (app: ElectronApplication, win: Page) => {
  await (
    await app.browserWindow(win)
  ).evaluate((w: BrowserWindow) => {
    w.show();
  });
};

test('let in: the lock window stands until the operator window shows, refuses whatever its page asks, then goes', async () => {
  const { app, lock, win } = await letInHeld();
  try {
    expect(await windowsOf(app)).toEqual([
      { page: 'lock', shown: true },
      { page: 'operator', shown: false },
    ]);
    const asked = await lock.evaluate(async () => {
      const { access } = (globalThis as PageGlobals).drashti;
      const answers = await Promise.allSettled([access.view(), access.retry(), access.quit()]);
      return answers.map((a) => a.status);
    });
    expect(asked).toEqual(['rejected', 'rejected', 'rejected']);
    await show(app, win);
    await expect.poll(() => lock.isClosed()).toBe(true);
    await operatorReady(win);
    expect(await windowsOf(app)).toEqual([{ page: 'operator', shown: true }]);
  } finally {
    await app.close();
  }
});

test('an operator window that never shows does not keep the lock window; Drashti goes on', async () => {
  const { app, lock, win } = await letInHeld();
  try {
    await expect.poll(() => lock.isClosed(), { timeout: 15_000 }).toBe(true);
    expect(await windowsOf(app)).toEqual([{ page: 'operator', shown: false }]);
    await operatorReady(win);
  } finally {
    await app.close();
  }
});

test('in that moment: closed by hand, Drashti opens all the same; quit, everything goes; access taken away, the lock goes and the stop is there', async () => {
  test.setTimeout(120_000);
  const byHand = await letInHeld();
  try {
    await (
      await byHand.app.browserWindow(byHand.lock)
    ).evaluate((w: BrowserWindow) => {
      w.close();
    });
    await expect.poll(() => byHand.lock.isClosed()).toBe(true);
    await show(byHand.app, byHand.win);
    await operatorReady(byHand.win);
  } finally {
    await byHand.app.close();
  }
  const quit = await letInHeld();
  const watch = closedWatch(quit.app);
  try {
    await quit.app.evaluate(({ app }) => {
      setImmediate(() => {
        app.quit();
      });
    });
    await watch.whenClosed;
  } finally {
    if (!watch.closed()) await quit.app.close();
  }
  const ended = await letInHeld({ DRASHTI_TEST_ACCESS_CHECK_MS: '500' });
  try {
    revoke(ended.list, PLACEHOLDER_PERSON);
    await expect(ended.win.getByTestId('access-stopped')).toHaveAttribute('data-reason', 'revoked', {
      timeout: 20_000,
    });
    await expect.poll(() => ended.lock.isClosed()).toBe(true);
  } finally {
    await ended.app.close();
  }
});

test('a token taken: the card says so, its boxes are a tick, and nothing is asked of the person any more', async () => {
  const { app, lock } = await letInHeld();
  try {
    await expect(lock.getByRole('heading', { level: 1 })).toHaveText('This computer is let in');
    await expect(lock.locator('[data-code-row]')).toHaveAttribute('data-state', 'taken');
    await expect(lock.getByTestId('access-redeem')).toHaveCount(0);
    await expect(lock.getByTestId('access-gmail')).not.toBeEditable();
    // One thing on the card: the Gmail, the token's name and its hint have gone.
    for (const part of ['> :first-child', '> :nth-child(2) > label', '> :nth-child(2) > p'])
      await expect(lock.getByTestId('access-token-form').locator(part)).toHaveCSS('opacity', '0');
    // With no button left on it, the page still follows how it may move: its boxes run together into their tick.
    await expect(lock.locator('html')).toHaveAttribute('data-console-motion30', /^(?:on|off)$/u);
  } finally {
    await app.close();
  }
});

// ---- the operator window's first show, as a token is taken (lock-goes.ts, onceTheLightIsUp) ----

/** As lock-goes.ts has it: from the yes until the light is up. */
const LIGHT_COMES_MS = 750;
/** And from a press there, so that a second one right after it still lands there; the light's own time ends it sooner. */
const SECOND_PRESS_MS = 400;

interface Shows {
  /** When the operator window was ready, whether it stood in sight in that same turn, and when it came. */
  ready?: number;
  atOnce?: boolean;
  shown?: number;
}
type Watched = typeof globalThis & { shows: Shows };

/** Watch the next window made, the operator's; and whether this computer asks for less movement, whatever it is set to. */
const watchShow = (app: ElectronApplication, o: { reduced: boolean; pressAsReady?: 'key' | 'mouse' }) =>
  app.evaluate(({ app, BrowserWindow: windows, systemPreferences }, { reduced, pressAsReady }) => {
    const settings = systemPreferences.getAnimationSettings();
    systemPreferences.getAnimationSettings = () => ({ ...settings, prefersReducedMotion: reduced });
    const shows: Shows = {};
    (globalThis as Watched).shows = shows;
    const lock = windows.getAllWindows()[0];
    app.once('browser-window-created', (_event, win) => {
      win.once('show', () => {
        shows.shown = Date.now();
      });
      win.once('ready-to-show', () => {
        shows.ready = Date.now();
        setImmediate(() => {
          shows.atOnce = win.isVisible();
          const at = { x: 5, y: 5, button: 'left', clickCount: 1 } as const;
          if (pressAsReady === 'key') lock?.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'a' });
          if (pressAsReady === 'mouse') lock?.webContents.sendInputEvent({ type: 'mouseDown', ...at });
        });
      });
    });
  }, o);

/** Once the operator window is there and the lock's gone: when it came, and the yes, from Drashti's own log. */
async function shown(app: ElectronApplication, lock: Page, userData: string) {
  await expect.poll(() => lock.isClosed(), { timeout: 30_000 }).toBe(true);
  await operatorReady(await operatorPage(app));
  const { ready = NaN, atOnce, shown: came = NaN } = await app.evaluate(() => (globalThis as Watched).shows);
  const yes = readFileSync(join(userData, 'logs', 'drashti.log'), 'utf8')
    .split('\n')
    .findLast((line) => line.includes('Access: let in: Drashti opens'));
  return { yes: Date.parse(yes?.split(' ')[0] ?? ''), ready, atOnce, came };
}

/** Let in with a token typed now; `hangs`: the lock's page answers nothing more once it says so. */
async function byToken(
  o: Parameters<typeof watchShow>[1] & { env?: Record<string, string>; hangs?: boolean },
) {
  const { app, access: list, userData } = await launchApp(o.env ?? {}, undefined, { as: 'locked' });
  try {
    const lock = await lockPage(app);
    await lock.getByTestId('access-have-token').click();
    await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
    await lock.getByTestId('access-token').fill(approvedToken(list, PLACEHOLDER_PERSON));
    await watchShow(app, o);
    if (o.hangs)
      await lock.getByTestId('access-world').evaluate((earth) => {
        new MutationObserver(() => {
          const until = performance.now() + 10_000;
          while (earth.dataset['mood'] === 'right' && performance.now() < until);
        }).observe(earth, { attributeFilter: ['data-mood'] });
      });
    await lock.getByTestId('access-redeem').click({ noWaitAfter: true });
    return await shown(app, lock, userData);
  } finally {
    await app.close();
  }
}

test('a token taken: the operator window, ready meanwhile, comes once the light is up; one ready later comes at once', async () => {
  const { yes, ready, atOnce, came } = await byToken({ reduced: false });
  expect(atOnce).toBe(ready - yes >= LIGHT_COMES_MS);
  // A timer counts from a moment before the log's line, and to the whole millisecond.
  expect(came).toBeGreaterThanOrEqual(Math.max(ready, yes + LIGHT_COMES_MS - 5));
  expect(came - Math.max(ready, yes + LIGHT_COMES_MS)).toBeLessThan(500);
});

for (const press of ['key', 'mouse'] as const)
  test(`a token taken: a press on the lock window (${press}) brings the operator window, once a second press is over`, async () => {
    const { yes, ready, came } = await byToken({ reduced: false, pressAsReady: press });
    const due = Math.max(ready, Math.min(ready + SECOND_PRESS_MS, yes + LIGHT_COMES_MS));
    expect(came).toBeGreaterThanOrEqual(due - 5);
    expect(came - due).toBeLessThan(250);
  });

test('a token taken where nothing is to move: the operator window comes the moment it is ready', async () => {
  expect((await byToken({ reduced: true })).atOnce).toBe(true);
});

for (const slow of ['light', 'minimal'])
  test(`a token taken on a slow computer (${slow}): no light is waited for, the operator window comes the moment it is ready`, async () => {
    const { atOnce } = await byToken({ reduced: false, env: { DRASHTI_TEST_PERFORMANCE: slow } });
    expect(atOnce).toBe(true);
  });

test('a token taken, and the lock’s page hangs at the yes: the operator window comes in its time all the same', async () => {
  const { yes, ready, came } = await byToken({ reduced: false, hangs: true });
  expect(came - Math.max(ready, yes + LIGHT_COMES_MS)).toBeLessThan(500);
});

test('an ordinary start is not kept waiting, though the lock window stood while its list did not answer', async () => {
  // A computer let in before, its list there but answering with an error page: the lock window, and Try Again.
  const list = await newStandIn();
  list.mode = 'error';
  const { app, userData } = await launchApp({}, undefined, { standIn: list });
  try {
    const lock = await lockPage(app);
    await expect(lock.getByTestId('access-retry')).toBeEnabled();
    answerAgain(list);
    await watchShow(app, { reduced: false });
    await lock.getByTestId('access-retry').click();
    expect((await shown(app, lock, userData)).atOnce).toBe(true);
  } finally {
    await app.close();
  }
});
