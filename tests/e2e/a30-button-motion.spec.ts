import { expect, test } from '@playwright/test';
import {
  closeLibrary,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { sizeOperatorWindow } from './window-size';
for (const colour of ['15', '63']) {
  test(`${colour}: native button paint leaves its target still and Next rings only once the slide is up`, async () => {
    const info = test.info();
    const { app } = await launchApp({
      DRASHTI_TEST_MOTION_AT_START: 'on',
      DRASHTI_TEST_SEED_PLACEHOLDERS: '',
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, { width: 1440, height: 860 });
      await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
      await win.evaluate((id) => (globalThis as PageGlobals).drashti.appearance.choose(id), colour);
      const id = await win.evaluate(async () => {
        const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
          'Motion real slides',
          'First live slide\n\nSecond live slide\n\nThird live slide',
        );
        if (!made.ok) throw new Error(made.message);
        return made.id;
      });
      const library = await openLibrary(win);
      await library.getByTestId('presentation-row').filter({ hasText: 'Motion real slides' }).click();
      await win.getByTestId('slide-thumb').first().click();
      await closeLibrary(win);
      await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
      const next = win.getByTestId('show-next');
      const label = next.locator('[data-console-label30]').filter({ hasText: /^Next$/ });
      await next.hover();
      await expect
        .poll(() =>
          next
            .locator('[data-console-shine30] > span')
            .evaluate((n) => n.getAnimations().some((a) => a.playState === 'running')),
        )
        .toBe(true);
      const before = await next.boundingBox();
      if (!before) throw new Error('Next target absent');
      await win.screenshot({ path: info.outputPath(`${colour}-button-idle.png`) });
      await win.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await win.mouse.down();
      await expect.poll(() => next.evaluate((button) => button.matches(':active'))).toBe(true);
      await expect
        .poll(() => label.evaluate((n) => new DOMMatrixReadOnly(getComputedStyle(n).transform).a))
        .toBeCloseTo(0.96, 2);
      expect(await next.boundingBox()).toEqual(before);
      expect(
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers.slide,
      ).toMatchObject({ presentationId: id, slideIndex: 0 });
      await expect(next.locator('[data-console-ring30]')).toHaveCount(0);
      await win.screenshot({ path: info.outputPath(`${colour}-button-held.png`) });
      await win.mouse.up();
      await expect
        .poll(
          async () =>
            (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers
              .slide?.slideIndex,
        )
        .toBe(1);
      await expect(next.locator('[data-console-ring30]')).toHaveCount(1);
      expect(await next.boundingBox()).toEqual(before);
      await win.screenshot({ path: info.outputPath(`${colour}-button-confirmed.png`) });
      await expect(next.locator('[data-console-ring30]')).toHaveCount(0);
      await expect(label).toHaveCSS('transform', 'none');
      await win.screenshot({ path: info.outputPath(`${colour}-button-rest.png`) });
      const mute = win.getByTestId('sound-mute-audio');
      await mute.click();
      const glyph = mute.locator('[data-console-icon30]');
      await expect.poll(() => glyph.locator('svg').count()).toBe(2);
      const iconPlan = await glyph
        .locator(':scope > span')
        .last()
        .evaluate((n) =>
          n.getAnimations().map((a) => ({
            duration: a.effect?.getTiming().duration,
            frames: (a.effect as KeyframeEffect).getKeyframes(),
          })),
        );
      expect(iconPlan).toHaveLength(1);
      expect(iconPlan[0]?.duration).toBe(180);
      expect(iconPlan[0]?.frames[0]?.['filter']).toBe('blur(4px)');
      await expect(glyph.locator('svg')).toHaveCount(1);
      // A preference change cannot replay an already consumed completion.
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'off');
      await next.click();
      await expect
        .poll(
          async () =>
            (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers
              .slide?.slideIndex,
        )
        .toBe(2);
      await expect(next.locator('[data-console-ring30]')).toHaveCount(0);
      await expect(label).toHaveCount(0);
      await expect(next).toHaveCSS('transform', 'none');
      await expect(next).toHaveCSS('translate', 'none');
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
      await expect(next.locator('[data-console-ring30]')).toHaveCount(0);
      // Same native control in Simple mode still changes immediately; forced colours suppress new paint.
      await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      await expect(win.locator('.console-mode-group')).toHaveAttribute('data-console-mode', 'simple');
      await win.emulateMedia({ forcedColors: 'active' });
      console.log(
        'FORCED_NATIVE',
        await win.evaluate(() => ({
          forced: matchMedia('(forced-colors: active)').matches,
          reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
          gate: document.documentElement.dataset['consoleMotion30'],
        })),
      );
      await expect.poll(() => win.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
      await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'off');
      await expect(win.getByTestId('show-next')).toBeEnabled();
      await expect(win.locator('[data-console-ring30]')).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
}
