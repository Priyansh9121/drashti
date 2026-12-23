import { DEFAULT_LIGHT, DEFAULT_DARK } from './approved-appearance-axis';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { TRANSITION_REWORKS, type TransitionReworkKind } from '../../src/shared/transition-reworks-29';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from './helpers';
import { engineState, goLive, holdClock, makeSlides, setMovement, setTransition } from './placeholder-slides';
import { skipOnCiEpyc7763 } from './software-gl-crash-runner';
import { sizeOperatorWindow } from './window-size';

// Allocated source candidate only. No image/trace/video capture, retries, timing/performance or full Basics claim.
test.use({ screenshot: 'off', trace: 'off', video: 'off' });
const root = (page: Page) => page.locator('[data-layer="slide"]').first();
const words = [
  'Name · Role\nનામ · ભૂમિકા',
  'Line · Name\nભૂમિકા · નામ',
  'Name · Line\nનામ · પંક્તિ',
] as const;
const sample = (page: Page) =>
  root(page).evaluate((element) => {
    const part = (selector: string) => {
      const node = element.querySelector<HTMLElement>(selector);
      return node
        ? {
            opacity: Number(node.style.opacity),
            transform: node.style.transform,
            clip: node.style.clipPath,
            mask: node.style.mask,
            filter: node.style.filter,
          }
        : null;
    };
    const effect = element.querySelector('[data-transition-rework]');
    const canvas = effect?.querySelector('canvas');
    return {
      pictures: { in: part('[data-slide-in]'), out: part('[data-slide-out]') },
      incoming: part('[data-words-in]'),
      wordUnits: [
        ...element.querySelectorAll<HTMLElement>(
          '[data-words-in] [data-rework-word], [data-words-in] [data-rework-line]',
        ),
      ].map((unit) => ({
        opacity:
          Number(unit.style.opacity) *
          Number(element.querySelector<HTMLElement>('[data-words-in]')?.style.opacity ?? 1),
        transform: unit.style.transform,
        clip: unit.style.clipPath,
      })),
      outgoing: part('[data-words-out]'),
      effect: effect?.getAttribute('data-transition-rework') ?? null,
      commands: [...(effect?.querySelectorAll('[data-rework-command]') ?? [])].map((node) =>
        [...node.attributes].map((attribute) => [attribute.name, attribute.value]),
      ),
      holes: effect?.querySelectorAll('[data-rework-reading-hole]').length ?? 0,
      canvas: canvas
        ? {
            display: canvas.style.display,
            mask: canvas.style.mask,
            width: canvas.width,
            height: canvas.height,
          }
        : null,
    };
  });
async function begin(
  app: ElectronApplication,
  win: Page,
  id: string,
  kind: TransitionReworkKind,
  ms: number,
  pages: Page[],
) {
  await holdClock(app, null);
  await setTransition(win, id, { kind: 'cut', durationMs: 0 });
  expect((await goLive(win, id, 0)).ok).toBe(true);
  for (const page of pages) {
    await expect(root(page)).toHaveText(words[0]);
    await expect(page.locator('[data-fading="true"]')).toHaveCount(0);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
  }
  await setTransition(win, id, { kind, durationMs: ms });
  expect(await holdClock(app, 0)).toBeGreaterThanOrEqual(pages.length);
  expect((await goLive(win, id, 1)).ok).toBe(true);
  const at = (await engineState(win)).layers.slide?.shownAt;
  expect(at).toBeDefined();
  if (at === undefined) throw new Error('No source transition clock');
  return at;
}
async function programPage(app: ElectronApplication, win: Page) {
  await win.getByTestId('open-stream').click();
  await win.getByTestId('stream-layout-slides').click();
  const page = await windowShowing(app, (page) => page.url().includes('stream.html'), 'program');
  await expect(page.getByTestId('program-root')).toHaveAttribute('data-layout', 'slides');
  await expect(page.getByTestId('program-root')).toHaveAttribute(
    'data-warm-up',
    /^(done|skipped|not-needed)$/u,
  );
  return page;
}

for (const appearance of [DEFAULT_LIGHT.id, DEFAULT_DARK.id])
  for (const size of [
    { width: 1024, height: 645 },
    { width: 1280, height: 720 },
  ]) {
    test(`all18 native r2 structures seek on audience/program, ${appearance} ${size.width}`, async ({
      browserName: _browserName,
    }, info) => {
      skipOnCiEpyc7763(`ui29-transition-reworks, ${appearance} ${size.width}`);
      const data = info.outputPath('retained-user-data');
      mkdirSync(data, { recursive: true });
      const { app } = await launchApp(
        {
          DRASHTI_TEST_APPEARANCE: appearance,
          DRASHTI_TEST_CLOCK_HOLD: '1',
          DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
        },
        data,
      );
      try {
        const win = await operatorPage(app);
        await operatorReady(win);
        await sizeOperatorWindow(app, win, size);
        expect(
          await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off')),
        ).toMatchObject({ ok: true });
        const id = await makeSlides(
          win,
          'Placeholder native r2 transitions',
          words.map((text, index) => ({
            words: text,
            wordsColor: '#ffffff',
            background: index === 1 ? '#182b43' : '#2e1825',
          })),
          { kind: 'cut', durationMs: 0 },
        );
        await setUpScreen(win);
        const audience = await outputPage(app);
        await outputReady(audience);
        const program = await programPage(app, win);
        const pages = [audience, program];
        await setMovement(app, 'bold');
        for (const page of pages) await page.emulateMedia({ reducedMotion: 'no-preference' });
        for (const item of TRANSITION_REWORKS) {
          const at = await begin(app, win, id, item.kind, item.durationMs, pages);
          await holdClock(app, at + item.durationMs * 0.3);
          const first: Awaited<ReturnType<typeof sample>>[] = [];
          for (const page of pages) {
            await expect(root(page)).toHaveAttribute('data-transition', item.kind);
            await expect(root(page).locator('[data-transition-rework]')).toHaveAttribute(
              'data-transition-rework',
              item.kind,
            );
            await expect.poll(async () => (await sample(page)).wordUnits.length).toBeGreaterThan(0);
            const value = await sample(page);
            first.push(value);
            expect(
              value.wordUnits.every(
                (unit) => unit.opacity >= 0 && unit.opacity <= 1 && unit.transform === '' && unit.clip === '',
              ),
            ).toBe(true);
            expect(value.pictures.in).toMatchObject({ transform: '', clip: '', mask: '', filter: '' });
            expect(value.pictures.out).toMatchObject({ transform: '', clip: '', mask: '', filter: '' });
            expect((value.pictures.in?.opacity ?? 0) + (value.pictures.out?.opacity ?? 0)).toBeCloseTo(1, 8);
            expect(value.holes).toBeGreaterThan(0);
            await expect(
              root(page).locator(
                '[data-transition-rework] text, [data-transition-rework] image, [data-transition-rework] foreignObject',
              ),
            ).toHaveCount(0);
            if ('scene' in item) {
              expect(value.canvas?.display).toBe('');
              expect(value.canvas?.mask).toContain('-canvas');
              expect(value.commands).toHaveLength(0);
            } else {
              expect(value.canvas?.display).toBe('none');
              expect(value.commands.length).toBeGreaterThan(0);
            }
          }
          // The operator's ordinary LIVE scene has no effect layers or WebGL, even with output Bold.
          await expect(win.locator('[data-transition-rework]')).toHaveCount(0);
          await holdClock(app, at + item.durationMs * 0.85);
          for (const page of pages) {
            await expect
              .poll(async () => (await sample(page)).incoming)
              .toMatchObject({ opacity: 1, transform: '', clip: '', mask: '', filter: '' });
            expect((await sample(page)).wordUnits.every((unit) => unit.opacity === 1)).toBe(true);
          }
          await holdClock(app, at + item.durationMs * 0.3);
          for (const [index, page] of pages.entries())
            await expect.poll(() => sample(page)).toEqual(first[index]);
          await holdClock(app, at + item.durationMs);
          for (const page of pages) {
            await expect(page.locator('[data-transition-rework]')).toHaveCount(0);
            await expect(root(page)).toHaveText(words[1]);
          }
        }
        // A real context loss selects Fade for Max; CPU Pro remains available afterwards.
        const at = await begin(app, win, id, 'barn-doors-v', 1200, pages);
        await holdClock(app, at + 360);
        await expect(audience.locator('[data-transition-rework] canvas')).toBeVisible();
        expect(
          await audience.locator('[data-transition-rework] canvas').evaluate((canvas) => {
            const gl = (canvas as HTMLCanvasElement).getContext('webgl2');
            const loss = gl?.getExtension('WEBGL_lose_context');
            loss?.loseContext();
            return Boolean(loss);
          }),
        ).toBe(true);
        await expect(root(audience)).toHaveAttribute('data-transition', 'dissolve');
        await expect(audience.locator('[data-transition-rework]')).toHaveCount(0);
        const proAt = await begin(app, win, id, 'soft-cut', 900, pages);
        await holdClock(app, proAt + 270);
        for (const page of pages)
          await expect(root(page).locator('[data-transition-rework]')).toHaveAttribute(
            'data-transition-rework',
            'soft-cut',
          );
        // Calm (where a chosen change plays, alpha.31) and output-local Reduced are independent of the operator comfort
        // preference.
        await setMovement(app, 'calm');
        const calmAt = await begin(app, win, id, 'dip-white', 1000, pages);
        await holdClock(app, calmAt + 250);
        for (const page of pages) {
          await expect(root(page)).toHaveAttribute('data-transition', 'dip-white');
          await expect(root(page).locator('[data-transition-rework]')).toHaveAttribute(
            'data-transition-rework',
            'dip-white',
          );
        }
        await setMovement(app, 'bold');
        await audience.emulateMedia({ reducedMotion: 'reduce' });
        const reducedAt = await begin(app, win, id, 'dip-white', 1000, pages);
        await holdClock(app, reducedAt + 250);
        await expect(root(audience)).toHaveAttribute('data-transition', 'dissolve');
        await expect(root(program)).toHaveAttribute('data-transition', 'dip-white');
        expect((await engineState(win)).layers.slide?.transition?.kind).toBe('dip-white');
        expect(
          await win.evaluate(() =>
            (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearLayer', layer: 'slide' }),
          ),
        ).toMatchObject({ ok: true });
        for (const page of pages) await expect(page.locator('[data-layer="slide"]')).toHaveCount(0);
      } finally {
        await app.close();
      }
    });
  }

test('both real3D reworks automatically use Fade on a no-GPU computer and keep the same saved words', async ({
  browserName: _browserName,
}, info) => {
  const data = info.outputPath('retained-no-gpu-user-data');
  mkdirSync(data, { recursive: true });
  const { app } = await launchApp(
    {
      DRASHTI_TEST_APPEARANCE: DEFAULT_LIGHT.id,
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'disabled_software',
    },
    data,
  );
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const id = await makeSlides(
      win,
      'Placeholder no-GPU r2',
      words.map((text) => ({ words: text, wordsColor: '#ffffff', background: '#182b43' })),
      { kind: 'cut', durationMs: 0 },
    );
    await setUpScreen(win);
    const audience = await outputPage(app);
    await outputReady(audience);
    await setMovement(app, 'bold');
    await audience.emulateMedia({ reducedMotion: 'no-preference' });
    for (const kind of ['barn-doors-v', 'zoom-through'] as const) {
      const at = await begin(app, win, id, kind, 1200, [audience]);
      await holdClock(app, at + 250);
      await expect(root(audience)).toHaveAttribute('data-transition', 'dissolve');
      await expect(root(audience)).toHaveAttribute('data-transition-requested', kind);
      await expect(audience.locator('[data-transition-rework]')).toHaveCount(0);
      await holdClock(app, at + 500);
      await expect(root(audience)).toHaveText(words[1]);
      await expect(audience.locator('[data-fading="true"]')).toHaveCount(0);
    }
  } finally {
    await app.close();
  }
});
