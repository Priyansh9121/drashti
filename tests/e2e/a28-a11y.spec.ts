import { ACTIVE_APPEARANCES, DEFAULT_LIGHT, DEFAULT_DARK } from './approved-appearance-axis';
import { expect, test, type Page } from '@playwright/test';
import { familyOf } from '../../src/shared/appearance/appearances';
import { contrastRatio, over } from '../../src/shared/contrast';
import { expectNoSeriousA11yIssues } from './a11y';
import {
  chooseMenuItem,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from './helpers';
import { openEditor, openToolPanel } from './tool-window';
import { livelyOnAChip, watchMovement } from './watch-movement';
import { sizeOperatorWindow } from './window-size';

async function escapeCloses(page: Page): Promise<void> {
  const closed = page.waitForEvent('close');
  await Promise.all([
    closed,
    page.keyboard.press('Escape').catch((error: unknown) => {
      // A native close can destroy the keyboard protocol's target before key-up is acknowledged.
      if (!page.isClosed()) throw error;
    }),
  ]);
  expect(page.isClosed()).toBe(true);
}

// alpha.28's new controls, at the owner's desktop and CI sizes. Only placeholder data; quiet native windows.
for (const size of [
  { width: 1512, height: 982 },
  { width: 1024, height: 645 },
]) {
  const at = `${String(size.width)} × ${String(size.height)}`;
  for (const appearance of [DEFAULT_DARK.id, DEFAULT_LIGHT.id] as const) {
    test(`alpha.28 names, decoration and reduced motion (${appearance}, ${at})`, async () => {
      const { app } = await launchApp({
        DRASHTI_TEST_APPEARANCE: appearance,
        DRASHTI_TEST_FAKE_DEVICES: '1',
        // As a new install starts: the tests' own start is calm, where most of it would not move anyway.
        DRASHTI_TEST_MOTION_AT_START: 'lively',
        DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      });
      try {
        const win = await operatorPage(app);
        await win.emulateMedia({ reducedMotion: 'no-preference' });
        await operatorReady(win);
        await expect(win.locator('html')).toHaveAttribute('data-opened', '');
        await sizeOperatorWindow(app, win, size);
        // With movement allowed About comes in, and the watch sees it.
        await livelyOnAChip(win);
        const ran = await watchMovement(win, { inside: '[data-testid="about"]' });
        await chooseMenuItem(app, 'about');
        await expect(win.getByTestId('about')).toBeVisible();
        await letTimePass(win, 400, 'it has come in');
        expect(await ran(), 'About, movement allowed').not.toEqual([]);
        await win.keyboard.press('Escape');
        await expect(win.getByTestId('about')).toHaveCount(0);
        await win.emulateMedia({ reducedMotion: 'reduce' });
        await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'off');
        const input = await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          const added = await d.videoInputs.add({
            name: 'Placeholder camera',
            device: 'fake_device_0',
            fit: 'fit',
          });
          if (!added.ok) throw new Error(added.message);
          const id = added.view.inputs.find((item) => item.name === 'Placeholder camera')?.id;
          if (!id) throw new Error('No placeholder input');
          return d.videoInputs.choose(id);
        });
        expect(input.ok).toBe(true);
        for (const mode of ['Pro', 'Simple'] as const) {
          if (mode === 'Simple') {
            await chooseMenuItem(app, 'switch-mode');
            await expect(win.getByTestId('simple-mode')).toBeVisible();
          }
          if (mode === 'Pro') {
            await expect(win.getByTestId('input-on-audience')).toHaveAccessibleName(
              'Placeholder camera on the audience',
            );
          } else {
            await expect(win.getByTestId('start-recording')).toHaveAccessibleName('Record');
          }
          await expectNoSeriousA11yIssues(win, `alpha.28 ${mode} ${appearance} ${at}`);
          await expect(win.locator('[data-art]:not([aria-hidden="true"])')).toHaveCount(0);
          const opener = win.locator('button:visible:not([disabled])').first();
          await opener.focus();
          await ran();
          await chooseMenuItem(app, 'about');
          const about = win.getByTestId('about');
          await expect(about).toBeVisible();
          await letTimePass(win, 400, 'it would have come in');
          expect(await ran(), 'About, with reduced motion').toEqual([]);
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
          const original = window.close.bind(window);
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
        await escapeCloses(page);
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
      await escapeCloses(pip);
      await expect(win.getByTestId('open-pip')).toBeFocused();
    } finally {
      await app.close();
    }
  });
}

/*
 * alpha.29 (CHANGES-29 Colour §1–2: the old appearances are gone; each layout has its own colour sets, the same ten
 * defaults among them): the appearances are the colour sets the menu lists in Console, the arrangement Pro opens in
 * (68105b6ba), as the app presents them (appearance-service.ts listFor: combinations.list(arrangement)
 * .map(combinationAppearance); bc490edcf, 0a52754d5), in their families as the menu heads them (familyOf: the ten
 * defaults under Default, then the catalogue's own families in its order). Each one's header ends are its catalogue's
 * top surface (combination-appearance.ts), the colour the arranged header paints (header-arrangement.css).
 */
const CATALOGUE = ACTIVE_APPEARANCES;
const CATALOGUE_FAMILIES = [...new Set(CATALOGUE.map(familyOf))];

// The lit PiP opener has its own translucent fill: check its actual hover surface as well as the token rules.
for (const family of CATALOGUE_FAMILIES) {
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
      for (const appearance of CATALOGUE.filter((a) => familyOf(a) === family)) {
        await chooseMenuItem(app, `appearance-${appearance.id}`);
        await expect(win.locator('html')).toHaveAttribute('data-appearance', appearance.id);
        const opener = win.getByTestId('open-pip');
        await expect(opener).toHaveAttribute('data-live', 'true');
        for (const hovered of [false, true]) {
          if (hovered) await opener.hover();
          else await win.mouse.move(1, 1);
          await expectNoSeriousA11yIssues(
            win,
            `lit PiP ${hovered ? 'hover ' : ''}${appearance.id}`,
            '[data-testid="open-pip"]',
          );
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
            const dot = el.querySelector('[class~="bg-live-edge"]');
            const under = [];
            for (
              let parent = el.parentElement;
              parent && !parent.matches('[data-header]');
              parent = parent.parentElement
            )
              under.push(read(getComputedStyle(parent).backgroundColor));
            return {
              fg: read(style.color),
              bg: read(style.backgroundColor),
              mark: dot ? read(getComputedStyle(dot).backgroundColor) : null,
              under,
            };
          });
          for (const behind of [
            appearance.decoration.header,
            appearance.decoration['header-2'],
            ...(appearance.moving?.touch ? [appearance.moving.touch] : []),
          ]) {
            const ground = colours.under.reduceRight(
              (base, fill) => over(fill.hex, fill.alpha, base),
              behind,
            );
            const fill = over(colours.bg.hex, colours.bg.alpha, ground);
            expect(
              contrastRatio(colours.fg.hex, fill),
              `${appearance.id}: ${hovered ? 'hovered' : 'resting'} PiP words on ${behind}`,
            ).toBeGreaterThanOrEqual(4.5);
            expect(colours.mark, 'the lit state has its mark').not.toBeNull();
            expect(
              contrastRatio(colours.mark?.hex ?? '#000000', fill),
              `${appearance.id}: ${hovered ? 'hovered' : 'resting'} PiP mark on ${behind}`,
            ).toBeGreaterThanOrEqual(3);
          }
        }
      }
    } finally {
      await app.close();
    }
  });
}

// Next's name pin belongs to a28-e2e-base. These two neighbouring controls must separate words from their keys too.
for (const size of [
  { width: 1512, height: 982 },
  { width: 1024, height: 645 },
]) {
  test(`spoken Back and Oops separate their key hints (${String(size.width)} × ${String(size.height)})`, async () => {
    const { app } = await launchApp();
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await sizeOperatorWindow(app, win, size);
      // Read the actual accessibility tree immediately: an incorrect name is an AssertionError, never a retry timeout.
      expect.soft(await win.getByTestId('show-back').ariaSnapshot()).toContain('button "Back ←"');
      expect.soft(await win.getByTestId('show-oops').ariaSnapshot()).toContain('button "Oops F9"');
    } finally {
      await app.close();
    }
  });
}
