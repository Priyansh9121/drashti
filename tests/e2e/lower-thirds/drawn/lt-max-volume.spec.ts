import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { TEMPLATE_DESIGNS_29 } from '../../../../src/shared/lower-thirds/templates/lower-third-template-data';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  lowerThirdInputSchema,
} from '../../../../src/shared/lower-thirds/lower-thirds';
import { resolveLowerThirdTier } from '../../../../src/shared/lower-thirds/lifecycle/lower-third-tier';
import {
  ltBandVolumes29,
  ltVolumeReplacedNodes29,
} from '../../../../src/shared/lower-thirds/volumes/lt-max-volumes';
import { ltMotion29 } from '../../../../src/shared/lower-thirds/motion/kit';
import { sampleLtContext29 } from '../../../../src/shared/lower-thirds/motion/kit/conformance';
import type { PageGlobals } from '../../helpers/helpers';
import {
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../../helpers/helpers';
import { pEvidencePrint } from '../../helpers/p-evidence';
import { setMovement } from '../../helpers/shows/placeholder-slides';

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
      await outputReady(out);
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

/*
 * The reviewed-48 Max items (an LtMotion29 with GPU volumes: gold-sparks, particles-gl, ribbon-gl, ribbon-wave, beam-gl,
 * gold-thread) on a real screen: their volumes placed on the measured band, drawn on the shared output-effect session
 * from the screens' one frame loop behind every reading ground, the flat-twin nodes they stand in for hidden (a part's
 * dots only where its volume is a point field, its lights only where its volume has a light block: those keep drawing
 * otherwise), and the old reviewed shader and vector ornament never built; their Pro flat twin, with the same words,
 * without a chip.
 */
const REVIEWED_MAX = [
  'gold-sparks',
  'particles-gl',
  'ribbon-gl',
  'ribbon-wave',
  'beam-gl',
  'gold-thread',
] as const;

const reviewedInput = (id: string, n: number) => ({
  ...lowerThirdInputSchema.parse({
    lines: ['Placeholder name', 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation: id,
  }),
  id: `lt-max-${String(n)}`,
});

interface Readback {
  best: number;
  frames: number;
  /**
   * D5-A→B update: a hidden dot never means a blank. In each frame the host drew (its drawn count went up that frame),
   * every hidden dot its flat twin would show (over 5% opacity) is read against the canvas around it: `checked` such
   * reads, `blank` the first ones with no pixel there, in `frames` drawn frames.
   */
  dots: { frames: number; checked: number; blank: string[] };
  /**
   * The page's own frames from the watch's start (before the show) to its stop, never judged: printed only where too few
   * frames were caught, so such a red says whether the page drew no frames (starved) or the canvas was up only briefly.
   * Times are ms from the watch's start; `gaps` are stretches of 100 ms or more with no page frame.
   */
  page?: {
    frames: number;
    first: number;
    last: number;
    gaps: [number, number][];
    canvasAt: number;
    stillAt: number;
    drawnAtStill: number;
    hidden: number;
    samples: number;
    stopAt: number;
  };
}
/**
 * Reads the Max canvas back every frame from before an item is shown until the returned stop is called. A readback
 * sees only a frame drawn that same frame (preserveDrawingBuffer is false), and an item whose volumes settle early
 * (gold-sparks' rail is drawn by 460 ms) draws nothing more: watching from before the show misses none of its frames,
 * however late a busy page answers.
 */
const watchMax = async (out: Page): Promise<() => Promise<Readback>> => {
  await out.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;opacity:0';
    document.body.appendChild(probe);
    const copy = document.createElement('canvas');
    copy.width = 320;
    copy.height = 180;
    const ctx = copy.getContext('2d', { willReadFrequently: true });
    const seen: Readback = { best: 0, frames: 0, dots: { frames: 0, checked: 0, blank: [] } };
    const t0 = performance.now();
    const since = (t: number) => Math.round(t - t0);
    const page = {
      frames: 0,
      first: -1,
      last: -1,
      gaps: [] as [number, number][],
      canvasAt: -1,
      stillAt: -1,
      drawnAtStill: -1,
      hidden: 0,
      samples: 0,
      stopAt: -1,
    };
    const sampler = setInterval(() => {
      page.samples++;
      if (document.hidden) page.hidden++;
    }, 100);
    const full = document.createElement('canvas');
    const at = full.getContext('2d', { willReadFrequently: true });
    let lastDrawn = 0;
    const observer = new ResizeObserver(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]');
      if (!ctx || !canvas || canvas.width === 0 || canvas.height === 0) return;
      if (page.canvasAt < 0) page.canvasAt = since(performance.now());
      seen.frames++;
      ctx.clearRect(0, 0, copy.width, copy.height);
      ctx.drawImage(canvas, 0, 0, copy.width, copy.height);
      const data = ctx.getImageData(0, 0, copy.width, copy.height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) count++;
      seen.best = Math.max(seen.best, count);
      // The hidden dots, only in a frame the host drew (a readback sees only that frame's drawing).
      const drawn = Number(canvas.dataset['lt29MaxDrawn'] ?? 0);
      if (drawn === lastDrawn || !at) return;
      lastDrawn = drawn;
      const svg = document.querySelector('[data-testid="lower-third-layer"] svg[data-lt-motion29]');
      const hidden = [...(svg?.querySelectorAll('circle[data-lt29-node][visibility="hidden"]') ?? [])];
      if (hidden.length === 0) return;
      seen.dots.frames++;
      if (full.width !== canvas.width || full.height !== canvas.height) {
        full.width = canvas.width;
        full.height = canvas.height;
      }
      at.clearRect(0, 0, full.width, full.height);
      at.drawImage(canvas, 0, 0);
      const box = canvas.getBoundingClientRect();
      const [kx, ky] = [canvas.width / box.width, canvas.height / box.height];
      for (const dot of hidden) {
        let opacity = 1;
        for (let el: Element | null = dot; el && el !== svg?.parentElement; el = el.parentElement)
          opacity *= Number(getComputedStyle(el).opacity);
        const r = dot.getBoundingClientRect();
        if (opacity <= 0.05 || r.width < 0.5) continue;
        seen.dots.checked++;
        const [cx, cy] = [(r.left + r.width / 2 - box.left) * kx, (r.top + r.height / 2 - box.top) * ky];
        const reach = Math.max(3, (r.width / 2) * kx + 2);
        const [x0, y0] = [Math.max(0, Math.floor(cx - reach)), Math.max(0, Math.floor(cy - reach))];
        const [w, h] = [
          Math.min(full.width, Math.ceil(cx + reach)) - x0,
          Math.min(full.height, Math.ceil(cy + reach)) - y0,
        ];
        const pixels = w > 0 && h > 0 ? at.getImageData(x0, y0, w, h).data : new Uint8ClampedArray(0);
        let any = false;
        for (let i = 3; i < pixels.length && !any; i += 4) any = (pixels[i] ?? 0) > 0;
        if (!any && seen.dots.blank.length < 12)
          seen.dots.blank.push(
            `${dot.getAttribute('data-lt29-node') ?? ''} drawn ${String(drawn)} opacity ${opacity.toFixed(2)} at ${cx.toFixed(0)},${cy.toFixed(0)}`,
          );
      }
    });
    observer.observe(probe);
    let on = true;
    const tick = (at?: number) => {
      if (!on) return;
      if (at !== undefined) {
        const t = since(at);
        if (page.last >= 0 && t - page.last >= 100 && page.gaps.length < 12)
          page.gaps.push([page.last, t - page.last]);
        if (page.first < 0) page.first = t;
        page.last = t;
        page.frames++;
        if (page.stillAt < 0) {
          const layer = document.querySelector('[data-testid="lower-third-layer"]');
          if (layer?.getAttribute('data-lt-phase') === 'still') {
            page.stillAt = t;
            page.drawnAtStill = Number(
              document.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]')?.dataset['lt29MaxDrawn'] ??
                -1,
            );
          }
        }
      }
      probe.style.width = probe.style.width === '1px' ? '2px' : '1px';
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as unknown as { lt29MaxWatch?: () => Readback }).lt29MaxWatch = () => {
      on = false;
      observer.disconnect();
      probe.remove();
      clearInterval(sampler);
      page.stopAt = since(performance.now());
      return { ...seen, page };
    };
  });
  return () =>
    out.evaluate(() => {
      const holder = window as unknown as { lt29MaxWatch?: () => Readback };
      const stop = holder.lt29MaxWatch;
      delete holder.lt29MaxWatch;
      return stop ? stop() : { best: 0, frames: 0, dots: { frames: 0, checked: 0, blank: [] } };
    });
};

/** The volume layer on the reviewed path, its place in the band, the hidden nodes and the old ornaments. */
const reviewedLook = (out: Page) =>
  out.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-testid="lower-third-layer"]');
    const band = root?.querySelector<HTMLElement>('[data-lt-band]') ?? null;
    const layer = band?.querySelector<HTMLElement>(':scope > [data-lt29-max-volume]') ?? null;
    const canvas = layer?.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]') ?? null;
    const svg = band?.querySelector('svg[data-lt-motion29]') ?? null;
    const grounds = [
      ...(band?.querySelectorAll('[data-lt-design-panel], [data-lt-design-line]') ?? []),
      ...(svg ? [svg] : []),
      ...(band?.querySelectorAll('[data-lt-line]') ?? []),
    ];
    const after = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const nodes = [...(svg?.querySelectorAll('[data-lt29-node]') ?? [])];
    const old = band?.querySelector<HTMLCanvasElement>('[data-lt-reviewed-canvas]') ?? null;
    return {
      mode: layer?.dataset['lt29MaxVolume'] ?? null,
      reason: layer?.dataset['lt29MaxReason'] ?? null,
      volumes: Number(layer?.dataset['lt29MaxVolumes'] ?? -1),
      canvas: canvas
        ? { width: canvas.width, height: canvas.height, drawn: Number(canvas.dataset['lt29MaxDrawn'] ?? 0) }
        : null,
      behind: layer !== null && grounds.length > 1 && grounds.every((ground) => after(layer, ground)),
      hidden: nodes
        .filter((n) => n.getAttribute('visibility') === 'hidden')
        .map((n) => n.getAttribute('data-lt29-node') ?? ''),
      dotsHidden: nodes.filter((n) => n.tagName === 'circle' && n.getAttribute('visibility') === 'hidden')
        .length,
      vector: band?.querySelectorAll('[data-lt-native-vector]').length ?? 0,
      // The old reviewed shader's canvas (kept, inert): never sized by a renderer, never shown.
      oldShader: old ? `${String(old.width)}x${String(old.height)} ${old.style.opacity}` : null,
      words: [...(band?.querySelectorAll('[data-lt-line]') ?? [])].map((e) => e.textContent).join('|'),
    };
  });

test('the six reviewed Max items draw their GPU volumes behind the reading grounds, and their Pro flat twin without a chip', async () => {
  test.setTimeout(300_000);
  const motions = REVIEWED_MAX.map((id) => {
    const motion = ltMotion29(id);
    if (!motion?.gpu) throw new Error(`${id}: no Max LtMotion29`);
    return motion;
  });
  const words = new Map<string, string[]>();
  let n = 0;
  for (const chip of ['enabled', 'disabled_software'] as const) {
    const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_GPU_COMPOSITING: chip });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await setUpScreen(win);
      const out = await outputPage(app);
      await outputReady(out);
      await setMovement(app, 'bold');
      await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
      // One GL Max item shown and taken off first, untimed (the lead, 16 Dec, as for motion-screen:188; :95 shows its
      // own once first too). A GL lower third's first Take on a screen makes its GPU context and links its programs in
      // the Take's own task: alpha.29's known issue in the release notes, lt-gl-first-draw.spec.ts:321 marked to
      // fail until alpha.30's renderers kept warm per page. On GitHub's Mac (lt6m 49751751017) the first item after
      // ready, gold-sparks, caught 3 frames of its assembly, and particles-gl 4 on the retry. A setup step only: every
      // item below is judged exactly as before; one still short prints its page's frames (lt-max-volume-page).
      await dispatch(win, {
        type: 'showLowerThird',
        lowerThird: { ...reviewedInput(REVIEWED_MAX[0], 0), id: 'warm' },
      });
      await expect(out.getByTestId('lower-third-layer'), 'the warm show settles').toHaveAttribute(
        'data-lt-phase',
        'still',
        { timeout: 20_000 },
      );
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.getByTestId('lower-third-layer'), 'the warm show goes').toHaveCount(0, {
        timeout: 20_000,
      });
      for (const motion of motions) {
        const what = (part: string) => `${motion.id} (${chip}): ${part}`;
        const band = ltBandVolumes29(motion, sampleLtContext29().box);
        const expected = band ? ltVolumeReplacedNodes29(motion.scene(sampleLtContext29()), band.volumes) : [];
        // Its volumes assemble frame by frame as it comes in: read back from before it is shown.
        const stopWatch = await watchMax(out);
        await dispatch(win, { type: 'showLowerThird', lowerThird: reviewedInput(motion.id, n++) });
        const shown = out.getByTestId('lower-third-layer');
        await expect(shown, what('settles')).toHaveAttribute('data-lt-phase', 'still', { timeout: 10_000 });
        const assembly = await stopWatch();
        await expect(shown).toContainText('Placeholder name');
        const seen = await reviewedLook(out);
        const report = JSON.stringify({ seen, assembly });
        expect(seen.behind, what(`the volume layer is behind every reading ground ${report}`)).toBe(true);
        expect(seen.vector, what('the old vector ornament is off')).toBe(0);
        if (seen.oldShader !== null)
          expect(seen.oldShader, what('the old shader is never built')).toBe('300x150 0');
        // D5-A→B update: with a chip a dot is hidden only where its part's volume is a point field (gold-sparks'
        // emitter and trail, particles-gl's layers), the GPU drawing it (below); without one every dot draws.
        const dots = expected.filter(
          (id) => motion.scene(sampleLtContext29()).find((node) => node.id === id)?.kind === 'dot',
        ).length;
        expect(seen.dotsHidden, what('only the dots its point fields draw are hidden')).toBe(
          chip === 'enabled' ? dots : 0,
        );
        if (chip === 'enabled') {
          expect(seen.mode, what(report)).toBe('max');
          expect(seen.reason, what(report)).toBe('drawn');
          expect(seen.canvas, what(report)).not.toBeNull();
          expect(seen.canvas?.drawn ?? 0, what(report)).toBeGreaterThan(0);
          expect(seen.canvas?.width ?? 0, what(report)).toBeGreaterThan(300);
          expect(seen.hidden, what('the flat-twin nodes its volumes stand in for are hidden')).toEqual(
            expected,
          );
          // Its own volumes for this band: gpuFor(box) where it has one (as many as on the sample band).
          expect(seen.volumes, what(report)).toBe(band?.volumes.length ?? 0);
          if (motion.gpuFor)
            expect(seen.volumes, what(report)).toBe(motion.gpuFor(sampleLtContext29().box).length);
          // Too few caught: the page's own frames from show to still, printed (not judged) so the red names itself.
          if (assembly.frames <= 5)
            pEvidencePrint('lt-max-volume-page', {
              item: motion.id,
              chip,
              caught: assembly.frames,
              drawn: seen.canvas?.drawn ?? null,
              page: assembly.page ?? null,
            });
          expect(assembly.frames, what(report)).toBeGreaterThan(5);
          expect(assembly.best, what(`a frame of the canvas has volume pixels ${report}`)).toBeGreaterThan(0);
          // A hidden dot never means a blank: in the frames the host drew, its pixels are where the dots were.
          if (dots > 0) {
            expect(assembly.dots.checked, what(`hidden dots read in drawn frames ${report}`)).toBeGreaterThan(
              0,
            );
            expect(assembly.dots.blank, what(`no drawn frame is blank at a hidden dot ${report}`)).toEqual(
              [],
            );
          }
        } else {
          expect(seen.mode, what(report)).toBe('pro');
          expect(seen.reason, what(report)).toBe('no-gpu');
          expect(seen.canvas, what('no GPU canvas without a chip')).toBeNull();
          expect(assembly.frames, what(report)).toBe(0);
          expect(seen.hidden, what('the Pro version keeps every flat node')).toEqual([]);
        }
        words.set(motion.id, [...(words.get(motion.id) ?? []), seen.words]);
        await dispatch(win, { type: 'hideLowerThird' });
        await expect(out.getByTestId('lower-third-layer'), what('goes')).toHaveCount(0, { timeout: 10_000 });
      }
    } finally {
      await app.close();
    }
  }
  // The fallback never changes the words.
  for (const [id, both] of words) {
    expect(both, id).toHaveLength(2);
    expect(both[0], id).toBe(both[1]);
    expect(both[0], id).toContain('Placeholder name');
  }
});
