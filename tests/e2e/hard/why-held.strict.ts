import { expect, test, type Page } from '@playwright/test';
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';

/*
 * Why Pro/Simple and the colours hold the window (alpha.32): each change on this Mac as it is, with the page's own
 * processor profile and Chromium's trace of its styles, layout and paint, in the folder of A31_OUT, `why/`.
 */
const dir = join(dirname(process.env['A31_OUT'] ?? 'test-results/why.jsonl'), 'why');

test('why the whole window’s changes are slow', async () => {
  test.setTimeout(240_000);
  mkdirSync(dir, { recursive: true });
  // The profile says places in the built scripts: they are kept beside it.
  const scripts = join(process.env['DRASHTI_E2E_APP_DIR'] ?? '.', 'out/renderer/assets');
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  for (const file of readdirSync(scripts))
    if (file.endsWith('.js') && !file.includes('worker'))
      copyFileSync(join(scripts, file), join(dir, 'scripts', file));
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_MOTION_AT_START: 'lively',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.emulateMedia({ reducedMotion: 'no-preference' });
  await setUpScreen(win, 'Main Hall', 0);
  await outputReady(await outputPage(app));
  await letTimePass(win, 10_000, 'the start is over');
  const cdp = await app.context().newCDPSession(win);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  const build = process.env['A31_BUILD'] ?? 'this';
  const parts = (page: Page) => page.evaluate(() => document.querySelectorAll('*').length);
  const act = async (what: string, go: () => Promise<unknown>) => {
    await app.evaluate(async ({ contentTracing }) => {
      await contentTracing.startRecording({
        included_categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'],
        excluded_categories: ['*'],
      });
    });
    await cdp.send('Profiler.start');
    await go();
    await letTimePass(win, 1800, 'what it began');
    const { profile } = await cdp.send('Profiler.stop');
    const base = join(dir, `${build}-${what}`);
    writeFileSync(`${base}.cpuprofile`, JSON.stringify(profile));
    await app.evaluate(
      ({ contentTracing }, file) => contentTracing.stopRecording(file),
      `${base}.trace.json`,
    );
    console.log(`${what}: ${String(await parts(win))} parts`);
    await letTimePass(win, 1200, 'the trace is written');
  };
  const turn = () => win.locator('.console-mode-group').getByRole('button').first().dblclick();
  for (const round of [1, 2]) {
    await act(`simple-${String(round)}`, turn);
    await expect(win.getByTestId('simple-mode')).toBeVisible();
    await act(`pro-${String(round)}`, turn);
    await expect(win.getByTestId('simple-mode')).toHaveCount(0);
    for (const stop of ['Sunrise', 'Night']) {
      const at = win.getByTestId('day-switch').first().getByRole('radio', { name: stop, exact: true });
      await win.getByTestId('day-key').first().click();
      await at.hover();
      await letTimePass(win, 1200, 'the switch is open, the hand on it');
      await act(`${stop.toLowerCase()}-${String(round)}`, () => at.click({ timeout: 10_000 }));
      await win.mouse.move(700, 420);
      await expect(win.getByTestId('day-switch')).toHaveCount(0);
      await letTimePass(win, 700, 'the switch is closed');
    }
  }
  await app.close();
});
