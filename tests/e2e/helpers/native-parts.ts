import { type ElectronApplication, expect, type Page } from '@playwright/test';
import { letTimePass } from './helpers';

/**
 * The menus, dialogs and title bars have the light or dark of the colour just chosen: a while after the window itself
 * (NATIVE_AFTER_MS, main/appearance/appearance-service.ts). Chromium then lays the window out anew, and ends what a test
 * pretends of the computer (forced colours).
 */
export async function nativePartsFollow(app: ElectronApplication, win: Page): Promise<void> {
  const base = await win.evaluate(() => document.documentElement.dataset['base']);
  await expect
    .poll(() => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), {
      message: 'the menus and the title bar follow the colour',
    })
    .toBe(base);
  // Nothing in the page tells it: Playwright answers for the computer's light or dark there.
  await letTimePass(win, 500, 'the window is laid out anew with them');
}
