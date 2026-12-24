import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { join } from 'node:path';
import {
  launchApp,
  needsRealScreen,
  operatorPage,
  operatorReady,
  type PageGlobals,
  setUpScreen,
  useDisplay,
} from './helpers';

async function outputPage(app: ElectronApplication): Promise<Page> {
  const existing = app.windows().find((w) => w.url().includes('output.html'));
  if (existing) return existing;
  return app.waitForEvent('window', { predicate: (w) => w.url().includes('output.html') });
}

test('screen groups: assign a display, open an output, restore it after a restart', async () => {
  needsRealScreen();
  const first = await launchApp();
  let app = first.app;
  const win = await operatorPage(app);

  // Displays are listed with the resolution and refresh rate the OS reports.
  await win.getByRole('button', { name: 'Screens', exact: true }).click();
  const displayRow = win.getByTestId('display-row').first();
  await expect(displayRow).toContainText(/\d+ × \d+ · [\d.]+ Hz/);

  // Create a group and give it the first display.
  await win.getByLabel('New group name').fill('Main Hall');
  await win.getByRole('button', { name: 'Add group' }).click();
  await expect(win.getByTestId('screen-group')).toHaveCount(1);
  await useDisplay(win, displayRow);
  await expect(win.getByTestId('screen-state')).toContainText('Showing');

  // An output window opens on that display, in its own renderer process.
  const output = await outputPage(app);
  await expect(output.getByTestId('output-root')).toHaveAttribute('data-screen', /.+/);
  const facts = await app.evaluate(({ BrowserWindow, screen }) => {
    const all = BrowserWindow.getAllWindows();
    const out = all.find((w) => w.webContents.getURL().includes('output.html'));
    const op = all.find((w) => !w.webContents.getURL().includes('output.html'));
    if (!out || !op) return null;
    const display = screen.getDisplayMatching(out.getBounds());
    return {
      outputPid: out.webContents.getOSProcessId(),
      operatorPid: op.webContents.getOSProcessId(),
      bounds: out.getBounds(),
      displayBounds: display.bounds,
      alwaysOnTop: out.isAlwaysOnTop(),
      focusable: out.isFocusable(),
    };
  });
  expect(facts).not.toBeNull();
  expect(facts?.outputPid).not.toBe(facts?.operatorPid);
  expect(facts?.bounds).toEqual(facts?.displayBounds);
  expect(facts?.alwaysOnTop).toBe(true);
  expect(facts?.focusable).toBe(false);

  // Set a custom canvas size.
  await win.getByText(/^Picture size: /u).click();
  const width = win.getByLabel('Width', { exact: true });
  await width.fill('1536');
  await width.press('Enter');
  await expect(width).toHaveValue('1536');

  await app.close();

  // Restart with the same data folder: the output comes back by itself.
  const second = await launchApp({}, first.userData);
  app = second.app;
  const out2 = await outputPage(app);
  await expect(out2.getByTestId('output-root')).toHaveAttribute('data-screen', /.+/);
  const win2 = await operatorPage(app);
  await win2.getByRole('button', { name: 'Screens', exact: true }).click();
  await expect(win2.getByText(/^Picture size: 1536 × /u)).toBeVisible();
  await expect(win2.getByTestId('screen-state')).toContainText('Showing');
  await app.close();

  // Pretend the display is gone: point the screen at one that is not connected.
  const db = new Database(join(first.userData, 'drashti.sqlite'));
  db.prepare('UPDATE screens SET display_key = ?').run(
    JSON.stringify({
      id: 987654,
      label: 'Unplugged TV',
      pixelWidth: 1234,
      pixelHeight: 567,
      x: 99999,
      y: 0,
      internal: false,
    }),
  );
  db.close();

  const third = await launchApp({}, first.userData);
  app = third.app;
  const win3 = await operatorPage(app);
  await win3.getByRole('button', { name: 'Screens', exact: true }).click();
  await expect(win3.getByTestId('screen-state')).toHaveText('Display not connected');
  expect(app.windows().some((w) => w.url().includes('output.html'))).toBe(false);
  await app.close();
});

test('an output turned off while its page is still loading never brings Drashti down', async () => {
  test.setTimeout(120_000);
  // Turned off at once, again and again: each output window is destroyed before or as its page first
  // draws. Showing a window as it was being destroyed crashed Drashti on Windows (Session 10).
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const screenId = await setUpScreen(win);
  for (let i = 0; i < 20; i++)
    await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      for (const enabled of [false, true]) {
        const r = await d.screens.updateScreen(id, { enabled });
        if (!r.ok) throw new Error(r.message);
      }
    }, screenId);
  await win.evaluate(async (id) => {
    await (globalThis as PageGlobals).drashti.screens.updateScreen(id, { enabled: false });
  }, screenId);
  await expect
    .poll(() => app.windows().filter((w) => !w.isClosed() && w.url().includes('output.html')).length)
    .toBe(0);
  // Still running, and still answering.
  expect(app.process().exitCode).toBeNull();
  // The window's own line of what it runs on (the status bar's version until alpha.28.1, never seen since).
  await expect(win.locator('span[hidden][data-testid="app-info"]')).toContainText(/Electron \d/u);
  await app.close();
});

test('a screen, and a group with one, ask before the hall goes dark; an empty group goes at once', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.keyboard.press('b');
    await expect(win.getByTestId('blackout-button')).toHaveAccessibleName(/^Black-out is on/u);
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const groups = win.getByTestId('screen-group');
    const add = async (name: string, count: number) => {
      await win.getByLabel('New group name').fill(name);
      await win.getByRole('button', { name: 'Add group' }).click();
      await expect(groups).toHaveCount(count);
    };
    await add('Placeholder Hall', 1);
    await useDisplay(win, win.getByTestId('display-row').first());
    await expect(win.getByTestId('screen-row')).toHaveCount(1);

    // Its picture's size, folded: the line says it, and the fields under it change it.
    await win.getByText(/^Picture size: 1920 × 1080$/u).click();
    const width = win.getByLabel('Width', { exact: true });
    await width.fill('1536');
    await width.press('Enter');
    await expect(win.getByText(/^Picture size: 1536 × 1080$/u)).toBeVisible();

    // The group: Cancel has the keyboard and keeps all of it.
    await groups.first().getByRole('button', { name: 'Delete group' }).click();
    const ask = win.getByTestId('group-delete-confirm');
    await expect(ask).toContainText('Delete “Placeholder Hall”?');
    await expect(ask).toContainText(/“[^”]+” goes dark at once\./u);
    await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await win.keyboard.press('Enter');
    await expect(ask).toHaveCount(0);
    await expect(win.getByTestId('screen-row')).toHaveCount(1);

    // Its screen: the same question the screens dashboard asks.
    await win
      .getByTestId('screen-row')
      .getByRole('button', { name: /^Remove/u })
      .click();
    const gone = win.getByTestId('screen-remove-confirm');
    await expect(gone).toContainText(/“[^”]+” goes dark at once\./u);
    // The show is on (Black-out): it stands beside LIVE, never over it.
    const liveSlot = win.locator('[data-arrangement-slot="live"]');
    await expect
      .poll(async () => {
        const [ask, live] = [await gone.boundingBox(), await liveSlot.boundingBox()];
        return ask && live ? live.x - (ask.x + ask.width) : null;
      })
      .toBeGreaterThanOrEqual(0);
    await gone.getByRole('button', { name: 'Remove' }).click();
    await expect(win.getByTestId('screen-row')).toHaveCount(0);

    // Nothing to lose: no question.
    await groups.first().getByRole('button', { name: 'Delete group' }).click();
    await expect(groups).toHaveCount(0);
    await expect(ask).toHaveCount(0);
  } finally {
    await app.close();
  }
});
