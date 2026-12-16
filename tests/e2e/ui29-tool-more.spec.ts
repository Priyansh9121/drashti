import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from './helpers';

/*
 * The top bar's More menu (alpha.29; SC-SCOPE rows 4 and 5):
 * - The top bar folds its tools into More from the last one, as many as the live status beside them needs the room
 *   for (the lead's ruling of 16 Dec 2026, measured: top-bar-fold.ts; ui29-topbar-status.spec.ts checks the room). In
 *   a window wide enough for them all, none fold and there is no More.
 * - More is a menu button in a toolbar laid along the top bar (WAI-ARIA's menu button): Down opens its menu at the
 *   first folded tool and Up at the last; Left and Right still go along the toolbar.
 * - Its menu never opens by itself: open it, widen the window until More goes and narrow it again (More comes back),
 *   and the menu stays shut.
 * - Its open menu is in More's own landmark, the top bar's header, and Tab or Shift+Tab leaves it as it leaves the
 *   toolbar: the menu shuts and the keyboard goes on from More (WAI-ARIA's menu button; SC-RUN3 A11Y-LANDMARK, where
 *   a11y-keyboard.spec.ts's walk at 1280 × 720 went Down into the menu and its next Tab fell to the window's top).
 * Console, the arrangement a new start has, keeps its tools in the top bar.
 */

/** The tools in the top bar's toolbar, in their order (live-tools.tsx; Picture in Picture is the top bar's own). */
const ORDER = [
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
].map((id) => `tool-rail-${id}`);
/** A window wide enough for every tool beside the live status (ui29-topbar-status.spec.ts, Console). */
const WIDE = 1920;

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
  return { app, win, toolbar };
}

test('every tool stays in the top bar where there is room, whole, and the last ones fold into More where there is not', async () => {
  const { app, win, toolbar } = await start(WIDE);
  await expect(win.getByTestId('tool-more')).toHaveCount(0);
  for (const id of ORDER) await expect(toolbar.getByTestId(id)).toBeInViewport({ ratio: 1 });
  await win.setViewportSize({ width: 1100, height: 720 });
  await expect(win.getByTestId('tool-more')).toBeVisible();
  const inMore = await folded(win);
  expect(inMore.length).toBeGreaterThan(1);
  expect(inMore).toEqual(ORDER.slice(ORDER.length - inMore.length));
  for (const id of inMore) await expect(toolbar.getByTestId(id)).toHaveCount(0);
  for (const id of ORDER.slice(0, ORDER.length - inMore.length))
    await expect(toolbar.getByTestId(id)).toBeInViewport({ ratio: 1 });
  await app.close();
});

test('More is a menu button: Down opens its menu at the first folded tool, Up at the last', async () => {
  const { app, win } = await start(1100);
  const more = win.getByTestId('tool-more');
  const menu = win.getByTestId('tool-more-menu');
  const inMore = await folded(win);
  const [first] = inMore;
  const last = inMore.at(-1);
  if (!first || !last || first === last)
    throw new Error(`More folds ${String(inMore.length)} tool(s) at 1100 px`);
  await more.focus();
  await win.keyboard.press('ArrowDown');
  await expect(menu).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => focused(win)).toBe(first);
  await win.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect.poll(() => focused(win)).toBe('tool-more');
  await win.keyboard.press('ArrowUp');
  await expect(menu).toBeVisible();
  await expect.poll(() => focused(win)).toBe(last);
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

test('the More menu, open as the window widens until More goes and narrows again, stays shut', async () => {
  const { app, win } = await start(1100);
  const more = win.getByTestId('tool-more');
  const menu = win.getByTestId('tool-more-menu');
  await more.click();
  await expect(menu).toBeVisible();
  await win.setViewportSize({ width: WIDE, height: 720 });
  await expect(more).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await win.setViewportSize({ width: 1100, height: 720 });
  await expect(more).toBeVisible();
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(menu).toBeHidden();
  await app.close();
});

/** Where the keyboard is: the control's test id, else its name (the window's body as BODY). */
const stop = (win: Page) =>
  win.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return 'BODY';
    return el.dataset['testid'] ?? el.getAttribute('aria-label') ?? el.textContent.trim();
  });

test('the open More menu is in the top bar’s header, and Tab or Shift+Tab leaves it as it leaves the toolbar: it shuts and the keyboard goes on from More', async () => {
  const { app, win } = await start(1100);
  const more = win.getByTestId('tool-more');
  const menu = win.getByTestId('tool-more-menu');
  const [first] = await folded(win);
  if (!first) throw new Error('More folds no tool at 1100 px');
  // The stops either side of the toolbar, from More with its menu shut.
  await more.focus();
  await win.keyboard.press('Tab');
  const after = await stop(win);
  await win.keyboard.press('Shift+Tab');
  await expect.poll(() => stop(win)).toBe('tool-more');
  await win.keyboard.press('Shift+Tab');
  const before = await stop(win);
  expect([after, before]).not.toContain('BODY');
  for (const [key, to] of [
    ['Tab', after],
    ['Shift+Tab', before],
  ] as const) {
    await more.focus();
    await win.keyboard.press('ArrowDown');
    await expect(menu).toBeVisible();
    await expect.poll(() => stop(win)).toBe(first);
    // The folded tool is in More's own landmark, the header (as a11y-keyboard.spec.ts reads landmarks), and seen over
    // whatever lies under the open menu.
    const place = await win.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const landmark = el.closest('header, nav, main, aside, footer, section[aria-label], [role="dialog"]');
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        landmark: landmark?.getAttribute('data-testid') ?? 'none',
        seen: hit !== null && el.contains(hit),
      };
    });
    expect(place, `${first} in the open menu`).toEqual({ landmark: 'app-header', seen: true });
    await win.keyboard.press(key);
    await expect(menu).toBeHidden();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => stop(win), `${key} from the open menu`).toBe(to);
  }
  await app.close();
});
