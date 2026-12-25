import { expect, test } from '@playwright/test';
import { activePaint } from '../helpers/seeing/approved-appearance-axis';
import { launchApp, openLibrary, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';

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
      const key = await win.evaluate(() => {
        const probe = document.createElement('i');
        probe.style.backgroundColor = 'var(--k3-face-b)';
        document.body.append(probe);
        const face = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return face;
      });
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
      // alpha.31 (the owner, 22 Dec 2026, "the buttons need to be like 3D"): off, it is a key like the others.
      expect(before.background).toBe(key);
      expect(before.color).toBe(rgb(paint.tx));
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
      // Red with white words pointed at, too: its light never makes it look like a key at rest.
      await cover.hover();
      expect(await read()).toEqual(on);
      const badges = await win.locator('[data-badge].bg-live:visible').evaluateAll((nodes) =>
        nodes.map((node) => {
          // alpha.31: one red pill holds the bar's words, its badges with no second red of their own.
          let ground: Element | null = node;
          while (ground && getComputedStyle(ground).backgroundColor === 'rgba(0, 0, 0, 0)')
            ground = ground.parentElement;
          return {
            background: ground ? getComputedStyle(ground).backgroundColor : 'none',
            color: getComputedStyle(node).color,
          };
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
