import { expect, test, type Locator, type Page } from '@playwright/test';
import { contrastRatio } from '../../src/shared/contrast';
import { ACTIVE_PAINTS } from './approved-appearance-axis';
import { cssPaint30 } from './css-paint30';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { paintsBehind } from './panel-paints';

const hex = (rgb: string) => {
  const match = /^rgb\((\d+), (\d+), (\d+)\)$/u.exec(rgb);
  if (!match) throw new Error(`Expected an opaque rendered state paint, got ${rgb}`);
  return `#${match
    .slice(1)
    .map((v) => Number(v).toString(16).padStart(2, '0'))
    .join('')}`;
};
/** What `fills` (the nearest first, as paintsBehind gives them) come to, one drawn over the next. */
const drawnOver = (win: Page, fills: readonly string[]) =>
  win.evaluate((paints) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const paint = canvas.getContext('2d');
    if (!paint) throw new Error('No canvas to draw the paints on');
    for (const fill of [...paints].reverse()) {
      paint.fillStyle = fill;
      paint.fillRect(0, 0, 1, 1);
    }
    const [r = 0, g = 0, b = 0] = paint.getImageData(0, 0, 1, 1).data;
    return `rgb(${String(r)}, ${String(g)}, ${String(b)})`;
  }, fills);

/** A chosen half's key as the look draws it (styles/buttons31.css, 9), and the paints its face goes through. */
const chosenKey = (win: Page) =>
  win.evaluate(() => {
    const probe = document.createElement('i');
    document.body.append(probe);
    probe.style.backgroundImage =
      'linear-gradient(180deg, var(--k3-face-a), var(--k3-face-b) 46%, var(--k3-foot))';
    const face = getComputedStyle(probe).backgroundImage;
    const paints = ['--k3-face-a', '--k3-face-b', '--k3-foot'].map((name) => {
      probe.style.backgroundColor = `var(${name})`;
      return getComputedStyle(probe).backgroundColor;
    });
    probe.remove();
    return { face, paints };
  });

async function statePaint(button: Locator) {
  return button.evaluate((el) => {
    const style = getComputedStyle(el);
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

test('approved Console list selection is a key in its tray, with readable words and fixed inert bounds in all51 palettes', async () => {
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
      // alpha.31 (the owner's 3D keys, 22 Dec 2026): the chosen half is a key, no longer one flat paint.
      const key = await chosenKey(win);
      expect(key.face).toContain('linear-gradient');
      await expect(pill).toHaveCSS('background-image', key.face);
      await expect(pill).toHaveCSS('pointer-events', 'none');
      await expect(pill).toHaveAttribute('aria-hidden', 'true');
      const selected = win.getByTestId('library-button');
      await expect(selected).toHaveCSS('color', cssPaint30(palette.t.tx));
      for (const paint of key.paints)
        expect(
          contrastRatio(palette.t.tx, hex(await drawnOver(win, [paint]))),
          `${palette.id}: words on ${paint}`,
        ).toBeGreaterThanOrEqual(4.5);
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
          // Behind it, a colour with moving light has glass over its ground (alpha.31), each drawn over the next.
          const ground = await drawnOver(win, await paintsBehind(win, `:has(> [data-testid="${id}"])`));
          expect(contrastRatio(hex(actual.fill), hex(ground))).toBeGreaterThanOrEqual(3);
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
