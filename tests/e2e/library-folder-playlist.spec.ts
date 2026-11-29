import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dropFiles, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { makeTestTone, makeTestVideo } from './test-media';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

// QA25-FOLDERLIST-1/2: generated media and placeholder words only.
for (const mode of ['pro', 'simple'] as const) {
  test(`${mode}: folder drops and imports reuse one same-name playlist; rename, Undo and delete keep it`, async () => {
    const { app } = await launchApp();
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const work = mkdtempSync(join(tmpdir(), 'drashti-folderlist-'));
    const words = join(work, 'Placeholder words.txt');
    const later = join(work, 'Placeholder later.txt');
    writeFileSync(words, 'Placeholder first line\n');
    writeFileSync(later, 'Placeholder later line\n');
    const sound = makeTestTone(join(work, 'Placeholder sound.wav'), { seconds: 1 });
    const clip = await makeTestVideo(win, join(work, 'Placeholder clip.webm'), { seconds: 1 });
    if (mode === 'simple') {
      await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      await expect(win.getByTestId('simple-mode')).toBeVisible();
    }
    const folderId = await win.evaluate(async () => {
      const result = await (globalThis as PageGlobals).drashti.playlists.create('Placeholder folder', null, true);
      if (!result.ok || !result.ids[0]) throw new Error('The placeholder folder was not made.');
      return result.ids[0];
    });
    const folder = win.locator(`[data-testid="playlist-node"][data-node-id="${folderId}"]`);
    await expect(folder).toBeVisible();
    await dropFiles(win, folder, [words, sound, clip], { overlay: false });
    const children = () => win.evaluate(async (parentId) =>
      (await (globalThis as PageGlobals).drashti.playlists.tree()).filter((p) => p.parentId === parentId), folderId);
    await expect.poll(children).toMatchObject([{ name: 'Placeholder folder', isFolder: false, itemCount: 3 }]);
    const childId = (await children())[0]?.id ?? '';
    const rows = win.getByTestId('open-playlist').getByTestId('playlist-item');
    await expect(rows).toHaveCount(3);
    await expect(win.getByTestId('playlist-title')).toHaveText('Placeholder folder');
    await expect(win.getByTestId('drop-new-dialog')).toHaveCount(0);

    // Re-imported items are skipped by the importer and still count as successful folder deliveries.
    await dropFiles(win, folder, [sound, words, clip], { overlay: false });
    await expect.poll(async () => (await win.evaluate(async () =>
      (globalThis as PageGlobals).drashti.library.listImportRuns())).length).toBe(2);
    await expect(rows).toHaveCount(3);
    await expect.poll(children).toMatchObject([{ id: childId, itemCount: 3 }]);

    await folder.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Rename…', exact: true }).click();
    const name = win.getByRole('textbox', { name: 'Folder name' });
    await name.fill('Placeholder renamed');
    await name.press('Enter');
    await expect.poll(children).toMatchObject([{ id: childId, name: 'Placeholder renamed' }]);

    // Keyboard menu import into that folder, even with its playlist already open.
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    }, later);
    await folder.focus();
    await folder.press('Shift+F10');
    await win.getByRole('menuitem', { name: 'Import files here…', exact: true }).click();
    await expect(rows).toHaveCount(4);
    await expect.poll(children).toMatchObject([{ id: childId, itemCount: 4 }]);
    const undo = win.getByTestId('undo-removal');
    await undo.getByRole('button', { name: /Undo/ }).click();
    await expect(rows).toHaveCount(3);
    await expect.poll(children).toMatchObject([{ id: childId, itemCount: 3 }]);

    // Today's folder question and Undo restore the folder and its one playlist together.
    await folder.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Delete…', exact: true }).click();
    const confirm = win.getByTestId('remove-confirm');
    await expect(confirm).toContainText('Delete folder “Placeholder renamed”?');
    await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(folder).toBeVisible();
    await folder.click({ button: 'right' });
    await win.getByRole('menuitem', { name: 'Delete…', exact: true }).click();
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(folder).toHaveCount(0);
    await undo.getByRole('button', { name: /Undo/ }).click();
    await expect(folder).toBeVisible();
    await expect.poll(children).toMatchObject([{ id: childId, itemCount: 3 }]);
    expect(await children()).toHaveLength(1);
    await app.close();
  });
}
