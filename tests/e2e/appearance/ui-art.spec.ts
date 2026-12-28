import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * About Drashti (alpha.28, ui29 P13): Help › About Drashti, last under Help in both modes, opens a dialog with Drashti's
 * three lamps drawn in Blender (480 × 270; the drawn lamp first, decoration only), then its name and version as the
 * status bar says them, what it is for, and what it runs on. Close and Esc close it.
 */

async function aboutOpens(app: ElectronApplication, win: Page, mode: string): Promise<void> {
  await chooseMenuItem(app, 'about');
  const about = win.getByTestId('about');
  await expect(about).toBeVisible();
  await expect(about.getByRole('heading', { name: 'About Drashti' })).toBeVisible();
  const picture = about.locator('[data-art="about"] img');
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await picture.getAttribute('alt')).toBe('');
  // About arrives (it rises 4 px over 180 ms, ui/movement/transient-motion.css surface-in) as its picture fades in (ui/drawing/Art.tsx):
  // its box is read once nothing in it moves any more, so it is the layout's own 480 × 270, exactly. Read on the way, a
  // fraction of a pixel of the rise left 270 ± 2^-16 (480 × 270.000015 in the SOLO run of 12 Dec 2026, 86 ms in).
  await expect
    .poll(() =>
      about.evaluate((el) => el.getAnimations({ subtree: true }).every((a) => a.playState === 'finished')),
    )
    .toBe(true);
  const box = await picture.boundingBox();
  expect([box?.width, box?.height]).toEqual([480, 270]);
  // The drawn lamp is gone once the picture is in.
  await expect(about.getByTestId('lit-lamp')).toHaveCount(0);
  await expect(about.getByTestId('about-version')).toHaveText(/^Drashti \d+\.\d+\.\d+/);
  await expect(about).toContainText('Presentation software for BAPS mandirs');
  await expect(about.getByTestId('about-runs-on')).toHaveText(/^Electron \d+\.\d+\.\d+ · \S+ \S+$/);
  await expectNoSeriousA11yIssues(win, `About Drashti (${mode})`);
  await about.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(about).toHaveCount(0);
  await chooseMenuItem(app, 'about');
  await expect(about).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(about).toHaveCount(0);
  // On a Mac the app menu's own About Drashti, first in it, opens this same dialog, not Electron's panel (owner,
  // 11 Dec 2026). Windows has no app menu, so no second About.
  const appAbout = await app.evaluate(({ Menu }) => {
    const first = Menu.getApplicationMenu()?.items[0]?.submenu?.items[0];
    return Menu.getApplicationMenu()?.getMenuItemById('app-about')
      ? { id: first?.id, label: first?.label, role: first?.role ?? null }
      : null;
  });
  if (process.platform === 'darwin') {
    expect(appAbout, mode).toEqual({ id: 'app-about', label: 'About Drashti', role: null });
    await chooseMenuItem(app, 'app-about');
    await expect(about.getByRole('heading', { name: 'About Drashti' })).toBeVisible();
    await expect(about.locator('[data-art="about"] img')).toBeVisible();
    await win.keyboard.press('Escape');
    await expect(about).toHaveCount(0);
  } else {
    expect(appAbout, mode).toBeNull();
  }
}

test('Help › About Drashti: its Blender picture, name and version, in Pro Mode and in Simple Mode', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await aboutOpens(app, win, 'Pro Mode');
    await chooseMenuItem(app, 'switch-mode');
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await aboutOpens(app, win, 'Simple Mode');
  } finally {
    await app.close();
  }
});

/*
 * The empty places have no lamp since 11 Dec 2026 (the owner, of the diya there and before "Drashti" in the top bar:
 * "Both of those"): the Wallpapers' shows what belongs there in lines (alpha.31; the owner, 25 Dec 2026: "add all this")
 * and its words, and an empty playlist list has New playlist alone (alpha.32), with no Blender picture, no lamp and no room
 * pulled up for one. Its picture stays only in About (above), the Welcome and
 * the opening.
 */
test('an empty playlist list: New playlist alone, no lamp and no picture; the Wallpapers’ empty place has its line figure', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // Tall enough for the figure's own size, whatever this computer's display is (line-figure.css).
    await sizeOperatorWindow(app, win, { width: 1440, height: 900 });
    // Since alpha.32 (the owner, 28 Dec 2026) New playlist alone, its one drawing the key's own.
    const empty = win.getByRole('group', { name: 'No playlists yet' });
    await expect(empty).toHaveText('New playlist');
    await expect(
      empty.locator('[data-art], img, picture, [data-testid="unlit-lamp"], [data-empty-tile]'),
    ).toHaveCount(0);
    await expect(empty.locator('svg')).toHaveCount(1);
    // An empty place's figure is 132 × 112, first, with no margin of its own. Its size is asked of the sheet: in a short
    // window it is not drawn at all (line-figures.spec.ts).
    const drawnAt = (tile: Locator) =>
      tile.evaluate((el) => {
        const { width, height, marginTop } = getComputedStyle(el);
        return [width, height, marginTop];
      });
    // alpha.29 (781956238 and 36ee821ea; ui29 design-zones/BUILD-SPEC.md §1b): the Wallpapers are chosen in a picker
    // opened from the Wallpaper row's ▾, which keeps alpha.28's empty place ("No wallpapers yet"), and has its own figure.
    await win.getByTestId('wallpaper-choose').click();
    const picker = win.getByTestId('wallpaper-picker');
    await expect(picker).toBeVisible();
    const wallpapers = picker.getByTestId('wallpapers-empty');
    await expect(wallpapers.locator('svg')).toHaveCount(1);
    expect(await drawnAt(wallpapers.locator('[data-line-figure="projector"]'))).toEqual([
      '132px',
      '112px',
      '0px',
    ]);
  } finally {
    await app.close();
  }
});
