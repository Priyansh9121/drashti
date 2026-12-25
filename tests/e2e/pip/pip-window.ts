import { type ElectronApplication, expect, type Page } from '@playwright/test';
import type { PipPlace } from '../../../src/shared/engine/state';
import { pipRect } from '../../../src/renderer/src/render/pip-box/pip';
import { type PageGlobals, windowShowing } from '../helpers/helpers';

/*
 * Picture in Picture's own window (pip.html), which the button at the top opens in both modes: the one place it lives
 * (the owner, 10 Dec 2026: "only on top, i click and a new window opens"; Simple Mode's section and its dialog went in
 * alpha.31). Its dialog is the practice show's alone, where it only chooses and previews.
 */

export function isPipWindow(page: Page): boolean {
  try {
    return new URL(page.url()).pathname.endsWith('/pip.html');
  } catch {
    return false;
  }
}

export const pipWindows = (app: ElectronApplication): Page[] => app.windows().filter(isPipWindow);

/** The top button pressed: its one window, opened or brought forward; nothing over LIVE in the main window. */
export async function openPipWindow(app: ElectronApplication, win: Page): Promise<Page> {
  await win.getByTestId('open-pip').click();
  const pip = await windowShowing(app, isPipWindow, 'Picture in Picture');
  await expect(pip.getByRole('main', { name: 'Picture in Picture window', exact: true })).toBeVisible();
  await expect(win.getByTestId('pip-dialog'), 'no dialog over LIVE').toHaveCount(0);
  expect(pipWindows(app), 'one Picture in Picture window').toHaveLength(1);
  return pip;
}

/** Closed as its own close button does (the window's, not the page's). */
export async function closePipWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().includes('/pip.html'))
      ?.close();
  });
  await expect.poll(() => pipWindows(app).length).toBe(0);
}

/** The window's preview draws the box where a 1920 × 1080 screen has it with this place (within half a pixel). */
export async function expectWindowPreviewAt(pip: Page, place: PipPlace): Promise<void> {
  const canvas = { width: 1920, height: 1080 };
  const r = pipRect(place, canvas);
  const near = (n: number) => Math.round(n * 10) / 10;
  await expect
    .poll(() =>
      pip.getByTestId('pip-window-preview-box').evaluate((el) => {
        const at = (side: 'left' | 'top' | 'width' | 'height') =>
          Math.round(Number.parseFloat(el.style[side]) * 10) / 10;
        return [at('left'), at('top'), at('width'), at('height')];
      }),
    )
    .toEqual([
      near((r.x / canvas.width) * 100),
      near((r.y / canvas.height) * 100),
      near((r.width / canvas.width) * 100),
      near((r.height / canvas.height) * 100),
    ]);
}

/** Simple Mode with Picture in Picture among its features (it is, until Pro Mode changes them). */
export async function simpleModeWithPip(win: Page): Promise<void> {
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.simpleFeatures()),
    'chosen until Pro Mode changes it',
  ).toContain('picture-in-picture');
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
}

export async function proModeAgain(win: Page): Promise<void> {
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
  await expect(win.getByTestId('simple-mode')).toHaveCount(0);
}

/** A playlist of the library's first presentation, to practise. */
export async function practicePlaylist(win: Page, name = 'Placeholder practice'): Promise<string> {
  await win.evaluate(async (called) => {
    const d = (globalThis as PageGlobals).drashti;
    const first = (await d.library.listPresentations())[0];
    if (!first) throw new Error('No placeholder presentation');
    const made = await d.playlists.create(called, null, false);
    if (!made.ok) throw new Error(made.message);
    const added = await d.playlists.addItems(made.ids[0] ?? '', null, [
      { kind: 'presentation', presentationId: first.id },
    ]);
    if (!added.ok) throw new Error(added.message);
  }, name);
  return name;
}

/** Practice as an operator starts it, a playlist's Practise this playlist; then the top button: the dialog. */
export async function practiceDialog(win: Page, playlist: string) {
  await win.getByTestId('playlist-node').filter({ hasText: playlist }).click();
  await win.getByTestId('open-playlist').getByRole('button', { name: 'Playlist actions' }).click();
  await win.getByRole('menuitem', { name: 'Practise this playlist' }).click();
  await expect(win.getByTestId('practice-banner')).toBeVisible();
  await win.getByTestId('open-pip').click();
  const dialog = win.getByTestId('pip-dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function stopPractising(win: Page): Promise<void> {
  await win.getByTestId('practice-banner').getByRole('button', { name: 'Stop practising' }).click();
  await expect(win.getByTestId('practice-banner')).toHaveCount(0);
}
