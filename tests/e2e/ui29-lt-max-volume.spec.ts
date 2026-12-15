import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../src/shared/lower-third-template-data-29';
import { lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import { resolveLowerThirdTier } from '../../src/shared/lower-third-tier-29';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { setMovement } from './placeholder-slides';

/*
 * A Max template's "final boss" layer on a real screen: its GPU volumes (trans-b's kernel, on the one shared
 * output-effect session) drawn behind the opaque reading floors, painted from the screens' one frame loop; and the
 * automatic Pro version, with the same words, on a computer without a graphics chip (the tests' chip switch).
 * Placeholder words only.
 */
const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const design = TEMPLATE_DESIGNS_29.find(
  (d) => d.gpu !== null && resolveLowerThirdTier(d.template.input).tier === 'max',
);

/** The volume layer's state, its place under the reading floors, and how much of its canvas a frame painted. */
const look = (out: Page, id: string) =>
  out.evaluate(async (template) => {
    const root = document.querySelector<HTMLElement>(`[data-lt-template="${template}"]`);
    const layer = root?.querySelector<HTMLElement>('[data-lt29-max-volume]');
    const canvas = root?.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]') ?? null;
    const ornaments = root?.querySelector<HTMLElement>('div[data-lt29-ornaments]');
    const words = root?.querySelector<HTMLElement>('[data-lt-line]');
    // Every reading floor and word comes after the ornament layer (painted above it), never inside it.
    const behind =
      ornaments !== null &&
      ornaments !== undefined &&
      words !== null &&
      words !== undefined &&
      !ornaments.contains(words) &&
      (ornaments.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      (canvas === null || ornaments.contains(canvas));
    const hidden = [...(root?.querySelectorAll('[data-lt29-target][visibility="hidden"]') ?? [])].length;
    await Promise.resolve();
    return {
      mode: layer?.dataset['lt29MaxVolume'] ?? null,
      reason: layer?.dataset['lt29MaxReason'] ?? null,
      canvas: canvas
        ? { width: canvas.width, height: canvas.height, drawn: canvas.dataset['lt29MaxDrawn'] }
        : null,
      behind,
      hidden,
      words: [...(root?.querySelectorAll('[data-lt-line]') ?? [])].map((e) => e.textContent).join('|'),
    };
  }, id);

/**
 * The most canvas pixels one frame painted, over this long. Read after the frame's animation callbacks (the screens'
 * one loop draws there) and before it is shown: a ResizeObserver delivery, nudged each frame. A WebGL canvas that does
 * not preserve its drawing buffer can only be read in that window.
 */
const painted = (out: Page, ms: number) =>
  out.evaluate(async (span) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;opacity:0';
    document.body.appendChild(probe);
    const copy = document.createElement('canvas');
    copy.width = 320;
    copy.height = 180;
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    let best = 0,
      frames = 0;
    const observer = new ResizeObserver(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]');
      if (!ctx || !canvas || canvas.width === 0 || canvas.height === 0) return;
      frames++;
      ctx.clearRect(0, 0, copy.width, copy.height);
      ctx.drawImage(canvas, 0, 0, copy.width, copy.height);
      const data = ctx.getImageData(0, 0, copy.width, copy.height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) count++;
      best = Math.max(best, count);
    });
    observer.observe(probe);
    const end = performance.now() + span;
    while (performance.now() < end) {
      await new Promise((go) => requestAnimationFrame(go));
      probe.style.width = probe.style.width === '1px' ? '2px' : '1px';
    }
    observer.disconnect();
    probe.remove();
    return { best, frames };
  }, ms);

test('a Max template draws its GPU volumes behind the reading floors, and its Pro version without a chip', async () => {
  test.setTimeout(240_000);
  if (!design) throw new Error('Expected a Max template with volumes');
  const input = {
    ...lowerThirdInputSchema.parse({
      ...design.template.input,
      lines: ['Placeholder name', 'Placeholder role'],
      where: 'hall',
    }),
    id: 'max-volume',
  };
  const words: string[] = [];
  for (const chip of ['enabled', 'disabled_software'] as const) {
    const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: chip });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await setUpScreen(win);
      const out = await outputPage(app);
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', {
        timeout: 20_000,
      });
      await setMovement(app, 'bold');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      // Once to load the designs (their own chunk), then off.
      await dispatch(win, { type: 'showLowerThird', lowerThird: { ...input, id: 'warm' } });
      await expect(out.locator(`[data-lt-template="${design.id}"]`)).toHaveAttribute(
        'data-lt-template-phase',
        'hold',
        { timeout: 20_000 },
      );
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.locator('[data-lt-template]')).toHaveCount(0, { timeout: 20_000 });
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      // Its volumes assemble frame by frame as it comes in: a new frame drawn each frame.
      const assembly = await painted(out, 1500);
      const shown = out.locator(`[data-lt-template="${design.id}"]`);
      await expect(shown).toHaveAttribute('data-lt-template-phase', 'hold', { timeout: 20_000 });
      await expect(shown).toContainText('Placeholder name');
      const layer = shown.locator('[data-lt29-max-volume]');
      if (chip === 'enabled') {
        await expect(layer).toHaveAttribute('data-lt29-max-reason', 'drawn');
        await expect(layer).toHaveAttribute('data-lt29-max-volume', 'max');
        const seen = await look(out, design.id);
        expect(seen.canvas, JSON.stringify(seen)).not.toBeNull();
        expect(Number(seen.canvas?.drawn ?? 0), JSON.stringify(seen)).toBeGreaterThan(0);
        expect(seen.canvas?.width ?? 0).toBeGreaterThan(300);
        expect(seen.behind, 'the volumes sit in the ornament layer, under every reading floor').toBe(true);
        expect(seen.hidden, 'each volume stands in for its own flat source node').toBe(
          new Set(design.gpu?.sceneGraph.map((v) => v.sourceNode)).size,
        );
        expect(assembly.frames, JSON.stringify(assembly)).toBeGreaterThan(5);
        expect(assembly.best, 'a frame of the canvas has painted volume pixels').toBeGreaterThan(0);
        words.push(seen.words);
      } else {
        await expect(layer).toHaveAttribute('data-lt29-max-reason', 'no-gpu');
        await expect(layer).toHaveAttribute('data-lt29-max-volume', 'pro');
        const seen = await look(out, design.id);
        expect(seen.canvas, 'no GPU canvas at all without a chip').toBeNull();
        expect(assembly.frames).toBe(0);
        expect(seen.hidden, 'the Pro version keeps every flat node').toBe(0);
        expect(seen.behind).toBe(true);
        words.push(seen.words);
      }
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.locator('[data-lt-template]')).toHaveCount(0, { timeout: 20_000 });
    } finally {
      await app.close();
    }
  }
  // The fallback never changes the words (fallbackChangesWords false).
  expect(words[0]).toBe(words[1]);
  expect(words[0]).toContain('Placeholder name');
});
