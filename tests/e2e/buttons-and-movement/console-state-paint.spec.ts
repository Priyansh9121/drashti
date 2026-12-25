import { expect, test, type Locator } from '@playwright/test';
import { contrastRatio } from '../../../src/shared/words/contrast';
import { ACTIVE_PAINTS } from '../helpers/seeing/approved-appearance-axis';
import { cssPaint30 } from '../helpers/seeing/css-paint';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { filledAs, keyFace, seenOver } from '../helpers/seeing/panel-paints';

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
    // Every ground under it, outermost first: over the moving light (alpha.31) a panel is glass on the window's ground.
    const grounds: string[] = [];
    for (let at = el.parentElement; at; at = at.parentElement)
      grounds.unshift(getComputedStyle(at).backgroundColor);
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
      edge: style.borderTopColor,
      grounds,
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

test('approved Console list selection is a key in the colour’s own paint, with readable words and fixed inert bounds, in every palette', async () => {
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
      // alpha.31 (the owner's 3D keys, 22 Dec 2026): a key standing in the tray, where it was a flat pill in S3.
      await expect(pill).toHaveCSS('background-image', await keyFace(win));
      await expect(pill).toHaveCSS('pointer-events', 'none');
      await expect(pill).toHaveAttribute('aria-hidden', 'true');
      const selected = win.getByTestId('library-button');
      // Keys of another tone than the window (dark ones in a light window of glass, `kt`) have words of their own.
      const words = 'kt' in palette.t ? (palette.t.kt ?? palette.t.tx) : palette.t.tx;
      await expect(selected).toHaveCSS('color', cssPaint30(words));
      // Its face from its top to its foot, so wherever the words lie on it.
      for (const part of ['var(--k3-face-a)', 'var(--k3-face-b)', 'var(--k3-foot)'])
        expect(
          contrastRatio(words, await seenOver(win, [await filledAs(win, part)])),
          `${palette.id}: the words on ${part}`,
        ).toBeGreaterThanOrEqual(4.5);
      expect(await pill.boundingBox()).toEqual(await selected.boundingBox());
    }
  } finally {
    await app.close();
  }
});

test('approved Console selection and lit covers keep their real pixel paints and contrast in every palette and both modes', async () => {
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
          const ground = await seenOver(win, actual.grounds);
          // Of glass, a cover that is on is told by its edge, LIVE's own red (styles/glass-material.css).
          const glass = 'mat' in palette.t;
          if (glass) expect(actual.edge, `${palette.id} ${id} edge`).toBe(cssPaint30(palette.t.live));
          expect(
            contrastRatio(hex(glass ? actual.edge : actual.fill), ground),
            `${palette.id} ${id} on its ground`,
          ).toBeGreaterThanOrEqual(3);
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
