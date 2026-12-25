import { expect, test } from '@playwright/test';
import type { PageGlobals } from '../helpers/helpers';
import { letTimePass } from '../helpers/helpers';
import { selectLiveTool } from '../helpers/seeing/live-tools';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import { setupVideoCue } from '../helpers/shows/video-cue-helpers';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';

/** The split's own counts (operator/live/live-tool-split.ts LiveSplitCount), kept only while this test sets them. */
interface Counts {
  callbacks: number;
  splits: number;
  ms: number;
}
type CountGlobals = PageGlobals & { drashtiLiveSplitCount?: Counts };

/**
 * The lead's condition on LIVE's split (16 Dec): LIVE changes all through a show (a video's time, a running timer), so
 * the split's observers must not work per frame. With a video playing in LIVE, its time bar and Background's skips up,
 * a timer for the audience counting down, and the split at its squeeze (1024 × 645, so it sets LIVE's height), on a
 * page four times slower: no more than one split a second while nothing's layout changes. And what one split costs
 * there, from LIVE's rows coming and going.
 */
test('Pro Mode at 1024 × 645, a video playing and a timer running in LIVE at 4× CPU: the split is quiet, at most one a second', async () => {
  test.setTimeout(120_000);
  const { app, win, ids } = await setupVideoCue();
  try {
    await sizeOperatorWindow(app, win, { width: 1024, height: 645 });
    await selectLiveTool(win, 'audio');
    expect(
      (
        await dispatch(win, {
          type: 'setBackground',
          background: { kind: 'media', mediaId: ids[0] ?? '', media: 'video', fit: 'fill', loop: true },
        })
      ).ok,
    ).toBe(true);
    await expect(win.locator('[data-testid="time-bar-row"][data-playing="background"]')).toBeVisible();
    const timerId = await win.evaluate(async () => {
      const made = await (globalThis as PageGlobals).drashti.timers.create({
        name: 'Placeholder starts in',
        kind: 'countdown',
        durationMs: 300_000,
        targetTime: null,
        allowsOverrun: false,
      });
      if (!made.ok) throw new Error(made.message);
      return made.id;
    });
    expect((await dispatch(win, { type: 'showAudienceTimer', timerId })).ok).toBe(true);
    expect((await dispatch(win, { type: 'startTimer', timerId })).ok).toBe(true);
    await expect(win.getByTestId('live-audience-timer')).toBeVisible();
    await expect
      .poll(
        async () => ((await snapshot(win)).timers.find((t) => t.id === timerId)?.startedAt ?? null) !== null,
      )
      .toBe(true);
    // At its squeeze, the split sets LIVE's height: the case where its work would show.
    await expect(win.locator('[data-arrangement-slot="live"]')).toHaveAttribute(
      'data-live-lower-scrolls',
      'true',
    );
    await letTimePass(win, 1000, 'LIVE settles');

    const cdp = await win.context().newCDPSession(win);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const count = () =>
      win.evaluate(() => {
        const g = globalThis as CountGlobals;
        const counted = g.drashtiLiveSplitCount ?? { callbacks: 0, splits: 0, ms: 0 };
        g.drashtiLiveSplitCount = { callbacks: 0, splits: 0, ms: 0 };
        return counted;
      });
    try {
      await count();
      await letTimePass(win, 10_000, 'a show running: the video playing, the timer counting down, at 4× CPU');
      const quiet = await count();
      // What one split costs at 4× CPU: LIVE's own row (the timer for the audience) going and coming, five times.
      for (let i = 0; i < 5; i++) {
        expect((await dispatch(win, { type: 'hideAudienceTimer' })).ok).toBe(true);
        await expect(win.getByTestId('live-audience-timer')).toHaveCount(0);
        expect((await dispatch(win, { type: 'showAudienceTimer', timerId })).ok).toBe(true);
        await expect(win.getByTestId('live-audience-timer')).toBeVisible();
      }
      const moving = await count();
      console.log(
        'live-tool-split-quiet',
        JSON.stringify({
          quiet: { ...quiet, msPerSplit: quiet.splits ? quiet.ms / quiet.splits : null },
          moving: { ...moving, msPerSplit: moving.splits ? moving.ms / moving.splits : null },
        }),
      );
      expect(quiet.splits, 'splits in 10 s of a running show (at most one a second)').toBeLessThanOrEqual(10);
      expect(quiet.callbacks, "the observers' callbacks in 10 s of a running show").toBeLessThanOrEqual(20);
      expect(moving.splits, 'LIVE’s row going and coming is heard').toBeGreaterThan(0);
      expect(moving.ms / moving.splits, 'one split at 4× CPU (ms)').toBeLessThan(8);
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await win.evaluate(() => {
        delete (globalThis as CountGlobals).drashtiLiveSplitCount;
      });
    }
  } finally {
    await app.close();
  }
});
