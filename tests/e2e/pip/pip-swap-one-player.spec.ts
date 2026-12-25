import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import type { PipPlace } from '../../../src/shared/engine/state';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { lighterCopySettled } from '../video-cue/lighter-copy';
import { drawPicture, engineState, plain } from '../helpers/shows/placeholder-slides';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * pip10 (alpha.27, A wave: the owner's "if the alpha.28 features get finished, ship them in 27"): a Swap put the box's
 * video in the main picture's place as a new video of the same file, which found its place from the keyframe before
 * it. A 4K with a keyframe every 5 s took 1.2 s on the dev Mac (9 Dec 2026, f3834b247), and since pip-swap-hold.spec.ts
 * each screen waited for it at the swap's middle: a second's stop. Now the box's own video is one player on each
 * screen, moved into the main picture at the swap's middle and back into the box at a Swap back
 * (render/pip-box/PipLayerView.tsx PipPlayerView), playing on: no new player, nothing loaded again. Swapped just before a
 * keyframe, the slowest place a new player could find. And the lead's two edges: a Swap pressed during a swap's
 * dissolve and the next one the moment the engine takes it (a screen may still be dissolving), and Take off just as
 * the video reaches the main picture: the one player back in its place or dropped with the box, never a frame of the
 * box's own picture seen without it. Generated media only. Quiet: outputs as windows.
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
  /**
   * Frames drawn with the box's own picture seen without a picture (its place in the box or the main picture seen,
   * no video there that has had its frame), or the player visible outside the places for it.
   */
  bad: string[];
  /** Frames looked at, from the first that found the player drawn at its place. */
  frames: number;
  /** The player found drawn at its place (a frame, not seeking): looked at from then on. */
  started: boolean;
  /** Set to stop looking. */
  done: boolean;
}

/** Where the box's player is on the hall's page now, and its time. */
const where = (hall: Page) =>
  hall.evaluate(() => {
    const w = (window as unknown as { __onePlayer: Watch }).__onePlayer;
    const v = w.player;
    if (!v) return { place: 'none', time: 0, length: 0, paused: true };
    const main = v.closest<HTMLElement>('[data-pip-main]')?.dataset['pipMain'];
    const slot = v.closest<HTMLElement>('[data-pip-slot]')?.dataset['pipSlot'];
    return {
      place: !v.isConnected ? 'gone' : slot ? `box:${slot}` : main ? `main:${main}` : 'other',
      time: v.currentTime,
      length: v.duration,
      paused: v.paused,
    };
  });

/**
 * The box's player is in `place` and plays on there: 0.3 s on, round the file's end too (a 10 s file loops), and
 * not back to an earlier place (a jump back would read as most of the file on).
 */
async function playsOn(hall: Page, place: string, what: string): Promise<void> {
  await expect.poll(async () => (await where(hall)).place, { timeout: 10_000 }).toBe(place);
  const was = await where(hall);
  const on = (now: { time: number; length: number }) =>
    (((now.time - was.time) % now.length) + now.length) % now.length;
  await expect.poll(async () => on(await where(hall)), { timeout: 10_000 }).toBeGreaterThan(0.3);
  expect(on(await where(hall)), `${what}: on from where it was, not back`).toBeLessThan(3);
  expect((await where(hall)).paused, what).toBe(false);
}

/** The made and loads counts, and the bad frames so far. */
const watched = (hall: Page) =>
  hall.evaluate(() => {
    const w = (window as unknown as { __onePlayer: Watch }).__onePlayer;
    return { made: w.made, loads: w.loads, bad: [...w.bad], frames: w.frames };
  });

/**
 * Every frame the hall drew since the player was marked: none with the box's own picture seen without its picture,
 * nor the player seen outside its places; and frames were drawn (a hidden window draws none: no pass for nothing).
 */
async function drewWell(hall: Page, label: string): Promise<void> {
  const looked = await watched(hall);
  await hall.evaluate(() => {
    (window as unknown as { __onePlayer: Watch }).__onePlayer.done = true;
  });
  console.log(
    `PIP-ONE ${label}: ${String(looked.frames)} frames looked at, ${String(looked.bad.length)} bad`,
  );
  expect(looked.frames, 'the hall drew frames to look at').toBeGreaterThan(60);
  expect(
    looked.bad.slice(0, 20),
    'frames with the box’s own picture seen without its picture, or the player seen outside its place',
  ).toEqual([]);
}

/**
 * The app with a 4K long-GOP video from Media in the box over a picture, playing on the hall's screen; the hall's
 * box player marked, and from here every video the page makes, any new load of the player, and every frame drawn.
 */
async function boxUp(name: string) {
  const { app } = await launchApp({ ...WINDOWED });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-one-'));
  const backdrop = await drawPicture(win, join(dir, `Placeholder ${name} backdrop.png`), plain('29,78,216'));
  const [backdropId = '', clipId = ''] = await importAndGetIds(win, [
    backdrop,
    longGop4k(join(dir, `Placeholder ${name} 4k.mp4`)),
  ]);
  // Drashti's word on the 4K's lighter playing copy before it goes up, while nothing is up to keep a copy waiting: on a
  // slow computer (CI's Windows) the box shows that copy once ready, never the 4K; elsewhere the 4K itself
  // (lighter-copy.ts: the idle scan or a check as the video lands could otherwise come before the showing, or after).
  await lighterCopySettled(win, clipId, 120_000);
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

  await hall.evaluate(() => {
    const v = document.querySelector<HTMLVideoElement>(
      '[data-testid="pip-box"] [data-pip-picture="media"] video',
    );
    const watch: Watch = { player: v, made: 0, loads: 0, bad: [], frames: 0, started: false, done: false };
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
    // Every frame: the box's own picture's places, seen (not ready unseen; the main picture's opacity over 0) with
    // a video that has had its frame (once at its place: a later jump shows that frame until it lands).
    const pictured = new WeakSet<HTMLVideoElement>();
    const seen = (el: HTMLElement | null): el is HTMLElement =>
      el !== null &&
      getComputedStyle(el).visibility !== 'hidden' &&
      (el.style.opacity === '' ? 1 : Number(el.style.opacity)) > 0;
    const drawn = (el: HTMLElement) => {
      const shown = el.querySelector('video');
      if (shown && shown.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !shown.seeking)
        pictured.add(shown);
      return shown !== null && pictured.has(shown);
    };
    const look = () => {
      if (watch.done) return;
      // From the first frame that finds the player drawn at its place: it has played there, but on a slow screen
      // (CI's Mac, its 4K decoded in software) it can be finding its place again (seeking) or waiting for data as
      // the look starts, its last frame shown (pip-swap-one-player:279 on trial5).
      const p = watch.player;
      if (!watch.started) {
        if (p?.isConnected === true && p.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !p.seeking) {
          pictured.add(p);
          watch.started = true;
        } else {
          requestAnimationFrame(look);
          return;
        }
      }
      watch.frames += 1;
      const t = String(Date.now());
      const box = document.querySelector<HTMLElement>('[data-testid="pip-box"] [data-pip-slot="source"]');
      const main = document.querySelector<HTMLElement>('[data-pip-main="source"]');
      if (seen(box) && !drawn(box)) watch.bad.push(`${t} box`);
      if (seen(main) && !drawn(main)) watch.bad.push(`${t} main`);
      if (
        p?.isConnected === true &&
        getComputedStyle(p).visibility !== 'hidden' &&
        p.closest('[data-pip-slot="source"], [data-pip-main="source"]') === null
      )
        watch.bad.push(`${t} stray`);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await expect
    .poll(() => hall.evaluate(() => (window as unknown as { __onePlayer: Watch }).__onePlayer.started), {
      timeout: 10_000,
      message: 'the box’s player drawing its picture in its place, looked at from then on',
    })
    .toBe(true);
  expect((await where(hall)).place).toBe('box:source');
  return { app, win, hall, inBox };
}

test('a Swap moves the box’s own video into the main picture and back, one player playing on: nothing loaded again (pip10)', async () => {
  test.setTimeout(180_000);
  const { app, win, hall, inBox } = await boxUp('one');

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
  await playsOn(hall, 'main:source', 'the player plays on in the main picture');

  // And back into the box at a Swap back.
  await dispatch(win, { type: 'swapPip' });
  await expect(hall.locator('[data-pip-main="source"]')).toHaveCount(0, { timeout: 10_000 });
  await playsOn(hall, 'box:source', 'the player plays on back in the box');

  const { made, loads } = await watched(hall);
  expect({ made, loads }, 'no new video on the page, the box’s player never loaded again').toEqual({
    made: 0,
    loads: 0,
  });
  await drewWell(hall, 'swap');
  await app.close();
});

test('a Swap pressed in a swap’s dissolve, the next the moment it is taken, and Take off just after a Swap: the box’s one player back in its place or off with the box, never seen without its picture (pip10)', async () => {
  test.setTimeout(240_000);
  const { app, win, hall } = await boxUp('edges');
  const swapped = async () => (await engineState(win)).layers.pip?.swapped;
  const still = hall.locator('[data-testid="pip-box"][data-pip-phase="still"]');

  // 1. Swap, and Swap again 300 ms on (past the middle, in the dissolve): the engine keeps the first (Session 51).
  const changedAt = async () => (await engineState(win)).layers.pip?.changed?.at ?? 0;
  await dispatch(win, { type: 'swapPip' });
  const first = await changedAt();
  await letTimePass(win, 300, 'the swap part-way, its main picture dissolving: a Swap pressed in it');
  await dispatch(win, { type: 'swapPip' });
  console.log(
    `PIP-ONE edges: a Swap in the dissolve ${(await changedAt()) === first ? 'kept the first' : 'was taken'}`,
  );
  await expect(still).toHaveCount(1, { timeout: 10_000 });
  await playsOn(
    hall,
    (await swapped()) ? 'main:source' : 'box:source',
    'after a Swap pressed in its dissolve, playing on where the engine has it',
  );

  // 2. Swap, and Swap again the moment the engine takes it: just as the first ends, while a screen may still be
  // dissolving or holding it.
  const before = await swapped();
  await dispatch(win, { type: 'swapPip' });
  const from = await changedAt();
  await letTimePass(
    win,
    440,
    'the swap nearly over: the next Swap pressed from here until the engine takes it',
  );
  let taken = from;
  for (let i = 0; i < 200 && taken === from; i++) {
    await dispatch(win, { type: 'swapPip' });
    taken = await changedAt();
  }
  console.log(`PIP-ONE edges: the second Swap taken +${String(taken - from)} ms after the first`);
  expect(taken, 'the second Swap was taken').toBeGreaterThan(from);
  expect(await swapped(), 'two swaps: as before').toBe(before);
  await expect(still).toHaveCount(1, { timeout: 10_000 });
  await playsOn(
    hall,
    before === true ? 'main:source' : 'box:source',
    'after a Swap and a Swap at its end, playing on where it was',
  );

  // 3. Swap back to the box if swapped, for a Swap from the box.
  if (await swapped()) await dispatch(win, { type: 'swapPip' });
  await expect.poll(swapped).toBe(false);
  await expect(still).toHaveCount(1, { timeout: 10_000 });
  await playsOn(hall, 'box:source', 'back in the box');
  const { made, loads } = await watched(hall);
  expect({ made, loads }, 'no new video on the page, the box’s player never loaded again').toEqual({
    made: 0,
    loads: 0,
  });

  // 4. Swap, and Take off as the video reaches the main picture (the main picture dissolving): it goes with the box.
  await dispatch(win, { type: 'swapPip' });
  await expect
    .poll(async () => (await where(hall)).place, { timeout: 10_000, intervals: [10] })
    .toBe('main:source');
  await dispatch(win, { type: 'hidePip' });
  await expect(hall.locator('[data-testid="pip-box"]')).toHaveCount(0, { timeout: 10_000 });
  // The main picture the background again, seen at once; no place for the box's own picture left.
  await expect(hall.locator('[data-pip-main="background"]:not([data-pip-ready])')).toHaveCount(1);
  await expect(hall.locator('[data-pip-main="source"]')).toHaveCount(0);
  await expect.poll(async () => (await where(hall)).place, { timeout: 10_000 }).toBe('gone');

  await drewWell(hall, 'edges');
  await app.close();
});
