import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { openToday } from './a31-cards';
import { neverMoves } from './every-frame';
import type { PageGlobals } from './helpers';
import { importAndGetIds, launchApp, operatorPage, operatorReady, slidesOf } from './helpers';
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
      const still = ['live-preview', 'show-back', 'show-next', 'show-oops', 'sound-levels'].map(
        (id) => `[data-testid="${id}"]`,
      );
      const tool = win.getByTestId('tool-rail-timers');
      for (const open of [true, false])
        await neverMoves(
          win,
          still,
          `Timers ${open ? 'open' : 'shut'} at ${String(width)} × ${String(height)}`,
          async () => {
            await tool.click();
            await expect(win.getByTestId('on-screen-list')).toHaveCount(open ? 0 : 1);
          },
        );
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

test('Messages opens with its field and Show in sight and clear, and keeps them there as a sound starts', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-tool-room-'));
    const [soundId = ''] = await importAndGetIds(win, [
      makeTestTone(join(dir, 'Placeholder tone.wav'), { seconds: 60 }),
    ]);
    await win.getByTestId('playlist-node').filter({ hasText: PLAYLIST }).click();
    await slidesOf(win, KIRTAN).nth(1).click();
    const row = win.getByTestId('message-row').first();
    const parts = ['live-preview', 'show-back', 'show-next', 'show-oops', 'sound-levels'].map(
      (id) => `[data-testid="${id}"]`,
    );
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1440, 831],
      [1024, 645],
    ] as const) {
      const at = `${String(width)} × ${String(height)}`;
      await sizeOperatorWindow(app, win, { width, height });
      await neverMoves(win, parts, `Messages opened at ${at}`, async () => {
        await win.getByTestId('tool-rail-messages').click();
        await expect(row).toBeVisible();
      });
      const seen = () =>
        row.evaluate((node) => {
          const box = node.closest('[data-testid="tool-drawer-scroll"]');
          const field = node.querySelector('input')?.getBoundingClientRect();
          const show = node.querySelector('[data-tool-use31] button')?.getBoundingClientRect();
          if (!box || !field || !show) throw new Error('no field or Show');
          const room = box.getBoundingClientRect();
          return {
            room: box.clientHeight,
            scrolled: box.scrollTop,
            over: Math.round(field.top - room.top),
            under: Math.round(room.top + box.clientHeight - show.bottom),
          };
        });
      // Its list is read as it opens, and the tool settles.
      await expect
        .poll(async () => (await seen()).under, `${at}: Show is in sight`)
        .toBeGreaterThanOrEqual(0);
      const opened = await seen();
      console.log('TOOL_ROOM', at, JSON.stringify(opened));
      expect(opened.over, `${at}: so is its field`).toBeGreaterThanOrEqual(0);
      const name = `messages-${String(width)}x${String(height)}`;
      await win.screenshot({ path: test.info().outputPath(`${name}.png`) });
      // The tool itself is not in this list: LIVE's row for the sound comes over it, and takes its room from its top.
      await neverMoves(
        win,
        [...parts, '[data-testid="notice-place"]'],
        `a sound started at ${at}`,
        async () => {
          await win.evaluate(
            (mediaId) =>
              (globalThis as PageGlobals).drashti.engine.dispatch({
                type: 'playAudio',
                audio: { id: 'placeholder-tone', title: 'Placeholder tone', mediaId, volume: 0, loop: true },
              }),
            soundId,
          );
          await expect(win.locator('.sound-desk [data-testid="time-bar-row"]')).toHaveCount(1);
        },
      );
      const sounding = await seen();
      console.log('TOOL_ROOM', at, 'a sound plays', JSON.stringify(sounding));
      expect(sounding.over, `${at}: its field is in sight as a sound plays`).toBeGreaterThanOrEqual(0);
      expect(sounding.under, `${at}: so is Show`).toBeGreaterThanOrEqual(0);
      await win.evaluate(() =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearLayer', layer: 'audio' }),
      );
      await win.getByTestId('tool-rail-messages').click();
      await expect(win.getByTestId('on-screen-list')).toBeVisible();
    }
  } finally {
    await app.close();
  }
});

test('Today’s Import… has its words as far in as its neighbours have theirs, in a small window too', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpPlaceholderShow(win);
    await openToday(win);
    await expect(win.locator('.today-quick > li')).toHaveCount(4);
    for (const width of [1024, 1440]) {
      await sizeOperatorWindow(app, win, { width, height: 831 });
      const starts = await win.locator('.today-quick > li > button').evaluateAll((all) =>
        all.map((tile) => {
          const walk = document.createTreeWalker(tile, NodeFilter.SHOW_TEXT);
          const words = document.createRange();
          while (walk.nextNode())
            if (walk.currentNode.textContent?.trim() && walk.currentNode.parentElement?.checkVisibility())
              break;
          words.selectNodeContents(walk.currentNode);
          return Math.round(words.getBoundingClientRect().left - tile.getBoundingClientRect().left);
        }),
      );
      expect(starts.length).toBe(4);
      expect(new Set(starts).size, `the words of ${String(starts)} at ${String(width)}`).toBe(1);
    }
  } finally {
    await app.close();
  }
});
