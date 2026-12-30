import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, outputPage, setUpScreen } from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';

/*
 * alpha.33: the warm-up drawn beside the show has no cap that hurries it (warm-up/warm-hurry.spec.ts is about that one).
 * So what is late must not hold it for good: with its pictures decoded only after 10 s, or with none of the page's idle
 * moments answered in time, every scene is still drawn at each of its moments, once, and the warm-up ends as drawn.
 */
const WITH_A_CHIP = { DRASHTI_TEST_GPU_COMPOSITING: 'enabled' };
const LATE_MS = 10_000;

/** In every page made from now on: each placeholder picture (a data: URL) decoded so late, every time it is asked. */
const picturesLate = (app: ElectronApplication, page: string) =>
  app.context().addInitScript(
    ({ lateMs, page }) => {
      if (!location.pathname.endsWith(page)) return;
      const own = Reflect.get(HTMLImageElement.prototype, 'decode');
      HTMLImageElement.prototype.decode = function decode(this: HTMLImageElement) {
        const decoded = own.call(this);
        if (!this.src.startsWith('data:')) return decoded;
        return decoded.then(
          () =>
            new Promise<void>((ready) => {
              window.setTimeout(ready, lateMs);
            }),
        );
      };
    },
    { lateMs: LATE_MS, page },
  );

/** In every page made from now on: the page is never idle, so an idle request is answered only at its own limit. */
const neverIdle = (app: ElectronApplication) =>
  app.context().addInitScript(() => {
    const own = window.requestIdleCallback.bind(window);
    window.requestIdleCallback = (callback, options) =>
      options?.timeout === undefined
        ? own(callback, options)
        : window.setTimeout(() => {
            callback({ didTimeout: true, timeRemaining: () => 0 });
          }, options.timeout);
  });

/** The lots a page's warm-up was drawn in, how many scenes they had, and its marks but those. */
const drawnOf = (page: Page, what: 'output' | 'live') =>
  page.evaluate((what) => {
    const marks = performance.getEntriesByType('mark');
    const lots = marks.filter(
      (m) => m.name === (what === 'live' ? 'drashti-warm-up:live-lot' : `drashti-warmed-lot:${what}`),
    );
    const scenes = lots.reduce(
      (all, m) => all + ((m as PerformanceMark).detail as { scenes: number }).scenes,
      0,
    );
    const begun = marks.find((m) => m.name === `drashti-warm-up:${what}`)?.startTime ?? Number.NaN;
    const end = marks.find((m) => m.name === `drashti-warm-up:${what}-end`)?.startTime ?? Number.NaN;
    return {
      lots: lots.length,
      scenes,
      tookMs: Math.round(end - begun),
      ends: marks
        .map((m) => m.name)
        .filter((name) =>
          new RegExp(`^drashti-warm-up:${what}-(?:end|cap|cut|error|unseen)$`, 'u').test(name),
        ),
    };
  }, what);

test('a hall screen whose warm-up’s pictures come late draws the show meanwhile, and still warms every scene up', async () => {
  test.setTimeout(420_000);
  /** How many scenes a hall screen's has: said by one whose pictures come at once. */
  const all: number[] = [];
  for (const late of [false, true]) {
    const { app, userData } = await launchApp({ ...WITH_A_CHIP, DRASHTI_WINDOWED_OUTPUTS: '1' });
    try {
      if (late) await picturesLate(app, '/output.html');
      const win = await operatorPage(app);
      await operatorReady(win);
      await setUpScreen(win);
      const out = await outputPage(app);
      const root = out.getByTestId('output-root');
      await expect(root, 'the show is drawn, whatever is late').toHaveAttribute('data-fonts', 'ready');
      await expect(root).toHaveAttribute('data-warm-up', 'done', { timeout: 90_000 });
      const drawn = await drawnOf(out, 'output');
      console.log(`WARM-LATE ${JSON.stringify({ what: 'hall', late, ...drawn })}`);
      expect(drawn.ends, 'drawn to its end').toEqual(['drashti-warm-up:output-end']);
      all.push(drawn.scenes);
      await expect
        .poll(() => logLines(userData).filter((l) => /Warm-up of output ".+": drew everything in/u.test(l)), {
          timeout: 15_000,
        })
        .toHaveLength(1);
      if (!late) continue;
      // Every scene drawn, so the stream's page opened now draws at once.
      await win.getByTestId('open-stream').click();
      const isStream = (p: Page) => p.url().includes('stream.html');
      const program =
        app.windows().find(isStream) ?? (await app.waitForEvent('window', { predicate: isStream }));
      await expect(program.getByTestId('program-root')).toHaveAttribute('data-warm-up', 'not-needed', {
        timeout: 60_000,
      });
    } finally {
      await app.close().catch(() => undefined);
    }
  }
  expect(all[0], 'scenes of a hall screen’s warm-up').toBeGreaterThan(100);
  expect(all[1], 'as many with its pictures late, each once').toBe(all[0]);
});

test('LIVE’s warm-up in a window that is never idle still draws every scene, and ends', async () => {
  test.setTimeout(420_000);
  const all: number[] = [];
  for (const busy of [false, true]) {
    const { app } = await launchApp(WITH_A_CHIP);
    try {
      if (busy) await neverIdle(app);
      const win = await operatorPage(app);
      if (busy) await win.reload();
      await operatorReady(win);
      await expect
        .poll(async () => (await drawnOf(win, 'live')).ends, { timeout: 90_000 })
        .toEqual(['drashti-warm-up:live-end']);
      await expect(win.locator('[data-testid="live-preview"] [data-warm-up]')).toHaveCount(0, {
        timeout: 15_000,
      });
      const drawn = await drawnOf(win, 'live');
      console.log(`WARM-LATE ${JSON.stringify({ what: 'live', busy, ...drawn })}`);
      all.push(drawn.scenes);
    } finally {
      await app.close().catch(() => undefined);
    }
  }
  expect(all[0], 'scenes of LIVE’s warm-up').toBeGreaterThan(100);
  expect(all[1], 'as many in a window that is never idle, each once').toBe(all[0]);
});
