import { expect, test } from '@playwright/test';
import { activePaint } from './approved-appearance-axis';
import { closeLibrary, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

test('Console uses one soft Library and Sabha flow segment while both native spaces still open and close', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('15'))).toEqual({
      ok: true,
    });
    await expect(win.locator('html')).toHaveAttribute('data-appearance', '15');
    const library = win.getByTestId('library-button');
    const flow = win.getByTestId('sabha-flow-button');
    const paint = activePaint('15');
    const rgb = (hex: string) =>
      `rgb(${[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)).join(', ')})`;
    const actual = await library.evaluate((button) => {
      const parent = button.parentElement;
      if (!parent) throw new Error('No native space button host');
      const group = getComputedStyle(parent, '::before');
      const own = getComputedStyle(button);
      const home = document.querySelector('[data-testid="drashti-home"]');
      return {
        group: group.backgroundColor,
        selected: own.backgroundColor,
        border: own.borderColor,
        family: home ? getComputedStyle(home).fontFamily : '',
      };
    });
    expect(actual.group).toBe(rgb(paint.s2));
    expect(actual.selected).toBe(rgb(paint.s3));
    expect(actual.border).toBe('rgba(0, 0, 0, 0)');
    expect(actual.family).toContain('Noto Sans');
    await library.click();
    await expect(win.getByTestId('library-sheet')).toBeVisible();
    await expect(win.getByTestId('library-sheet')).toHaveCSS('background-color', rgb(paint.s1));
    await expect(flow).toHaveCount(0);
    await closeLibrary(win);
    await expect(flow).toBeVisible();
    await flow.click();
    await expect(win.getByTestId('sabha-flow')).toBeVisible();
    await expect(win.getByTestId('sabha-flow')).toHaveCSS('background-color', rgb(paint.s1));
    await expect(library).toHaveCount(0);
    await win.getByRole('button', { name: 'Close the Sabha flow', exact: true }).click();
    await expect(library).toBeVisible();
    await expect(flow).toBeVisible();
  } finally {
    await app.close();
  }
});
