import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { chooseMenuItem, launchApp, OWN_APPEARANCE, operatorPage, operatorReady } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/*
 * The manual's and the guides' edges and focus rings (alpha.27, ui-dialogs11's second pass: the owner's "fix all UI
 * issues"), at CI's 1024 × 645.
 * - Their body asked for no padding (p-0) and kept the dialog's own 20 px: the toolbar's line stopped short of each
 *   edge, and the search field, the chapters and the words stood 20 px in from the title.
 * - The first chapter's (section's) focus ring lost its top 4 px to the list's scroller.
 * - The reading area, a Tab stop, showed no ring at all (focus:outline-none).
 */

const SIZE = { width: 1024, height: 645 } as const;

async function settle(win: Page): Promise<void> {
  await win.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect
    .poll(() =>
      win
        .locator('[aria-modal="true"]')
        .last()
        .evaluate((d) => d.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length),
    )
    .toBe(0);
}

for (const which of [
  { id: 'manual', nav: 'Chapters' },
  { id: 'guides', nav: 'Sections' },
] as const)
  test(`the ${which.id}: toolbar edge to edge, the search field and the ${which.nav.toLowerCase()} under the title, the first one's focus ring whole, the reading area's ring shown`, async () => {
    const { app } = await launchApp(OWN_APPEARANCE);
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, SIZE);
      await chooseMenuItem(app, which.id);
      const dialog = win.getByTestId(which.id);
      await expect(dialog).toBeVisible();
      const nav = dialog.locator(`nav[aria-label="${which.nav}"]`);
      // The guides' sections come once the guide has been read.
      await expect(nav.locator('button').first()).toBeVisible();
      await settle(win);
      const edges = await dialog.evaluate((root, navName) => {
        const words = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const first = [...range.getClientRects()].find((r) => r.width > 0.5);
          if (!first) throw new Error('No words drawn');
          return first.left;
        };
        const panel = root.getBoundingClientRect();
        const h2 = root.querySelector('header h2');
        const search = root.querySelector('input[type="search"]');
        const toolbar = search?.closest('.border-b');
        const first = root.querySelector(`nav[aria-label="${navName}"] button`);
        if (!h2 || !search || !toolbar || !first)
          throw new Error('The title, search, toolbar or first item is missing');
        const bar = toolbar.getBoundingClientRect();
        return {
          title: words(h2),
          search: search.getBoundingClientRect().left,
          firstItem: words(first),
          toolbarLeft: bar.left - (panel.left + root.clientLeft),
          toolbarRight: panel.left + root.clientLeft + root.clientWidth - bar.right,
        };
      }, which.nav);
      expect(Math.abs(edges.search - edges.title), 'the search field under the title').toBeLessThanOrEqual(
        0.5,
      );
      expect(
        Math.abs(edges.firstItem - edges.title),
        'the first item’s words under the title',
      ).toBeLessThanOrEqual(0.5);
      expect(Math.abs(edges.toolbarLeft), 'the toolbar’s line from the left edge').toBeLessThanOrEqual(0.5);
      expect(Math.abs(edges.toolbarRight), 'the toolbar’s line to the right edge').toBeLessThanOrEqual(0.5);

      // Tab to the first item: its whole ring inside the list's scroller.
      const firstItem = nav.locator('button').first();
      for (let i = 0; i < 20 && !(await firstItem.evaluate((b) => b === document.activeElement)); i++)
        await win.keyboard.press('Tab');
      await expect(firstItem).toBeFocused();
      const ring = await firstItem.evaluate((b) => {
        const s = getComputedStyle(b);
        const out = parseFloat(s.outlineWidth) + parseFloat(s.outlineOffset);
        const r = b.getBoundingClientRect();
        const list = b.closest('nav');
        if (!list) throw new Error('No list');
        const l = list.getBoundingClientRect();
        return { visible: b.matches(':focus-visible'), above: r.top - out - (l.top + list.clientTop), out };
      });
      expect(ring.visible, 'Tab shows the ring').toBe(true);
      expect(ring.out, 'a ring 4 px out').toBe(4);
      expect(ring.above, 'its top inside the list’s scroller').toBeGreaterThanOrEqual(0);

      // On to the reading area, a Tab stop: its ring shown, inside its edge.
      const area = dialog.locator('[role="region"][tabindex="0"]');
      for (let i = 0; i < 120 && !(await area.evaluate((a) => a === document.activeElement)); i++)
        await win.keyboard.press('Tab');
      await expect(area).toBeFocused();
      await expect(area).toHaveCSS('outline-style', 'solid');
      await expect(area).toHaveCSS('outline-width', '2px');
      await expect(area).toHaveCSS('outline-offset', '-2px');
    } finally {
      await app.close();
    }
  });
