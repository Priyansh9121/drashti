import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  closeLibrary,
  dropFiles,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { mouseDrag } from './mouse-drag';
import { CI_WINDOW, sizeOperatorWindow } from './window-size';

// Display-only layout changes must never alter the show or the saved order.
test('playlist thumbnail grid and preview cards preserve order and live state and remember their size', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const made = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const words = await d.library.newFromWords(
        'Placeholder layout slides',
        'Placeholder first\n\nPlaceholder second\n\nPlaceholder third\n\nPlaceholder fourth',
      );
      if (!words.ok) throw new Error(words.message);
      const list = await d.playlists.create('Placeholder layout playlist', null, false);
      if (!list.ok || !list.ids[0]) throw new Error('No playlist created');
      const added = await d.playlists.addItems(list.ids[0], null, [
        { kind: 'presentation', presentationId: words.id },
      ]);
      if (!added.ok) throw new Error(added.message);
      return { id: list.ids[0] };
    });
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder layout playlist' }).click();
    const open = win.getByTestId('open-playlist');
    const slides = open.getByTestId('slide-thumb');
    await expect(slides).toHaveCount(4);
    await slides.nth(1).click();
    await expect(slides.nth(1)).toHaveAttribute('aria-current', 'true');
    const before = await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      return { items: await d.playlists.items(id), state: (await d.engine.snapshot()).state.live };
    }, made.id);
    const labels = await slides.getByTestId('slide-label').allTextContents();
    await open.getByLabel('Playlist layout', { exact: true }).selectOption('grid');
    await open.getByLabel('Playlist preview size', { exact: true }).fill('160');
    await expect(open).toHaveAttribute('data-playlist-layout', 'grid');
    await expect
      .poll(async () =>
        slides.evaluateAll((nodes) => {
          const boxes = nodes.map((node) => node.getBoundingClientRect());
          return (
            boxes.length >= 2 &&
            Math.abs((boxes[0]?.top ?? -10000) - (boxes[1]?.top ?? 10000)) < 2 &&
            (boxes[1]?.left ?? -10000) > (boxes[0]?.left ?? 10000)
          );
        }),
      )
      .toBe(true);
    const gridPicture = await slides.first().locator('[data-slide-preview]').boundingBox();
    expect(gridPicture?.width).toBeGreaterThan(100);
    await open.getByLabel('Playlist layout', { exact: true }).selectOption('cards');
    await expect(open).toHaveAttribute('data-playlist-layout', 'cards');
    await expect
      .poll(async () =>
        slides.evaluateAll(
          (nodes) =>
            (nodes[1]?.getBoundingClientRect().top ?? 0) >
            (nodes[0]?.getBoundingClientRect().bottom ?? Infinity),
        ),
      )
      .toBe(true);
    expect(await slides.getByTestId('slide-label').allTextContents()).toEqual(labels);
    await expect(slides.nth(1)).toHaveAttribute('aria-current', 'true');
    const after = await win.evaluate(async (id) => {
      const d = (globalThis as PageGlobals).drashti;
      return { items: await d.playlists.items(id), state: (await d.engine.snapshot()).state.live };
    }, made.id);
    expect(after).toEqual(before);
    await open.getByTestId('playlist-close').click();
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder layout playlist' }).click();
    await expect(open.getByLabel('Playlist layout', { exact: true })).toHaveValue('cards');
    await expect(open.getByLabel('Playlist preview size', { exact: true })).toHaveValue('160');
    await open.getByLabel('Playlist layout', { exact: true }).selectOption('list');
    await expect(open).toHaveAttribute('data-playlist-layout', 'list');
    await expect(open.getByLabel('Playlist preview size', { exact: true })).toHaveCount(0);
    expect(await slides.getByTestId('slide-label').allTextContents()).toEqual(labels);
  } finally {
    await app.close();
  }
});

test('file drops reuse the open playlist including the Library sheet, or the selected folder without a create dialog', async () => {
  const { app } = await launchApp();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-selected-drop-'));
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    await expect(win.getByTestId('library-sheet')).toHaveCount(0);
    const files = ['first', 'second', 'third'].map((name) => {
      const file = join(dir, `Placeholder ${name}.txt`);
      writeFileSync(file, `Placeholder ${name} words`);
      return file;
    });
    const made = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.playlists.create('Placeholder selected playlist', null, false);
      const folder = await d.playlists.create('Placeholder selected folder', null, true);
      if (!list.ok || !folder.ok || !list.ids[0] || !folder.ids[0]) throw new Error('No destinations');
      return { list: list.ids[0], folder: folder.ids[0] };
    });
    await win.locator(`[data-testid="playlist-node"][data-node-id="${made.list}"]`).click();
    const centre = win.getByRole('main', { name: 'Playlist and slides', exact: true });
    await dropFiles(win, centre, [files[0] ?? ''], { overlay: false });
    await expect
      .poll(() =>
        win.evaluate(
          async (id) => (await (globalThis as PageGlobals).drashti.playlists.items(id)).length,
          made.list,
        ),
      )
      .toBe(1);
    const library = await openLibrary(win);
    await dropFiles(win, library, [files[1] ?? '']);
    await expect
      .poll(() =>
        win.evaluate(
          async (id) => (await (globalThis as PageGlobals).drashti.playlists.items(id)).length,
          made.list,
        ),
      )
      .toBe(2);
    await closeLibrary(win);
    await win.getByTestId('open-playlist').getByTestId('playlist-close').click();
    await win.locator(`[data-testid="playlist-node"][data-node-id="${made.folder}"]`).click();
    await dropFiles(win, centre, [files[2] ?? ''], { overlay: false });
    await expect
      .poll(() =>
        win.evaluate(
          async (parentId) =>
            (await (globalThis as PageGlobals).drashti.playlists.tree())
              .filter((node) => node.parentId === parentId)
              .map((node) => node.itemCount),
          made.folder,
        ),
      )
      .toEqual([1]);
    await expect(win.getByTestId('drop-new-dialog')).toHaveCount(0);
    expect(
      await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.playlists.tree()).filter((node) => node.isFolder).length,
      ),
    ).toBe(1);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a playlist created from New is open and takes the next file drop without another creation prompt', async () => {
  const { app } = await launchApp();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-new-playlist-drop-'));
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const file = join(dir, 'Placeholder new playlist words.txt');
    writeFileSync(file, 'Placeholder newly created playlist');
    await win
      .getByTestId('playlists')
      .getByRole('button', { name: 'New playlist or folder', exact: true })
      .click();
    await win.getByRole('menuitem', { name: 'New playlist', exact: true }).click();
    const name = win.getByRole('textbox', { name: 'Playlist name', exact: true });
    await name.fill('Placeholder newly open');
    await name.press('Enter');
    const open = win.getByTestId('open-playlist');
    await expect(open.getByTestId('playlist-title')).toHaveText('Placeholder newly open');
    await dropFiles(win, win.getByRole('main', { name: 'Playlist and slides', exact: true }), [file], {
      overlay: false,
    });
    await expect(open.getByTestId('playlist-item')).toHaveCount(1);
    await expect(win.getByTestId('drop-new-dialog')).toHaveCount(0);
    expect(
      await win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.playlists.tree()).filter((node) => !node.isFolder)
            .length,
      ),
    ).toBe(1);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('thumbnail grid dragging uses the tile left and right halves and preserves library order, live slide and Undo', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, CI_WINDOW);
    const made = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const words = await d.library.newFromWords(
        'Placeholder grid drag',
        'Placeholder one\n\nPlaceholder two\n\nPlaceholder three\n\nPlaceholder four',
      );
      if (!words.ok) throw new Error(words.message);
      const list = await d.playlists.create('Placeholder grid drag list', null, false);
      if (!list.ok || !list.ids[0]) throw new Error('No playlist');
      const added = await d.playlists.addItems(list.ids[0], null, [
        { kind: 'presentation', presentationId: words.id },
      ]);
      if (!added.ok) throw new Error(added.message);
      return { listId: list.ids[0], presentationId: words.id };
    });
    await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder grid drag list' }).click();
    const open = win.getByTestId('open-playlist');
    await open.getByLabel('Playlist layout', { exact: true }).selectOption('grid');
    await open.getByLabel('Playlist preview size', { exact: true }).fill('160');
    const slides = open.getByTestId('slide-thumb');
    await expect(slides).toHaveCount(4);
    const labels = slides.getByTestId('slide-label');
    const original = await labels.allTextContents();
    const libraryOrder = () =>
      win.evaluate(
        async (id) => (globalThis as PageGlobals).drashti.library.getPresentation(id),
        made.presentationId,
      );
    const originalDoc = await libraryOrder();
    await slides.nth(1).click();
    const live = () =>
      win.evaluate(
        async () =>
          (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slide.id,
      );
    const initialLive = await live();
    const boxes = await slides.evaluateAll((all) =>
      all.map((node) => {
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y };
      }),
    );
    expect(boxes[1]?.y).toBe(boxes[0]?.y);
    expect(boxes[1]?.x).toBeGreaterThan(boxes[0]?.x ?? Infinity);
    await mouseDrag(win, slides.nth(3), slides.first(), 'left');
    await expect(labels).toHaveText([original[3] ?? '', ...original.slice(0, 3)]);
    expect(await live()).toBe(initialLive);
    await expect(slides.nth(2)).toHaveAttribute('aria-current', 'true');
    expect(await libraryOrder()).toEqual(originalDoc);
    await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/ }).click();
    await expect(labels).toHaveText(original);
    await mouseDrag(win, slides.first(), slides.nth(1), 'right');
    await expect(labels).toHaveText([original[1] ?? '', original[0] ?? '', ...original.slice(2)]);
    await slides.first().click();
    await win.getByTestId('show-next').click();
    await expect(slides.nth(1)).toHaveAttribute('aria-current', 'true');
    expect(await libraryOrder()).toEqual(originalDoc);
    await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/ }).click();
    await expect(labels).toHaveText(original);
    await expect(slides.first()).toHaveAttribute('aria-current', 'true');
  } finally {
    await app.close();
  }
});
