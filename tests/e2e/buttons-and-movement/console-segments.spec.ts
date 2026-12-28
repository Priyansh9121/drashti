import { expect, test } from '@playwright/test';
import { activePaint } from '../helpers/seeing/approved-appearance-axis';
import { closeLibrary, launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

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
          probe.dataset['variant'] = 'probe';
          probe.style.backgroundImage = 'var(--k3-face)';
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
    expect(actual.wall).toMatch(/ 0px 2px 0px 1px/u);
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

test('the knob of Pro and Simple and its groove are round at both ends, in both modes, whatever corner another group’s key has', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // How far each is from a half circle at its ends, in px: 0 or less is round. Plain has the knob; any other choice of
    // switches is drawn between the two words instead (alpha.32), in the same groove.
    const flat = (parts: string[]) =>
      win.locator('.console-mode-group').evaluate(
        (group, parts) =>
          [group, ...parts.map((part) => group.querySelector(part))].map((el) => {
            if (!el) throw new Error('Pro and Simple have no knob');
            const { height } = el.getBoundingClientRect();
            if (height === 0) throw new Error('Pro or Simple’s knob is not drawn');
            return Math.max(0, height / 2 - parseFloat(getComputedStyle(el).borderTopLeftRadius));
          }),
        parts,
      );
    const setMode = (mode: 'simple' | 'pro') =>
      win.evaluate((to) => (globalThis as PageGlobals).drashti.app.setMode(to), mode);
    for (const style of ['plain', 'ink'] as const) {
      // Chosen in Pro Mode only.
      await setMode('pro');
      await win.evaluate((to) => (globalThis as PageGlobals).drashti.appearance.setSwitches(to), style);
      await expect(win.locator('.console-mode-group [data-switch-face]')).toHaveCount(
        style === 'plain' ? 0 : 1,
      );
      for (const [width, height] of [
        [1024, 645],
        [1440, 830],
      ] as const) {
        await sizeOperatorWindow(app, win, { width, height });
        for (const mode of ['simple', 'pro'] as const) {
          await setMode(mode);
          await expect(win.locator(`.console-mode-group[data-console-mode="${mode}"]`)).toBeVisible();
          const where = `${style}, ${mode} at ${String(width)} x ${String(height)}`;
          if (style === 'plain') expect(await flat(['[data-console-choice-pill]']), where).toEqual([0, 0]);
          else expect(await flat([]), where).toEqual([0]);
        }
      }
    }
  } finally {
    await app.close();
  }
});
