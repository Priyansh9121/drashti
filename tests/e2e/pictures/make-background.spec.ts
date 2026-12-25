import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { expectFits } from '../helpers/seeing/fit';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
  slideEditorWindow,
} from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * Make a background (alpha.31): the 22 painted by Drashti itself, from the wallpapers and from the slide editor's
 * Background. What is used is a picture in the library like any other. Placeholder names only.
 */

/** The window, all 22 tiles and the large picture painted. */
async function painted(page: Page) {
  const made = page.getByTestId('make-background');
  await expect(made).toBeVisible();
  await expect(made.locator('[data-testid="background-tile"][data-painted]')).toHaveCount(22, {
    timeout: 60_000,
  });
  await expect(made.getByTestId('background-sample')).toHaveAttribute('data-painted', /\d/u);
  return made;
}

/** The library's pictures by name, with their size. */
const pictures = (win: Page) =>
  win.evaluate(async () => {
    const media = await (globalThis as PageGlobals).drashti.library.listMedia();
    return Promise.all(
      media
        .filter((m) => m.kind === 'image')
        .map(async ({ id, name }) => {
          const picture = new Image();
          picture.src = `drashti-media://media/${id}`;
          await picture.decode();
          return { name, width: picture.naturalWidth, height: picture.naturalHeight };
        }),
    );
  });

const wallpapers = (win: Page) =>
  win.evaluate(async () => {
    const view = await (globalThis as PageGlobals).drashti.wallpapers.view();
    return view.wallpapers.map((w) => `${w.name}${w.id === view.chosenId ? ' *' : ''}`);
  });

test('a wallpaper made: 22 kinds seen, one chosen with its colours, another one, used, and taken back with Undo', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_TEST_UNDO_LINE: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await win.locator('[data-arrangement-slot="wallpaper"]').getByTestId('wallpaper-choose').click();
    await win.getByTestId('wallpapers-make').click();

    const made = await painted(win);
    await expectFits(made, 'Make a background at 1024 × 645');
    await expectNoSeriousA11yIssues(win, 'Make a background');

    // Cancel leaves nothing behind.
    await made.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(made).toHaveCount(0);
    expect(await pictures(win)).toEqual([]);

    await win.getByTestId('wallpapers-make').click();
    await painted(win);
    const sample = made.getByTestId('background-sample');
    const next = async (press: () => Promise<void>) => {
      const was = (await sample.getAttribute('data-painted')) ?? '';
      await press();
      await expect(sample).not.toHaveAttribute('data-painted', was);
    };
    await next(() => made.getByRole('radio', { name: 'Handmade paper', exact: true }).click());
    await next(() => made.getByTestId('background-another').click());
    // Dark words on ivory, light words on every other.
    await expect(made.locator('[data-words="dark"]')).toBeVisible();
    await next(() => made.getByRole('radio', { name: 'Deep blue', exact: true }).click());
    await expect(made.locator('[data-words="light"]')).toBeVisible();
    // The arrow keys go from one to the next, as in every choice of one.
    await made.getByRole('radio', { name: 'Handmade paper', exact: true }).focus();
    await next(() => win.keyboard.press('ArrowRight'));
    await expect(made.getByRole('radio', { name: 'Map lines', exact: true })).toBeChecked();
    await next(() => win.keyboard.press('ArrowLeft'));

    await made.getByTestId('background-use').click();
    await expect(made).toHaveCount(0, { timeout: 60_000 });
    expect(await wallpapers(win)).toEqual(['Handmade paper, Deep blue *']);
    const [kept] = await pictures(win);
    expect(kept?.name).toBe('Handmade paper, Deep blue.jpg');
    expect(kept?.height).toBeGreaterThanOrEqual(1080);
    expect(kept?.width).toBeLessThanOrEqual(3840);

    await win.getByTestId('wallpaper-picker-close').click();
    await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
    await expect.poll(() => wallpapers(win)).toEqual([]);
    // The picture stays in the library, as any other does.
    expect(await pictures(win)).toHaveLength(1);
  } finally {
    await app.close();
  }
});

test('Cancel behind another import takes the picture back: it never comes into the library', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.locator('[data-arrangement-slot="wallpaper"]').getByTestId('wallpaper-choose').click();
    await win.getByTestId('wallpapers-make').click();
    const made = await painted(win);
    await made.getByRole('radio', { name: 'Square dots', exact: true }).click();

    // Songs enough to be at it long after the painting is done.
    const dir = mkdtempSync(join(tmpdir(), 'drashti-made-'));
    const songs = join(dir, 'songs');
    mkdirSync(songs);
    for (let i = 0; i < 5000; i++)
      writeFileSync(join(songs, `Placeholder ${String(i)}.txt`), `Placeholder ${String(i)}\n`);
    await win.evaluate((folder) => {
      const { library } = (globalThis as PageGlobals).drashti;
      void library.importPaths([folder]);
      return new Promise<void>((resolve) => {
        const off = library.onImportProgress((p) => {
          if (p.phase !== 'importing') return;
          off();
          (globalThis as { songs?: string }).songs = p.runId;
          resolve();
        });
      });
    }, songs);
    await made.getByTestId('background-use').click();
    await expect(made.getByRole('status')).toContainText('Putting it into the library…', { timeout: 60_000 });
    await expect(made.getByRole('progressbar')).toHaveCount(0);
    await made.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(made).toHaveCount(0);

    // The songs stopped, and the next import done: the painted one's turn has gone by.
    await win.evaluate(() => {
      const g = globalThis as PageGlobals & { songs?: string };
      return g.drashti.library.cancelImport(g.songs ?? '');
    });
    const last = join(dir, 'Placeholder last.txt');
    writeFileSync(last, 'Placeholder last\n');
    await importAndGetIds(win, [last]);
    expect(await pictures(win)).toEqual([]);
    expect(await wallpapers(win)).toEqual([]);
    // Nor does it stand in the status line as an import that waits.
    await expect(win.getByTestId('import-progress')).toHaveCount(0);
  } finally {
    await app.close();
  }
});

test('a slide’s background made in the slide editor, in the slide’s shape, and taken back with Undo', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(mkdtempSync(join(tmpdir(), 'drashti-made-')), 'Placeholder song.txt');
    writeFileSync(file, 'Placeholder first slide\n\nPlaceholder second slide\n');
    await importAndGetIds(win, [file]);
    await openLibrary(win);
    await win.getByTestId('presentation-list').getByRole('button', { name: 'Placeholder song' }).click();
    await win.getByTestId('edit-slides').click();
    const { ed, editor } = await slideEditorWindow(app, { simple: true });
    await editor.getByTestId('quick-background').click();
    await ed.getByRole('menuitem', { name: 'Make a background…' }).click();
    const made = await painted(ed);
    await made.getByTestId('background-use').click();
    await expect(made).toHaveCount(0, { timeout: 60_000 });
    const behind = editor.getByTestId('editor-slide').locator('img[src*="drashti-media"]');
    await expect(behind).toHaveCount(1);
    const [kept] = await pictures(win);
    expect(kept?.name).toBe('Misty hills, Evening.jpg');
    expect((kept?.width ?? 0) / (kept?.height ?? 1)).toBeCloseTo(16 / 9, 1);
    await ed.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(behind).toHaveCount(0);

    // One made from a picture of the library: here, from the one made just now.
    await editor.getByTestId('quick-background').click();
    await ed.getByRole('menuitem', { name: 'Make a background…' }).click();
    await painted(ed);
    await made.getByRole('radio', { name: 'Mosaic', exact: true }).click();
    await made.getByTestId('background-from').click();
    await ed.getByTestId('media-choice').filter({ hasText: 'Misty hills' }).click();
    await expect(made.getByText('From “Misty hills, Evening.jpg”')).toBeVisible();
    await painted(ed);
    await made.getByTestId('background-use').click();
    await expect(behind).toHaveCount(1, { timeout: 60_000 });
    expect((await pictures(win)).map((p) => p.name)).toContain('Mosaic, Deep blue.jpg');
  } finally {
    await app.close();
  }
});
