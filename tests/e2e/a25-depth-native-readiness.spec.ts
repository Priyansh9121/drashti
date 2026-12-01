import { expect, test, type ElectronApplication } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import { currentLiveFrame, liveFrameMatches } from './live-appearance-native-frame';
import { holdStill, launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from './helpers';

const startTrace = (app: ElectronApplication) =>
  app.evaluate(async ({ contentTracing }) => {
    await contentTracing.startRecording({
      included_categories: ['skia.shaders', 'disabled-by-default-skia.shaders', 'gpu.dawn'],
      excluded_categories: ['*'],
    });
  });
const stopTrace = (app: ElectronApplication, file: string) =>
  app.evaluate(async ({ contentTracing }, path) => contentTracing.stopRecording(path), file);
function pipelines(path: string) {
  interface Event {
    ph?: string;
    name?: string;
    args?: { desc?: string };
  }
  const trace = JSON.parse(readFileSync(path, 'utf8')) as Event[] | { traceEvents?: Event[] };
  return (Array.isArray(trace) ? trace : (trace.traceEvents ?? []))
    .filter((entry) => entry.ph === 'X' && entry.name === 'createGraphicsPipeline')
    .map((entry) => entry.args?.desc ?? '');
}
function evidence(name: string, value: unknown) {
  const json = JSON.stringify(value);
  writeFileSync(test.info().outputPath(`${name}.json`), json);
  // Print before assertions too: a later runner interruption must not lose the only descriptor/phase sample.
  console.log(`DEPTH_NATIVE ${name} ${json}`);
}

test('native frame observation preserves application warm evidence and the empty first-use verdict', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'black' });
  let tracing = false;
  try {
    await startTrace(app);
    tracing = true;
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    await expect(win.locator('[data-live-appearance-native-warm-up]')).toHaveCount(0);
    await expect(win.getByTestId('opening')).toHaveCount(0);
    const warm = test.info().outputPath('application-warm.json');
    await stopTrace(app, warm);
    tracing = false;
    const warmPipelines = pipelines(warm);
    evidence('application-warm', { pipelineCount: warmPipelines.length, descriptors: warmPipelines });
    if (process.platform === 'darwin') expect(warmPipelines.length).toBeGreaterThan(0);
    // Isolate observer priming: any program here must remain visible, never silently warm the first-use verdict.
    await startTrace(app);
    tracing = true;
    const first = await currentLiveFrame(app, win);
    const second = await currentLiveFrame(app, win);
    expect(second.light).not.toBe(first.light);
    expect(liveFrameMatches(first.pixels, second.light), 'stale actual pixels must be rejected').toBe(false);
    const prime = test.info().outputPath('observer-prime.json');
    await stopTrace(app, prime);
    tracing = false;
    const primingPipelines = pipelines(prime);
    evidence('observer-prime', { first, second, descriptors: primingPipelines });
    await startTrace(app);
    tracing = true;
    await win.evaluate(async () => {
      const chosen = await (globalThis as PageGlobals).drashti.appearance.choose('dusk-slate');
      if (!chosen.ok) throw new Error(chosen.message);
    });
    await expect(win.locator('html')).toHaveAttribute('data-appearance', 'dusk-slate');
    const chip = await win.locator('html').getAttribute('data-chip');
    if (chip === 'yes') await expect(win.locator('html')).toHaveAttribute('data-live-surfaces', 'moving');
    await letTimePass(win, 1500, 'retain the original first-live surface drawing interval');
    const current = await currentLiveFrame(app, win);
    expect(
      liveFrameMatches(second.pixels, current.light),
      'the preceding native frame must fail this stamp',
    ).toBe(false);
    const light = test.info().outputPath('native-first-live.json');
    await stopTrace(app, light);
    tracing = false;
    const made = pipelines(light);
    evidence('first-live', { chip, current, descriptors: made });
    expect(made, 'the first live appearance made a GPU pipeline after native warm-up').toEqual([]);
    expect(
      primingPipelines,
      'observer priming must not conceal a cold program from the first-use assertion',
    ).toEqual([]);
  } finally {
    if (tracing) await stopTrace(app, test.info().outputPath('interrupted.json'));
    await app.close();
  }
});

test('native hide retains the same surface clocks from the original post-hide sampling point', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'dusk-slate' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect(win.locator('html')).toHaveAttribute('data-window-visible', 'yes');
    await expect(win.locator('html')).toHaveAttribute('data-chip', /^(yes|no)$/u);
    const chip = (await win.locator('html').getAttribute('data-chip')) === 'yes';
    await expect
      .poll(() => win.locator('html').getAttribute('data-live-surfaces'))
      .toBe(chip ? 'moving' : null);
    const observed = await win.evaluateHandle(() => {
      const previous = Object.getOwnPropertyDescriptor(document, 'visibilityState');
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      const animations = document
        .getAnimations()
        .filter(
          (animation): animation is CSSAnimation =>
            animation instanceof CSSAnimation && animation.animationName === 'live-surface-drift',
        );
      const samples = () => {
        const current = document.getAnimations();
        return animations.map((animation, index) => {
          const target = (animation.effect as KeyframeEffect).target;
          return {
            index,
            state: animation.playState,
            pending: animation.pending,
            time: animation.currentTime,
            start: animation.startTime,
            timeline: document.timeline.currentTime,
            present: current.includes(animation),
            currentCount: current.filter(
              (a) => a instanceof CSSAnimation && a.animationName === 'live-surface-drift',
            ).length,
            target:
              target instanceof Element
                ? {
                    tag: target.tagName,
                    testid: target.getAttribute('data-testid'),
                    strip: target.hasAttribute('data-strip'),
                  }
                : null,
          };
        });
      };
      const phases: unknown[] = [];
      const observer = new MutationObserver((records) =>
        phases.push({
          at: performance.now(),
          records: records.map((record) => ({ attribute: record.attributeName, previous: record.oldValue })),
          nativeVisible: document.documentElement.dataset['windowVisible'] ?? null,
          surfaces: document.documentElement.dataset['liveSurfaces'] ?? null,
          samples: samples(),
        }),
      );
      observer.observe(document.documentElement, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['data-window-visible', 'data-live-surfaces'],
      });
      return {
        samples,
        phases,
        stop: () => {
          observer.disconnect();
          if (previous) Object.defineProperty(document, 'visibilityState', previous);
          else Reflect.deleteProperty(document, 'visibilityState');
        },
      };
    });
    const before = await observed.evaluate((probe) => probe.samples());
    if (chip) {
      expect(before.length).toBeGreaterThan(0);
      await expect
        .poll(() =>
          observed.evaluate((probe) =>
            probe
              .samples()
              .every((sample) => sample.present && sample.state === 'running' && !sample.pending),
          ),
        )
        .toBe(true);
      await expect
        .poll(() => observed.evaluate((probe) => probe.samples().map((sample) => sample.time)))
        .not.toEqual(before.map((sample) => sample.time));
    } else expect(before).toEqual([]);
    const window = await app.browserWindow(win);
    try {
      await window.evaluate((native: BrowserWindow) => native.hide());
      await expect.poll(() => window.evaluate((native: BrowserWindow) => native.isVisible())).toBe(false);
      await expect(win.locator('html')).toHaveAttribute('data-window-visible', 'no');
      expect(await win.evaluate(() => document.visibilityState)).toBe('visible');
      await expect
        .poll(() => win.locator('html').getAttribute('data-live-surfaces'))
        .toBe(chip ? 'paused' : null);
      // Baseline intentionally retains the CURRENT test's sampling schedule; this is not a manufactured pending state.
      const baseline = await observed.evaluate((probe) => probe.samples());
      evidence('hide-baseline', {
        before,
        baseline,
        phases: await observed.evaluate((probe) => probe.phases),
      });
      expect(baseline.map((sample) => sample.index)).toEqual(before.map((sample) => sample.index));
      for (const sample of baseline) {
        expect(sample.present).toBe(true);
        expect(sample.state).toBe('paused');
      }
      const frozen = baseline.map((sample) => sample.time);
      let baselineFailure: Error | undefined;
      try {
        await holdStill(
          async () => {
            const samples = await observed.evaluate((probe) => probe.samples());
            return (
              samples.length === before.length &&
              samples.every((sample) => sample.present && sample.currentCount === before.length) &&
              JSON.stringify(samples.map((sample) => sample.time)) === JSON.stringify(frozen)
            );
          },
          1500,
          'the original post-hide sample retains exact frozen times',
        );
      } catch (error) {
        baselineFailure = error instanceof Error ? error : new Error('The original native hold failed', { cause: error });
        evidence('original-hold-failed', { message: error instanceof Error ? error.message : String(error) });
      }
      await expect
        .poll(() =>
          observed.evaluate(
            (probe, count) =>
              probe
                .samples()
                .every(
                  (sample) =>
                    sample.present &&
                    sample.currentCount === count &&
                    sample.state === 'paused' &&
                    !sample.pending,
                ),
            before.length,
          ),
        )
        .toBe(true);
      const settled = await observed.evaluate((probe) => probe.samples());
      evidence('settled-pause', { baselineFailed: baselineFailure !== undefined, settled });
      await holdStill(
        async () => {
          const samples = await observed.evaluate((probe) => probe.samples());
          return (
            samples.length === before.length &&
            samples.every(
              (sample) =>
                sample.present &&
                sample.currentCount === before.length &&
                !sample.pending &&
                sample.state === 'paused',
            ) &&
            JSON.stringify(samples.map((sample) => sample.time)) ===
              JSON.stringify(settled.map((sample) => sample.time))
          );
        },
        1500,
        'the same settled real timelines retain exact frozen times',
      );
      await window.evaluate((native: BrowserWindow) => native.show());
      await expect.poll(() => window.evaluate((native: BrowserWindow) => native.isVisible())).toBe(true);
      await expect(win.locator('html')).toHaveAttribute('data-window-visible', 'yes');
      await expect
        .poll(() => win.locator('html').getAttribute('data-live-surfaces'))
        .toBe(chip ? 'moving' : null);
      if (chip) {
        await expect
          .poll(() =>
            observed.evaluate((probe) =>
              probe
                .samples()
                .every((sample) => sample.present && sample.state === 'running' && !sample.pending),
            ),
          )
          .toBe(true);
        await expect
          .poll(() => observed.evaluate((probe) => probe.samples().map((sample) => sample.time)))
          .not.toEqual(frozen);
      }
      if (baselineFailure !== undefined) throw baselineFailure;
    } finally {
      evidence(
        'hide-final',
        await observed.evaluate((probe) => ({ samples: probe.samples(), phases: probe.phases })),
      );
      await observed.evaluate((probe) => probe.stop());
      await observed.dispose();
      await window.dispose();
    }
  } finally {
    await app.close();
  }
});
