import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { expectFits } from '../helpers/seeing/fit';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  dropFiles,
  holdStill,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  relaunchApp,
} from '../helpers/helpers';
import { makeTestImage, makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';
import { openWhenEnds } from '../helpers/menu-more';

/*
 * Wallpapers and the end of a video (Session 55, Part 6). The wallpapers are in the Playlists panel itself, under
 * the playlists, just above the bar of clears: pictures dragged in from the Finder or Explorer, or brought in with
 * Import…, anything else refused with the reason; as many as wanted, one chosen and kept over a restart; Rename and
 * Delete with Undo through the one right-click menu. The chosen one shows on the audience screens whenever nothing is
 * up (a screen just plugged in, at the start, after Clear all, when a video ends); with none chosen they are black, and
 * a video's last picture stays. A wallpaper can be several pictures in turn, with seconds each and a fade. Each
 * video's row says what happens when it ends (Wallpaper, Next item, Loop or Freeze), kept per row; in its last 10
 * seconds its row and the time under LIVE turn amber, and the stage shows the time left. The screens are Drashti's
 * pretend displays, set by themselves (Part 1: the first the audience's, the next the stage's), as windows.
 * Since alpha.29 Pro Mode's Wallpapers panel, alpha.28's, is in the picker the Wallpaper row's ▾ opens, the row at the
 * left column's foot directly above the bar of clears (781956238, 33ed72189; ui29 CHANGES-29.md Layout §5,
 * design-zones/BUILD-SPEC.md §1b).
 * Generated pictures, tones and videos only; placeholder names.
 */

const AUTO = {
  DRASHTI_TEST_AUTO_SCREENS: 'pretend',
  DRASHTI_WINDOWED_OUTPUTS: '1',
  DRASHTI_TEST_DISPLAY_CHANGES: '1',
  // No identity, as the real reading gives a pretend display, and no start waits on it (hall-looks.ts SCREENS).
  DRASHTI_TEST_DISPLAY_SERIALS: ',',
};

/** Plug in this many of Drashti's pretend displays (they set themselves: the audience, then the stage). */
const plugIn = (app: ElectronApplication, n: number) =>
  app.evaluate((_electron, count) => {
    (globalThis as { drashtiTestDisplays?: (n: number) => void }).drashtiTestDisplays?.(count);
  }, n);

/** The open screen showing the audience's or the stage's picture, ready to draw. */
async function screenOf(app: ElectronApplication, role: 'audience' | 'stage'): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(
      async () => {
        found = undefined;
        for (const page of outputPages(app)) {
          if (page.isClosed()) continue;
          const its = await page
            .evaluate(() => document.querySelector('[data-testid="output-root"]')?.getAttribute('data-role'))
            .catch(() => null);
          if (its === role) found = page;
        }
        return found !== undefined;
      },
      { timeout: 20_000, message: `the ${role} screen opens` },
    )
    .toBe(true);
  if (!found) throw new Error(`no ${role} screen`);
  await outputReady(found);
  return found;
}

const state = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** The wallpapers as the library has them, in order: each "name", "name *" for the chosen one, its pictures' count. */
const wallpapers = (win: Page) =>
  win.evaluate(async () => {
    const view = await (globalThis as PageGlobals).drashti.wallpapers.view();
    return view.wallpapers.map(
      (w) => `${w.name}${w.id === view.chosenId ? ' *' : ''} (${String(w.pictures.length)})`,
    );
  });

/** What a screen shows with nothing up: 'wallpaper' or 'black'; null while something is up. */
const nothingUp = (screen: Page) => screen.getByTestId('scene').first().getAttribute('data-nothing-up');

/** The wallpaper's picture a screen shows now (the one up, not the one fading in). */
const wallpaperPicture = (screen: Page) =>
  screen.locator('[data-testid="wallpaper-picture"][data-wallpaper-role="current"]').first();

/**
 * alpha.29 (781956238, 33ed72189; ui29 CHANGES-29.md Layout §5, design-zones/BUILD-SPEC.md §1b): the picker the Wallpaper
 * row's ▾ opens, holding alpha.28's Wallpapers panel. A click on a tile chooses it and shuts the picker; it stays open
 * under its tiles' menu and dialogs; open, it lies over the left column's foot, above the row.
 */
const picker = (win: Page): Locator => win.getByTestId('wallpaper-picker');

/** A wallpaper's tile in the open picker. */
const pickerTile = (win: Page, name: string): Locator =>
  picker(win).getByTestId('wallpapers').getByTestId('wallpaper-tile').filter({ hasText: name });

/** The picker opened by the ▾ of the Wallpaper row, at the left column's foot (it was shut). */
async function openPicker(win: Page): Promise<void> {
  await expect(picker(win)).toHaveCount(0);
  await win.locator('[data-arrangement-slot="wallpaper"]').getByTestId('wallpaper-choose').click();
  await expect(picker(win)).toBeVisible();
}

/** The picker shut by its Close (×). */
async function shutPicker(win: Page): Promise<void> {
  await picker(win).getByTestId('wallpaper-picker-close').click();
  await expect(picker(win)).toHaveCount(0);
}

/**
 * The Undo line's Undo, clicked: the line is the left column's foot, under the open picker, so the picker is shut
 * first and opened again after.
 */
async function undoOnTheLine(win: Page): Promise<void> {
  await shutPicker(win);
  await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
  await openPicker(win);
}

const row = (win: Page, itemId: string) =>
  win.getByTestId('open-playlist').locator(`[data-item-row="${itemId}"]`).getByTestId('playlist-item');

/** A playlist of these media, open in the middle; its id and its rows' ids. */
async function openPlaylistOf(
  win: Page,
  name: string,
  mediaIds: string[],
): Promise<{ playlistId: string; items: string[] }> {
  const made = await win.evaluate(
    async ({ name, mediaIds }) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.playlists.create(name, null, false);
      if (!list.ok) throw new Error(list.message);
      const added = await d.playlists.addItems(
        list.ids[0] ?? '',
        null,
        mediaIds.map((mediaId) => ({ kind: 'media' as const, mediaId })),
      );
      if (!added.ok) throw new Error(added.message);
      return { playlistId: list.ids[0] ?? '', items: added.ids };
    },
    { name, mediaIds },
  );
  await win.getByTestId('playlist-node').filter({ hasText: name }).click();
  await expect(win.getByTestId('open-playlist').getByTestId('playlist-item')).toHaveCount(mediaIds.length);
  return made;
}

/** The background is a video that has played to its end (its length known, by the engine's clock). */
const videoEnded = (win: Page, mediaId: string) =>
  win.evaluate(async (id) => {
    const s = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state;
    const bg = s.layers.background;
    return (
      bg?.kind === 'media' &&
      bg.mediaId === id &&
      bg.durationMs !== undefined &&
      Date.now() - bg.startedAt > bg.durationMs + 300
    );
  }, mediaId);

/** Choose a wallpaper (through the bridge, as the window's click does). */
const choose = (win: Page, id: string | null) =>
  win.evaluate(async (which) => {
    const done = await (globalThis as PageGlobals).drashti.wallpapers.choose(which);
    if (!done.ok) throw new Error(done.message);
  }, id);

/** Make wallpapers of pictures in the library (through the bridge, as a drop does); their ids. */
const addWallpapers = (win: Page, mediaIds: string[]) =>
  win.evaluate(async (ids) => {
    const added = await (globalThis as PageGlobals).drashti.wallpapers.add(ids, null);
    if (!added.ok) throw new Error(added.message);
    return added.ids;
  }, mediaIds);

test('wallpapers in the Wallpaper row’s picker: pictures dropped or imported, anything else refused with the reason; one chosen, on a screen just plugged in and kept over a restart; Rename and Delete with Undo through the one menu', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp({ ...AUTO, DRASHTI_TEST_UNDO_LINE: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wallpapers-'));

  // In the picker the Wallpaper row's ▾ opens (alpha.29): the row under the playlists, just above the bar of clears,
  // the picker above the row; none yet.
  await openPicker(win);
  const section = picker(win).getByTestId('wallpapers');
  await expect(section).toBeVisible();
  // Its strip's heading alone, with the picker's count (BUILD-SPEC.md §1b's head: "Wallpapers" and the count): exact
  // since 12 Dec 2026 (alpha.28 UI P2, its empty place's title is a heading too, “No wallpapers yet”).
  const heading = section.getByRole('heading', { name: /^Wallpapers ?0$/u });
  await expect(heading).toBeVisible();
  await expect(heading.getByTestId('wallpaper-picker-count')).toHaveText('0');
  await expect(section.getByTestId('wallpapers-empty')).toBeVisible();
  const placed = await win.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const walls = box('[data-arrangement-slot="wallpaper"]');
    const choose = box('[data-arrangement-slot="wallpaper"] [data-testid="wallpaper-choose"]');
    const open = box('[data-testid="wallpaper-picker"]');
    const bar = box('[data-testid="layer-bar"]');
    const lists = box('[data-testid="playlists"]');
    return walls && choose && open && bar && lists
      ? {
          aboveBar: walls.bottom <= bar.top + 1,
          underPlaylists: walls.top >= lists.top + 40,
          // Above the row's split button, never over it (BUILD-SPEC.md §1b, Place).
          pickerAboveRow: open.bottom <= choose.top + 1,
        }
      : null;
  });
  expect(placed).toEqual({ aboveBar: true, underPlaylists: true, pickerAboveRow: true });
  await expectFits(section, 'the wallpapers, none yet, in CI’s window');

  // Two pictures dragged in from the Finder or Explorer: a wallpaper each, named as the file is.
  const blue = await makeTestImage(win, join(dir, 'Placeholder darshan blue.png'), { color: '#1e3a8a' });
  const green = await makeTestImage(win, join(dir, 'Placeholder darshan green.png'), { color: '#14532d' });
  await dropFiles(win, section, [blue, green], { overlay: false });
  await expect(section.getByTestId('wallpaper-tile')).toHaveText([
    /Placeholder darshan blue/u,
    /Placeholder darshan green/u,
  ]);
  expect(await wallpapers(win)).toEqual(['Placeholder darshan blue (1)', 'Placeholder darshan green (1)']);

  // Anything else is refused, with the reason, and nothing is added.
  const sound = makeTestTone(join(dir, 'Placeholder bhajan.wav'), { seconds: 1 });
  const notes = join(dir, 'Placeholder notes.txt');
  writeFileSync(notes, 'Placeholder words\n');
  await dropFiles(win, section, [sound, notes], { overlay: false });
  const notices = win.getByTestId('import-notice');
  await expect(notices).toHaveCount(2);
  await expect(notices.filter({ hasText: 'Placeholder bhajan.wav' })).toContainText('is a sound');
  await expect(notices.filter({ hasText: 'Placeholder notes.txt' })).toContainText('is not a picture');
  await expect(notices.first()).toContainText('Wallpapers are pictures only.');
  expect(await wallpapers(win)).toHaveLength(2);

  // Import…: the system's dialog for pictures (answered here by the test).
  const sunrise = await makeTestImage(win, join(dir, 'Placeholder sunrise.jpg.png'), { color: '#7c2d12' });
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] });
  }, sunrise);
  await section.getByTestId('wallpapers-import').click();
  await expect(section.getByTestId('wallpaper-tile')).toHaveCount(3);
  await expect(pickerTile(win, 'Placeholder sunrise')).toBeVisible();
  // In CI's window the playlists keep most of the column: the wallpapers (the picker's panel, over the column's foot)
  // take at most about half of it.
  const heights = await win.evaluate(() => {
    const h = (id: string) =>
      document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect().height ?? 0;
    return { playlists: h('playlists'), wallpapers: h('wallpapers') };
  });
  expect(heights.playlists, 'the playlists’ height').toBeGreaterThanOrEqual(180);
  expect(heights.wallpapers, 'the wallpapers’ height').toBeLessThanOrEqual(heights.playlists);
  await expectFits(section, 'the wallpapers, three of them, in CI’s window');

  // One click chooses it, and shuts the picker (BUILD-SPEC.md §1b, Choosing): kept by the library, and in the engine's
  // state for every screen.
  await expect(pickerTile(win, 'Placeholder darshan green')).toHaveAttribute('aria-pressed', 'false');
  await pickerTile(win, 'Placeholder darshan green').click();
  await expect(picker(win)).toHaveCount(0);
  await openPicker(win);
  await expect(pickerTile(win, 'Placeholder darshan green')).toHaveAttribute('aria-pressed', 'true');
  expect(await wallpapers(win)).toEqual([
    'Placeholder darshan blue (1)',
    'Placeholder darshan green * (1)',
    'Placeholder sunrise.jpg (1)',
  ]);
  const greenId = (await state(win)).chosenWallpaper?.pictures[0] ?? '';
  expect(greenId).not.toBe('');
  // LIVE shows it, with nothing up.
  await expect(win.getByTestId('live-preview').getByTestId('scene').first()).toHaveAttribute(
    'data-nothing-up',
    'wallpaper',
  );
  // It is not something up: the top bar says Off, Nothing live (alpha.24, livesay).
  const status = win.getByTestId('header-states').getByTestId('live-status');
  await expect(status.locator('[data-badge]').first()).toHaveText('Off');
  await expect(status.getByTestId('live-text')).toHaveText('Nothing live');

  // A display plugged in shows it at once (nothing is up).
  await plugIn(app, 1);
  const hall = await screenOf(app, 'audience');
  await expect.poll(() => nothingUp(hall)).toBe('wallpaper');
  await expect(wallpaperPicture(hall)).toHaveAttribute('data-media-id', greenId);

  // Rename, through the one right-click menu, with Undo (the picker stays open under the menu and the dialog).
  await pickerTile(win, 'Placeholder darshan green').click({ button: 'right' });
  const menu = win.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Rename…' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Delete…' })).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'a wallpaper’s menu', '[role="menu"]');
  await menu.getByRole('menuitem', { name: 'Rename…' }).click();
  await win.getByTestId('rename-field').fill('Placeholder evening');
  await win.getByTestId('rename-save').click();
  await expect(pickerTile(win, 'Placeholder evening')).toHaveAttribute('aria-pressed', 'true');
  await undoOnTheLine(win);
  await expect(pickerTile(win, 'Placeholder darshan green')).toHaveAttribute('aria-pressed', 'true');

  // Delete, through the same menu: the chosen one, on the screens, asks first; Undo brings it back, chosen.
  await pickerTile(win, 'Placeholder darshan green').click({ button: 'right' });
  await win.getByRole('menu').getByRole('menuitem', { name: 'Delete…' }).click();
  const ask = win.getByTestId('wallpaper-delete-confirm');
  await expect(ask).toContainText('Placeholder darshan green');
  await ask.getByRole('button', { name: 'Delete' }).click();
  await expect(pickerTile(win, 'Placeholder darshan green')).toHaveCount(0);
  await expect(section.getByTestId('wallpaper-tile')).toHaveCount(2);
  expect((await state(win)).chosenWallpaper ?? null).toBeNull();
  await expect.poll(() => nothingUp(hall)).toBe('black');
  await undoOnTheLine(win);
  await expect(pickerTile(win, 'Placeholder darshan green')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => nothingUp(hall)).toBe('wallpaper');
  // One not chosen goes at once, with Undo.
  await pickerTile(win, 'Placeholder darshan blue').click({ button: 'right' });
  await win.getByRole('menu').getByRole('menuitem', { name: 'Delete…' }).click();
  await expect(pickerTile(win, 'Placeholder darshan blue')).toHaveCount(0);
  await expect(section.getByTestId('wallpaper-tile')).toHaveCount(2);
  await expect(ask).toHaveCount(0);
  await undoOnTheLine(win);
  await expect(section.getByTestId('wallpaper-tile')).toHaveCount(3);
  await expectNoSeriousA11yIssues(win, 'the wallpapers', '[data-testid="wallpapers"]');

  // The Undo line goes by itself 10 s after the last change (alpha.27, the owner's item 7: "should be there for some
  // time, not for so long"; a minute since QA23-UNDOLINE-1), on a clock this test moves on (DRASHTI_TEST_UNDO_LINE).
  // Its time stands still while the pointer or the keyboard is on it. Its Undo works until then; Edit > Undo still
  // brings the wallpaper back after it has gone.
  const line = win.getByTestId('undo-removal');
  const undoOnLine = line.getByRole('button', { name: /Undo/u });
  const later = (ms: number) =>
    win.evaluate((by) => {
      const move = (globalThis as { drashtiTestUndoLineLater?: (ms: number) => void })
        .drashtiTestUndoLineLater;
      if (!move) throw new Error('the Undo line’s test clock is not there (DRASHTI_TEST_UNDO_LINE)');
      move(by);
    }, ms);
  /** Two frames on: the window has drawn what the clock moving on changed. */
  const drawn = () =>
    win.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        }),
    );
  /**
   * The line knows that the pointer or the keyboard has left it: it is told in a turn of its own (UndoBar.tsx), and on a
   * slow computer the clock moved on before that, on a time that still stood still.
   */
  const letGo = async () => {
    await win.evaluate(
      () =>
        new Promise<void>((resolve) => {
          // eslint-disable-next-line no-restricted-syntax -- no wait: the page's next turn, after what is due in it
          setTimeout(resolve, 0);
        }),
    );
    await drawn();
  };
  /** The pointer off the left column and the line: on the top bar's left end, where nothing is. */
  const away = async () => {
    const box = await win.getByTestId('app-header').boundingBox();
    if (!box) throw new Error('the top bar is not in view');
    await win.mouse.move(box.x + 4, box.y + box.height / 2);
  };
  // With the picker open (its tiles' menu used).
  const deleteBlue = async () => {
    await pickerTile(win, 'Placeholder darshan blue').click({ button: 'right' });
    await win.getByRole('menu').getByRole('menuitem', { name: 'Delete…' }).click();
    await expect(pickerTile(win, 'Placeholder darshan blue')).toHaveCount(0);
    await expect(line).toContainText('Deleted the wallpaper “Placeholder darshan blue”');
    // Wherever the menu left the pointer, it is not resting on the line, which would hold its time.
    await away();
  };
  await deleteBlue();
  await later(9_000);
  await drawn();
  await expect(line).toContainText('Deleted the wallpaper “Placeholder darshan blue”');
  // Its Undo, clicked with the mouse, works until then; while the pointer rests on the line its time stands still. The
  // picker, over the line, is shut first (its Close, away from the line); opened again only once the line has gone, as
  // opening it would take the pointer from the line.
  await shutPicker(win);
  await undoOnLine.click();
  await expect
    .poll(() => wallpapers(win), { message: 'the Undo line’s Undo brings the wallpaper back' })
    .toContain('Placeholder darshan blue (1)');
  await expect(line).toBeVisible();
  await later(60_000);
  await drawn();
  await expect(line).toBeVisible();
  // The pointer gone, the focus that click gave it does not keep the line (the review's F1): the 1 s it had left, made
  // at least 2 s, then it goes, saying the change before until then.
  await away();
  await letGo();
  await later(1_999);
  await drawn();
  await expect(line).toBeVisible();
  await later(1);
  await expect(line).toHaveCount(0);
  await openPicker(win);
  await expect(pickerTile(win, 'Placeholder darshan blue')).toBeVisible();
  // A new change has 10 s of its own. With the keyboard (Tab) on its Undo its time stands still, and the line stays
  // (nothing takes the keyboard from it) until the keyboard leaves it, then has the 10 s it had left. The picker stays
  // open: the keyboard leaving it does not shut it.
  await deleteBlue();
  await undoOnLine.focus();
  await win.keyboard.press('Shift+Tab');
  await expect(undoOnLine).not.toBeFocused();
  await win.keyboard.press('Tab');
  await expect(undoOnLine).toBeFocused();
  await later(60_000);
  await drawn();
  await expect(line).toBeVisible();
  await expect(undoOnLine).toBeFocused();
  await pickerTile(win, 'Placeholder sunrise').focus();
  await letGo();
  await later(9_999);
  await drawn();
  await expect(line).toBeVisible();
  await later(1);
  await expect(line).toHaveCount(0);
  // The line gone, Edit > Undo still brings the wallpaper back.
  await chooseMenuItem(app, 'undo');
  await expect(pickerTile(win, 'Placeholder darshan blue')).toBeVisible();
  await expect(line).toHaveCount(0);
  // Once more, nothing on the line: there at 9.999 s, gone at 10 s, then Edit > Undo.
  await deleteBlue();
  await expect(undoOnLine).not.toBeFocused();
  await later(9_999);
  await drawn();
  await expect(line).toContainText('Deleted the wallpaper “Placeholder darshan blue”');
  await later(1);
  await expect(line).toHaveCount(0);
  await chooseMenuItem(app, 'undo');
  await expect(pickerTile(win, 'Placeholder darshan blue')).toBeVisible();
  await expect(section.getByTestId('wallpaper-tile')).toHaveCount(3);
  await expect(line).toHaveCount(0);

  // At 1280 × 720 too (the picker open).
  await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
  await expect(picker(win)).toBeVisible();
  await expectFits(section, 'the wallpapers at 1280 × 720');
  await app.close();

  // A restart: still chosen, and on the screen from the start.
  const again = await relaunchApp(userData, { ...AUTO, DRASHTI_EXTRA_DISPLAYS: '1' });
  const next = await operatorPage(again.app);
  await operatorReady(next);
  await openPicker(next);
  await expect(pickerTile(next, 'Placeholder darshan green')).toHaveAttribute('aria-pressed', 'true');
  const hallAgain = await screenOf(again.app, 'audience');
  await expect.poll(() => nothingUp(hallAgain)).toBe('wallpaper');
  await expect(wallpaperPicture(hallAgain)).toHaveAttribute('data-media-id', greenId);
  await again.app.close();
});

test('the chosen wallpaper shows whenever nothing is up: after Clear all and when a video ends; several pictures go round with a fade; none chosen, black, and a video’s last picture stays', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ ...AUTO, DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wallpapers-'));
  const [blueId = '', greenId = '', pictureId = '', videoId = ''] = await importAndGetIds(win, [
    await makeTestImage(win, join(dir, 'Placeholder blue.png'), { color: '#1e3a8a' }),
    await makeTestImage(win, join(dir, 'Placeholder green.png'), { color: '#14532d' }),
    await makeTestImage(win, join(dir, 'Placeholder backdrop.png'), { color: '#581c87' }),
    await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), { seconds: 2 }),
  ]);
  const [wallId = ''] = await addWallpapers(win, [blueId]);
  await choose(win, wallId);
  const hall = await screenOf(app, 'audience');
  await expect.poll(() => nothingUp(hall)).toBe('wallpaper');
  await expect(wallpaperPicture(hall)).toHaveAttribute('data-media-id', blueId);

  // Something up covers it; Clear all (F1) brings it back.
  const { items } = await openPlaylistOf(win, 'Placeholder evening', [pictureId, videoId]);
  const [pictureItem = '', videoItem = ''] = items;
  await row(win, pictureItem).click();
  await expect.poll(() => nothingUp(hall)).toBeNull();
  // The Wallpaper (F12, Part 13): the chosen wallpaper over what is up; again, what was up shows again.
  await win.keyboard.press('F12');
  await expect(hall.getByTestId('wallpaper').getByTestId('wallpaper-picture').first()).toHaveAttribute(
    'data-media-id',
    blueId,
  );
  await win.keyboard.press('F12');
  await expect(hall.getByTestId('wallpaper')).toHaveCount(0);
  expect((await state(win)).layers.background).toMatchObject({ mediaId: pictureId });
  await win.keyboard.press('F1');
  await expect.poll(() => nothingUp(hall)).toBe('wallpaper');

  // A video that ends: the wallpaper (When it ends' default), and the video is no longer up.
  await row(win, videoItem).click();
  await expect.poll(() => nothingUp(hall)).toBeNull();
  await expect
    .poll(async () => (await state(win)).layers.background, { timeout: 20_000, message: 'the video ends' })
    .toBeNull();
  await expect.poll(() => nothingUp(hall)).toBe('wallpaper');

  // Several pictures in turn: a picture dropped on a wallpaper (its tile in the Wallpaper row's picker, alpha.29) goes
  // into it, then seconds each and a fade (its editor over the picker, which stays open under it).
  const green = join(dir, 'Placeholder green again.png');
  await makeTestImage(win, green, { color: '#14532d' });
  await openPicker(win);
  await dropFiles(win, pickerTile(win, 'Placeholder blue'), [green], { overlay: false });
  // The picker's tile writes its count in words, "2 pictures" (WallpapersPanel.tsx `{picker ? ' pictures' : ''}`,
  // 781956238, the approved picker); alpha.28's narrow column wrote the bare number.
  await expect(pickerTile(win, 'Placeholder blue').getByTestId('wallpaper-count')).toHaveText('2 pictures');
  await pickerTile(win, 'Placeholder blue').click({ button: 'right' });
  await win.getByRole('menu').getByRole('menuitem', { name: 'Edit wallpaper…' }).click();
  const editor = win.getByTestId('wallpaper-editor');
  await expect(editor.getByTestId('wallpaper-editor-picture')).toHaveCount(2);
  await expect(picker(win)).toHaveCount(1);
  await editor.getByLabel('Each picture stays (seconds)').fill('3');
  await editor.getByLabel('Fade into the next (seconds)').fill('1');
  await expectFits(editor, 'the wallpaper’s editor in CI’s window');
  await expectNoSeriousA11yIssues(win, 'the wallpaper’s editor', '[data-testid="wallpaper-editor"]');
  await editor.getByTestId('wallpaper-editor-done').click();
  await expect(editor).toHaveCount(0);
  await expect(picker(win)).toBeVisible();
  const chosen = (await state(win)).chosenWallpaper;
  expect(chosen?.pictures.length).toBe(2);
  expect([chosen?.secondsEach, chosen?.fadeMs]).toEqual([3, 1000]);
  const secondId = chosen?.pictures[1] ?? '';
  // In turn on the screen: the second picture, then the first again.
  await expect
    .poll(() => wallpaperPicture(hall).getAttribute('data-media-id'), { timeout: 10_000 })
    .toBe(secondId);
  await expect
    .poll(() => wallpaperPicture(hall).getAttribute('data-media-id'), { timeout: 10_000 })
    .toBe(blueId);
  expect(greenId).not.toBe('');

  // None chosen (a click on the chosen one, which shuts the picker too): black, and a video's last picture stays at its
  // end. The picker, over the playlist's rows while open, is shut again before the video's row is clicked.
  await pickerTile(win, 'Placeholder blue').click();
  await expect(picker(win)).toHaveCount(0);
  await openPicker(win);
  await expect(pickerTile(win, 'Placeholder blue')).toHaveAttribute('aria-pressed', 'false');
  await shutPicker(win);
  await expect.poll(() => nothingUp(hall)).toBe('black');
  await row(win, videoItem).click();
  await expect.poll(() => videoEnded(win, videoId), { timeout: 20_000 }).toBe(true);
  await holdStill(
    async () => (await nothingUp(hall)) === null && (await videoEnded(win, videoId)),
    2000,
    'the video’s last picture stays up',
  );
  await app.close();
});

test('When it ends, in each video’s menu: Wallpaper (the default), Next item, Loop or Freeze, kept per row', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp({ ...AUTO, DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wallpapers-'));
  const [wallPicture = '', pictureId = '', videoId = ''] = await importAndGetIds(win, [
    await makeTestImage(win, join(dir, 'Placeholder wall.png'), { color: '#1e3a8a' }),
    await makeTestImage(win, join(dir, 'Placeholder backdrop.png'), { color: '#581c87' }),
    await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), { seconds: 2 }),
  ]);
  const [wallId = ''] = await addWallpapers(win, [wallPicture]);
  await choose(win, wallId);
  const hall = await screenOf(app, 'audience');
  const { playlistId, items } = await openPlaylistOf(win, 'Placeholder ends', [videoId, pictureId]);
  const [videoItem = '', pictureItem = ''] = items;
  const whenEnds = () =>
    win.evaluate(
      async ({ playlistId, itemId }) => {
        const all = await (globalThis as PageGlobals).drashti.playlists.items(playlistId);
        const it = all.find((i) => i.id === itemId);
        return it?.kind === 'media' ? (it.whenEnds ?? 'wallpaper') : null;
      },
      { playlistId, itemId: videoItem },
    );
  const choices = ['Wallpaper', 'Next item', 'Loop', 'Freeze'];
  /** Choose in the video row's menu. */
  const set = async (choice: string) => {
    await row(win, videoItem).click({ button: 'right' });
    await openWhenEnds(win);
    await win.getByRole('menuitemradio', { name: choice }).click();
    await expect(win.getByRole('menu')).toHaveCount(0);
  };

  // The menu: four choices, Wallpaper ticked to begin with.
  await row(win, videoItem).click({ button: 'right' });
  await openWhenEnds(win);
  const radios = win.getByRole('menu').getByRole('menuitemradio');
  await expect(radios).toHaveText(choices);
  await expect(radios.first()).toHaveAttribute('aria-checked', 'true');
  await expectNoSeriousA11yIssues(win, 'a video row’s menu with When it ends', '[role="menu"]');
  await win.keyboard.press('Escape');
  // A picture's row has none.
  await row(win, pictureItem).click({ button: 'right' });
  await expect(win.getByRole('menu').getByRole('menuitemradio')).toHaveCount(0);
  await win.keyboard.press('Escape');

  // Loop: it plays again from its start point, on and on.
  await set('Loop');
  expect(await whenEnds()).toBe('loop');
  await row(win, videoItem).click();
  await expect
    .poll(async () => (await state(win)).layers.background)
    .toMatchObject({ mediaId: videoId, loop: true });
  // Drawn on the hall (Q60-31 (d): nothing-up stays until a video's first frame), then held through its end.
  await expect.poll(() => nothingUp(hall), { message: 'the looping video drawn on the hall' }).toBeNull();
  await holdStill(
    async () => {
      const bg = (await state(win)).layers.background;
      return bg?.kind === 'media' && bg.mediaId === videoId && (await nothingUp(hall)) === null;
    },
    3500,
    'a looping video stays up past its end',
  );

  // Next item: at its end, the next row goes up.
  await set('Next item');
  await win.keyboard.press('F1');
  await row(win, videoItem).click();
  await expect
    .poll(async () => (await state(win)).live.playlist?.itemId, {
      timeout: 20_000,
      message: 'the next row goes up',
    })
    .toBe(pictureItem);
  expect((await state(win)).layers.background).toMatchObject({ mediaId: pictureId });

  // Freeze: its last picture stays, even with a wallpaper chosen.
  await set('Freeze');
  await win.keyboard.press('F1');
  await row(win, videoItem).click();
  await expect.poll(() => videoEnded(win, videoId), { timeout: 20_000 }).toBe(true);
  await holdStill(
    async () => (await nothingUp(hall)) === null && (await videoEnded(win, videoId)),
    2000,
    'a frozen video’s last picture stays',
  );

  // Wallpaper again (the default): at its end, the wallpaper.
  await set('Wallpaper');
  await win.keyboard.press('F1');
  await row(win, videoItem).click();
  await expect
    .poll(async () => (await state(win)).layers.background, { timeout: 20_000, message: 'the video ends' })
    .toBeNull();
  await expect.poll(() => nothingUp(hall)).toBe('wallpaper');

  // Kept per row, over a restart.
  await set('Freeze');
  await app.close();
  const again = await relaunchApp(userData, AUTO);
  const next = await operatorPage(again.app);
  await operatorReady(next);
  await next.getByTestId('playlist-node').filter({ hasText: 'Placeholder ends' }).click();
  await row(next, videoItem).click({ button: 'right' });
  await openWhenEnds(next);
  await expect(next.getByRole('menuitemradio', { name: 'Freeze' })).toHaveAttribute('aria-checked', 'true');
  await again.app.close();
});

test('the last 10 seconds of a video: its row and the time under LIVE turn amber, and the stage shows the time left', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ ...AUTO, DRASHTI_EXTRA_DISPLAYS: '2' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await sizeOperatorWindow(app, win, CI_WINDOW);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-wallpapers-'));
  const [videoId = ''] = await importAndGetIds(win, [
    await makeTestVideo(win, join(dir, 'Placeholder long clip.webm'), { seconds: 12 }),
  ]);
  const stage = await screenOf(app, 'stage');
  const { items } = await openPlaylistOf(win, 'Placeholder long', [videoId]);
  const [videoItem = ''] = items;
  const bar = win.locator('[data-testid="time-bar-row"][data-playing="background"]');
  const endsIn = stage.getByTestId('stage-ends-in');

  // Up, its length known, and held where it is: more than 10 seconds left, nothing amber, nothing on the stage.
  await row(win, videoItem).click();
  await expect
    .poll(async () => {
      const bg = (await state(win)).layers.background;
      return bg?.kind === 'media' && bg.durationMs !== undefined;
    })
    .toBe(true);
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'pausePlaying',
      playing: { layer: 'background' },
    }),
  );
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'moveTo',
      playing: { layer: 'background' },
      toMs: 500,
    }),
  );
  await expect(bar).toBeVisible();
  await expect(row(win, videoItem)).not.toHaveAttribute('data-last-seconds', 'true');
  await expect(bar).not.toHaveAttribute('data-last-seconds', 'true');
  await expect(endsIn).toHaveCount(0);

  // Moved to its last 10 seconds: amber, and the time left on the stage.
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'moveTo',
      playing: { layer: 'background' },
      toMs: 4500,
    }),
  );
  await expect(row(win, videoItem)).toHaveAttribute('data-last-seconds', 'true');
  await expect(bar).toHaveAttribute('data-last-seconds', 'true');
  await expect(endsIn).toBeVisible();
  await expect(endsIn).toContainText(/0:0[789]/u);
  await expectFits(
    win.getByTestId('open-playlist'),
    'the playlist with a video’s last seconds, in CI’s window',
  );

  // Played on to its end: nothing is amber any more, and the stage says nothing of it.
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'resumePlaying',
      playing: { layer: 'background' },
    }),
  );
  await expect(endsIn).toHaveCount(0, { timeout: 20_000 });
  await expect(row(win, videoItem)).not.toHaveAttribute('data-last-seconds', 'true');
  await app.close();
});

test('the idle rotation became a wallpaper, not chosen: its quote drawn as a picture, its words on black', async () => {
  test.setTimeout(150_000);
  const userData = mkdtempSync(join(tmpdir(), 'drashti-e2e-'));
  // An alpha.13 library (schema 49) holding the idle rotation's settings and a quote (main/app/selftest/old-library-selftest.ts).
  const electron = createRequire(__filename)('electron') as string;
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env))
    if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  Object.assign(env, {
    DRASHTI_USER_DATA_DIR: userData,
    DRASHTI_SELFTEST: 'old-library',
    DRASHTI_TEST_QUIET: '1',
    DRASHTI_SELFTEST_LIBRARY: JSON.stringify({
      schema: 49,
      held: true,
      groups: [{ name: 'Hall', role: 'audience', languages: ['gu', 'translit'], display: 0 }],
    }),
  });
  const code = await new Promise<number | null>((resolve) => {
    // The build launchApp runs (helpers.ts), also when it is in another folder (DRASHTI_E2E_APP_DIR; C200).
    spawn(electron, [process.env['DRASHTI_E2E_APP_DIR'] ?? '.'], { env, stdio: 'ignore' }).on(
      'exit',
      resolve,
    );
  });
  expect(code).toBe(0);
  expect(existsSync(join(userData, 'drashti.sqlite'))).toBe(true);

  const { app } = await launchApp({}, userData);
  const win = await operatorPage(app);
  await operatorReady(win);
  // One wallpaper, the quote drawn by this window into it; not chosen, so the screens stay black.
  await expect
    .poll(() => wallpapers(win), { timeout: 30_000, message: 'the quote is drawn into its wallpaper' })
    .toEqual(['Idle rotation (1)']);
  // Its tile, not chosen, in the Wallpapers panel the Wallpaper row's picker holds (alpha.29: 781956238; see picker).
  await openPicker(win);
  await expect(pickerTile(win, 'Idle rotation')).toHaveAttribute('aria-pressed', 'false');
  await shutPicker(win);
  expect((await state(win)).chosenWallpaper ?? null).toBeNull();
  // The picture: 1920 × 1080, black at its corners, its words light in the middle.
  const look = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const view = await d.wallpapers.view();
    const id = view.wallpapers[0]?.pictures[0]?.mediaId ?? '';
    const img = new Image();
    // Read back by this page (the media scheme allows it), as a still is made.
    img.crossOrigin = 'anonymous';
    img.src = `drashti-media://media/${id}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.drawImage(img, 0, 0);
    const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    const middle = ctx.getImageData(
      0,
      Math.round(img.naturalHeight * 0.4),
      img.naturalWidth,
      Math.round(img.naturalHeight * 0.2),
    ).data;
    let light = 0;
    for (let i = 0; i < middle.length; i += 4) if ((middle[i] ?? 0) > 200) light++;
    return { size: [img.naturalWidth, img.naturalHeight], corner: at(5, 5), light: light > 500 };
  });
  expect(look).toEqual({ size: [1920, 1080], corner: [0, 0, 0], light: true });
  await app.close();
});
