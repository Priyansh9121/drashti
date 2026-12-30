import { DEFAULT_LIGHT, DEFAULT_DARK } from '../helpers/seeing/approved-appearance-axis';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import type { InterfaceMotion } from '../../../src/shared/appearance/colours/appearances';
import type { TransitionKind } from '../../../src/shared/slides/model';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  outputReady,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from '../helpers/helpers';
import {
  engineState,
  goLive,
  holdClock,
  makeSlides,
  setMovement,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

const OWNED = [
  ['pull-out', 760],
  ['crane-up', 960],
  ['parallax-truck', 820],
  ['whip-pan', 620],
  ['orbit', 880],
  ['dolly-zoom', 1050],
  ['speed-line-wipe', 630],
  ['crash-zoom', 420],
  ['impact-cut', 300],
] as const;

const layer = (page: Page) => page.locator('[data-layer="slide"]').first();

async function programPage(app: ElectronApplication, win: Page): Promise<Page> {
  await win.getByTestId('open-stream').click();
  await win.getByTestId('stream-layout-slides').click();
  const program = await windowShowing(app, (page) => page.url().includes('stream.html'), 'program');
  await expect(program.getByTestId('program-root')).toBeVisible();
  await expect(program.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
  await expect(program.getByTestId('program-picture')).toHaveAttribute('data-kind', 'scene');
  await expect(program.getByTestId('program-root')).toHaveAttribute(
    'data-warm-up',
    /^(done|skipped|not-needed)$/u,
    { timeout: 60_000 },
  );
  return program;
}

/** Text, rectangles and flat background colours only: no pictures are made or captured. */
const presentation = (win: Page) =>
  makeSlides(
    win,
    'Placeholder transition words and ornaments',
    ['first', 'second', 'third'].map((name, index) => ({
      words: `Placeholder ${name} slide`,
      wordsColor: '#ffffff',
      background: index === 1 ? '#182b43' : '#2e1825',
      shapes: [{ x: 80, y: 120, width: 700, height: 8, fill: '#ffffff' }],
    })),
    { kind: 'cut', durationMs: 0 },
  );

async function begin(
  app: ElectronApplication,
  win: Page,
  id: string,
  kind: TransitionKind,
  durationMs: number,
  screens: Page[],
): Promise<number> {
  await holdClock(app, null);
  await setTransition(win, id, { kind: 'cut', durationMs: 0 });
  expect((await goLive(win, id, 0)).ok).toBe(true);
  const first = (await engineState(win)).layers.slide?.slide.id;
  expect(first).toBeDefined();
  if (first === undefined) throw new Error('No initial placeholder slide');
  for (const page of screens) {
    await expect(layer(page)).toBeVisible();
    await expect(page.locator('[data-fading="true"]')).toHaveCount(0);
    await expect(layer(page).locator('[data-slide]').first()).toHaveAttribute('data-slide', first);
  }
  await setTransition(win, id, { kind, durationMs });
  // Hold before dispatch so even the 300ms Impact cut can be inspected without a race against wall time.
  expect(await holdClock(app, 0)).toBeGreaterThanOrEqual(screens.length);
  expect((await goLive(win, id, 1)).ok).toBe(true);
  const at = (await engineState(win)).layers.slide?.shownAt;
  expect(at).toBeDefined();
  if (at === undefined) throw new Error('No shownAt for the placeholder slide');
  return at;
}

const sample = (root: Locator) =>
  root.evaluate((node) => {
    const part = (selector: string) => {
      const element = node.querySelector<HTMLElement>(selector);
      return element
        ? {
            opacity: Number(element.style.opacity),
            transform: element.style.transform,
            clip: element.style.clipPath,
            mask: element.style.maskImage,
            filter: element.style.filter,
          }
        : null;
    };
    return {
      pictures: { in: part('[data-slide-in]'), out: part('[data-slide-out]') },
      words: { in: part('[data-words-in]'), out: part('[data-words-out]') },
      ornaments: { in: part('[data-ornaments-in]'), out: part('[data-ornaments-out]') },
      lines: [...node.querySelectorAll<HTMLElement>('[data-transition-line]')].map((element) => ({
        id: element.dataset['transitionLine'],
        opacity: Number(element.style.opacity),
        transform: element.style.transform,
      })),
      flash: part('[data-transition-flash]'),
    };
  });

async function expectParts(page: Page, kind: string): Promise<void> {
  await expect(layer(page)).toHaveAttribute('data-transition', kind);
  await expect(layer(page).locator(`[data-transition-parts="${kind}"]`)).toHaveCount(1);
  await expect
    .poll(async () => {
      const frame = await sample(layer(page));
      const incoming = frame.pictures.in?.opacity ?? 0;
      return incoming > 0 && incoming < 1 && Boolean(frame.words.in?.transform);
    })
    .toBe(true);
}

const operatorMotion = (win: Page, motion: InterfaceMotion) =>
  win.evaluate((motion) => (globalThis as PageGlobals).drashti.appearance.setMotion(motion), motion);

for (const appearance of [DEFAULT_LIGHT.id, DEFAULT_DARK.id]) {
  test(`T10–T18 seek the same engine frame on audience and program in ${appearance}`, async ({
    browserName: _browserName,
  }, info) => {
    test.setTimeout(240_000);
    const userData = info.outputPath('transition-user-data');
    mkdirSync(userData, { recursive: true });
    const { app } = await launchApp(
      { DRASHTI_TEST_APPEARANCE: appearance, DRASHTI_TEST_CLOCK_HOLD: '1' },
      userData,
    );
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', appearance);
      await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
      expect((await operatorMotion(win, 'off')).ok).toBe(true);
      const id = await presentation(win);
      await setUpScreen(win);
      const audience = await outputPage(app);
      await outputReady(audience);
      await expect(audience.getByTestId('output-root')).toHaveAttribute(
        'data-warm-up',
        /^(done|skipped|none)$/u,
        // Beside the show since alpha.33: 28 to 42 s of it on this Mac.
        { timeout: 90_000 },
      );
      const program = await programPage(app, win);
      const screens = [audience, program];
      await setMovement(app, 'bold');
      for (const page of screens) {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await expect(page.locator('[data-movement="bold"]').first()).toBeVisible();
        await expect(page.locator('[data-fading="true"]')).toHaveCount(0);
      }

      for (const [kind, durationMs] of OWNED) {
        const at = await begin(app, win, id, kind, durationMs, screens);
        await holdClock(app, at + durationMs * 0.35);
        for (const page of screens) {
          await expectParts(page, kind);
          await expect(layer(page)).toHaveAttribute('data-transition-requested', kind);
          await expect(layer(page)).toHaveAttribute('data-fade-start', String(at));
        }
        const frames = await Promise.all(screens.map((page) => sample(layer(page))));
        for (const frame of frames) {
          expect(frame.pictures.in).toMatchObject({ transform: '', clip: '', mask: '', filter: '' });
          expect(frame.pictures.out).toMatchObject({ transform: '', clip: '', mask: '', filter: '' });
          expect((frame.pictures.in?.opacity ?? 0) + (frame.pictures.out?.opacity ?? 0)).toBeCloseTo(1, 8);
          expect(frame.ornaments.in).not.toBeNull();
          expect(frame.ornaments.out).not.toBeNull();
          const count = kind === 'whip-pan' ? 9 : kind === 'speed-line-wipe' ? 12 : 0;
          expect(frame.lines).toHaveLength(count);
          expect(new Set(frame.lines.map((line) => line.id)).size).toBe(count);
        }
        expect(frames[0]?.pictures.in?.opacity).toBeCloseTo(frames[1]?.pictures.in?.opacity ?? -1, 8);

        await holdClock(app, at + durationMs * 0.6);
        for (const [index, page] of screens.entries())
          await expect
            .poll(async () => (await sample(layer(page))).words.in?.transform)
            .not.toBe(frames[index]?.words.in?.transform);
        await holdClock(app, at + durationMs * 0.35);
        for (const [index, page] of screens.entries())
          await expect.poll(() => sample(layer(page))).toEqual(frames[index]);

        if (kind === 'speed-line-wipe') {
          for (const page of screens) {
            await expect(layer(page).locator('[data-words-in]')).toHaveCSS('mix-blend-mode', 'normal');
            expect(frames[0]?.words.in?.clip).toMatch(/^inset\(/u);
          }
        }
        if (kind === 'crash-zoom' || kind === 'impact-cut') {
          await holdClock(app, at + (kind === 'crash-zoom' ? 190 : 1));
          for (const page of screens) {
            await expect(layer(page).locator('[data-transition-flash]')).toHaveCount(1);
            await expect.poll(async () => (await sample(layer(page))).flash?.opacity).toBeCloseTo(0.16, 8);
          }
        }
        await holdClock(app, at + durationMs);
        for (const page of screens) {
          await expect(page.locator('[data-fading="true"]')).toHaveCount(0);
          await expect(page.locator('[data-transition-parts]')).toHaveCount(0);
          await expect(layer(page)).toHaveText('Placeholder second slide');
        }
      }
    } finally {
      await app.close();
    }
  });

  test(`group motion, local preference, kirtan and immediate show controls stay separate in ${appearance}`, async ({
    browserName: _browserName,
  }, info) => {
    test.setTimeout(240_000);
    const userData = info.outputPath('policy-user-data');
    mkdirSync(userData, { recursive: true });
    const { app } = await launchApp(
      {
        DRASHTI_TEST_APPEARANCE: appearance,
        DRASHTI_TEST_CLOCK_HOLD: '1',
        // As with a graphics chip, which GitHub's Windows has not: without one a change on a Calm screen is the Fade.
        DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
        DRASHTI_WINDOWED_OUTPUTS: '1',
        DRASHTI_EXTRA_DISPLAYS: '1',
      },
      userData,
    );
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect(win.locator('html')).toHaveAttribute('data-appearance', appearance);
      await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
      const id = await presentation(win);
      await setUpScreen(win, 'Placeholder audience', 0);
      const audience = await outputPage(app);
      await outputReady(audience);
      await expect(audience.getByTestId('output-root')).toHaveAttribute(
        'data-warm-up',
        /^(done|skipped|none)$/u,
        // Beside the show since alpha.33: 28 to 42 s of it on this Mac.
        { timeout: 90_000 },
      );
      await setUpScreen(win, 'Placeholder stage', 1);
      await win.evaluate(async () => {
        const d = (globalThis as PageGlobals).drashti;
        const group = (await d.screens.get()).groups.find((group) => group.name === 'Placeholder stage');
        if (!group) throw new Error('No placeholder stage group');
        const result = await d.screens.setGroupRole(group.id, 'stage');
        if (!result.ok) throw new Error('Could not set placeholder stage role');
      });
      await expect.poll(() => outputPages(app).length).toBe(2);
      const stage = outputPages(app).find((page) => page !== audience);
      expect(stage).toBeDefined();
      if (!stage) throw new Error('No placeholder stage window');
      await expect(stage.getByTestId('output-root')).toHaveAttribute('data-role', 'stage');
      const program = await programPage(app, win);
      const screens = [audience, program];
      await setMovement(app, 'bold');
      for (const page of screens) await page.emulateMedia({ reducedMotion: 'no-preference' });

      const at = await begin(app, win, id, 'whip-pan', 620, screens);
      await holdClock(app, at + 250);
      for (const page of screens) await expectParts(page, 'whip-pan');
      await expect(stage.getByTestId('stage-current')).toHaveText('Placeholder second slide');
      await expect(stage.locator('[data-fading]')).toHaveCount(0);
      const frames = await Promise.all(screens.map((page) => sample(layer(page))));
      for (const motion of ['off', 'calm', 'lively'] as const) {
        expect((await operatorMotion(win, motion)).ok).toBe(true);
        await expect(win.locator('html')).toHaveAttribute('data-interface-motion', motion);
        for (const [index, page] of screens.entries()) {
          await expect(layer(page)).toHaveAttribute('data-transition', 'whip-pan');
          await expect(page.locator('[data-movement="bold"]').first()).toBeVisible();
          await expect.poll(() => sample(layer(page))).toEqual(frames[index]);
        }
      }

      await setMovement(app, 'calm');
      const calmAt = await begin(app, win, id, 'crane-up', 960, screens);
      await holdClock(app, calmAt + 350);
      // Chosen, it plays on Calm too (alpha.31), and since 25 Dec so do the two whose white light was a flash.
      for (const page of screens) await expectParts(page, 'crane-up');
      for (const kind of ['crash-zoom', 'impact-cut'] as const) {
        const softAt = await begin(app, win, id, kind, 420, screens);
        await holdClock(app, softAt + 420 * 0.35);
        for (const page of screens) {
          await expectParts(page, kind);
          await expect(layer(page)).toHaveAttribute('data-transition-requested', kind);
          expect((await sample(layer(page))).flash?.opacity ?? 1).toBeLessThanOrEqual(0.16);
        }
      }

      await setMovement(app, 'bold');
      await audience.emulateMedia({ reducedMotion: 'reduce' });
      const reducedAt = await begin(app, win, id, 'whip-pan', 620, screens);
      await holdClock(app, reducedAt + 250);
      await expect(layer(audience)).toHaveAttribute('data-transition', 'dissolve');
      await expect(audience.locator('[data-transition-parts]')).toHaveCount(0);
      await expectParts(program, 'whip-pan');
      expect((await engineState(win)).layers.slide?.transition?.kind).toBe('whip-pan');
      await audience.emulateMedia({ reducedMotion: 'no-preference' });

      const kirtanId = await win.evaluate(async () => {
        const rows = await (globalThis as PageGlobals).drashti.library.listPresentations();
        return rows.find((row) => row.name.startsWith('Sample kirtan'))?.id ?? '';
      });
      expect(kirtanId).not.toBe('');
      const kirtanAt = await begin(app, win, kirtanId, 'crash-zoom', 420, screens);
      expect((await engineState(win)).layers.slide?.slide.kirtan).toBe(true);
      await holdClock(app, kirtanAt + 200);
      for (const page of screens) {
        await expect(layer(page)).toHaveAttribute('data-transition', 'line-cascade');
        // The common renderer retains an inert host for every catalogue kind; a kirtan never lights it.
        const flash = layer(page).locator('[data-transition-flash]');
        await expect(flash).toHaveCount(1);
        await expect(flash).toHaveCSS('opacity', '0');
        await expect(layer(page).locator('[data-transition-flash]:not([style*="opacity: 0;"])')).toHaveCount(
          0,
        );
      }

      const longAt = await begin(app, win, id, 'impact-cut', 2400, screens);
      await holdClock(app, longAt + 1);
      for (const page of screens)
        await expect.poll(async () => (await sample(layer(page))).flash?.opacity).toBeCloseTo(0.16, 8);
      await holdClock(app, longAt + 161);
      for (const page of screens) {
        await expect.poll(async () => (await sample(layer(page))).flash?.opacity).toBe(0);
        await expect(layer(page)).toHaveAttribute('data-fading', 'true');
      }

      await begin(app, win, id, 'orbit', 880, screens);
      const latest = await win.evaluate(async (id) => {
        const d = (globalThis as PageGlobals).drashti;
        const results = await Promise.all([
          d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 2 }),
          d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 0 }),
          d.engine.dispatch({ type: 'goLive', presentationId: id, slideIndex: 1 }),
        ]);
        return { ok: results.every((result) => result.ok), state: (await d.engine.snapshot()).state };
      }, id);
      expect(latest.ok).toBe(true);
      expect(latest.state.layers.slide?.slideIndex).toBe(1);
      for (const page of screens) {
        await expect(layer(page).locator('[data-words-in]')).toContainText('Placeholder second slide');
        await expect(layer(page).locator('[data-slide-out]')).toHaveCount(1);
      }
      await expect(stage.getByTestId('stage-current')).toHaveText('Placeholder second slide');
      await expect(stage.locator('[data-fading]')).toHaveCount(0);
      expect(
        await win.evaluate(() =>
          (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearLayer', layer: 'slide' }),
        ),
      ).toMatchObject({ ok: true });
      for (const page of screens) await expect(page.locator('[data-layer="slide"]')).toHaveCount(0);
    } finally {
      await app.close();
    }
  });
}
