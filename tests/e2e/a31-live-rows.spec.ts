import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { PageGlobals } from './helpers';
import { importAndGetIds, launchApp, letTimePass, operatorPage, operatorReady, slidesOf } from './helpers';
import { KIRTAN, PLAYLIST, setUpPlaceholderShow } from './placeholder-show';
import { makeTestTone, makeTestVideo } from './test-media';
import { sizeOperatorWindow } from './window-size';

/*
 * alpha.31, Pro Mode's LIVE in a small window with a video and a sound both playing: each of its lower rows has room for
 * one key, and shows it whole. The 15 s keys lost their foot there, and a fade lay over half of Pause. A tool opened
 * and closed there moves nothing anyone presses but those rows.
 */
test('Pause and Back 15 s are whole, with no fade over them, while a video and a sound play in a small window', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    const dir = mkdtempSync(join(tmpdir(), 'drashti-live-rows-'));
    const [videoId = '', soundId = ''] = await importAndGetIds(win, [
      await makeTestVideo(win, join(dir, 'Placeholder clip.webm'), { seconds: 12, hue: 30 }),
      makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 60 }),
    ]);
    await win.evaluate(
      async ([videoId, soundId]) => {
        const { engine } = (globalThis as PageGlobals).drashti;
        await engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fill', loop: true },
        });
        await engine.dispatch({
          type: 'playAudio',
          audio: {
            id: 'placeholder-tone',
            title: 'Placeholder tone',
            mediaId: soundId,
            volume: 0,
            loop: true,
          },
        });
      },
      [videoId, soundId] as const,
    );
    const rows = win.locator('.arrangement-live [data-live-lower]');
    await expect(rows.nth(1).getByRole('button').first()).toBeVisible();
    for (const [width, height] of [
      [1024, 700],
      [1280, 720],
    ] as const) {
      await sizeOperatorWindow(app, win, { width, height });
      await letTimePass(win, 300, 'LIVE’s rows in their new room');
      const still = () =>
        win.evaluate(() =>
          ['live-preview', 'show-back', 'show-next', 'show-oops', 'sound-levels'].map((id) => {
            const box = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
            return `${id} ${String(box?.top)} ${String(box?.bottom)}`;
          }),
        );
      const before = await still();
      const tool = win.getByTestId('tool-rail-timers');
      for (const open of [true, false]) {
        await tool.click();
        await expect(win.getByTestId('on-screen-list')).toHaveCount(open ? 0 : 1);
        await letTimePass(win, 300, open ? 'the tool open' : 'the tool shut again');
        expect(
          await still(),
          `Timers ${open ? 'open' : 'shut'} at ${String(width)} × ${String(height)}`,
        ).toEqual(before);
      }
      const found = await rows.evaluateAll((all) =>
        all.map((row) => {
          const key = row.querySelector('button')?.getBoundingClientRect();
          const room = row.getBoundingClientRect();
          const style = getComputedStyle(row);
          const fade =
            style.maskImage === 'none' ? 0 : parseFloat(style.getPropertyValue('--edge-bottom30')) || 0;
          return (
            key && {
              above: Math.max(0, room.top - key.top),
              under: Math.max(0, key.bottom - (room.bottom - fade)),
            }
          );
        }),
      );
      expect(
        found,
        `what is cut off or faded of each row’s first key at ${String(width)} × ${String(height)}`,
      ).toEqual([
        { above: 0, under: 0 },
        { above: 0, under: 0 },
      ]);
    }
  } finally {
    await app.close();
  }
});
