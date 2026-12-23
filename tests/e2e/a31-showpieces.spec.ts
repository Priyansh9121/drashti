import { expect, type Page, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { chooseMenuItem, closeLibrary, letTimePass, openLibrary, type PageGlobals } from './helpers';
import { launchMotionApp } from './ui29-operator-motion-native';
import { sizeOperatorWindow } from './window-size';

/*
 * The owner's showpieces (23 Dec 2026: "add delete playlist transitions, crazy animations and transitions from the
 * photos"): a deleted row goes as gold dust and Undo gathers it back, confetti when files have come in, sparks for a
 * heart, a colour that spreads from its card. Each takes no press and leaves nothing behind, and none plays while
 * anything is live, for a press made on the keyboard, or with movement off. Placeholder names only.
 */
type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);
type Seen = typeof globalThis & { played31?: string[] };
/** Every showpiece since the last look, in its order: they last under two seconds, so the page itself keeps count. */
const played = (win: Page) =>
  win.evaluate(() => {
    const was = (globalThis as Seen).played31 ?? [];
    (globalThis as Seen).played31 = [];
    return was;
  });
/** The window keeps still for 0.8 s after anything changes on the screens (QUIET_MS, ui/motion.ts). */
const quiet = (win: Page) => letTimePass(win, 900, 'the window’s own quiet after the show changed');
async function watch(win: Page): Promise<void> {
  await win.evaluate(() => {
    (globalThis as Seen).played31 = [];
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes)
        for (const node of addedNodes)
          if (node instanceof HTMLCanvasElement && node.dataset['showpiece31'])
            (globalThis as Seen).played31?.push(
              `${node.dataset['showpiece31']}${getComputedStyle(node).pointerEvents === 'none' ? '' : ' takes presses'}`,
            );
    }).observe(document.body, { childList: true });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (...change) => {
      (globalThis as Seen).played31?.push('window');
      return start(...change);
    };
  });
}
const rows = (win: Page) => win.getByTestId('playlist-node').locator('[data-testid="playlist-node-name"]');
async function deleteRow(win: Page, name: string, how: 'mouse' | 'keyboard'): Promise<void> {
  const row = win.getByTestId('playlist-node').filter({ hasText: name });
  if (how === 'mouse') {
    await row.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Delete…' }).click();
    await win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  } else {
    await row.focus();
    await win.keyboard.press('Shift+F10');
    await win.getByRole('menuitem', { name: 'Delete…' }).press('Enter');
    await win.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).press('Enter');
  }
  await expect(row).toHaveCount(0);
}
const undo = (win: Page) => win.getByRole('button', { name: /^Undo/u }).first().click();

test('a deleted playlist goes as gold dust, Undo gathers it, files come in with confetti, a colour spreads from its card', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s76');
      for (const name of ['Placeholder one', 'Placeholder two', 'Placeholder three'])
        await d.playlists.create(name, null, false);
      await d.engine.dispatch({ type: 'clearAll' });
    });
    await expect(rows(win).filter({ hasText: 'Placeholder three' })).toBeVisible();
    await watch(win);
    await quiet(win);

    await deleteRow(win, 'Placeholder two', 'mouse');
    await expect.poll(() => played(win)).toEqual(['dust']);
    // The rows under it wait for the dust, and then are where they belong.
    await expect(win.locator('[data-showpiece31]')).toHaveCount(0);
    await undo(win);
    await expect(rows(win).filter({ hasText: 'Placeholder two' })).toBeVisible();
    await expect.poll(() => played(win)).toEqual(['gather']);
    await expect(win.locator('[data-showpiece31]')).toHaveCount(0);
    expect(
      await win
        .getByTestId('playlist-node')
        .filter({ hasText: 'Placeholder two' })
        .evaluate((el) => getComputedStyle(el.closest('li') ?? el).opacity),
    ).toBe('1');

    const file = test.info().outputPath('Placeholder words.txt');
    writeFileSync(file, 'Placeholder line one\n\nPlaceholder line two\n');
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] });
    }, file);
    await (await openLibrary(win)).getByRole('button', { name: 'Import…', exact: true }).click();
    await win.getByRole('menuitem', { name: 'Files…' }).click();
    await expect.poll(() => played(win), { timeout: 20_000 }).toEqual(['confetti']);
    await expect(win.locator('[data-showpiece31]')).toHaveCount(0);
    await closeLibrary(win);

    await chooseMenuItem(app, 'appearance-window');
    const sheet = win.getByTestId('appearance-dialog');
    await sheet.getByTestId('appearance-favourite').click();
    await expect.poll(() => played(win)).toEqual(['sparks']);
    await sheet.locator('[role="radio"][data-choice="s79"]').first().click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's79');
    expect(await played(win)).toEqual(['window']);
    await win.keyboard.press('Escape');

    // Pro to Simple and back, two sides of one cube.
    for (const mode of ['simple', 'pro'] as const) {
      await win.locator('.console-mode-group').getByRole('button').first().dblclick();
      await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
      expect(await played(win)).toEqual(['window']);
    }
  } finally {
    await app.close();
  }
});

test('none of it while anything is live, from the keyboard, or with movement off, and the work is done all the same', async () => {
  test.setTimeout(90_000);
  const { app, win } = await launchMotionApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.appearance.choose('s76');
      for (const name of ['Placeholder one', 'Placeholder two', 'Placeholder three', 'Placeholder four'])
        await d.playlists.create(name, null, false);
      await d.engine.dispatch({ type: 'clearAll' });
    });
    await expect(rows(win).filter({ hasText: 'Placeholder four' })).toBeVisible();
    await watch(win);
    await quiet(win);

    await deleteRow(win, 'Placeholder one', 'keyboard');
    expect(await played(win)).toEqual([]);

    await dispatch(win, { type: 'showMessage', message: { id: 'placeholder', text: 'Placeholder message' } });
    await expect(win.getByTestId('live-text')).not.toContainText('Nothing live');
    await quiet(win);
    await deleteRow(win, 'Placeholder two', 'mouse');
    await undo(win);
    await expect(rows(win).filter({ hasText: 'Placeholder two' })).toBeVisible();
    await chooseMenuItem(app, 'appearance-window');
    const sheet = win.getByTestId('appearance-dialog');
    await sheet.locator('[role="radio"][data-choice="s79"]').first().click();
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's79');
    await win.keyboard.press('Escape');
    expect(await played(win)).toEqual([]);

    await dispatch(win, { type: 'clearAll' });
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await quiet(win);
    await deleteRow(win, 'Placeholder three', 'mouse');
    expect(await played(win)).toEqual([]);
  } finally {
    await app.close();
  }
});
