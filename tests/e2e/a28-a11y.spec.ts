import { expect, test } from '@playwright/test';
import { APPEARANCE_FAMILIES, BUILT_IN, familyOf } from '../../src/shared/appearance/appearances';
import { contrastRatio, over } from '../../src/shared/contrast';
import { expectNoSeriousA11yIssues } from './a11y';
import { chooseMenuItem, launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { openEditor, openToolPanel } from './tool-window';
import { sizeOperatorWindow } from './window-size';

// alpha.28's new controls, at the owner's desktop and CI sizes. Only placeholder data; quiet native windows.
for (const size of [
  { width: 1512, height: 982 },
  { width: 1024, height: 645 },
]) {
  const at = `${String(size.width)} × ${String(size.height)}`;
  for (const appearance of ['black', 'white'] as const) {
    test(`alpha.28 names, decoration and reduced motion (${appearance}, ${at})`, async () => {
      const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: appearance });
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        await win.emulateMedia({ reducedMotion: 'reduce' });
        for (const mode of ['Pro', 'Simple'] as const) {
          if (mode === 'Simple') {
            await chooseMenuItem(app, 'switch-mode');
            await expect(win.getByTestId('simple-mode')).toBeVisible();
          }
          await expectNoSeriousA11yIssues(win, `alpha.28 ${mode} ${appearance} ${at}`);
          await expect(win.locator('[data-art]:not([aria-hidden="true"])')).toHaveCount(0);
          const opener = win.locator('button:visible:not([disabled])').first();
          await opener.focus();
          await chooseMenuItem(app, 'about');
          const about = win.getByTestId('about');
          await expect(about).toBeVisible();
          await expectNoSeriousA11yIssues(win, `alpha.28 About ${mode} ${appearance} ${at}`);
          expect(await about.evaluate((el) => el.contains(document.activeElement))).toBe(true);
          expect(
            await about.evaluate(
              (el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
            ),
          ).toBe(0);
          await win.keyboard.press('Escape');
          await expect(about).toHaveCount(0);
          await expect(opener).toBeFocused();
        }
      } finally {
        await app.close();
      }
    });
  }

  test(`alpha.28 layout editor keeps the keyboard ring inside its scrollers (${at})`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      await win.evaluate(() => (globalThis as PageGlobals).drashti.pip.openLayoutEditor(null));
      const editor = win.getByTestId('pip-layout-editor');
      await expect(editor).toBeVisible();
      await expectNoSeriousA11yIssues(
        win,
        `alpha.28 layout editor ${at}`,
        '[data-testid="pip-layout-editor"]',
      );
      await win.keyboard.press('Tab');
      const first = editor.getByTestId('pip-layout-item').first();
      await first.focus();
      const clipped = await first.evaluate((el) => {
        const style = getComputedStyle(el);
        const spread = Math.max(0, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset));
        const r = el.getBoundingClientRect();
        const cuts: string[] = [];
        for (let up = el.parentElement; up; up = up.parentElement) {
          const css = getComputedStyle(up);
          const b = up.getBoundingClientRect();
          if (
            css.overflowX !== 'visible' &&
            (r.left - spread < b.left + up.clientLeft - 0.5 ||
              r.right + spread > b.left + up.clientLeft + up.clientWidth + 0.5)
          )
            cuts.push('horizontal');
          if (
            css.overflowY !== 'visible' &&
            (r.top - spread < b.top + up.clientTop - 0.5 ||
              r.bottom + spread > b.top + up.clientTop + up.clientHeight + 0.5)
          )
            cuts.push('vertical');
        }
        return {
          visible:
            el.matches(':focus-visible') &&
            style.outlineStyle !== 'none' &&
            parseFloat(style.outlineWidth) >= 2,
          cuts,
        };
      });
      expect(clipped).toEqual({ visible: true, cuts: [] });
      await win.keyboard.press('Enter');
      await editor.getByTestId('pip-layout-duplicate').press('Enter');
      await expect(editor.getByTestId('pip-layout-canvas')).toBeVisible();
      await expectNoSeriousA11yIssues(
        win,
        `alpha.28 editable layout ${at}`,
        '[data-testid="pip-layout-editor"]',
      );
    } finally {
      await app.close();
    }
  });

  test(`alpha.28 small editors and PiP work with Escape and named radio choices (${at})`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      for (const kind of ['messages', 'timers'] as const) {
        const panel = await openToolPanel(win, kind);
        const trigger = panel.getByRole('button', {
          name: kind === 'messages' ? 'New message' : 'New timer',
          exact: true,
        });
        await trigger.focus();
        const page = await openEditor(app, trigger, kind);
        await expectNoSeriousA11yIssues(page, `alpha.28 ${kind} editor ${at}`);
        const escape = await page.evaluate(() => {
          const original = window.close;
          let closed = 0;
          window.close = () => {
            closed++;
          };
          try {
            const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
            window.dispatchEvent(event);
            return { closed, prevented: event.defaultPrevented };
          } finally {
            window.close = original;
          }
        });
        expect(escape, 'the window handles Escape before waiting for a native close').toEqual({
          closed: 1,
          prevented: true,
        });
        const closed = page.waitForEvent('close');
        await page.keyboard.press('Escape');
        await closed;
        await expect(trigger).toBeFocused();
      }
      const opening = app.waitForEvent('window');
      await win.getByTestId('open-pip').press('Enter');
      const pip = await opening;
      await pip.waitForURL(/pip\.html/u);
      const kinds = pip.getByRole('radiogroup', { name: 'What to show small', exact: true });
      await expect(kinds).toBeVisible();
      await expectNoSeriousA11yIssues(pip, `alpha.28 PiP ${at}`);
      await kinds.getByRole('radio', { name: 'Camera', exact: true }).focus();
      await pip.keyboard.press('End');
      await expect(kinds.getByRole('radio', { name: 'The slides', exact: true })).toBeFocused();
      await expect(kinds.getByRole('radio', { name: 'The slides', exact: true })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await pip.keyboard.press('Escape');
      await expect(win.getByTestId('open-pip')).toBeFocused();
    } finally {
      await app.close();
    }
  });
}

// The lit PiP opener has its own translucent fill: check its actual hover surface as well as the token rules.
for (const family of APPEARANCE_FAMILIES) {
  test(`alpha.28 lit PiP opener contrast, including hover (${family})`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1512, height: 982 });
      const result = await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'showPip', source: { kind: 'slides' } }),
      );
      expect(result.ok).toBe(true);
      for (const appearance of BUILT_IN.filter((a) => familyOf(a) === family)) {
        await chooseMenuItem(app, `appearance-${appearance.id}`);
        await expect(win.locator('html')).toHaveAttribute('data-appearance', appearance.id);
        const opener = win.getByTestId('open-pip');
        await expect(opener).toHaveAttribute('data-live', 'true');
        await win.mouse.move(1, 1);
        await expectNoSeriousA11yIssues(win, `lit PiP ${appearance.id}`, '[data-testid="open-pip"]');
        await opener.hover();
        await expectNoSeriousA11yIssues(win, `lit PiP hover ${appearance.id}`, '[data-testid="open-pip"]');
        // Axe cannot always resolve a translucent control over a gradient. Resolve the rendered colours and
        // measure both header ends (and the moving touch), rather than treating an incomplete axe result as proof.
        const colours = await opener.evaluate((el) => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('No colour resolver');
          const read = (colour: string) => {
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = colour;
            ctx.fillRect(0, 0, 1, 1);
            const rgba = ctx.getImageData(0, 0, 1, 1).data;
            return {
              hex: `#${[...rgba]
                .slice(0, 3)
                .map((v) => v.toString(16).padStart(2, '0'))
                .join('')}`,
              alpha: (rgba[3] ?? 0) / 255,
            };
          };
          const style = getComputedStyle(el);
          return { fg: read(style.color), bg: read(style.backgroundColor) };
        });
        for (const behind of [
          appearance.decoration.header,
          appearance.decoration['header-2'],
          ...(appearance.moving?.touch ? [appearance.moving.touch] : []),
        ]) {
          expect(
            contrastRatio(colours.fg.hex, over(colours.bg.hex, colours.bg.alpha, behind)),
            `${appearance.id}: hovered PiP words on ${behind}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    } finally {
      await app.close();
    }
  });
}
