import { expect, test } from '@playwright/test';
import { activePaint } from './approved-appearance-axis';
import { launchApp, operatorPage, operatorReady, type PageGlobals, openLibrary } from './helpers';

for (const id of ['s55', 's58', 's59', 's37'])
  test(`${id}: approved foil reaches zoned Next at rest, hover and press`, async () => {
    const { app } = await launchApp();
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
      ).toMatchObject({ ok: true });
      const next = win
        .locator("[data-zone] [data-variant='primary']:enabled")
        .filter({ hasText: 'Next' })
        .first();
      await expect(next).toBeVisible();
      const paint = activePaint(id);
      const expected = await win.evaluate((source) => {
        const probe = document.createElement('div');
        probe.style.backgroundImage = source;
        document.body.append(probe);
        const image = getComputedStyle(probe).backgroundImage;
        probe.remove();
        return image;
      }, paint.acbi);
      const read = () =>
        next.evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            image: style.backgroundImage,
            size: style.backgroundSize,
            position: style.backgroundPosition.replace(/\b0px\b/gu, '0%'),
            positionRaw: style.backgroundPosition,
            background: style.backgroundColor,
          };
        });
      await expect.poll(async () => (await read()).image).toBe(expected);
      expect((await read()).size).toBe('250% 100%');
      // Owner ruling: Next's approved foil is stationary, including on hover.
      expect((await read()).position).toBe('0% 0%');
      await next.hover();
      await expect.poll(async () => (await read()).position).toBe('0% 0%');
      expect((await read()).image).toBe(expected);
      await win.mouse.down();
      try {
        await expect.poll(async () => (await read()).image).toBe('none');
        const colour = `rgb(${[1, 3, 5].map((offset) => parseInt(paint.acp.slice(offset, offset + 2), 16)).join(', ')})`;
        await expect.poll(async () => (await read()).background).toBe(colour);
        console.log(`FOIL ${id} ${JSON.stringify(await read())}`);
      } finally {
        await win.mouse.move(1, 1);
        await win.mouse.up();
      }
    } finally {
      await app.close();
    }
  });
