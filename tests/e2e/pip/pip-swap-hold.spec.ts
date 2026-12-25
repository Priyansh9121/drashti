import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import type { PipPlace } from '../../../src/shared/engine/state';
import {
  importAndGetIds,
  launchApp,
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
 * pip10 (alpha.27, the owner's review item 3, "Optimize Picture in Picture"): a Swap puts the box's video in the
 * main picture's place as a new video, which loads and finds its place in its file; it is shown from the swap's
 * middle. Measured on the dev Mac (9 Dec 2026), a 4K video a keyframe every 5 s had its first frame 1016 ms after
 * the swap began, so the hall's main picture dissolved into black and stayed black half a second. Now each screen
 * holds the swap just before its middle until its new pictures are drawn (at most 1.5 s, render/pip-box/pip.ts PIP_HOLD_MS).
 * Swapped just before a keyframe (the slowest place to find), every frame the hall draws is read: the box's video
 * in the main picture is never seen before it has its picture. Generated media only. Quiet: outputs as windows.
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
/** The longest a screen holds a swap for its pictures (render/pip-box/pip.ts PIP_HOLD_MS), and a frame's grace. */
const HOLD_MS = 1500;

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

/** A 4K H.264 video with a keyframe every 5 s (30 fps), as a camera's files have: slow to find a place in. */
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

interface Sample {
  t: number;
  /** The main picture's place for the box's own picture: on the page, seen (not ready unseen, opacity over 0). */
  slot: boolean;
  seen: boolean;
  /** Its video has had its picture: loaded at its place once (a later jump shows that frame until it lands). */
  drawn: boolean;
}

test('a Swap waits on each screen for the box’s video in the main picture’s place: never seen before it has its picture (pip10)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ ...WINDOWED });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-pip-hold-'));
  const backdrop = await drawPicture(win, join(dir, 'Placeholder hold backdrop.png'), plain('29,78,216'));
  const [backdropId = '', clipId = ''] = await importAndGetIds(win, [
    backdrop,
    longGop4k(join(dir, 'Placeholder hold 4k.mp4')),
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

  // Every frame the hall draws from here: the main picture's place for the box's own picture.
  await hall.evaluate(() => {
    const seen: Sample[] = [];
    (window as unknown as { __holdSamples: Sample[] }).__holdSamples = seen;
    const pictured = new WeakSet<HTMLVideoElement>();
    const look = () => {
      const slot = document.querySelector<HTMLElement>('[data-pip-main="source"]');
      const v = slot?.querySelector('video') ?? null;
      if (v && v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !v.seeking) pictured.add(v);
      seen.push({
        t: Date.now(),
        slot: slot !== null,
        seen:
          slot !== null &&
          getComputedStyle(slot).visibility !== 'hidden' &&
          (slot.style.opacity === '' ? 1 : Number(slot.style.opacity)) > 0,
        drawn: v !== null && pictured.has(v),
      });
      if (seen.length < 1200) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  // Swapped just before a keyframe (4.3 s to 4.7 s past one): the main picture's new video decodes from it.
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
  await expect
    .poll(() =>
      hall.locator('[data-pip-main="source"] video').evaluate((v: HTMLVideoElement) => v.readyState),
    )
    .toBeGreaterThanOrEqual(2);
  // The hall's frames as it shows them: the look above is asked for before the swap's own frame, so it sees a frame's
  // change at the next one, and the dissolve brings the box's video in from none. On a slow screen (CI's Windows,
  // rc6q) the checks above can pass before that, so wait for a frame that shows it before reading them.
  await expect
    .poll(
      () =>
        hall.evaluate(
          (from) =>
            (window as unknown as { __holdSamples: Sample[] }).__holdSamples.some(
              (s) => s.t >= from && s.seen,
            ),
          at,
        ),
      { timeout: 10_000, message: 'the swap goes on once its picture is there' },
    )
    .toBe(true);

  const samples = await hall.evaluate(() => (window as unknown as { __holdSamples: Sample[] }).__holdSamples);
  const during = samples.filter((s) => s.t >= at && s.slot);
  const firstDrawn = during.find((s) => s.drawn)?.t;
  const firstSeen = during.find((s) => s.seen)?.t;
  console.log(
    `PIP-HOLD swap at ${String(at)}: main picture's new video drawn at +${String((firstDrawn ?? NaN) - at)} ms, first seen at +${String((firstSeen ?? NaN) - at)} ms (${String(during.length)} frames)`,
  );
  // Never seen without its picture, within the longest hold.
  const blank = during.filter((s) => s.seen && !s.drawn && s.t - at < 250 + HOLD_MS);
  expect(
    blank.map((s) => `+${String(s.t - at)}`),
    'frames on which the main picture showed the box’s video before it had its picture',
  ).toEqual([]);
  expect(firstSeen, 'the swap goes on once its picture is there').toBeDefined();
  await app.close();
});
