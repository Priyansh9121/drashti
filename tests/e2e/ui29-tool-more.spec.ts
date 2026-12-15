import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';

/*
 * The top bar's More menu (alpha.29; SC-SCOPE rows 4 and 5 and the lead's More-tools ruling, 15 Dec 2026):
 * - QR code, MIDI controller and OSC control stay in the top bar at 1280 px and fold into More only below it
 *   (BUILD-SPEC §2: folded at 1024; colours/e RENDER-PLAN: all eleven chips at the 1280 target).
 * - More is a menu button in a toolbar laid along the top bar (WAI-ARIA's menu button): Down opens its menu at the
 *   first folded tool and Up at the last; Left and Right still go along the toolbar.
 * - Its menu never opens by itself: open it, widen the window past the fold (More goes) and narrow it again (More
 *   comes back), and the menu stays shut.
 * Console, the arrangement a new start has, keeps its tools in the top bar.
 */

const FOLDED = ['qr-code', 'midi', 'osc'] as const;

const focused = (win: Page) =>
  win.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');

async function start(width: number) {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width, height: 720 });
  await operatorReady(win);
  const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(toolbar.locator('..')).toHaveAttribute('data-tool-placement', 'topbar');
  return { app, win, toolbar };
}

test('QR code, MIDI and OSC stay in the top bar at 1280 px, whole, and fold into More just below it', async () => {
  const { app, win, toolbar } = await start(1280);
  await expect(win.getByTestId('tool-more')).toHaveCount(0);
  for (const id of FOLDED) await expect(toolbar.getByTestId(`tool-rail-${id}`)).toBeInViewport({ ratio: 1 });
  await win.setViewportSize({ width: 1279, height: 720 });
  await expect(win.getByTestId('tool-more')).toBeVisible();
  for (const id of FOLDED) await expect(toolbar.getByTestId(`tool-rail-${id}`)).toHaveCount(0);
  await app.close();
});

test('More is a menu button: Down opens its menu at the first folded tool, Up at the last', async () => {
  const { app, win } = await start(1100);
  const more = win.getByTestId('tool-more');
  const menu = win.getByTestId('tool-more-menu');
  await more.focus();
  await win.keyboard.press('ArrowDown');
  await expect(menu).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => focused(win)).toBe('tool-rail-qr-code');
  await win.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect.poll(() => focused(win)).toBe('tool-more');
  await win.keyboard.press('ArrowUp');
  await expect(menu).toBeVisible();
  await expect.poll(() => focused(win)).toBe('tool-rail-osc');
  await win.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  // Left and Right still go along the toolbar: from More (its last item) round to the first tool and back.
  await win.keyboard.press('ArrowRight');
  await expect.poll(() => focused(win)).toMatch(/^tool-rail-/u);
  await win.keyboard.press('ArrowLeft');
  await expect.poll(() => focused(win)).toBe('tool-more');
  await expect(menu).toBeHidden();
  await app.close();
});

test('the More menu, open as the window widens past the fold and narrows again, stays shut', async () => {
  const { app, win } = await start(1100);
  const more = win.getByTestId('tool-more');
  const menu = win.getByTestId('tool-more-menu');
  await more.click();
  await expect(menu).toBeVisible();
  await win.setViewportSize({ width: 1500, height: 720 });
  await expect(more).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await win.setViewportSize({ width: 1100, height: 720 });
  await expect(more).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeHidden();
  await app.close();
});
