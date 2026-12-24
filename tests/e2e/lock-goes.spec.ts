import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { approvedToken, closedWatch, PLACEHOLDER_PERSON, revoke } from './access';
import { launchApp, lockPage, operatorPage, operatorReady, type PageGlobals } from './helpers';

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
    // With no button left on it, the page still follows how it may move: the card opens out into the light.
    await expect(lock.locator('html')).toHaveAttribute('data-console-motion30', /^(?:on|off)$/u);
  } finally {
    await app.close();
  }
});
