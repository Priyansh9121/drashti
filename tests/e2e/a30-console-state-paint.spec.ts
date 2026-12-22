import { expect, test, type Locator } from '@playwright/test';
import { contrastRatio } from '../../src/shared/contrast';
import { ACTIVE_PAINTS } from './approved-appearance-axis';
import { cssPaint30 } from './css-paint30';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';

const hex = (rgb: string) => {
  const match = /^rgb\((\d+), (\d+), (\d+)\)$/u.exec(rgb);
  if (!match) throw new Error(`Expected an opaque rendered state paint, got ${rgb}`);
  return `#${match
    .slice(1)
    .map((v) => Number(v).toString(16).padStart(2, '0'))
    .join('')}`;
};
async function statePaint(button: Locator) {
  return button.evaluate((el) => {
    const style = getComputedStyle(el);
    let ground = '';
    for (let at = el.parentElement; at; at = at.parentElement) {
      const colour = getComputedStyle(at).backgroundColor;
      if (colour.startsWith('rgb(')) {
        ground = colour;
        break;
      }
      if (colour !== 'rgba(0, 0, 0, 0)') throw new Error(`Unexpected translucent state ground ${colour}`);
    }
    const candidates: string[] = [];
    if (style.backgroundColor !== 'rgb(217, 30, 42)') {
      const visit = (rules: CSSRuleList) => {
        for (const rule of rules) {
          if (rule instanceof CSSStyleRule && (rule.style.background || rule.style.backgroundColor)) {
            try {
              if (el.matches(rule.selectorText)) candidates.push(rule.cssText);
            } catch {
              /* Pseudo-element selector. */
            }
          } else if ('cssRules' in rule) visit((rule as CSSGroupingRule).cssRules);
        }
      };
      for (const sheet of document.styleSheets) {
        try {
          visit(sheet.cssRules);
        } catch {
          /* Cross-origin sheets cannot be inspected through CSSOM. */
        }
      }
    }
    return {
      fill: style.backgroundColor,
      words: style.color,
      ground,
      root: document.documentElement.dataset,
      candidates,
      animations: el.getAnimations().map((a) => ({
        state: a.playState,
        timing: a.effect?.getTiming(),
        frames: (a.effect as KeyframeEffect | null)?.getKeyframes(),
      })),
    };
  });
}

test('approved Console list selection has its real S3 paint, readable words and fixed inert bounds in all51 palettes', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'none', contrast: 'no-preference' });
    for (const palette of ACTIVE_PAINTS) {
      expect(
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), palette.id),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', palette.id);
      const pill = win.locator('.arrangement-list-head > [data-console-choice-pill]');
      await expect(pill).toHaveCSS('background-color', cssPaint30(palette.t.s3));
      await expect(pill).toHaveCSS('pointer-events', 'none');
      await expect(pill).toHaveAttribute('aria-hidden', 'true');
      const selected = win.getByTestId('library-button');
      await expect(selected).toHaveCSS('color', cssPaint30(palette.t.tx));
      expect(contrastRatio(palette.t.tx, palette.t.s3)).toBeGreaterThanOrEqual(4.5);
      expect(await pill.boundingBox()).toEqual(await selected.boundingBox());
    }
  } finally {
    await app.close();
  }
});

test('approved Console selection and lit covers keep their real pixel paints and contrast in all51 palettes and both modes', async () => {
  test.setTimeout(300_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'none', contrast: 'no-preference' });
    for (const palette of ACTIVE_PAINTS) {
      expect(await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'))).toMatchObject({
        ok: true,
      });
      expect(
        await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), palette.id),
      ).toEqual({ ok: true });
      await expect(win.locator('html')).toHaveAttribute('data-appearance', palette.id);
      for (const mode of ['pro', 'simple'] as const) {
        if (mode === 'simple')
          expect(
            await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple')),
          ).toMatchObject({ ok: true });
        await expect(win.getByTestId(mode === 'pro' ? 'layer-bar' : 'simple-buttons')).toBeVisible();
        for (const id of mode === 'pro'
          ? ['blackout-button', 'wallpaper-button']
          : ['simple-blackout', 'simple-wallpaper']) {
          const button = win.getByTestId(id);
          const before = await button.boundingBox();
          await button.click();
          await expect(button).toHaveAttribute('data-lit', 'true');
          const actual = await statePaint(button);
          if (actual.fill !== 'rgb(217, 30, 42)')
            console.log('LIT_STATE_DIAGNOSTIC', JSON.stringify({ palette: palette.id, id, ...actual }));
          await expect(button, `${palette.id} ${id} hover`).toHaveCSS('background-color', 'rgb(217, 30, 42)');
          await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
          expect(contrastRatio(hex(actual.fill), hex(actual.ground))).toBeGreaterThanOrEqual(3);
          expect(contrastRatio(hex(actual.words), hex(actual.fill))).toBeGreaterThanOrEqual(4.5);
          expect(await button.boundingBox()).toEqual(before);
          await win.mouse.down();
          await expect(button, `${palette.id} ${id} pressed`).toHaveCSS(
            'background-color',
            'rgb(217, 30, 42)',
          );
          await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
          expect(await button.boundingBox()).toEqual(before);
          await win.mouse.up();
          await expect(button).not.toHaveAttribute('data-lit', 'true');
        }
      }
    }
  } finally {
    await app.close();
  }
});
