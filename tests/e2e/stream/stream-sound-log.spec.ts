import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import { streamPage, streamSoundPage } from '../helpers/shows/stream-helpers';

/*
 * N11 (alpha.27): the stream's sound page has no React root to catch its faults, so an error thrown in it, or a
 * promise of its left rejected, goes to Drashti's log through app.renderError, the one app method its preload gives
 * it (stream-sound/main.ts). review3 left the built app's path to CI (n-review3-a27-soundlog.md: no e2e covers it):
 * here the page's own hooks, its bridge and Main's line. Generated devices; placeholder words only.
 */

const LINE = 'Render error in the stream’s sound page (uncaught): ';

test('the stream’s sound page sends an error thrown in it, and a promise of its left rejected, to the log', async () => {
  const { app, userData } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await win.getByTestId('open-stream').click();
    await streamPage(app);
    const sound = await streamSoundPage(app);
    // Its hooks are set as its module runs, before its load.
    await sound.waitForLoadState('load');
    const said = () =>
      logLines(userData)
        .filter((line) => line.includes(LINE))
        .map((line) => line.slice(line.indexOf(LINE) + LINE.length));
    expect(said()).toEqual([]);
    await sound.evaluate(() => {
      setTimeout(() => {
        throw new Error('Placeholder sound page fault');
      });
    });
    await expect.poll(said).toEqual(['Error: Placeholder sound page fault']);
    // Main writes a window's render errors a line every 10 s at most (main/logs/render-errors.ts), the next saying how many
    // it held: a rejection each second until that line comes, which says the last of them.
    await expect
      .poll(
        async () => {
          await sound.evaluate(() => {
            void Promise.reject(new Error('Placeholder sound page rejection'));
          });
          return said().length;
        },
        { timeout: 20_000, intervals: [1_000] },
      )
      .toBe(2);
    expect(said()[1]).toMatch(
      /^Error: Placeholder sound page rejection; \d+ more in this window since the last line$/u,
    );
  } finally {
    await app.close();
  }
});
