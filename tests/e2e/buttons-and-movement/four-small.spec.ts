import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, openLibrary, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
for (const colour of ['s58', 's37'])
  test(`scroll edges ${colour}: real operator lists and clear selected row`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_MOTION_AT_START: 'off' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1376, height: 860 });
      await win.evaluate(async (colour) => {
        const d = (globalThis as PageGlobals).drashti;
        await d.app.setMode('pro');
        await d.appearance.choose(colour);
        for (let i = 0; i < 40; i++) {
          const r = await d.library.newFromWords(
            `Scroll edge ${String(i).padStart(2, '0')}`,
            'Supplied words',
          );
          if (!r.ok) throw new Error(r.message);
        }
      }, colour);
      await openLibrary(win);
      const pane = win.getByTestId('presentation-list');
      await expect(pane).toBeVisible();
      await pane.evaluate((n) => {
        n.scrollTop = 0;
      });
      await expect(pane).toHaveAttribute('data-scroll-edges', 'bottom');
      await expect(pane).toHaveCSS('scroll-padding-top', '16px');
      await expect(pane).toHaveCSS('--edge-bottom', '16px');
      await win.screenshot({ path: test.info().outputPath(`${colour}-scroll-start.png`) });
      await pane.evaluate((n) => {
        n.scrollTop = (n.scrollHeight - n.clientHeight) / 2;
      });
      const row = win.getByTestId('presentation-row').filter({ hasText: 'Scroll edge 20' });
      await row.evaluate((n) => n.scrollIntoView({ block: 'nearest' }));
      await row.evaluate((n) => {
        const p = n.closest<HTMLElement>('[data-scroll-edges]');
        if (!p) throw new Error('No faded parent');
        p.scrollTop += n.getBoundingClientRect().bottom - p.getBoundingClientRect().bottom + 4;
      });
      await row.click();
      await expect(row).toHaveAttribute('aria-current', 'true');
      await expect(pane).toHaveAttribute('data-scroll-edges', 'top bottom');
      const clearance = await row.evaluate((n) => {
        const p = n.closest('[data-scroll-edges]');
        if (!p) throw new Error('No faded parent');
        const a = n.getBoundingClientRect(),
          b = p.getBoundingClientRect();
        return { top: a.top - b.top, bottom: b.bottom - a.bottom };
      });
      expect(clearance.top).toBeGreaterThanOrEqual(15.5);
      expect(clearance.bottom).toBeGreaterThanOrEqual(15.5);
      await win.screenshot({ path: test.info().outputPath(`${colour}-scroll-middle.png`) });
      await pane.evaluate((n) => {
        n.scrollTop = n.scrollHeight;
      });
      await expect(pane).toHaveAttribute('data-scroll-edges', 'top');
      await win.screenshot({ path: test.info().outputPath(`${colour}-scroll-end.png`) });
      await win.emulateMedia({ forcedColors: 'active' });
      await expect(pane).toHaveCSS('mask-image', 'none');
      await win.emulateMedia({ forcedColors: 'none' });
      await expect(win.locator('[data-testid="live-preview"] [data-scroll-edges]')).toHaveCount(0);
      // Real content removal changes overflow and must remove both fades, not leave stale styling.
      await pane.evaluate((n) => {
        n.style.height = '100000px';
        n.style.minHeight = '100000px';
        n.style.flex = 'none';
      });
      await expect(pane).toHaveAttribute('data-scroll-edges', '');
      await expect(pane).toHaveCSS('mask-image', 'none');
    } finally {
      await app.close();
    }
  });

for (const colour of ['s58', 's37'])
  test(`human dates ${colour}: Today headings retain full date`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_MOTION_AT_START: 'off' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1376, height: 860 });
      await win.evaluate(async (colour) => {
        const d = (globalThis as PageGlobals).drashti;
        await d.app.setMode('pro');
        await d.appearance.choose(colour);
        // With no playlist the middle has its greeting and Import alone (alpha.32).
        await d.playlists.create('Placeholder sabha', null, false);
      }, colour);
      await win.getByTestId('drashti-home').click();
      const heading = win.locator('[data-today-date]');
      await expect(heading).toHaveText('Today');
      await expect(heading).toHaveAttribute('title', /\d{4}/u);
      await expect(heading.locator('time')).toHaveAttribute('aria-label', /\d{4}/u);
      await expect(win.locator('.arrangement-header-day')).toHaveText('Sabha · Today');
      await expect(win.getByTestId('today-calendar')).toHaveAttribute('aria-label', /\d{4}/u);
      await win.screenshot({ path: test.info().outputPath(`${colour}-human-dates.png`) });
    } finally {
      await app.close();
    }
  });
