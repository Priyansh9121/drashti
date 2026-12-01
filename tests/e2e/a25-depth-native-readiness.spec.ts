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
  writeFileSync(test.info().outputPath(`${name}-evidence.json`), json);
  // Print before assertions too: a later runner interruption must not lose the only descriptor/phase sample.
  console.log(`DEPTH_NATIVE ${name} ${json}`);
}

test('native frame observation preserves application warm evidence and the empty first-use verdict', async () => {
  const { app } = await launchApp({ DRASHTI_TEST_APPEARANCE: 'black' });
  let tracing = false;
  let stage = 'application-warm';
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
    stage = 'observer-prime';
    await startTrace(app);
    tracing = true;
    const first = await currentLiveFrame(app, win);
    const second = await currentLiveFrame(app, win);
    const prime = test.info().outputPath('observer-prime.json');
    await stopTrace(app, prime);
    tracing = false;
    const primingPipelines = pipelines(prime);
    const primeControls = {
      firstPositive: liveFrameMatches(first.pixels, first.stamp),
      firstOpposite: liveFrameMatches(first.pixels, first.stamp ^ 255),
      secondPositive: liveFrameMatches(second.pixels, second.stamp),
      secondOpposite: liveFrameMatches(second.pixels, second.stamp ^ 255),
      staleFirstAsSecond: liveFrameMatches(first.pixels, second.stamp),
    };
    evidence('observer-prime', { first, second, controls: primeControls, descriptors: primingPipelines });
    expect(first.stamp).not.toBe(second.stamp);
    expect(primeControls).toEqual({
      firstPositive: true,
      firstOpposite: false,
      secondPositive: true,
      secondOpposite: false,
      staleFirstAsSecond: false,
    });
    expect(primingPipelines, 'observer priming must not conceal a cold program from first use').toEqual([]);
    stage = 'first-live';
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
    const light = test.info().outputPath('native-first-live.json');
    await stopTrace(app, light);
    tracing = false;
    const made = pipelines(light);
    const staleControls = {
      first: liveFrameMatches(first.pixels, current.stamp),
      second: liveFrameMatches(second.pixels, current.stamp),
    };
    evidence('first-live', { chip, current, staleControls, descriptors: made });
    expect(staleControls).toEqual({ first: false, second: false });
    expect(made, 'the first live appearance made a GPU pipeline after native warm-up').toEqual([]);
  } finally {
    try {
      if (tracing) {
        try {
          const path = await stopTrace(app, test.info().outputPath('interrupted.json'));
          evidence('interrupted', { stage, path, descriptors: pipelines(path) });
        } catch (error) {
          console.log('DEPTH_NATIVE interrupted-trace-cleanup', String(error));
        }
      }
    } finally {
      await app.close();
    }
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
      const snapshot = () => {
        const current = document.getAnimations();
        const count = current.filter(
          (animation) =>
            animation instanceof CSSAnimation && animation.animationName === 'live-surface-drift',
        ).length;
        return {
          count,
          samples: animations.map((animation, index) => {
            const target = (animation.effect as KeyframeEffect).target;
            return {
              index,
              state: animation.playState,
              pending: animation.pending,
              time: animation.currentTime,
              start: animation.startTime,
              timeline: document.timeline.currentTime,
              present: current.includes(animation),
              target:
                target instanceof Element
                  ? {
                      tag: target.tagName,
                      testid: target.getAttribute('data-testid'),
                      strip: target.hasAttribute('data-strip'),
                    }
                  : null,
            };
          }),
        };
      };
      const phases: unknown[] = [];
      const observer = new MutationObserver((records) =>
        phases.push({
          at: performance.now(),
          records: records.map((record) => ({ attribute: record.attributeName, previous: record.oldValue })),
          nativeVisible: document.documentElement.dataset['windowVisible'] ?? null,
          surfaces: document.documentElement.dataset['liveSurfaces'] ?? null,
          snapshot: snapshot(),
        }),
      );
      observer.observe(document.documentElement, {
        attributes: true,
        attributeOldValue: true,
        attributeFilter: ['data-window-visible', 'data-live-surfaces'],
      });
      return {
        snapshot,
        phases,
        stop: () => {
          observer.disconnect();
          if (previous) Object.defineProperty(document, 'visibilityState', previous);
          else Reflect.deleteProperty(document, 'visibilityState');
        },
      };
    });
    const before = await observed.evaluate((probe) => probe.snapshot());
    expect(before.count).toBe(before.samples.length);
    if (chip) {
      expect(before.count).toBeGreaterThan(0);
      await expect
        .poll(() =>
          observed.evaluate((probe, count) => {
            const current = probe.snapshot();
            return (
              current.count === count &&
              current.samples.length === count &&
              current.samples.every(
                (sample) => sample.present && sample.state === 'running' && !sample.pending,
              )
            );
          }, before.count),
        )
        .toBe(true);
      await expect
        .poll(() => observed.evaluate((probe) => probe.snapshot().samples.map((sample) => sample.time)))
        .not.toEqual(before.samples.map((sample) => sample.time));
    } else expect(before).toEqual({ count: 0, samples: [] });
    const window = await app.browserWindow(win);
    try {
      await window.evaluate((native: BrowserWindow) => native.hide());
      await expect.poll(() => window.evaluate((native: BrowserWindow) => native.isVisible())).toBe(false);
      await expect(win.locator('html')).toHaveAttribute('data-window-visible', 'no');
      expect(await win.evaluate(() => document.visibilityState)).toBe('visible');
      await expect
        .poll(() => win.locator('html').getAttribute('data-live-surfaces'))
        .toBe(chip ? 'paused' : null);
      // Preserve the original separate play-state/getKeyframes read, then the original frozen-time read.
      const originalStates = await win.evaluate(() =>
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation instanceof CSSAnimation && animation.animationName === 'live-surface-drift',
          )
          .map((animation) => ({
            state: animation.playState,
            frames: (animation.effect as KeyframeEffect).getKeyframes(),
          })),
      );
      for (const sample of originalStates) expect(sample.state).toBe('paused');
      const baseline = await observed.evaluate((probe) => probe.snapshot());
      const frozen = baseline.samples.map((sample) => sample.time);
      evidence('hide-baseline', {
        before,
        baseline,
        phases: await observed.evaluate((probe) => probe.phases),
      });
      expect(baseline.count).toBe(before.count);
      expect(baseline.samples.map((sample) => sample.index)).toEqual(
        before.samples.map((sample) => sample.index),
      );
      for (const sample of baseline.samples) expect(sample.present).toBe(true);
      let baselineFailure: Error | undefined;
      try {
        await holdStill(
          async () => {
            const current = await observed.evaluate((probe) => probe.snapshot());
            return (
              current.count === before.count &&
              current.samples.length === before.count &&
              current.samples.every((sample) => sample.present) &&
              JSON.stringify(current.samples.map((sample) => sample.time)) === JSON.stringify(frozen)
            );
          },
          1500,
          'the original post-hide sample retains exact frozen times',
        );
      } catch (error) {
        baselineFailure =
          error instanceof Error ? error : new Error('The original native hold failed', { cause: error });
        evidence('original-hold-failed', { message: baselineFailure.message });
      }
      await expect
        .poll(() =>
          observed.evaluate((probe, count) => {
            const current = probe.snapshot();
            return (
              current.count === count &&
              current.samples.length === count &&
              current.samples.every(
                (sample) => sample.present && sample.state === 'paused' && !sample.pending,
              )
            );
          }, before.count),
        )
        .toBe(true);
      const settled = await observed.evaluate((probe) => probe.snapshot());
      evidence('settled-pause', { baselineFailed: baselineFailure !== undefined, settled });
      await holdStill(
        async () => {
          const current = await observed.evaluate((probe) => probe.snapshot());
          return (
            current.count === before.count &&
            current.samples.length === before.count &&
            current.samples.every(
              (sample) => sample.present && sample.state === 'paused' && !sample.pending,
            ) &&
            JSON.stringify(current.samples.map((sample) => sample.time)) ===
              JSON.stringify(settled.samples.map((sample) => sample.time))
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
            observed.evaluate((probe, count) => {
              const current = probe.snapshot();
              return (
                current.count === count &&
                current.samples.length === count &&
                current.samples.every(
                  (sample) => sample.present && sample.state === 'running' && !sample.pending,
                )
              );
            }, before.count),
          )
          .toBe(true);
        const resumed = await observed.evaluate((probe) => probe.snapshot());
        await expect
          .poll(() =>
            observed.evaluate((probe, baseline) => {
              const current = probe.snapshot();
              return (
                current.count === baseline.count &&
                current.samples.length === baseline.count &&
                current.samples.every((sample, index) => {
                  const previous = baseline.samples[index]?.time;
                  return (
                    sample.present &&
                    sample.state === 'running' &&
                    !sample.pending &&
                    typeof sample.time === 'number' &&
                    typeof previous === 'number' &&
                    sample.time > previous
                  );
                })
              );
            }, resumed),
          )
          .toBe(true);
      } else expect(await observed.evaluate((probe) => probe.snapshot())).toEqual({ count: 0, samples: [] });
      if (baselineFailure) throw baselineFailure;
    } finally {
      try {
        evidence(
          'hide-final',
          await observed.evaluate((probe) => ({ snapshot: probe.snapshot(), phases: probe.phases })),
        );
      } finally {
        try {
          await observed.evaluate((probe) => probe.stop());
        } finally {
          await observed.dispose();
          await window.dispose();
        }
      }
    }
  } finally {
    await app.close();
  }
});
