import { DEFAULT_LIGHT, DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { expectNoSeriousA11yIssues, settled } from '../helpers/a11y';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { livelyOnAChip, watchMovement } from '../helpers/seeing/watch-movement';
import { cutOff, sizeOperatorWindow } from '../helpers/seeing/window-size';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

for (const appearance of [DEFAULT_LIGHT.id, DEFAULT_DARK.id]) {
  test(`Motion choices, system preference and persistence in ${appearance} at both operator sizes`, async ({
    browserName: _browserName,
  }, info) => {
    const userData = info.outputPath('motion-user-data');
    mkdirSync(userData, { recursive: true });
    const env = {
      DRASHTI_TEST_APPEARANCE: appearance,
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      DRASHTI_TEST_MOTION_AT_START: '',
    };
    let active: ElectronApplication | null = (await launchApp(env, userData)).app;
    try {
      let win = await operatorPage(active);
      await operatorReady(win);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', appearance);
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await chooseMenuItem(active, 'appearance-window');
      const section = win.getByTestId('appearance-motion');
      await expect(section).toBeVisible();
      const choices = section.getByTestId('appearance-motion-choice');
      expect(await choices.count()).toBe(3);
      expect(
        await choices.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-motion-choice'))),
      ).toEqual(['lively', 'calm', 'off']);

      const ran = await watchMovement(win, { inside: '[data-testid="appearance-motion"]' });
      for (const size of [
        { width: 1024, height: 645 },
        { width: 1280, height: 720 },
      ]) {
        await sizeOperatorWindow(active, win, size);
        await section.scrollIntoViewIfNeeded();
        await settled(win);
        const clipped = await cutOff(section);
        expect({ width: clipped.width, height: clipped.height }).toEqual({ width: 0, height: 0 });
        for (const name of ['Bold', 'Calm', 'Reduced'])
          await expect(section.getByText(name, { exact: true })).toBeVisible();

        const bold = section.locator('[data-motion-choice="lively"]');
        await bold.click();
        await expect(bold).toHaveAttribute('aria-checked', 'true');
        await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');
        await bold.press('ArrowRight');
        await expect(section.locator('[data-motion-choice="calm"]')).toBeFocused();
        await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'calm');
        await win.keyboard.press('ArrowRight');
        await expect(section.locator('[data-motion-choice="off"]')).toBeFocused();
        await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'off');
        await win.keyboard.press('ArrowRight');
        await expect(bold).toBeFocused();
        await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'lively');

        // Pointed at, a choice's own sample fades: the watch sees it, so its silence with reduced motion says something.
        const pointed = async () => {
          await win.mouse.move(1, 1);
          await ran();
          await section.locator('[data-motion-choice="calm"]').hover();
          await letTimePass(win, 400, 'its sample has begun, where it may');
          return ran();
        };
        await livelyOnAChip(win);
        expect(await pointed(), 'movement allowed').not.toEqual([]);
        await win.emulateMedia({ reducedMotion: 'reduce' });
        await expect(section).toContainText('This computer is set to reduce motion');
        expect(await pointed(), 'with reduced motion').toEqual([]);
        expect(
          await win.evaluate(
            async () => (await (globalThis as PageGlobals).drashti.appearance.view()).motion,
          ),
        ).toBe('lively');
        await expect
          .poll(() =>
            section.evaluate(
              (node) =>
                node
                  .getAnimations({ subtree: true })
                  .filter(
                    (animation) =>
                      animation.playState === 'running' &&
                      animation.effect?.getComputedTiming().endTime !== 0,
                  ).length,
            ),
          )
          .toBe(0);
        await win.emulateMedia({ reducedMotion: 'no-preference' });
        await expect(section).not.toContainText('This computer is set to reduce motion');
        await expect(bold).toHaveAttribute('aria-checked', 'true');
        await expectNoSeriousA11yIssues(
          win,
          `Motion setting ${appearance} ${String(size.width)}`,
          '[data-testid="appearance-motion"]',
        );
      }

      await section.locator('[data-motion-choice="off"]').click();
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'off');
      await active.close();
      active = null;
      active = (await launchApp(env, userData)).app;
      win = await operatorPage(active);
      await operatorReady(win);
      await expect(win.locator('html')).toHaveAttribute('data-interface-motion', 'off');
      await chooseMenuItem(active, 'appearance-window');
      await expect(
        win.getByTestId('appearance-motion').locator('[data-motion-choice="off"]'),
      ).toHaveAttribute('aria-checked', 'true');
    } finally {
      await active?.close();
    }
  });
}
