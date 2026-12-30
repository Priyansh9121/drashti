import { DEFAULT_LIGHT, DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { CATALOGUE_TRANSITIONS } from '../../../src/shared/slides/transition-registry';
import type { TransitionKind } from '../../../src/shared/slides/model';
import { newStageBox } from '../../../src/shared/stage/stage-layouts';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import {
  engineState,
  holdClock,
  makeSlides,
  setMovement,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const own = CATALOGUE_TRANSITIONS.filter((entry) => entry.number <= 9);

async function take(win: Page, id: string, index: number) {
  const result = await win.evaluate(
    ({ id, index }) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: index,
      }),
    { id, index },
  );
  expect(result.ok).toBe(true);
  const layer = (await engineState(win)).layers.slide;
  if (!layer) throw new Error('The placeholder slide is absent.');
  return layer;
}

async function outputs(app: ElectronApplication) {
  await expect.poll(() => outputPages(app).length).toBe(2);
  const pages = outputPages(app);
  await expect
    .poll(async () =>
      (await Promise.all(pages.map((page) => page.getByTestId('output-root').getAttribute('data-role'))))
        .sort()
        .join(','),
    )
    .toBe('audience,stage');
  const roles = await Promise.all(
    pages.map((page) => page.getByTestId('output-root').getAttribute('data-role')),
  );
  const audience = pages[roles.indexOf('audience')];
  const stage = pages[roles.indexOf('stage')];
  if (!audience || !stage) throw new Error('The placeholder audience and stage outputs are absent.');
  for (const page of [audience, stage]) {
    await outputReady(page);
    // Beside the show since alpha.33: 28 to 42 s of it on this Mac.
    await expect(page.getByTestId('output-root')).toHaveAttribute('data-warm-up', /^(done|skipped|none)$/u, {
      timeout: 90_000,
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
  return { audience, stage };
}

async function settledSlide(
  app: ElectronApplication,
  win: Page,
  out: Page,
  id: string,
  index: number,
  ms: number,
) {
  await holdClock(app, 0);
  const layer = await take(win, id, index);
  await holdClock(app, layer.shownAt + ms);
  await expect(out.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
  return layer;
}

async function sample(
  app: ElectronApplication,
  win: Page,
  out: Page,
  id: string,
  kind: TransitionKind,
  ms: number,
  progress = 0.4,
  /** How long the screen plays it, when that is not the length asked for (the Fade of Reduce motion). */
  playedMs = ms,
) {
  await setTransition(win, id, { kind, durationMs: ms });
  await settledSlide(app, win, out, id, 0, ms);
  await holdClock(app, 0);
  const layer = await take(win, id, 1);
  await holdClock(app, layer.shownAt + playedMs * progress);
  await expect(out.locator('[data-layer="slide"]')).toHaveAttribute('data-fade', progress.toFixed(3));
  return layer;
}

for (const appearance of [DEFAULT_LIGHT.id, DEFAULT_DARK.id]) {
  for (const size of [
    { width: 1024, height: 645 },
    { width: 1280, height: 720 },
  ]) {
    test(`T1–T9 and independent group motion in ${appearance} at ${String(size.width)}×${String(size.height)}`, async ({
      browserName: _browserName,
    }, info) => {
      test.setTimeout(240_000);
      const userData = info.outputPath('retained-user-data');
      mkdirSync(userData, { recursive: true });
      const { app } = await launchApp(
        {
          DRASHTI_TEST_APPEARANCE: appearance,
          DRASHTI_WINDOWED_OUTPUTS: '1',
          DRASHTI_EXTRA_DISPLAYS: '1',
          DRASHTI_TEST_CLOCK_HOLD: '1',
          // As with a graphics chip, which GitHub's Windows has not: without one a change on a Calm screen is the Fade.
          DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
        },
        userData,
      );
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        await setUpScreen(win, 'Main Hall', 0);
        await setUpScreen(win, 'Stage', 1);
        await win.evaluate(async () => {
          const d = (globalThis as PageGlobals).drashti;
          const stage = (await d.screens.get()).groups.find((group) => group.name === 'Stage');
          if (!stage) throw new Error('The placeholder stage group is absent.');
          const result = await d.screens.setGroupRole(stage.id, 'stage');
          if (!result.ok) throw new Error(result.message);
        });
        const { audience, stage } = await outputs(app);
        await setMovement(app, 'bold');
        await expect(audience.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
        const id = await makeSlides(
          win,
          'Placeholder catalogue transitions',
          [
            {
              words: 'Placeholder first verse\nShared refrain',
              background: '#102030',
              shapes: [{ x: 100, y: 70, width: 1200, height: 3, fill: '#ffffff' }],
            },
            {
              words: 'Placeholder second verse\nShared refrain',
              background: '#203040',
              shapes: [{ x: 100, y: 70, width: 1200, height: 3, fill: '#ffffff' }],
            },
            { words: 'Placeholder third verse\nShared refrain', background: '#304050' },
          ],
          { kind: 'dissolve', durationMs: 500 },
        );
        for (const entry of own) {
          if (entry.kind === 'refrain-hold') {
            const marked = await win.evaluate(
              (id) =>
                (globalThis as PageGlobals).drashti.kirtans.setDetails(id, {
                  category: 'Kirtan',
                  kavi: null,
                  raag: null,
                  occasions: [],
                  audioMediaId: null,
                }),
              id,
            );
            expect(marked.ok).toBe(true);
          }
          const layer = await sample(app, win, audience, id, entry.kind, entry.durationMs);
          const root = audience.locator('[data-layer="slide"]');
          await expect(root).toHaveAttribute('data-transition', entry.kind);
          await expect(stage.getByTestId('stage-current')).toContainText('Placeholder second verse');
          await expect(stage.locator('[data-layer="slide"][data-fading="true"]')).toHaveCount(0);
          if (entry.kind !== 'dissolve') {
            await expect(root.locator('[data-transition-parts]')).toHaveAttribute(
              'data-transition-parts',
              entry.kind,
            );
            await expect(root.locator('[data-ornaments-in]')).toHaveCount(1);
            const pictures = await root.locator('[data-slide-in], [data-slide-out]').evaluateAll((nodes) =>
              nodes.map((node) => ({
                transform: (node as HTMLElement).style.transform,
                clip: (node as HTMLElement).style.clipPath,
              })),
            );
            expect(pictures).toEqual([
              { transform: '', clip: '' },
              { transform: '', clip: '' },
            ]);
          }
          if (entry.kind === 'doors') {
            await expect(root.locator('[data-transition-door]')).toHaveCount(2);
            await expect(
              root.locator('[data-transition-door] img, [data-transition-door] video'),
            ).toHaveCount(0);
          }
          if (entry.kind === 'light-sweep')
            await expect(root.locator('[data-transition-sweep]')).toHaveCount(1);
          if (entry.kind === 'refrain-hold') {
            const held = root.locator('[data-words-in] [data-reveal-word]').filter({ hasText: 'Shared' });
            await expect(held).toHaveCount(1);
            expect(await held.evaluate((node) => (node as HTMLElement).style.opacity)).toBe('1');
          }
          await holdClock(app, layer.shownAt + entry.durationMs);
          await expect(root.locator('[data-transition-parts]')).toHaveCount(0);
          await expect(root.locator('[data-slide-out]')).toHaveCount(0);
        }

        // The operator's comfort choice cannot replace the screen group's design choice.
        for (const motion of ['off', 'calm', 'lively'] as const) {
          const changed = await win.evaluate(
            (motion) => (globalThis as PageGlobals).drashti.appearance.setMotion(motion),
            motion,
          );
          expect(changed.ok).toBe(true);
          const layer = await sample(app, win, audience, id, 'push-in', 780);
          await expect(audience.locator('[data-layer="slide"]')).toHaveAttribute(
            'data-transition',
            'push-in',
          );
          expect(
            Object.values((await engineState(win)).look.groups).every((group) => group.movement === 'bold'),
          ).toBe(true);
          await holdClock(app, layer.shownAt + 780);
        }
        await setMovement(app, 'calm');
        await expect(audience.getByTestId('output-root')).toHaveAttribute('data-movement', 'calm');
        // Under Calm a chosen transition plays as itself, at the length asked (alpha.31; the 500 ms Fade until then).
        await sample(app, win, audience, id, 'push-in', 780);
        await expect(audience.locator('[data-layer="slide"]')).toHaveAttribute('data-transition', 'push-in');
        await setMovement(app, 'bold');
        await expect(audience.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
        await sample(app, win, audience, id, 'word-rise', 900);
        await expect(audience.locator('[data-layer="slide"]')).toHaveAttribute(
          'data-transition',
          'line-cascade',
        );
        await expect(audience.locator('[data-words-in] [data-reveal-word]')).toHaveCount(0);
        await audience.emulateMedia({ reducedMotion: 'reduce' });
        // Under Reduce motion too, the existing 500 ms Fade (owner ruling 15 Dec 2026: "same as Calm").
        await sample(app, win, audience, id, 'doors', 880, 0.4, 500);
        await expect(audience.locator('[data-layer="slide"]')).toHaveAttribute('data-transition', 'dissolve');
        await expect(audience.locator('[data-transition-parts]')).toHaveCount(0);
        await audience.emulateMedia({ reducedMotion: 'no-preference' });

        // While the clock keeps a transition unfinished, Next still takes the newest slide at once.
        await sample(app, win, audience, id, 'doors', 880, 0.2);
        await holdClock(app, 0);
        expect(
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'next' })))
            .ok,
        ).toBe(true);
        const latest = (await engineState(win)).layers.slide;
        if (!latest) throw new Error('The newest placeholder slide is absent.');
        expect(latest.slideIndex).toBe(2);
        await holdClock(app, latest.shownAt + 176);
        await expect(audience.locator('[data-slide-in]')).toContainText('Placeholder third verse');
        await expect(audience.locator('[data-slide-out]')).toContainText('Placeholder second verse');
        await holdClock(app, 0);
        expect(
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'back' })))
            .ok,
        ).toBe(true);
        const back = (await engineState(win)).layers.slide;
        if (!back) throw new Error('The previous placeholder slide is absent.');
        expect(back.slideIndex).toBe(1);
        await holdClock(app, back.shownAt + 176);
        await expect(audience.locator('[data-slide-in]')).toContainText('Placeholder second verse');

        // A partly revealed incoming slide is fully settled before the following slide fades it out.
        await sample(app, win, audience, id, 'line-cascade', 620, 0.2);
        const incomingLines = audience.locator('[data-words-in] [data-reveal-line]');
        expect(
          await incomingLines.evaluateAll((nodes) =>
            nodes.some((node) => Number((node as HTMLElement).style.opacity) < 1),
          ),
        ).toBe(true);
        await holdClock(app, 0);
        expect(
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'next' })))
            .ok,
        ).toBe(true);
        const cascadeNext = (await engineState(win)).layers.slide;
        if (!cascadeNext) throw new Error('The newest placeholder cascade slide is absent.');
        expect(cascadeNext.slideIndex).toBe(2);
        await holdClock(app, cascadeNext.shownAt + 124);
        await expect(audience.locator('[data-words-out]')).toContainText('Placeholder second verse');
        await expect
          .poll(() =>
            audience.locator('[data-words-out] [data-reveal-line]').evaluateAll(
              (nodes) =>
                nodes.length > 0 &&
                nodes.every((node) => {
                  const { style } = node as HTMLElement;
                  return style.opacity === '1' && style.transform === '' && style.clipPath === '';
                }),
            ),
          )
          .toBe(true);

        // Existing stage hall-picture layout uses the same group policy and pure frame as the audience.
        const chosen = await win.evaluate(
          async (box) => {
            const d = (globalThis as PageGlobals).drashti;
            const saved = await d.stageLayouts.save(null, {
              name: 'Placeholder hall picture',
              background: '#000000',
              boxes: [box],
            });
            if (!saved.ok) return saved;
            return d.stageLayouts.choose(saved.id);
          },
          {
            ...newStageBox('audience', 'placeholder-hall'),
            frame: { x: 0, y: 0, width: 1920, height: 1080 },
          },
        );
        expect(chosen.ok).toBe(true);
        await sample(app, win, audience, id, 'focus-pull', 700);
        await expect(stage.locator('[data-stage-box="audience"] [data-layer="slide"]')).toHaveAttribute(
          'data-transition',
          'focus-pull',
        );
        const wordsTransform = (page: Page) =>
          page.locator('[data-words-in]').evaluate((node) => (node as HTMLElement).style.transform);
        expect(await wordsTransform(stage)).toBe(await wordsTransform(audience));
      } finally {
        await app.close();
      }
    });
  }
}
