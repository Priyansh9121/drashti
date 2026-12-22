import { expect, test } from '@playwright/test';
import { activePaint } from './approved-appearance-axis';
import { launchApp, openLibrary, operatorPage, operatorReady, type PageGlobals } from './helpers';

for (const id of ['s58', 's75', 's37']) {
  test(`${id}: native Black-out keeps its box and readable OFF and ON paints`, async () => {
    const { app } = await launchApp({ DRASHTI_TEST_MOTION_AT_START: 'off' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await openLibrary(win);
      await win
        .getByTestId('presentation-list')
        .getByRole('button', { name: /^Language test slides/ })
        .click();
      await win.getByTestId('slide-thumb').first().click();
      expect(
        await win.evaluate((choice) => (globalThis as PageGlobals).drashti.appearance.choose(choice), id),
      ).toEqual({ ok: true });
      const cover = win.getByTestId('blackout-button');
      const paint = activePaint(id);
      const rgb = (hex: string) =>
        `rgb(${[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)).join(', ')})`;
      const read = () =>
        cover.evaluate((button) => {
          const style = getComputedStyle(button);
          const box = button.getBoundingClientRect();
          return {
            background: style.backgroundColor,
            color: style.color,
            radius: style.borderRadius,
            box: [box.x, box.y, box.width, box.height],
          };
        });
      await expect(cover).toHaveAttribute('data-dimmed', 'true');
      const before = await read();
      expect(before.background).toBe(rgb(paint.s2));
      expect(before.radius).toBe('11px');
      await cover.click();
      await expect(cover).toHaveAttribute('data-lit', 'true');
      expect(
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.blackout,
      ).toBe(true);
      const on = await read();
      expect(on.background).toBe('rgb(217, 30, 42)');
      expect(on.color).toBe('rgb(255, 255, 255)');
      expect(on.box).toEqual(before.box);
      const badges = await win.locator('[data-badge].bg-live:visible').evaluateAll((nodes) =>
        nodes.map((node) => {
          const style = getComputedStyle(node);
          return { background: style.backgroundColor, color: style.color };
        }),
      );
      expect(badges.length).toBeGreaterThanOrEqual(2);
      for (const badge of badges)
        expect(badge).toEqual({ background: 'rgb(217, 30, 42)', color: 'rgb(255, 255, 255)' });
      await cover.click();
      await expect(cover).toHaveAttribute('data-dimmed', 'true');
      expect(
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.blackout,
      ).toBe(false);
      expect((await read()).box).toEqual(before.box);
    } finally {
      await app.close();
    }
  });
}
