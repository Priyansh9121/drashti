import { expect, test } from '@playwright/test';
import {
  closeLibrary,
  launchApp,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/** Two movements of 0.2 to 0.6 s. The page watches for them itself, from before the press: asked from outside, a busy computer asks too late. */
type SwapPlan = { duration: unknown; frames: ComputedKeyframe[] }[];
type Seen = typeof globalThis & { shine31?: Promise<boolean>; swap31?: Promise<SwapPlan | null> };
for (const colour of ['s58', 's37']) {
  test(`${colour}: native button paint leaves its target still and Next rings only once the slide is up`, async () => {
    const info = test.info();
    const { app } = await launchApp({
      DRASHTI_TEST_MOTION_AT_START: 'on',
      // GitHub's Windows has no graphics chip, and without one the console does not move.
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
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
      // Owner ruling: show controls stay still. Keep shine/press coverage on a
      // genuine non-show primary button instead of asking Next to move.
      await library.getByRole('button', { name: 'New…', exact: true }).click();
      const editor = win.getByTestId('words-editor'),
        make = editor.getByRole('button', { name: /^Make slides/ });
      await expect(make).toBeEnabled();
      await expect(make).not.toHaveAttribute('data-show-control', '');
      await make.locator('[data-console-shine] > span').evaluate((node) => {
        (globalThis as Seen).shine31 = new Promise((done) => {
          const end = performance.now() + 20_000;
          const look = () => {
            const runs = node.getAnimations().some((a) => a.playState === 'running');
            if (runs || performance.now() > end) done(runs);
            else requestAnimationFrame(look);
          };
          look();
        });
      });
      await make.hover();
      expect(await win.evaluate(() => (globalThis as Seen).shine31)).toBe(true);
      const makeBefore = await make.boundingBox();
      await win.mouse.down();
      await expect
        .poll(() =>
          make
            .locator('[data-console-label]')
            .evaluate((n) => new DOMMatrixReadOnly(getComputedStyle(n).transform).a),
        )
        // DESIGN.md, owner21Dec: press0.97; retain the original precision.
        .toBeCloseTo(0.97, 2);
      expect(await make.boundingBox()).toEqual(makeBefore);
      await win.mouse.move(1, 1);
      await win.mouse.up();
      await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(editor).toHaveCount(0);
      await library.getByTestId('presentation-row').filter({ hasText: 'Motion real slides' }).click();
      await win.getByTestId('slide-thumb').first().click();
      await closeLibrary(win);
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
      const next = win.getByTestId('show-next');
      const label = next.locator('[data-console-label]').filter({ hasText: /^Next$/ });
      const runningNext = () =>
        next.evaluate(
          (node) => node.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        );
      expect(await runningNext()).toBe(0);
      await expect(label).toHaveCSS('transform', 'none');
      await next.hover();
      expect(await runningNext()).toBe(0);
      await expect(label).toHaveCSS('transform', 'none');
      const before = await next.boundingBox();
      if (!before) throw new Error('Next target absent');
      await win.screenshot({ path: info.outputPath(`${colour}-button-idle.png`) });
      await win.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await win.mouse.down();
      await expect.poll(() => next.evaluate((button) => button.matches(':active'))).toBe(true);
      await expect
        .poll(() => label.evaluate((n) => new DOMMatrixReadOnly(getComputedStyle(n).transform).a))
        .toBeCloseTo(1, 2);
      expect(await runningNext()).toBe(0);
      expect(await next.boundingBox()).toEqual(before);
      expect(
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers.slide,
      ).toMatchObject({ presentationId: id, slideIndex: 0 });
      await expect(next.locator('[data-console-ring]')).toHaveCount(0);
      await win.screenshot({ path: info.outputPath(`${colour}-button-held.png`) });
      await win.mouse.up();
      await expect
        .poll(
          async () =>
            (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers
              .slide?.slideIndex,
        )
        .toBe(1);
      await expect(next.locator('[data-console-ring]')).toHaveCount(1);
      expect(await next.boundingBox()).toEqual(before);
      await win.screenshot({ path: info.outputPath(`${colour}-button-confirmed.png`) });
      await expect(next.locator('[data-console-ring]')).toHaveCount(0);
      await expect(label).toHaveCSS('transform', 'none');
      await win.screenshot({ path: info.outputPath(`${colour}-button-rest.png`) });
      const mute = win.getByTestId('sound-mute-audio');
      await mute.click();
      // The same owner no-motion ruling covers this marked show control. Its
      // engine state and icon answer immediately; retain the swap proof on Pin.
      await expect(mute).toHaveAttribute('aria-checked', 'false');
      await expect(mute.locator('[data-console-icon] svg')).toHaveCount(1);
      expect(await mute.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
      expect(
        await win.evaluate(() =>
          (globalThis as PageGlobals).drashti.messages.create({
            name: 'Motion icon proof',
            template: 'Placeholder notice',
            fields: {},
          }),
        ),
      ).toMatchObject({ ok: true });
      await openSection(win, 'messages');
      const pin = win
        .getByTestId('message-row')
        .filter({ hasText: 'Motion icon proof' })
        .getByTestId('message-pin');
      await expect(pin).not.toHaveAttribute('data-show-control', '');
      const glyph = pin.locator('[data-console-icon]');
      await glyph.evaluate((node) => {
        (globalThis as Seen).swap31 = new Promise((done) => {
          const watch = new MutationObserver(() => {
            if (node.querySelectorAll('svg').length !== 2) return;
            finish(
              (node.lastElementChild?.getAnimations() ?? []).map((a) => ({
                duration: a.effect?.getTiming().duration,
                frames: (a.effect as KeyframeEffect).getKeyframes(),
              })),
            );
          });
          const finish = (plan: SwapPlan | null) => {
            watch.disconnect();
            clearTimeout(late);
            done(plan);
          };
          const late = setTimeout(() => finish(null), 20_000);
          watch.observe(node, { childList: true, subtree: true });
        });
      });
      await pin.click();
      // Null: two icons never stood there together.
      const iconPlan = (await win.evaluate(() => (globalThis as Seen).swap31)) ?? [];
      expect(iconPlan).toHaveLength(1);
      expect(iconPlan[0]?.duration).toBe(240);
      expect(iconPlan[0]?.frames[0]).toMatchObject({ filter: 'blur(4px)', transform: 'scale(0.25)' });
      await expect(glyph.locator('svg')).toHaveCount(1);
      // A preference change cannot replay an already consumed completion.
      await win.emulateMedia({ reducedMotion: 'reduce' });
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
      await next.click();
      await expect
        .poll(
          async () =>
            (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot())).state.layers
              .slide?.slideIndex,
        )
        .toBe(2);
      await expect(next.locator('[data-console-ring]')).toHaveCount(0);
      await expect(label).toHaveCount(0);
      await expect(next).toHaveCSS('transform', 'none');
      await expect(next).toHaveCSS('translate', 'none');
      await win.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'on');
      await expect(next.locator('[data-console-ring]')).toHaveCount(0);
      // Same native control in Simple mode still changes immediately; forced colours suppress new paint.
      await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
      await expect(win.locator('.console-mode-group')).toHaveAttribute('data-console-mode', 'simple');
      await win.emulateMedia({ forcedColors: 'active' });
      console.log(
        'FORCED_NATIVE',
        await win.evaluate(() => ({
          forced: matchMedia('(forced-colors: active)').matches,
          reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
          gate: document.documentElement.dataset['consoleMotion'],
        })),
      );
      await expect.poll(() => win.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
      await expect(win.locator('html')).toHaveAttribute('data-console-motion', 'off');
      await expect(win.getByTestId('show-next')).toBeEnabled();
      await expect(win.locator('[data-console-ring]')).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
}
