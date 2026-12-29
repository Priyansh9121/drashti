import { expect, type Locator, type Page, test } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importAndGetIds, launchApp, openLibrary, operatorPage, operatorReady } from '../../helpers/helpers';
import { chooseInPanel, ENGLISH, openPanel, writeFlows } from '../../sabha-flow/sabha-flow';
import { makeTestVideo } from '../../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../../helpers/seeing/window-size';

/*
 * A press that is refused (alpha.31, the hard tests: every person). Save stands in a dialog's foot, always in sight;
 * why it was refused is said in its body, which scrolls. Under the fold, Save seems to do nothing.
 */
const inSight = (words: Locator, what: string) =>
  expect(words, `${what}: why it was refused stands where it is seen`).toBeInViewport({ ratio: 1 });

test('Edit Video: an end before the start, with other parts under it', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const clip = join(mkdtempSync(join(tmpdir(), 'drashti-refused-')), 'Placeholder refused.webm');
    await importAndGetIds(win, [
      await makeTestVideo(win, clip, { seconds: 2, width: 320, height: 180, hue: 30 }),
    ]);
    await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    await win.getByTestId('media-item').filter({ hasText: 'Placeholder refused' }).click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
    const dialog = win.getByTestId('edit-video');
    await dialog.getByTestId('markers-start').fill('0:01.5');
    await dialog.getByTestId('markers-end').fill('0:00.5');
    await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    for (let i = 0; i < 4; i++) await dialog.getByRole('button', { name: 'Add a part', exact: true }).click();
    await dialog.getByTestId('markers-save').click();
    await inSight(dialog.getByRole('alert').filter({ hasText: 'an end after the start' }), 'Edit Video');
  } finally {
    await app.close();
  }
});

test('an item of the Sabha flow without its number, everything twice as large', async () => {
  const { english } = await writeFlows({ english: ENGLISH });
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const panel = await openPanel(win);
    await chooseInPanel(app, panel, english, ENGLISH.fileName);
    const row = panel.getByTestId('flow-row').nth(2);
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.focus();
    await win.keyboard.press('F2');
    const dialog = win.getByTestId('flow-item-dialog');
    const number = dialog.getByTestId('flow-item-no');
    await expect(number).toBeFocused();
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows())
        if (w.webContents.getURL().includes('index.html')) w.webContents.setZoomFactor(2);
    });
    await number.fill('');
    await tabTo(win, dialog.getByTestId('flow-item-save'));
    await win.keyboard.press('Enter');
    const why = dialog.locator('[data-field-error]');
    await inSight(why, 'the item');
    // The field to blame takes the keyboard: a screen reader says it with what is wrong, and it is mended at once.
    await expect(number, 'the number has the keyboard').toBeFocused();
    await expect(number).toHaveAccessibleDescription((await why.textContent()) ?? '');
    await win.keyboard.type('3');
    await expect(why).toHaveCount(0);
  } finally {
    await app.close();
  }
});

async function tabTo(win: Page, what: Locator): Promise<void> {
  for (let i = 0; i < 12 && !(await what.evaluate((el) => el === document.activeElement)); i++)
    await win.keyboard.press('Tab');
  await expect(what).toBeFocused();
}
