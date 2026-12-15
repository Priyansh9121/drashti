import type { ElectronApplication, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { MAX_EFFECT_POWER_PREFERENCE, SOFTWARE_RENDERER } from '../../src/shared/capability-profile';
import { animationById } from '../../src/shared/lower-third-animations';
import { ALPHA28_DESIGNS } from '../../src/shared/lower-third-designs-28';
import { MAX_LIGHTS } from '../../src/shared/lower-third-max';
import { TEMPLATE_DESIGNS_29 } from '../../src/shared/lower-third-template-data-29';
import { resolveLowerThirdTier } from '../../src/shared/lower-third-tier-29';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { setMovement } from './placeholder-slides';

/*
 * The capability profile in the built app (alpha.29, sc-plow): a hall screen and the operator window, as Main tells
 * them to draw (DRASHTI_TEST_PERFORMANCE) and as Chromium says it draws (DRASHTI_TEST_GPU_COMPOSITING). Placeholder
 * words only.
 */

export const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const WORDS = ['Placeholder name', 'Placeholder role'];

/** An alpha.28 Max lower third whose light is a strip (its VP9-with-alpha clips over the panel). */
const lit = ALPHA28_DESIGNS.find((d) => {
  if (d.tier !== 'max') return false;
  const light = animationById(d.animation).choreography?.light;
  return light !== undefined && MAX_LIGHTS[light].shape === 'strip';
});
/** An alpha.29 Max template with GPU volumes. */
const volumes = TEMPLATE_DESIGNS_29.find(
  (d) => d.gpu !== null && resolveLowerThirdTier(d.template.input).tier === 'max',
);

export function maxLightInput(id: string) {
  if (!lit) throw new Error('Expected an alpha.28 Max design with a strip light');
  return {
    ...lowerThirdInputSchema.parse({
      lines: WORDS,
      look: { ...DEFAULT_LOWER_THIRD_LOOK, ...lit.look },
      where: 'hall',
      animation: lit.animation,
    }),
    id,
  };
}

export function maxVolumeInput(id: string) {
  if (!volumes) throw new Error('Expected a Max template with volumes');
  return {
    ...lowerThirdInputSchema.parse({ ...volumes.template.input, lines: WORDS, where: 'hall' }),
    id,
  };
}
export const volumeTemplateId = (): string => volumes?.id ?? '';

/** Drashti with one windowed hall screen, in Bold, its fonts in. */
export async function hall(env: Record<string, string>) {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', ...env });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const out = await outputPage(app);
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 20_000 });
  await setMovement(app, 'bold');
  await expect(out.getByTestId('output-root')).toHaveAttribute('data-movement', 'bold');
  return { app, win, out };
}

/**
 * The profile a page draws as, and why (render/capability.ts), once it has read it: `expected`, when given, waited for
 * (Chromium's word on its chip can come after the page first reads it).
 */
export async function profileOf(page: Page, expected?: 'capable' | 'light' | 'minimal') {
  await expect(page.locator('html')).toHaveAttribute('data-perf', expected ?? /^(capable|light|minimal)$/u, {
    timeout: 20_000,
  });
  return page.evaluate(() => ({
    mode: document.documentElement.dataset['perfMode'] ?? null,
    profile: document.documentElement.dataset['perf'] ?? null,
    why: document.documentElement.dataset['perfWhy'] ?? null,
  }));
}

/** An alpha.28 Max light's clips over its panel. */
export const LIGHT_CLIPS = '[data-lt-light] video[data-lt-light-clip]';

/**
 * The GPU a page's WebGL names, asked as the Max effects and the capability probe ask it, and whether it is a graphics
 * chip (no software renderer). A Max light's clips play only on one, whatever the profile (render/max-light-allowed.ts,
 * alpha.28: without a chip "Show its Pro version"): CI's Windows runners draw WebGL in software.
 */
export const webglChip = (page: Page) =>
  page.evaluate(
    ([preference, software]) => {
      const gl = document.createElement('canvas').getContext('webgl', { powerPreference: preference });
      const info = gl?.getExtension('WEBGL_debug_renderer_info');
      const renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return { renderer, chip: renderer !== '' && !new RegExp(software, 'iu').test(renderer) };
    },
    [MAX_EFFECT_POWER_PREFERENCE, SOFTWARE_RENDERER.source] as const,
  );

/** A lower third on a page: an alpha.28 one's layer, or an alpha.29 template's own root. */
export const LOWER_THIRD = '[data-testid="lower-third-layer"], [data-lt-template]';

/** The words a lower third shows on this page, and whether its Max light's clips are there. */
export const ltSeen = (out: Page) =>
  out.evaluate(
    ([selector, clips]) => {
      const layer = document.querySelector<HTMLElement>(selector);
      return {
        words: [...(layer?.querySelectorAll('[data-lt-line]') ?? [])].map((e) => e.textContent).join('|'),
        text: layer?.textContent ?? '',
        light: document.querySelectorAll(clips).length,
      };
    },
    [LOWER_THIRD, LIGHT_CLIPS] as const,
  );

/** A lower third in, holding: an alpha.28 one's still, an alpha.29 template's hold. */
export async function settled(out: Page) {
  await expect(out.locator(LOWER_THIRD)).toHaveAttribute('data-lt-phase', 'still', { timeout: 20_000 });
}

/** Show, wait for the lower third to come in, and take it off again, so its chunk and clips are loaded. */
export async function warm(win: Page, out: Page, input: { id: string }) {
  await dispatch(win, { type: 'showLowerThird', lowerThird: { ...input, id: `${input.id}-warm` } });
  await expect(out.locator(LOWER_THIRD)).toContainText(WORDS[0] ?? '', { timeout: 20_000 });
  await settled(out);
  await dispatch(win, { type: 'hideLowerThird' });
  await expect(out.locator(LOWER_THIRD)).toHaveCount(0, { timeout: 20_000 });
}

export interface FrameTimes {
  frames: number;
  mean: number;
  p50: number;
  p95: number;
  max: number;
  /** Frames slower than 1/30 s. */
  long: number;
}

/** The page's frame intervals (requestAnimationFrame) over `ms`. */
export const frameTimes = (page: Page, ms: number): Promise<FrameTimes> =>
  page.evaluate(async (span) => {
    const times: number[] = [];
    const end = performance.now() + span;
    await new Promise<void>((done) => {
      const tick = (t: number) => {
        times.push(t);
        if (t < end) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    const gaps = times
      .slice(1)
      .map((t, i) => t - (times[i] ?? t))
      .sort((a, b) => a - b);
    const at = (q: number) => gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))] ?? 0;
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      frames: gaps.length,
      mean: round(gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length)),
      p50: round(at(0.5)),
      p95: round(at(0.95)),
      max: round(gaps.at(-1) ?? 0),
      long: gaps.filter((g) => g > 1000 / 30).length,
    };
  }, ms);

/**
 * CPU time (s) each kind of process has used since it started (Electron's cumulativeCPUUsage: never reset by another
 * caller of getAppMetrics, as its percentages are): the hall screens' renderers, the GPU process, and all of them.
 */
export async function cpuSeconds(app: ElectronApplication) {
  return app.evaluate(({ app: electronApp, BrowserWindow }) => {
    const screens = new Set(
      BrowserWindow.getAllWindows()
        .filter((w) => !w.isDestroyed() && w.webContents.getURL().includes('output.html'))
        .map((w) => w.webContents.getOSProcessId()),
    );
    let output = 0,
      gpu = 0,
      total = 0;
    for (const m of electronApp.getAppMetrics()) {
      const used = m.cpu.cumulativeCPUUsage ?? 0;
      total += used;
      if (m.type === 'GPU') gpu += used;
      if (screens.has(m.pid)) output += used;
    }
    return { output, gpu, total };
  });
}

/** The CPU time (s) used between two readings. */
export const cpuBetween = (
  a: { output: number; gpu: number; total: number },
  b: { output: number; gpu: number; total: number },
) => {
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { output: round(b.output - a.output), gpu: round(b.gpu - a.gpu), total: round(b.total - a.total) };
};
