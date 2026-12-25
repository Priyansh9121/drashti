import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { makeTestVideo } from '../helpers/shows/test-media';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { cueReady } from '../helpers/shows/video-cue-helpers';

/*
 * bh-cue-main F2 (alpha.29, 16 Dec; the lead's ruling): a hall screen opened while a cue waits (a screen added, its
 * display connected, its window made again) warms its GPU up before it draws the show, black meanwhile, and only then
 * mounts the cued video whose first frame says the cue ready. A cue waited for that whole warm-up (up to its cap and
 * settle, ~19 s on a slow computer): Go refused, a playlist's crossfade late. As the stream's page since audm
 * (332cf1fc74), the hall says the cue ready at once while it warms up, and joins the show where the engine's clock is
 * once warm (render/video/playback.ts).
 */

const video = (page: Page, id: string) => page.locator(`video[data-media-id="${id}"]`).first();

/** Whether the hall draws the show yet: its root says so as the Scene mounts (output/main.tsx, data-fonts). */
const drawsShow = (hall: Page) =>
  hall
    .evaluate(
      () => document.querySelector('[data-testid="output-root"]')?.getAttribute('data-fonts') === 'ready',
    )
    .catch(() => false);

test('a hall screen opened while a cue waits says it ready as it warms up: Go is never held for its warm-up', async () => {
  // As on a computer with a graphics chip (O39), as bh-outputs.spec.ts and stream-warm.spec.ts start: where Chromium
  // draws without one (CI's Windows) a hall screen has no warm-up of its own (WU-1, warm-up.spec.ts) and draws the show
  // at once, so there is no warm-up here to say the cue through.
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_TEST_FAKE_DEVICES: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-cue-hall-'));
    const file = await makeTestVideo(win, join(dir, 'Placeholder red.webm'), {
      seconds: 20,
      hue: 0,
      tone: 440,
    });
    const [id = ''] = await importAndGetIds(win, [file]);
    expect((await dispatch(win, { type: 'cueVideo', mediaId: id })).ok).toBe(true);
    // Ready with no hall screen yet: LIVE's picture and the hall's sound player.
    await cueReady(win);
    const before = new Set((await snapshot(win)).videoCue?.required ?? []);

    await setUpScreen(win, 'Main Hall', 0);
    const opened = Date.now();
    const hall = await outputPage(app);
    // Each read takes whether the hall draws the show, the cue, then the hall again: the cue ready with the new hall
    // among its pages, the hall drawing no show on either side of that read, is said while it warms up. Whichever comes
    // first, that or the hall drawing the show, decides.
    const seen: { said: boolean | null; ms: number } = { said: null, ms: 0 };
    await expect
      .poll(
        async () => {
          const drewBefore = await drawsShow(hall);
          const cue = (await snapshot(win)).videoCue;
          const drewAfter = await drawsShow(hall);
          const hallIn = cue?.required.some((page) => !before.has(page)) ?? false;
          const ready = !!cue && !cue.error && cue.required.every((page) => cue.ready.includes(page));
          if (hallIn && ready && !drewBefore && !drewAfter) seen.said = true;
          else if (drewAfter) seen.said = false;
          seen.ms = Date.now() - opened;
          return seen.said !== null;
        },
        { message: 'the new hall says the cue or draws the show', intervals: [25], timeout: 30_000 },
      )
      .toBe(true);
    test.info().annotations.push({
      type: 'bh-cue-main F2',
      description: seen.said
        ? `the cue ready with the new hall in it ${String(seen.ms)} ms after the hall opened, the hall still warming up`
        : `the hall drew the show ${String(seen.ms)} ms after it opened, the cue not ready with it before then`,
    });
    expect(
      seen.said,
      `the cue waited for the new hall's warm-up (it drew the show ${String(seen.ms)} ms after it opened)`,
    ).toBe(true);

    // Go is not held: it goes while the hall still warms up, and once warm the hall plays it where the engine is.
    const cue = (await snapshot(win)).videoCue;
    if (!cue) throw new Error('No video cue');
    expect((await dispatch(win, { type: 'goVideoCue', cueId: cue.id })).ok).toBe(true);
    await outputReady(hall);
    test.info().annotations.push({
      type: 'bh-cue-main F2',
      description: `the hall drew the show ${String(Date.now() - opened)} ms after it opened`,
    });
    await expect(video(hall, id)).toHaveJSProperty('paused', false);
    await expect
      .poll(
        async () => {
          const [hallAt, liveAt] = await Promise.all([
            video(hall, id).evaluate((v: HTMLVideoElement) => v.currentTime),
            video(win, id).evaluate((v: HTMLVideoElement) => v.currentTime),
          ]);
          return Math.abs(hallAt - liveAt);
        },
        { message: 'the hall plays the cued video in step with LIVE once warm' },
      )
      .toBeLessThan(0.25);
  } finally {
    await app.close();
  }
});
