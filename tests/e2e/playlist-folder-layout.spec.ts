import { expect, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { makeTestImage } from './test-media';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

test('a watched folder playlist keeps grid and card choices across subfolders without changing its order or live picture', async () => {
  test.setTimeout(180_000);
  const work = mkdtempSync(join(tmpdir(), 'drashti-folder-layout-'));
  const top = join(work, 'Placeholder folder views');
  mkdirSync(join(top, 'Week 1'), { recursive: true });
  const { app } = await launchApp({
    DRASHTI_TEST_SMART_SCAN_MS: '1000',
    DRASHTI_TEST_SMART_SETTLE_MS: '500',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    for (const [name, color] of [
      ['Opening.png', '#14532d'],
      ['Welcome.png', '#1e3a8a'],
      [join('Week 1', 'First.png'), '#7f1d1d'],
      [join('Week 1', 'Second.png'), '#713f12'],
    ] as const)
      await makeTestImage(win, join(top, name), { color });
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [path] });
    }, top);
    await win.getByRole('button', { name: 'New playlist or folder', exact: true }).click();
    await win.getByRole('menuitem', { name: 'Smart Playlist from a Folder…', exact: true }).click();
    const node = win.getByTestId('playlist-node').filter({ hasText: 'Placeholder folder views' });
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-node-id');
    if (!id) throw new Error('No folder playlist');
    const open = win.getByTestId('open-playlist');
    const rows = open.getByTestId('playlist-item');
    await expect.poll(() => rows.count(), { timeout: 120_000 }).toBe(2);
    const labels = () => rows.locator('[data-label]').allTextContents();
    await expect.poll(labels).toEqual(['Opening.png', 'Welcome.png']);
    const whole = () =>
      win.evaluate(async (id) => (globalThis as PageGlobals).drashti.playlists.items(id), id);
    await expect.poll(async () => (await whole()).length).toBe(5);
    await rows.first().click();
    await expect(rows.first()).toHaveAttribute('data-live', 'true');
    const live = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers);
    const initial = await live();
    expect(initial.background).not.toBeNull();
    const original = await whole();
    await open.getByLabel('Playlist layout', { exact: true }).selectOption('grid');
    await open.getByLabel('Playlist preview size', { exact: true }).fill('160');
    await expect(open).toHaveAttribute('data-playlist-layout', 'grid');
    await expect
      .poll(() =>
        rows.evaluateAll((all) => {
          const boxes = all.map((node) => node.getBoundingClientRect());
          return (
            boxes.length === 2 &&
            Math.abs((boxes[0]?.top ?? -10000) - (boxes[1]?.top ?? 10000)) < 2 &&
            (boxes[1]?.left ?? 0) > (boxes[0]?.left ?? Infinity)
          );
        }),
      )
      .toBe(true);
    await win.getByTestId('playlist-folder').filter({ hasText: 'Week 1' }).click();
    await expect(win.getByTestId('playlist-items')).toHaveAttribute('data-folder', 'Week 1');
    await expect.poll(labels).toEqual(['First.png', 'Second.png']);
    await expect(open.getByLabel('Playlist layout', { exact: true })).toHaveValue('grid');
    await open.getByLabel('Playlist layout', { exact: true }).selectOption('cards');
    await win.getByTestId('folder-up').click();
    await expect.poll(labels).toEqual(['Opening.png', 'Welcome.png']);
    await expect(open.getByLabel('Playlist layout', { exact: true })).toHaveValue('cards');
    await expect
      .poll(() =>
        rows.evaluateAll(
          (all) =>
            (all[1]?.getBoundingClientRect().top ?? 0) > (all[0]?.getBoundingClientRect().bottom ?? Infinity),
        ),
      )
      .toBe(true);
    expect(await whole()).toEqual(original);
    expect(await live()).toEqual(initial);
    await open.getByTestId('playlist-close').click();
    await node.click();
    await expect(open.getByLabel('Playlist layout', { exact: true })).toHaveValue('cards');
    await expect(open.getByLabel('Playlist preview size', { exact: true })).toHaveValue('160');
  } finally {
    await app.close();
    rmSync(work, { recursive: true, force: true });
  }
});
