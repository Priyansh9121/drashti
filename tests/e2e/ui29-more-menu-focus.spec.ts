import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';

/*
 * The top bar's More menu and the keyboard (alpha.29; D122 and D123 in A29-OPEN-ITEMS-SWEEP.md, the lead's ruling of
 * 16 Dec 2026), as WAI-ARIA's menu button has it:
 * - The open menu is drawn in More's own landmark, the top bar's header, and More controls it (aria-controls), so a
 *   screen reader reads it within the header, never loose at the page's end; it lies under More, in the window.
 * - The window widening with the menu open never drops the keyboard to the page: the tool it was on goes to its own
 *   chip, now in the top bar (or to More, where More is still there and the tool is not, as a chip the keyboard is on
 *   folds as the window narrows).
 * ui29-tool-more.spec.ts has More's arrows, Escape, Tab and Shift+Tab leaving the open menu from More (sc-hover's
 * a1a01ebe19, D122), and the menu staying shut as More comes back.
 */

const focused = (win: Page) => win.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');
/** The tools in More's menu, in its order (read from the page, open or shut). */
const folded = (win: Page) =>
  win
    .getByTestId('tool-more-menu')
    .locator('[data-testid^="tool-rail-"]')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-testid') ?? ''));

async function start(width: number) {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width, height: 720 });
  await operatorReady(win);
  const toolbar = win.getByRole('toolbar', { name: 'Tools', exact: true });
  await expect(toolbar.locator('..')).toHaveAttribute('data-tool-placement', 'topbar');
  await expect(win.getByTestId('tool-more')).toBeVisible();
  return { app, win, toolbar, more: win.getByTestId('tool-more'), menu: win.getByTestId('tool-more-menu') };
}

test('the open More menu is in the top bar’s header with More, controlled by it, under it and in the window', async () => {
  const { app, win, more, menu } = await start(1100);
  try {
    await more.focus();
    await win.keyboard.press('ArrowDown');
    await expect(menu).toBeVisible();
    const drawn = await more.evaluate((button) => {
      const id = button.getAttribute('aria-controls') ?? '';
      const list = id ? document.getElementById(id) : null;
      const header = button.closest('header');
      const b = button.getBoundingClientRect();
      const m = list?.getBoundingClientRect();
      const first = list?.querySelector<HTMLElement>('[role="menuitem"]');
      const f = first?.getBoundingClientRect();
      const hit = f ? document.elementFromPoint(f.left + f.width / 2, f.top + f.height / 2) : null;
      return {
        controls: list?.getAttribute('data-testid') ?? null,
        inHeader: header !== null && list !== null && header.contains(list),
        underMore: m !== undefined && m.top >= b.bottom - 0.5 && m.top <= b.bottom + 8,
        inWindow:
          m !== undefined && m.left >= 0 && m.right <= window.innerWidth && m.bottom <= window.innerHeight,
        firstReached: first !== null && first !== undefined && hit !== null && first.contains(hit),
      };
    });
    expect(drawn).toEqual({
      controls: 'tool-more-menu',
      inHeader: true,
      underMore: true,
      inWindow: true,
      firstReached: true,
    });
    await expect(menu).toHaveAccessibleName('More tools');
  } finally {
    await app.close();
  }
});

test('the window widening with the More menu open moves the keyboard to the tool’s own chip, never to the page', async () => {
  const { app, win, toolbar, more, menu } = await start(1024);
  try {
    // Partly: the first folded tool has its chip back at 1280, where others are still folded.
    const inMore = await folded(win);
    const [first] = inMore;
    if (!first) throw new Error('More folds nothing at 1024 px');
    await more.focus();
    await win.keyboard.press('ArrowDown');
    await expect.poll(() => focused(win)).toBe(first);
    await win.setViewportSize({ width: 1280, height: 720 });
    await expect(toolbar.getByTestId(first), `${first}: a chip at 1280`).toBeVisible();
    await expect.poll(() => focused(win), 'its chip, now in the top bar').toBe(first);
    expect(await toolbar.getByTestId(first).evaluate((el) => el === document.activeElement)).toBe(true);
    await expect(menu, 'the menu shut as the keyboard left it').toBeHidden();
    // Wholly: More goes; its last tool, the keyboard on it, has its chip.
    await more.focus();
    await win.keyboard.press('ArrowUp');
    const last = await focused(win);
    expect(last).toMatch(/^tool-rail-/u);
    await win.setViewportSize({ width: 1920, height: 720 });
    await expect(more).toHaveCount(0);
    await expect.poll(() => focused(win), 'its chip, now in the top bar').toBe(last);
    expect(await toolbar.getByTestId(last).evaluate((el) => el === document.activeElement)).toBe(true);
    // And back: the window narrowing folds the chip the keyboard is on into More, which has the keyboard then.
    await win.setViewportSize({ width: 1024, height: 720 });
    await expect(more).toBeVisible();
    expect(await folded(win), `${last} folded again at 1024`).toContain(last);
    await expect.poll(() => focused(win), 'More, where its tool is now').toBe('tool-more');
    await expect(menu).toBeHidden();
  } finally {
    await app.close();
  }
});
