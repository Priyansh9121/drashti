import type { ElectronApplication, Page } from '@playwright/test';
import { DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { chooseMenuItem, launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { PLAYLIST, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * alpha.29 bug hunt, the operator UI (bh-opui, 16 Dec 2026): every menu the operator window's keyboard opens is whole
 * in the window. bh-opui's bug of 16 Dec: ui/dialogs/Menu.tsx had no most height, so with the text at 200% the open playlist's
 * Playlist actions ran 85 px off the window's foot, Duplicate, Rename playlist… and Delete playlist… out of reach
 * (red on the app before a7b93c5ce3, green after). Kept for alpha.29's CI time (the lead, 17 Dec 00:2x): Pro Mode at
 * 200%, where it was red, and Pro Mode at the smallest window at 100% beside it. The whole matrix (pointer and Tab
 * reach in Pro and Simple Mode, Black and White, 100% and 200%, the smallest window; every tooltip; each tool open;
 * menus in Simple Mode too: 17 tests, green on a7b93c5ce3) is a26e4db75c's version of this file, for alpha.30
 * (ALPHA30-DEFERRED.md, bh-opui's section). On a failure each line names the choice and prints BH_OPUI evidence.
 */

/** The smallest operator window's content: Windows' least (1008 wide, 1024 - 16 border; 640 - 31 title - 8 border). */
const SMALLEST = { width: 1008, height: 601 } as const;

type Mode = 'pro' | 'simple';

/** Zoom the operator window as View > Zoom In does (1 is 100%). */
async function zoom(app: ElectronApplication, factor: number): Promise<void> {
  await app.evaluate(({ BrowserWindow }, f) => {
    for (const w of BrowserWindow.getAllWindows())
      if (w.webContents.getURL().includes('index.html')) w.webContents.setZoomFactor(f);
  }, factor);
}

async function setUp(look: string, mode: Mode, size: { width: number; height: number }, factor: number) {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpPlaceholderShow(win, { video: false });
  await chooseMenuItem(app, `appearance-${look}`);
  await expect(win.locator('html')).toHaveAttribute('data-appearance', look);
  if (mode === 'simple') {
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
    await expect(win.getByTestId('simple-mode')).toBeVisible();
  } else await expect(win.getByTestId('arrangement-grid')).toBeVisible();
  await sizeOperatorWindow(app, win, size);
  if (factor !== 1) {
    await zoom(app, factor);
    await expect
      .poll(() => win.evaluate(() => window.innerWidth))
      .toBeLessThanOrEqual(Math.ceil(size.width / factor) + 1);
  }
  return { app, win };
}

/** The show's playlist open in the middle (Pro Mode opens on a presentation there), its items in sight. */
async function openThePlaylist(win: Page): Promise<void> {
  await win.evaluate(() => window.scrollTo(0, 0));
  await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).first().click();
  await expect(win.getByTestId('playlist-item').first()).toBeVisible();
}

const evidence = (what: string, lines: readonly string[]) => {
  for (const line of lines) console.log(`BH_OPUI ${what} :: ${line}`);
};

/*
 * Every menu the window's own buttons open (aria-haspopup="menu": ui/dialogs/Menu.tsx and the tools' More, a playlist row's
 * More, a video's captions), opened by the keyboard: the keyboard goes into it; every one of its choices is whole
 * inside the window and drawn on top, so the pointer can reach it; Esc shuts it and gives the keyboard back to what
 * opened it. Menu.tsx keeps a menu 4 px in from the window's edges, and since a7b93c5ce3 never taller than the window.
 */
const MENU_CASES: { mode: Mode; size: { width: number; height: number }; factor: number }[] = [
  // Pro Mode's own menus at 200% (its window's other controls there are a11y-display:72's): red before a7b93c5ce3.
  { mode: 'pro', size: { width: 1280, height: 720 }, factor: 2 },
  // The same at 100% in the smallest window, beside it.
  { mode: 'pro', size: SMALLEST, factor: 1 },
];

for (const { mode, size, factor } of MENU_CASES) {
  const what = `${mode === 'pro' ? 'Pro' : 'Simple'} Mode at ${String(size.width)} x ${String(size.height)}, text ${String(factor * 100)}%`;
  test(`${what}: every menu opened by the keyboard is whole in the window, its choices reached, and Esc gives the keyboard back`, async () => {
    test.setTimeout(240_000);
    const { app, win } = await setUp(DEFAULT_DARK.id, mode, size, factor);
    const root = mode === 'simple' ? '[data-testid="simple-mode"]' : '#root';
    const bad: string[] = [];
    const seen: string[] = [];
    let total = 0;
    let opened = 0;
    // As the window opens (Pro Mode's middle on a presentation), then with the show's playlist open in the middle (its
    // Playlist actions, the longest of the window's menus, and its items' own).
    for (const state of ['as it opens', 'its playlist open']) {
      if (state !== 'as it opens') await openThePlaylist(win);
      // The buttons that open a menu (Enter), then the rows whose right-click menu the keyboard opens (Shift+F10): the
      // playlists' and the open playlist's items.
      const targets = [
        ...(await win.locator(root).locator('[aria-haspopup="menu"]').all()).map((at) => ({
          at,
          key: 'Enter',
        })),
        ...(await win.locator(root).getByTestId('playlist-node').all()).map((at) => ({
          at,
          key: 'Shift+F10',
        })),
        ...(await win.locator(root).getByTestId('playlist-item').all()).map((at) => ({
          at,
          key: 'Shift+F10',
        })),
      ];
      total += targets.length;
      for (const { at: opener, key } of targets) {
        const usable = await opener.evaluate(
          (el) =>
            el instanceof HTMLElement &&
            el.getClientRects().length > 0 &&
            !el.closest('[hidden], [aria-hidden="true"], [inert]') &&
            !(el as HTMLButtonElement).disabled,
        );
        if (!usable) continue;
        const name = ((await opener.getAttribute('aria-label')) ?? (await opener.textContent()) ?? '')
          .trim()
          .replace(/\s+/gu, ' ')
          .slice(0, 40);
        await opener.focus();
        await win.keyboard.press(key);
        const menu = win.getByRole('menu');
        await expect(menu, `${what}: "${name}" opens its menu by ${key}`).toHaveCount(1);
        opened++;
        // In place (Menu.tsx places it once laid out), and the keyboard in it.
        await expect
          .poll(() => menu.evaluate((m) => m.contains(document.activeElement)), {
            message: `${what}: the keyboard in "${name}"'s menu`,
          })
          .toBe(true);
        const found = await menu.evaluate((m) => {
          const out: string[] = [];
          const b = (r: DOMRect) =>
            `${String(Math.round(r.left))},${String(Math.round(r.top))} ${String(Math.round(r.width))}x${String(Math.round(r.height))}`;
          const whole = m.getBoundingClientRect();
          for (const item of m.querySelectorAll<HTMLElement>('[role^="menuitem"]')) {
            // As the arrows bring it: a menu that scrolls inside itself (the tools' More) shows it.
            item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            const r = item.getBoundingClientRect();
            const inside =
              r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
            const hit = inside ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
            const reached = hit !== null && (hit === item || item.contains(hit));
            if (!inside || !reached)
              out.push(
                `"${(item.getAttribute('aria-label') ?? item.textContent).trim().slice(0, 30)}" at ${b(r)}${inside ? ' under another' : ' outside the window'}`,
              );
          }
          const items = m.querySelectorAll('[role^="menuitem"]').length;
          return {
            seen: `${String(items)} choices, menu ${b(whole)} in a window ${String(innerWidth)}x${String(innerHeight)}`,
            out,
          };
        });
        seen.push(`${state}: "${name}" (${key}): ${found.seen}`);
        if (found.out.length) bad.push(`${state}: "${name}": ${found.seen}; ${found.out.join('; ')}`);
        await win.keyboard.press('Escape');
        await expect(menu, `${what}: Esc shuts "${name}"'s menu`).toHaveCount(0);
        await expect(opener, `${what}: Esc on "${name}"'s menu gives the keyboard back to it`).toBeFocused();
      }
    }
    evidence(`${what} menus`, [`${String(total)} openers, ${String(opened)} opened`, ...seen, ...bad]);
    expect(opened, `${what}: menus opened`).toBeGreaterThanOrEqual(1);
    expect(bad, `${what}: menu choices outside the window or covered`).toEqual([]);
    if (factor !== 1) await zoom(app, 1);
    await app.close();
  });
}
