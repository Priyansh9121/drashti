import type { ElectronApplication, Page } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  closeLibrary,
  importAndGetIds,
  launchApp,
  liveWarmUpOver,
  openLibrary,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { withoutFirstKinds } from '../helpers/first-kinds-held';
import {
  prepareStructuralFrameMarker,
  structuralFrameMatches,
  waitForStructuralPaint,
} from './motionpanels-rendering';
import { mouseDrag } from '../helpers/mouse-drag';
import { makeTestImage } from '../helpers/shows/test-media';
import { PLAIN_COLOURS } from '../helpers/seeing/pixels';
import { CI_WINDOW, sizeOperatorWindow } from '../helpers/seeing/window-size';

type NativeFocus = HTMLInputElement['focus'];

/**
 * Observe the engine in this renderer, then establish an applied-state barrier with two reversible placeholder
 * show changes. Their revisions supersede a late initial snapshot. The quiet interval restarts on every received
 * engine update; a status bar alone says nothing about that initial snapshot or the last show change.
 */
async function structuralMotionReady(win: Page): Promise<void> {
  await expect(win.locator('html')).toHaveAttribute('data-opened', '');
  const probe = await win.evaluateHandle(() => {
    let last = performance.now();
    let rev = -1;
    const off = (globalThis as PageGlobals).drashti.engine.onMessage((message) => {
      last = performance.now();
      rev = message.rev;
    });
    return { sinceChange: () => performance.now() - last, revision: () => rev, off };
  });
  try {
    const before = await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.snapshot());
    for (const on of [!before.state.blackout, before.state.blackout]) {
      const changed = await win.evaluate(
        (on) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBlackout', on }),
        on,
      );
      if (!changed.ok) throw new Error(changed.message);
      await win.waitForFunction(({ probe, rev }) => probe.revision() >= rev, { probe, rev: changed.rev });
      const badge = win.getByTestId('live-status').getByText('Black-out', { exact: true });
      if (on) await expect(badge).toBeVisible();
      else await expect(badge).toHaveCount(0);
    }
    await win.waitForFunction(
      (sample) => document.documentElement.dataset['opened'] !== undefined && sample.sinceChange() > 800,
      probe,
    );
  } finally {
    await probe.evaluate((sample) => sample.off());
    await probe.dispose();
  }
}

interface PipelineEvent {
  name?: string;
  ph?: string;
  ts?: number;
  args?: { desc?: string };
}
const startTrace = (app: ElectronApplication) =>
  app.evaluate(async ({ contentTracing }) => {
    await contentTracing.startRecording({
      included_categories: ['disabled-by-default-skia.shaders', 'blink.user_timing'],
      excluded_categories: ['*'],
      recording_mode: 'record-until-full',
      trace_buffer_size_in_kb: 200 * 1024,
    });
  });
const stopTrace = (app: ElectronApplication, file: string) =>
  app.evaluate(async ({ contentTracing }, path) => {
    await contentTracing.stopRecording(path);
  }, file);
function pipelines(file: string): string[] {
  const trace = JSON.parse(readFileSync(file, 'utf8')) as { traceEvents: PipelineEvent[] };
  return trace.traceEvents
    .filter((event) => event.ph === 'X' && event.name === 'createGraphicsPipeline')
    .map((event) => event.args?.desc ?? 'unnamed pipeline');
}

/** Which operation each new kind came in, and whether the start had made it before (then the chip had let go of it). */
function madeIn(first: string, warm: string): string[] {
  const warmed = pipelines(warm);
  const { traceEvents } = JSON.parse(readFileSync(first, 'utf8')) as { traceEvents: PipelineEvent[] };
  const steps = traceEvents
    .filter((event) => event.name?.startsWith('motionpanels:'))
    .sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
  return traceEvents
    .filter((event) => event.ph === 'X' && event.name === 'createGraphicsPipeline')
    .map((event) => {
      const step =
        steps.filter((mark) => (mark.ts ?? 0) <= (event.ts ?? 0)).at(-1)?.name ?? 'before the first';
      const desc = event.args?.desc ?? 'unnamed pipeline';
      return `${step}: ${warmed.includes(desc) ? 'made at the start, let go since' : 'never made'} (${String(warmed.length)} at the start): ${desc}`;
    });
}

function expectClearedEvenOddPipelines(file: string): void {
  const warmed = new Set(pipelines(file));
  const missing = ['MiddleOutFan', 'TessellateCurves']
    .map((kind) => `RP((BGRA8+D24_S8 x4->1).rgba) + ${kind}RenderStep[EvenOdd] + (empty)`)
    .filter((description) => !warmed.has(description));
  expect(missing, 'startup warmed both large even-odd stencils in a cleared native pass').toEqual([]);
}

const structuralPaint = async (app: ElectronApplication, win: Page) => {
  let marker: ReturnType<typeof prepareStructuralFrameMarker> | undefined;
  await waitForStructuralPaint(win, async () => {
    marker ??= await win.evaluate(prepareStructuralFrameMarker);
    const pixels = await app.evaluate(async ({ BrowserWindow }, sample) => {
      const operator = BrowserWindow.getAllWindows().find((window) =>
        window.webContents.getURL().includes('index.html'),
      );
      if (!operator) throw new Error('No operator window to capture');
      const frame = await operator.webContents.capturePage(undefined, { stayHidden: true });
      if (frame.isEmpty()) throw new Error('The native compositor returned no frame');
      const size = frame.getSize();
      const bitmap = frame.toBitmap();
      return sample.points.map(([x, y]) => {
        const px = Math.min(size.width - 1, Math.floor((x / sample.width) * size.width));
        const py = Math.min(size.height - 1, Math.floor((y / sample.height) * size.height));
        const start = (py * size.width + px) * 4;
        return Array.from({ length: 4 }, (_, channel) => bitmap[start + channel] ?? -1);
      });
    }, marker);
    return structuralFrameMatches(pixels, marker.light);
  });
};

// One colour space for the whole run (PLAIN_COLOURS): a Mac's screen may change its own between two pictures, and every
// gradient and picture is then drawn by a kind of its own again, which no warm-up made (30 Dec 2026).
for (const scene of [
  { name: 'Lively Depth', motion: 'lively', appearance: 'follow' },
  { name: 'Calm Depth', motion: 'calm', appearance: 'follow' },
  { name: 'Off Depth', motion: 'off', appearance: 'follow' },
  { name: 'Lively Black', motion: 'lively', appearance: 'black' },
  { name: 'Lively Depth compact', motion: 'lively', appearance: 'follow', size: CI_WINDOW },
]) {
  test(`Library focus and drag reuse warmed pipelines in ${scene.name} with a separately observed first focus`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp(
      {
        DRASHTI_TEST_MOTION_AT_START: scene.motion,
        DRASHTI_TEST_APPEARANCE: scene.appearance,
      },
      undefined,
      {},
      PLAIN_COLOURS,
    );
    let tracing = false;
    try {
      const firstKindsHeld = await withoutFirstKinds(app);
      const warm = join(test.info().outputDir, 'structure-warm.json');
      await startTrace(app);
      tracing = true;
      const win = await operatorPage(app);
      if (scene.size) await sizeOperatorWindow(app, win, scene.size, true);
      await operatorReady(win);
      await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
      await liveWarmUpOver(win);
      await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
      const dir = mkdtempSync(join(tmpdir(), 'drashti-structure-pipelines-'));
      await importAndGetIds(win, [
        await makeTestImage(win, join(dir, 'Placeholder warm picture.png'), { color: '#1e3a8a' }),
      ]);
      const id = await win.evaluate(async () => {
        const made = await (globalThis as PageGlobals).drashti.playlists.create(
          'Placeholder warm structure',
          null,
          false,
        );
        if (!made.ok) throw new Error(made.message);
        return made.ids[0] ?? '';
      });
      await structuralMotionReady(win);
      // Initialize the readback's own drawing in the warm trace, before observing any first structural use.
      await structuralPaint(app, win);
      await stopTrace(app, warm);
      tracing = false;
      if (process.platform === 'darwin')
        expect(pipelines(warm).length, 'the start made GPU pipelines').toBeGreaterThan(0);
      await test.info().attach('appearance', {
        body: JSON.stringify(
          await win.evaluate(() => ({
            ...Object.fromEntries(Object.entries(document.documentElement.dataset)),
            ground: getComputedStyle(document.documentElement).getPropertyValue('--depth-ground'),
          })),
        ),
        contentType: 'application/json',
      });
      // Reveal the real selected-row and empty-playlist borders separately. Every first paint remains traced.
      const borderStyles = await win.evaluateHandle(() => {
        const row = document.createElement('style');
        row.textContent = '[data-testid="playlist-node"] { border-color: transparent !important; }';
        const empty = document.createElement('style');
        empty.textContent = '[data-testid="playlist-items"] > li { border-color: transparent !important; }';
        document.head.append(row, empty);
        return { row, empty };
      });
      const first = join(test.info().outputDir, 'structure-first-use.json');
      await startTrace(app);
      tracing = true;
      // The GPU and renderer marks share the trace clock. Preserve each first operation; never pre-exercise it.
      const operation = (name: string, work: () => Promise<unknown>) =>
        test.step(name, async () => {
          await win.evaluate((name) => {
            performance.mark(`motionpanels:${name}:begin`);
          }, name);
          await work();
          // A click returning does not mean its native paint has reached the GPU. Keep late paint attributed
          // to the operation that caused it, while retaining every first use inside this one trace.
          await win.evaluate(
            () =>
              new Promise<void>((resolve) => {
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
                );
              }),
          );
          await win.evaluate((name) => {
            performance.mark(`motionpanels:${name}:end`);
          }, name);
        });
      await operation('playlist', () =>
        win
          .getByTestId('playlist-node')
          .filter({ hasText: /^Placeholder warm structure/u })
          .click(),
      );
      await operation('selected-row-border', () => borderStyles.evaluate((styles) => styles.row.remove()));
      await operation('empty-playlist-border', () =>
        borderStyles.evaluate((styles) => styles.empty.remove()),
      );
      await borderStyles.dispose();
      // Separate the sheet paint from its native search focus to identify the missing first-use drawing.
      // The regular motionpanels spec still covers the unmodified immediate-focus interaction.
      await win.evaluate(() => {
        const focus = Reflect.get(HTMLInputElement.prototype, 'focus');
        HTMLInputElement.prototype.focus = function (options) {
          if (this.id !== 'library-search') focus.call(this, options);
        };
        Reflect.set(globalThis, 'motionpanelsSearchFocus', focus);
      });
      await operation('library-open', () => openLibrary(win));
      await expect
        .poll(() => win.getByTestId('library-sheet').evaluate((node) => node.getAnimations().length))
        .toBe(0);
      await operation('search-focus', async () => {
        await win.evaluate(() => {
          const focus = Reflect.get(globalThis, 'motionpanelsSearchFocus') as NativeFocus;
          HTMLInputElement.prototype.focus = focus;
          document.querySelector<HTMLInputElement>('#library-search')?.focus();
        });
        await expect(win.locator('#library-search')).toBeFocused();
      });
      await operation('media-tab', () => win.getByTestId('library-tab-media').click());
      await operation('presentations-tab', () => win.getByTestId('library-tab-presentations').click());
      await operation('drag-and-drop', async () => {
        await mouseDrag(win, win.getByTestId('presentation-row').first(), win.getByTestId('playlist-items'));
        await expect(win.getByTestId('playlist-item')).toHaveCount(1);
      });
      await operation('library-close', () => closeLibrary(win));
      // Surviving real fold: stable words/button body, using the same Panel/fold geometry and GPU path.
      // With the tool rail one LIVE tool body is open at a time: the rail opens the unselected tool inside this
      // first-use trace (no settling helper runs here), and its own header folds it again.
      const rail = win.getByTestId('tool-rail-video-inputs');
      const toggle = win.getByTestId('group-video-inputs-toggle');
      const foldButton = win.getByTestId('section-video-inputs').getByTestId('add-video-input');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(rail).toHaveAttribute('aria-expanded', 'false');
      await operation('fold-open', async () => {
        // Where the top bar folds Video inputs into its More menu (a menuitem there: every variant at Windows'
        // 1024 × 645, the compact one on a Mac), it is reached as the operator reaches it, More first, as
        // selectLiveTool does (live-tools.ts; the lead's ruling of 16 Dec 2026).
        if ((await rail.getAttribute('role')) === 'menuitem') {
          const more = win.getByTestId('tool-more');
          await expect(more).toBeVisible();
          if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
          await expect(win.getByTestId('tool-more-menu')).toBeVisible();
          await expect(rail).toBeVisible();
        }
        await rail.click();
        await expect(rail).toHaveAttribute('aria-expanded', 'true');
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(foldButton).toBeVisible();
        const bodyBox = await foldButton.boundingBox();
        expect(bodyBox?.width, 'the real fold body has width').toBeGreaterThan(0);
        expect(bodyBox?.height, 'the real fold body has height').toBeGreaterThan(0);
      });
      await operation('fold-close', async () => {
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(foldButton).toBeHidden();
        await expect(rail).toHaveAttribute('aria-expanded', 'false');
        await expect(win.locator('[data-tool-body="video-inputs"]')).toHaveCount(0);
      });
      // alpha.31: the light on what is pointed at, the top bar's card, and the tools' panel growing out of its column.
      const still = (part: string) =>
        expect
          .poll(() => win.locator(part).evaluate((node) => node.getAnimations({ subtree: true }).length))
          .toBe(0);
      await operation('tool-pointed-at', async () => {
        await rail.hover();
        await expect(rail).toHaveCSS('background-image', /linear-gradient/u);
      });
      const card = win.getByTestId('top-card');
      await operation('top-card', async () => {
        await win.getByTestId('open-stream').hover();
        await expect(card).toBeVisible();
        await still('[data-testid="top-card"]');
      });
      await operation('top-card-goes-on', async () => {
        await win.getByTestId('screens-summary').hover();
        await expect(card).toContainText('Screens');
        await still('[data-testid="top-card"]');
      });
      const panel = win.locator('.tool-panel');
      await operation('tools-panel', async () => {
        await win.getByTestId('all-tools-key').click();
        await expect(card).toHaveCount(0);
        await expect(panel).toBeVisible();
        await still('.tool-panel');
      });
      await operation('tools-panel-folds', async () => {
        await win.getByTestId('all-tools-key').click();
        await expect(panel).toHaveCount(0);
      });
      await operation('membership-addition', async () => {
        await win.evaluate(async (playlistId) => {
          const d = (globalThis as PageGlobals).drashti;
          const [p] = await d.library.listPresentations();
          if (p)
            await d.playlists.addItems(playlistId, null, [{ kind: 'presentation', presentationId: p.id }]);
        }, id);
        await expect(win.getByTestId('playlist-item')).toHaveCount(2);
      });
      // The trace remains active through the final animation, decoration cleanup and compositor readback.
      await structuralPaint(app, win);
      await stopTrace(app, first);
      tracing = false;
      await firstKindsHeld(win);
      await test.info().attach('warm-native-trace', { path: warm, contentType: 'application/json' });
      await test.info().attach('first-use-native-trace', { path: first, contentType: 'application/json' });
      await test.info().attach('warm-pipelines', {
        body: JSON.stringify(pipelines(warm), null, 2),
        contentType: 'application/json',
      });
      await test.info().attach('first-use-pipelines', {
        body: JSON.stringify(pipelines(first), null, 2),
        contentType: 'application/json',
      });
      if (process.platform === 'darwin') {
        expectClearedEvenOddPipelines(warm);
        for (const description of [
          'RP((BGRA8+D16 x1).rgba) + PerEdgeAAQuadRenderStep + BlendCompose[LocalMatrix[ImageShaderClamp(0)+PreAlpha], AlphaOnlyPaintColor, SrcIn] SrcOver ',
          'RP((BGRA8+D24_S8 x4->1).rgba w/ msaa load) + TessellateStrokesRenderStep + SolidColor SrcOver AnalyticClip ',
          'RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep[InverseCover] + SolidColor SrcOver ',
        ]) {
          expect(pipelines(warm), `warm-up covers the exact native first-use kind: ${description}`).toContain(
            description,
          );
        }
      }
      if (pipelines(first).length > 0)
        console.log(`MADE_IN ${scene.name}\n${madeIn(first, warm).join('\n')}`);
      expect(pipelines(first), 'first structural transitions made no new GPU pipeline').toEqual([]);
      // Prove coverage of the formerly missing kind even when this operation happens not to resume its pass.
      // This adds a warm-up assertion; the unfiltered zero-new-pipeline requirement above still covers every kind.
      if (process.platform === 'darwin') {
        for (const [kind, paint] of [
          [
            'rounded RGBA image',
            'AnalyticRRectRenderStep + LocalMatrix[CoordNormalize[HardwareImage(0)]+PreAlpha] SrcOver',
          ],
          ['clipped native stroke', 'TessellateStrokesRenderStep + SolidColor SrcOver AnalyticClip'],
          ['even-odd stencil', 'TessellateWedgesRenderStep[EvenOdd] + (empty)'],
          ['large even-odd fan', 'MiddleOutFanRenderStep[EvenOdd] + (empty)'],
          ['large even-odd curves', 'TessellateCurvesRenderStep[EvenOdd] + (empty)'],
          ['opaque concave fill', 'CoverBoundsRenderStep[RegularCover] + SolidColor Src'],
          ['opaque convex fill', 'TessellateWedgesRenderStep[Convex] + SolidColor Src'],
          ['clipped text', 'BitmapTextRenderStep[Mask] + SolidColor SrcOver AnalyticClip'],
          // O102: GA29u's CI Mac made it on its first focus, the warm-up's own coming only late.
          ['translucent box on whole pixels', 'CoverBoundsRenderStep[NonAAFill] + SolidColor SrcOver'],
        ] as const) {
          expect(
            pipelines(warm).some(
              (description) => description.includes('w/ msaa load') && description.trim().endsWith(paint),
            ),
            `warm-up paints ${kind} in a resumed MSAA pass`,
          ).toBe(true);
        }
        for (const paint of [
          'LocalMatrix[ImageShaderClamp(0)+PreAlpha] SrcOver',
          'BlendCompose[LocalMatrix[ImageShaderClamp(0)+PreAlpha], AlphaOnlyPaintColor, SrcIn] SrcOver',
        ]) {
          expect(
            pipelines(warm).includes(
              `RP((BGRA8+D16 x1).rgba) + CoverBoundsRenderStep[NonAAFill] + ${paint} `,
            ),
            `warm-up paints a pixel-aligned cropped RGBA image: ${paint}`,
          ).toBe(true);
        }
      }
    } finally {
      if (tracing) await stopTrace(app, join(test.info().outputDir, 'structure-interrupted.json'));
      await app.close();
    }
  });
}

// The column's rounded corner mask is a no-blur shadow drawn outside a rounded rectangle, clipped square.
// A sheet moving underneath can expose its inverse fill on an RGBA surface for the first time.
test('the native empty-playlist border and column corners reuse warmed drawings', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_TEST_MOTION_AT_START: 'lively' }, undefined, {}, PLAIN_COLOURS);
  let tracing = false;
  try {
    const firstKindsHeld = await withoutFirstKinds(app);
    const warm = join(test.info().outputDir, 'native-warm.json');
    await startTrace(app);
    tracing = true;
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    await liveWarmUpOver(win);
    await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
    await structuralMotionReady(win);
    await structuralPaint(app, win);
    await stopTrace(app, warm);
    tracing = false;
    if (process.platform === 'darwin') expect(pipelines(warm).length).toBeGreaterThan(0);
    await startTrace(app);
    tracing = true;
    await win.evaluate(() => {
      const host = document.createElement('div');
      host.dataset['motionpanelsCornerProbe'] = '';
      host.inert = true;
      host.setAttribute('aria-hidden', 'true');
      Object.assign(host.style, {
        position: 'fixed',
        left: '20px',
        top: '100px',
        width: '480px',
        height: '360px',
        overflow: 'hidden',
        zIndex: '1000',
        pointerEvents: 'none',
        background: 'var(--color-panel)',
      });
      const ring = document.createElement('span');
      Object.assign(ring.style, {
        position: 'absolute',
        inset: '0',
        borderRadius: '12px',
        boxShadow: '0 0 0 12px var(--depth-ground)',
        willChange: 'transform',
      });
      const empty = document.createElement('div');
      Object.assign(empty.style, {
        position: 'absolute',
        left: '32px',
        top: '32px',
        width: '400px',
        height: '160px',
        border: '1px dashed var(--color-line-strong)',
        borderRadius: '8px',
        willChange: 'transform',
      });
      host.append(empty, ring);
      document.body.append(host);
      if (getComputedStyle(empty).borderTopStyle !== 'dashed')
        throw new Error('The native border did not draw');
      if (getComputedStyle(ring).boxShadow === 'none') throw new Error('The native corner ring did not draw');
    });
    await structuralPaint(app, win);
    const file = join(test.info().outputDir, 'column-corner-first-use.json');
    await stopTrace(app, file);
    tracing = false;
    await firstKindsHeld(win);
    expect(pipelines(file), 'the native dashed border and inverse corner fill were warmed').toEqual([]);
  } finally {
    if (tracing) await stopTrace(app, join(test.info().outputDir, 'column-corner-interrupted.json'));
    await app.close();
  }
});

/**
 * The empty place of the playlist open in the middle, copied, as the window draws it since 11 Dec 2026 (the owner, of its
 * diya: "Both of those"): its own drawing and words, no picture to wait for. (The empty playlist list's until alpha.32,
 * which has New playlist alone.)
 */
async function emptyPlaylist(win: Page) {
  const real = win.getByTestId('open-playlist').locator('.lamp-empty');
  await expect(real).toBeVisible();
  await expect(real.locator('[data-art], img, [data-testid="unlit-lamp"]')).toHaveCount(0);
  await expect(real.locator('[data-empty-tile] svg')).toHaveCount(1);
  return real.evaluateHandle((source) => source.cloneNode(true) as HTMLElement);
}

for (const cold of [false, true]) {
  test(`native structural paint ${cold ? 'finds no nested empty-state opacity pipeline without startup warming, the lamp gone (the owner, 11 Dec 2026: “Both of those”)' : 'reuses warmed pipelines at ordinary display density'}`, async () => {
    test.setTimeout(240_000);
    // CI's ordinary-density native raster differs from this Mac's Retina raster.
    const { app } = await launchApp(
      { DRASHTI_TEST_MOTION_AT_START: 'lively', ...(cold ? { DRASHTI_TEST_SKIP_WARM_UP: '1' } : {}) },
      undefined,
      {},
      ['--force-device-scale-factor=1', ...PLAIN_COLOURS],
    );
    let tracing = false;
    try {
      const firstKindsHeld = cold ? null : await withoutFirstKinds(app);
      const warm = join(test.info().outputDir, 'native-border-warm.json');
      await startTrace(app);
      tracing = true;
      const win = await operatorPage(app);
      await operatorReady(win);
      await expect.poll(() => win.getByTestId('panel-warm-up').count(), { timeout: 60_000 }).toBe(0);
      if (cold) await expect(win.locator('[data-testid="live-preview"] [data-warm-up]')).toHaveCount(0);
      else await liveWarmUpOver(win);
      await win.evaluate(async () => {
        const made = await (globalThis as PageGlobals).drashti.playlists.create(
          'Placeholder native border',
          null,
          false,
        );
        if (!made.ok) throw new Error(made.message);
      });
      await expect(
        win.getByTestId('playlist-node').filter({ hasText: 'Placeholder native border' }),
      ).toBeVisible();
      await structuralMotionReady(win);
      await structuralPaint(app, win);
      await stopTrace(app, warm);
      tracing = false;
      const paints: { operation: string; pipelines: string[] }[] = [];
      const border = await win.evaluateHandle(() => {
        const original = document.querySelector<HTMLButtonElement>('[data-testid="playlist-node"]');
        if (!original) throw new Error('No real playlist row to isolate');
        const size = original.getBoundingClientRect();
        const border = original.cloneNode(true) as HTMLButtonElement;
        for (const node of [border, ...border.querySelectorAll('[data-testid]')])
          node.removeAttribute('data-testid');
        border.inert = true;
        border.setAttribute('aria-hidden', 'true');
        border.className =
          'd-row w-full rounded-md border text-left transition-colors border-transparent bg-(--state-fill,var(--color-panel-3))';
        Object.assign(border.style, {
          position: 'fixed',
          left: '32px',
          top: '100px',
          width: `${String(size.width)}px`,
          height: `${String(size.height)}px`,
          zIndex: '1000',
          pointerEvents: 'none',
        });
        document.body.append(border);
        return border;
      });
      let empty: Awaited<ReturnType<typeof emptyPlaylist>> | null = null;
      for (const operation of [
        'background',
        'real-playlist',
        'native-empty',
        'whole-border',
        'repaint-border',
        'half-border',
        'fractional-border',
        'promoted-border',
        'real-library',
      ]) {
        const file = join(test.info().outputDir, `${operation}.json`);
        if (operation === 'native-empty') empty = await emptyPlaylist(win);
        await startTrace(app);
        tracing = true;
        await border.evaluate((element, operation) => {
          if (operation === 'whole-border')
            element.className =
              'd-row w-full rounded-md border text-left transition-colors border-second/70 bg-(--state-fill,var(--color-panel-3))';
          if (operation === 'repaint-border')
            element.style.borderColor = 'color-mix(in oklab, var(--color-second) 69%, transparent)';
          if (operation === 'half-border') {
            const half = 0.5 / window.devicePixelRatio;
            element.style.transform = `translate(${String(half)}px, ${String(half)}px)`;
          }
          if (operation === 'fractional-border') {
            const half = 0.5 / window.devicePixelRatio;
            element.style.width = `${String(parseFloat(element.style.width) - half)}px`;
            element.style.height = `${String(parseFloat(element.style.height) - half)}px`;
          }
          if (operation === 'promoted-border') element.style.willChange = 'transform';
        }, operation);
        if (operation === 'native-empty')
          await empty?.evaluate((element) => {
            element.inert = true;
            element.setAttribute('aria-hidden', 'true');
            element.dataset['motion'] = 'empty';
            // The arrival as the window draws it: the place's own opacity, its icon and words inside it (no lamp, nor
            // its wisp's opacity inside the place's, since 11 Dec 2026).
            if (element.querySelector('[data-art], img, .lamp-wisp'))
              throw new Error('The native empty state still has a lamp picture');
            for (const node of [element, ...element.querySelectorAll('[data-testid]')])
              node.removeAttribute('data-testid');
            Object.assign(element.style, {
              position: 'fixed',
              left: '32px',
              top: '200px',
              width: '240px',
              height: '300px',
              pointerEvents: 'none',
              zIndex: '1000',
            });
            document.body.append(element);
          });
        if (operation === 'real-playlist')
          await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder native border' }).click();
        if (operation === 'real-library') await openLibrary(win);
        await structuralPaint(app, win);
        await stopTrace(app, file);
        tracing = false;
        paints.push({ operation, pipelines: pipelines(file) });
      }
      await firstKindsHeld?.(win);
      await border.evaluate((element) => element.remove());
      await border.dispose();
      await empty?.evaluate((element) => element.remove());
      await empty?.dispose();
      await test.info().attach('native-structural-paint', {
        body: JSON.stringify(paints, null, 2),
        contentType: 'application/json',
      });
      if (!cold && process.platform === 'darwin') {
        expectClearedEvenOddPipelines(warm);
        for (const description of [
          'RP((BGRA8+D16 x1).rgba) + PerEdgeAAQuadRenderStep + BlendCompose[LocalMatrix[ImageShaderClamp(0)+PreAlpha], AlphaOnlyPaintColor, SrcIn] SrcOver ',
          'RP((BGRA8+D24_S8 x4->1).rgba w/ msaa load) + TessellateStrokesRenderStep + SolidColor SrcOver AnalyticClip ',
          'RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep[InverseCover] + SolidColor SrcOver ',
        ])
          expect(pipelines(warm), `ordinary-density warm-up covers ${description}`).toContain(description);
      }
      if (cold && process.platform === 'darwin') {
        // Until 11 Dec 2026 the isolated arrival created this nested-opacity kind: the lamp's wisp, translucent inside
        // the arriving place (alpha.28 P13's c394e369b measured it). With no lamp in the empty places (the owner: "Both
        // of those") the arrival is one translucent surface, and creates none of it.
        expect(
          paints
            .filter(({ operation }) => operation === 'native-empty' || operation === 'real-playlist')
            .flatMap((paint) => paint.pipelines),
          'the isolated complete native empty-state arrival, with no lamp, creates no nested alpha kind',
        ).not.toContain(
          'RP((BGRA8+D16 x1).rgba) + PerEdgeAAQuadRenderStep + BlendCompose[LocalMatrix[ImageShaderClamp(0)+PreAlpha], AlphaOnlyPaintColor, SrcIn] SrcOver ',
        );
        // The cold run still sees what it paints (a warmed run, none: below).
        expect(
          paints.flatMap((paint) => paint.pipelines).length,
          'the isolated native painting without startup warming creates pipelines of its own',
        ).toBeGreaterThan(0);
      } else {
        expect(
          paints.flatMap((paint) => paint.pipelines),
          'each isolated native structural paint was warmed',
        ).toEqual([]);
      }
    } finally {
      if (tracing) await stopTrace(app, join(test.info().outputDir, 'native-border-interrupted.json'));
      await app.close();
    }
  });
}

test('native warm-up includes the empty-state arrival’s opacity surface without rounded clipping, and no lamp (the owner, 11 Dec 2026: “Both of those”)', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_HOLD_WARM_UP: '1' });
  try {
    const win = await operatorPage(app);
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    if ((await win.locator('html').getAttribute('data-chip')) === 'no') {
      // Without a graphics chip (CI's Windows) there is no pipeline to make: the held LIVE warm-up draws none of it,
      // as it draws none of the Stream panel's (review M1 of s60-motion).
      await expect(win.locator('[data-testid="live-preview"] [data-warm-up]')).toHaveCount(1);
      await expect(win.locator('[data-warm-structure]')).toHaveCount(0);
      await expect(win.locator('[data-warm-native-window], [data-warm-native-empty]')).toHaveCount(0);
      return;
    }
    await expect(win.locator('[data-warm-structure]')).toHaveCount(1);
    await expect(win.locator('[data-warm-native-window]')).toHaveCount(1);
    // The warm-up's copy of an empty place draws what the window's do: no lamp, nor its wisp (the nested surface the
    // warm-up had to make until 11 Dec 2026), and its icon.
    await expect(
      win.locator('[data-chip-warm-up] .lamp-empty :is(.lamp-wisp, [data-testid="unlit-lamp"], [data-art])'),
    ).toHaveCount(0);
    // Its icon on the empty places' tile: re-pinned 12 Dec 2026 (alpha.28 UI P2, welcome audit E0a; was the icon a
    // child of the empty place itself).
    const coverage = await win.evaluate(() =>
      Array.from(
        document.querySelectorAll<SVGElement>('[data-chip-warm-up] .lamp-empty > [data-empty-tile] > svg'),
      ).map((icon) => {
        const clips: string[] = [];
        const opacitySurfaces: number[] = [];
        for (let node: Element | null = icon; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          if (Number(style.opacity) > 0 && Number(style.opacity) < 1)
            opacitySurfaces.push(Number(style.opacity));
          if (style.clipPath !== 'none' || (style.overflow !== 'visible' && style.borderRadius !== '0px'))
            clips.push(node.tagName + ':' + style.clipPath + ':' + style.borderRadius);
        }
        return {
          clips,
          opacitySurfaces,
        };
      }),
    );
    await test.info().attach('native-empty-opacity-coverage', {
      body: JSON.stringify(coverage, null, 2),
      contentType: 'application/json',
    });
    expect(
      coverage.some((sample) => sample.clips.length === 0 && sample.opacitySurfaces.length >= 1),
      'the native empty-state arrival paints a translucent surface without a rounded ancestor clip',
    ).toBe(true);
  } finally {
    await app.close();
  }
});
