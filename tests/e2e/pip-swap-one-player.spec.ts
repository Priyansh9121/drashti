import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import type { PipPlace } from '../../src/shared/engine/state';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from './helpers';
import { drawPicture, engineState, plain } from './placeholder-slides';
import { testFfmpeg } from './stream-helpers';

/*
 * pip10 (alpha.27, A wave: the owner's "if the alpha.28 features get finished, ship them in 27"): a Swap put the box's
 * video in the main picture's place as a new video of the same file, which found its place from the keyframe before
 * it. A 4K with a keyframe every 5 s took 1.2 s on the dev Mac (9 Dec 2026, f3834b247), and since pip-swap-hold.spec.ts
 * each screen waited for it at the swap's middle: a second's stop. Now the box's own video is one player on each
 * screen, moved into the main picture at the swap's middle and back into the box at a Swap back
 * (render/PipLayerView.tsx PipPlayerView), playing on: no new player, nothing loaded again. Swapped just before a
 * keyframe, the slowest place a new player could find. Generated media only. Quiet: outputs as windows.
 */

const WINDOWED = { DRASHTI_WINDOWED_OUTPUTS: '1' };
const PLACE: PipPlace = {
  corner: 'bottom-right',
  x: 0,
  y: 0,
  size: 'medium',
  border: true,
  rounded: true,
  motion: 'fade',
};

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** A 4K H.264 video with a keyframe every 5 s (30 fps), as a camera's files have (as pip-swap-hold.spec.ts makes). */
function longGop4k(file: string): string {
  const ffmpeg = testFfmpeg();
  if (!ffmpeg) throw new Error('A test video needs the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs).');
  const graph =
    'color=c=0x15803d:s=3840x2160:r=30:d=10[bg];color=c=white:s=60x2160:r=30:d=10[bar];' +
    '[bg][bar]overlay=x=t*384:y=0:shortest=1,format=yuv420p[v]';
  execFileSync(ffmpeg, [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-filter_complex',
    graph,
    '-map',
    '[v]',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-g',
    '150',
    '-b:v',
    '8M',
    '-movflags',
    '+faststart',
    '-y',
    file,
  ]);
  return file;
}

/** What the hall's page did with the box's player from the moment it was marked. */
interface Watch {
  player: HTMLVideoElement | null;
  /** Videos put on the page since. */
  made: number;
  /** Its file loaded again or let go (loadstart, emptied). */
  loads: number;
}

/** Where the box's player is on the hall's page now, and its time. */
const where = (hall: Page) =>
  hall.evaluate(() => {
    const w = (window as unknown as { __onePlayer: Watch }).__onePlayer;
    const v = w.player;
    if (!v) return { place: 'none', time: 0, paused: true };
    const main = v.closest<HTMLElement>('[data-pip-main]')?.dataset['pipMain'];
    const slot = v.closest<HTMLElement>('[data-pip-slot]')?.dataset['pipSlot'];
    return {
      place: !v.isConnected ? 'gone' : slot ? `box:${slot}` : main ? `main:${main}` : 'other',
      time: v.currentTime,
      paused: v.paused,
    };
  });

test('a Swap moves the box’s own video into the main picture and back, one player playing on: nothing loaded again (pip10)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...WINDOWED });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-one-'));
  const backdrop = await drawPicture(win, join(dir, 'Placeholder one backdrop.png'), plain('29,78,216'));
  const [backdropId = '', clipId = ''] = await importAndGetIds(win, [
    backdrop,
    longGop4k(join(dir, 'Placeholder one 4k.mp4')),
  ]);
  await setUpScreen(win);
  const hall = await outputPage(app);
  await outputReady(hall);
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: backdropId, media: 'image', fit: 'fill', loop: false },
  });
  await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: clipId }, place: PLACE });
  const inBox = hall.locator('[data-testid="pip-box"] [data-pip-picture="media"] video');
  await expect
    .poll(() => inBox.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 30_000 })
    .toBeGreaterThan(0.5);

  // The box's player, marked; from here every video the hall's page makes, and any new load of the player.
  await hall.evaluate(() => {
    const v = document.querySelector<HTMLVideoElement>(
      '[data-testid="pip-box"] [data-pip-picture="media"] video',
    );
    const watch: Watch = { player: v, made: 0, loads: 0 };
    (window as unknown as { __onePlayer: Watch }).__onePlayer = watch;
    for (const type of ['loadstart', 'emptied'])
      v?.addEventListener(type, () => {
        watch.loads += 1;
      });
    const count = (n: Node) => {
      if (n === watch.player) return;
      if (n instanceof HTMLVideoElement) watch.made += 1;
      else if (n instanceof Element)
        for (const inner of n.querySelectorAll('video')) if (inner !== watch.player) watch.made += 1;
    };
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) count(n);
    }).observe(document, { childList: true, subtree: true });
  });
  expect((await where(hall)).place).toBe('box:source');

  // Swapped just before a keyframe (4.3 s to 4.7 s past one), the slowest place a new player could find.
  await expect
    .poll(() => inBox.evaluate((v: HTMLVideoElement) => v.currentTime % 5), {
      timeout: 15_000,
      intervals: [20],
    })
    .toBeGreaterThan(4.3);
  await dispatch(win, { type: 'swapPip' });
  const at = (await engineState(win)).layers.pip?.changed?.at ?? 0;
  expect(at).toBeGreaterThan(0);
  await expect(hall.locator('[data-pip-main="source"]:not([data-pip-ready])')).toHaveCount(1, {
    timeout: 10_000,
  });
  await expect.poll(async () => (await where(hall)).place, { timeout: 10_000 }).toBe('main:source');
  console.log(
    `PIP-ONE swapped at ${String(at)}: in the main picture by +${String(Date.now() - at)} ms (page clock)`,
  );
  // Playing on in its new place.
  const swapped = await where(hall);
  await expect
    .poll(async () => (await where(hall)).time, { timeout: 10_000 })
    .toBeGreaterThan(swapped.time + 0.3);
  expect((await where(hall)).paused, 'the player plays on in the main picture').toBe(false);

  // And back into the box at a Swap back.
  await dispatch(win, { type: 'swapPip' });
  await expect(hall.locator('[data-pip-main="source"]')).toHaveCount(0, { timeout: 10_000 });
  await expect.poll(async () => (await where(hall)).place, { timeout: 10_000 }).toBe('box:source');
  const back = await where(hall);
  await expect
    .poll(async () => (await where(hall)).time, { timeout: 10_000 })
    .toBeGreaterThan(back.time + 0.3);
  expect((await where(hall)).paused, 'the player plays on back in the box').toBe(false);

  const watch = await hall.evaluate(() => {
    const w = (window as unknown as { __onePlayer: Watch }).__onePlayer;
    return { made: w.made, loads: w.loads };
  });
  expect(watch, 'no new video on the page, the box’s player never loaded again').toEqual({
    made: 0,
    loads: 0,
  });
  await app.close();
});
