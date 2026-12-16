import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../src/shared/lower-thirds';
import { ltMotion29 } from '../../src/shared/lt-motion-29';
import type { PageGlobals } from './helpers';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from './helpers';
import { setMovement } from './placeholder-slides';
import { webglChip } from './ui29-perf-profile';
import { join } from 'node:path';

/*
 * A GL lower third on a hall screen that is ready (its fonts loaded, its warm-up done), on air without a held frame:
 * the first GL takeover after ready, the one after it that takes it off, and the same item taken again. Each holds no
 * frame of 100 ms or more (a long animation frame, a gap between the page's frames, or a task on its main thread), and
 * links no shader program on the screen while it is on air: its programs are ready before it is taken.
 *
 * Until now each GL item's Take made a new WebGL context in the Take's own task and linked its programs there, waiting
 * on the GPU for each (three's shader checks): the screen held a frame for 68 to 142 ms on a quiet computer, and 213 to
 * 521 ms in the hall chain under load (beam-gl over hairline-type, every run of sc-takeover's A/B, 16 Dec 2026), its
 * second Take too; the Take that takes it off made its context and programs again, only to play its exit.
 *
 * Each Take's long animation frames, long tasks, longest gap between frames, the WebGL contexts made and the programs
 * linked are logged (GL-TAKE). Where the item does not draw its GPU volumes (no graphics chip: its Pro version) nothing
 * GL is on air, and that is noted instead. Placeholder words only.
 *
 * LT_GL_TRACE=<folder>, for diagnosis only: a Chromium trace (the GPU process, the compositor and the screen's page) of
 * each Take, saved in that folder. No check reads it.
 */
const TRACE_TO = process.env['LT_GL_TRACE'] ?? '';
const TRACE_CATEGORIES = [
  'toplevel',
  'gpu',
  'gpu.service',
  'gpu.decoder',
  'viz',
  'cc',
  'benchmark',
  'blink',
  'v8.execute',
  'disabled-by-default-gpu.service',
  'disabled-by-default-gpu.decoder',
  'disabled-by-default-devtools.timeline',
  'disabled-by-default-devtools.timeline.frame',
];

/**
 * A GL item (its own GPU volumes, a Max one), and the alpha.29 Pro one it is taken over, as in the hall chain: an
 * alpha.29 one going, so the GL one's own takeover draws from it (its takeover share).
 */
const GL = 'beam-gl';
const PRO = 'hairline-type';
/** A frame this long or longer holds the screen where the audience sees it. */
const LONG_MS = 100;

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const inputOf = (id: string, animation: string, words: string) => ({
  ...lowerThirdInputSchema.parse({
    lines: [words, 'Placeholder role'],
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'hall',
    animation,
  }),
  id,
});

/** What the screen's page saw from a Take on: each time in ms from the Take. */
interface Probe {
  from: number;
  /** Long animation frames (over 50 ms): start, length. */
  frames: { at: number; ms: number }[];
  /** Long tasks on its main thread (over 50 ms): start, length. */
  tasks: { at: number; ms: number }[];
  /** Every frame's time (requestAnimationFrame). */
  ticks: number[];
  /** WebGL contexts made: when, and how long the call took. */
  contexts: { at: number; ms: number }[];
  /** Shader programs linked: when. */
  links: number[];
}

interface Seen {
  frames: { at: number; ms: number }[];
  tasks: { at: number; ms: number }[];
  /** The longest gap between two of the page's frames, and when it ended. */
  gap: { ms: number; at: number };
  contexts: { at: number; ms: number }[];
  links: number[];
  /** The GL item's GPU volumes: drawn (max) or its Pro version, and the frames its canvas drew. */
  volume: string;
  drawn: number;
}

test('a GL lower third on a ready hall screen, the first GL takeover after ready, the Take that takes it off and the same one again, holds no frame of 100 ms or more and links no shader program on air', async () => {
  const motion = ltMotion29(GL);
  expect(motion?.owns, `${GL}: its own takeover`).toContain('takeover');
  const takeoverMs = motion?.takeoverMs ?? 600;
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win);
    const out = await outputPage(app);
    const root = out.getByTestId('output-root');
    // Ready: its fonts loaded and its warm-up done (or none to do), as Main waits for before it shows the show.
    await expect(root).toHaveAttribute('data-fonts', 'ready', { timeout: 20_000 });
    const warmUp = await root.getAttribute('data-warm-up');
    const { renderer, chip } = await webglChip(out);
    await setMovement(app, 'bold');
    await expect(root).toHaveAttribute('data-movement', 'bold');
    // From here on: every long frame and long task, every frame's time, every WebGL context made and program linked.
    await out.evaluate(() => {
      const probe: Probe = {
        from: performance.now(),
        frames: [],
        tasks: [],
        ticks: [],
        contexts: [],
        links: [],
      };
      (globalThis as { glProbe?: Probe }).glProbe = probe;
      const since = (t: number) => Math.round(t - probe.from);
      for (const type of ['long-animation-frame', 'longtask'] as const)
        try {
          new PerformanceObserver((list) => {
            const seen = (globalThis as { glProbe?: Probe }).glProbe;
            if (!seen) return;
            const to = type === 'longtask' ? seen.tasks : seen.frames;
            for (const e of list.getEntries())
              if (e.startTime >= seen.from) to.push({ at: since(e.startTime), ms: Math.round(e.duration) });
          }).observe({ type, buffered: false });
        } catch {
          // Not on this page: the frames' gaps still say it.
        }
      const tick = (t: number) => {
        (globalThis as { glProbe?: Probe }).glProbe?.ticks.push(t);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const canvases = HTMLCanvasElement.prototype as unknown as {
        getContext: (this: HTMLCanvasElement, ...args: unknown[]) => unknown;
      };
      const make = canvases.getContext;
      canvases.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
        const start = performance.now();
        const made = make.apply(this, args);
        const seen = (globalThis as { glProbe?: Probe }).glProbe;
        if (seen && String(args[0]).startsWith('webgl') && made)
          seen.contexts.push({ at: since(start), ms: Math.round(performance.now() - start) });
        return made;
      };
      for (const kind of [WebGLRenderingContext, WebGL2RenderingContext]) {
        const gl = kind.prototype as unknown as {
          linkProgram: (this: WebGLRenderingContext, program: WebGLProgram) => void;
        };
        const link = gl.linkProgram;
        gl.linkProgram = function (this: WebGLRenderingContext, program: WebGLProgram) {
          (globalThis as { glProbe?: Probe }).glProbe?.links.push(since(performance.now()));
          link.call(this, program);
        };
      }
    });
    let n = 0;
    const take = async (animation: string, what: string): Promise<Seen> => {
      const input = inputOf(`gl-take-${String(n++)}`, animation, `Placeholder ${String(n)}`);
      const tracing = TRACE_TO !== '';
      if (tracing)
        await app.evaluate(
          ({ contentTracing }, categories) =>
            contentTracing.startRecording({ included_categories: categories, excluded_categories: ['*'] }),
          TRACE_CATEGORIES,
        );
      await out.evaluate(() => {
        const probe = (globalThis as { glProbe?: Probe }).glProbe;
        if (!probe) return;
        probe.from = performance.now();
        probe.frames = [];
        probe.tasks = [];
        probe.ticks = [];
        probe.contexts = [];
        probe.links = [];
      });
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      // Its handover, then the item alone, landed; the window runs on past the handover's end.
      await expect(out.locator(`[data-lt-id="${input.id}"]`), `${what}: landed`).toHaveAttribute(
        'data-lt-phase',
        'still',
        { timeout: 10_000 },
      );
      await out.evaluate(
        (span) =>
          new Promise<void>((done) => {
            const until = ((globalThis as { glProbe?: Probe }).glProbe?.from ?? performance.now()) + span;
            const wait = (t: number) => {
              if (t >= until) done();
              else requestAnimationFrame(wait);
            };
            requestAnimationFrame(wait);
          }),
        takeoverMs + 900,
      );
      if (tracing) {
        const file = join(TRACE_TO, `gl-take-${String(Date.now())}.json`);
        await app.evaluate(({ contentTracing }, path) => contentTracing.stopRecording(path), file);
        console.info(`GL-TRACE ${JSON.stringify({ what, file })}`);
      }
      const seen = await out.evaluate((id) => {
        const probe = (globalThis as { glProbe?: Probe }).glProbe;
        const ticks = probe?.ticks ?? [];
        let gap = { ms: 0, at: 0 };
        for (let i = 1; i < ticks.length; i++) {
          const ms = (ticks[i] ?? 0) - (ticks[i - 1] ?? 0);
          if (ms > gap.ms) gap = { ms: Math.round(ms), at: Math.round((ticks[i] ?? 0) - (probe?.from ?? 0)) };
        }
        const wrapper = document.querySelector(`[data-lt-id="${id}"] [data-lt29-max-volume]`);
        const canvas = wrapper?.querySelector<HTMLCanvasElement>('[data-lt29-max-canvas]');
        return {
          frames: probe?.frames ?? [],
          tasks: probe?.tasks ?? [],
          gap,
          contexts: probe?.contexts ?? [],
          links: probe?.links ?? [],
          volume: wrapper?.getAttribute('data-lt29-max-volume') ?? 'none',
          drawn: Number(canvas?.dataset['lt29MaxDrawn'] ?? 0),
        };
      }, input.id);
      console.info(`GL-TAKE ${JSON.stringify({ what, ...seen })}`);
      return seen;
    };

    const before = inputOf('gl-take-before', PRO, 'Placeholder before');
    await dispatch(win, { type: 'showLowerThird', lowerThird: before });
    await expect(out.locator(`[data-lt-id="${before.id}"]`)).toHaveAttribute('data-lt-phase', 'still', {
      timeout: 10_000,
    });
    const takes = [
      [await take(GL, `${GL} over ${PRO}`), `the first GL takeover after ready (${GL} over ${PRO})`],
      [await take(PRO, `${PRO} over ${GL}`), `the Take that takes it off (${PRO} over ${GL})`],
      [await take(GL, `${GL} over ${PRO}, again`), `the same GL item taken again (${GL} over ${PRO})`],
    ] as const;
    const [first] = takes;
    // Without a graphics chip (or where the screen refuses a Max effect) it plays its Pro version: nothing GL on air.
    if (first[0].volume !== 'max' || first[0].drawn === 0) {
      test.info().annotations.push({
        type: 'no GL on air',
        description: `${GL} drew ${first[0].volume} (${String(first[0].drawn)} GPU frames; WebGL names ${renderer || 'no GPU'}, chip ${String(chip)}, warm-up ${warmUp ?? 'unset'}): no GL first draw to judge`,
      });
      return;
    }
    for (const [seen, what] of takes) {
      const made = `WebGL contexts made ${JSON.stringify(seen.contexts)}, programs linked at ${JSON.stringify(seen.links)}`;
      expect(
        {
          frames: seen.frames.filter((f) => f.ms >= LONG_MS),
          tasks: seen.tasks.filter((f) => f.ms >= LONG_MS),
          gap: seen.gap.ms >= LONG_MS ? [seen.gap] : [],
        },
        `${what}: no frame of ${String(LONG_MS)} ms or more (warm-up ${warmUp ?? 'unset'}; ${made})`,
      ).toEqual({ frames: [], tasks: [], gap: [] });
      expect(seen.links, `${what}: no shader program linked on air (${made})`).toEqual([]);
    }
  } finally {
    await app.close();
  }
});
