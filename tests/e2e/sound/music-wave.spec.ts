import { expect, test, type Page } from '@playwright/test';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  holdStill,
  importAndGetIds,
  launchApp,
  openSection,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { makeTestTone } from '../helpers/shows/test-media';

/*
 * The playing song's time line is its own shape (alpha.31, music/song-wave.ts): made once in the background, never while
 * anything is up beside the music, and kept with the media. The time under the mouse is said before any press.
 */

type Action = Parameters<PageGlobals['drashti']['engine']['dispatch']>[0];
const dispatch = (win: Page, action: Action) =>
  win.evaluate((a) => (globalThis as PageGlobals).drashti.engine.dispatch(a), action);

test('the song’s own shape is its time line, once nothing is up beside the music', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1440, height: 900 });
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-music-wave-'));
  const ids = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder song.wav'), { seconds: 100, hz: 330 }),
    makeTestTone(join(dir, 'Placeholder after it.wav'), { seconds: 60, hz: 440 }),
  ]);
  const list = await win.evaluate(async (ids) => {
    const { music } = (globalThis as PageGlobals).drashti;
    const made = await music.create('Before the sabha');
    if (!made.ok || !made.id) throw new Error('no list');
    await music.addTracks(made.id, ids, null);
    return made.id;
  }, ids);
  await openSection(win, 'audio');
  const kept = () => {
    try {
      return readdirSync(join(userData, 'media', 'video-analysis')).filter((f) => f.endsWith('-song-v1.json'))
        .length;
    } catch {
      return 0;
    }
  };
  // Something is up beside it: a plain line, and nothing is made.
  await dispatch(win, { type: 'showMessage', message: { id: 'beside', text: 'Placeholder message' } });
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 0), list);
  const line = win.getByTestId('music-time-bar');
  await expect(line).toBeVisible();
  await holdStill(
    async () => (await line.getAttribute('data-wave')) === null,
    1500,
    'no shape beside a show',
  );
  expect(kept()).toBe(0);

  await dispatch(win, { type: 'hideMessage', messageId: 'beside' });
  await expect(line).toHaveAttribute('data-wave', '', { timeout: 30_000 });
  const path = await line.locator('[data-time-wave="whole"] path').getAttribute('d');
  expect(path?.match(/M/gu)).toHaveLength(48);
  // The next song's is made ready too.
  await expect.poll(kept, { timeout: 30_000 }).toBe(2);

  // The time under the mouse, before any press; a press goes there, and the played part with it.
  const box = await line.boundingBox();
  if (!box) throw new Error('no time line');
  await win.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
  await expect(win.getByTestId('music-time-bar-over')).toHaveText('1:00');
  await win.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
  await expect.poll(async () => Number(await line.getAttribute('aria-valuenow'))).toBeGreaterThan(58);
  await win.mouse.move(4, 4);
  await expect(win.getByTestId('music-time-bar-over')).toHaveCount(0);
  const played = await line
    .locator('[data-time-wave="played"]')
    .evaluate((el) => Number(/inset\(0px ([\d.]+)%/u.exec(getComputedStyle(el).clipPath)?.[1]));
  expect(played).toBeLessThan(42);
  expect(played).toBeGreaterThan(20);
  await app.close();
});
