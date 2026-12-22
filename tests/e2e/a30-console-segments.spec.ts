import { expect, test } from '@playwright/test';
import { activePaint } from './approved-appearance-axis';
import { closeLibrary, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

test('Console uses one Library and Sabha flow switch, its chosen half a key in a tray, while both native spaces still open and close', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.choose('s58'))).toEqual({
      ok: true,
    });
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 's58');
    const library = win.getByTestId('library-button');
    const flow = win.getByTestId('sabha-flow-button');
    const paint = activePaint('s58');
    const rgb = (hex: string) =>
      `rgb(${[1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)).join(', ')})`;
    const actual = await library.evaluate((button) => {
      const parent = button.parentElement;
      if (!parent) throw new Error('No native space button host');
      const group = getComputedStyle(parent, '::before');
      const own = getComputedStyle(button);
      const pill = parent.querySelector('[data-console-choice-pill]');
      if (!pill) throw new Error('Missing the owner-approved sliding selection pill');
      const selected = getComputedStyle(pill);
      const b = button.getBoundingClientRect(),
        p = pill.getBoundingClientRect();
      const home = document.querySelector('[data-testid="drashti-home"]');
      return {
        group: group.backgroundColor,
        face: selected.backgroundImage,
        key: (() => {
          const probe = document.createElement('i');
          probe.style.backgroundImage =
            'linear-gradient(180deg, var(--k3-face-a), var(--k3-face-b) 46%, var(--k3-foot))';
          document.body.append(probe);
          const image = getComputedStyle(probe).backgroundImage;
          probe.remove();
          return image;
        })(),
        wall: selected.boxShadow,
        buttonPaint: own.backgroundColor,
        inert: selected.pointerEvents === 'none' && pill.getAttribute('aria-hidden') === 'true',
        aligned:
          [b.x, b.y, b.width, b.height].map((n) => Math.round(n * 64)).join() ===
          [p.x, p.y, p.width, p.height].map((n) => Math.round(n * 64)).join(),
        border: own.borderColor,
        family: home ? getComputedStyle(home).fontFamily : '',
      };
    });
    expect(actual.group).toBe(rgb(paint.s2));
    // Owner motion item4: one inert pill owns selection; the two native targets remain transparent and fixed.
    // alpha.31 (the owner's 3D keys, 22 Dec 2026): that pill is a key standing in the tray, on its own side wall.
    expect(actual.key).toContain('linear-gradient');
    expect(actual.face).toBe(actual.key);
    expect(actual.wall).toMatch(/ 0px 2px 0px 0px/u);
    expect(actual.buttonPaint).toBe('rgba(0, 0, 0, 0)');
    expect(actual.inert).toBe(true);
    expect(actual.aligned).toBe(true);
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
