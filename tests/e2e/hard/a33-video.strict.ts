import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CLIP_MS,
  HOLD_COLOUR,
  makeDeckFiles,
  standInDecks,
  STEP_COLOURS,
  writeDeck,
} from '../decks/deck-stand-in';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import {
  audienceScreen,
  dispatch,
  failVideo,
  installLooks,
  makeClip,
  OUT,
  SCREENS,
} from '../helpers/seeing/hall-looks';
import { canvasPixels, near } from '../helpers/seeing/pixels';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * alpha.33's hard tests of playing videos: one that says no length, one whose decoder goes as the next comes in, a
 * deck's hold that fails as it goes round, a very short one going round, and many put up one over the other.
 * Generated colours and tones only. Opt-in, with tests/settings/strict.playwright.config.ts.
 */

const ffmpeg = testFfmpeg();

const state = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);
const videoUp = (win: Page, mediaId: string, loop = false) =>
  dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop },
  });

/** The background's videos on a page: each one's file, state and place. */
const videosOn = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLVideoElement>('[data-layer="background"] video')].map((v) => ({
      id: v.dataset['mediaId'] ?? '',
      state: v.dataset['state'] ?? '',
      at: v.currentTime,
      paused: v.paused,
      seen: Number(getComputedStyle(v).opacity) === 1,
    })),
  );
/** The sounds playing in the audio player. */
const soundsOn = (app: ElectronApplication) => {
  const audio = app.windows().find((w) => w.url().includes('audio.html'));
  if (!audio) throw new Error('no sound player');
  return audio.evaluate(() =>
    [...document.querySelectorAll('audio')].map((a) => ({
      id: a.dataset['mediaId'] ?? '',
      at: a.currentTime,
      paused: a.paused,
    })),
  );
};

async function hallUp(): Promise<{ app: ElectronApplication; win: Page; hall: Page; dir: string }> {
  const { app } = await launchApp(SCREENS);
  const win = await operatorPage(app);
  await operatorReady(win);
  const { page: hall } = await audienceScreen(app, win);
  await installLooks(hall, OUT);
  return { app, win, hall, dir: mkdtempSync(join(tmpdir(), 'drashti-a33-video-')) };
}

test.beforeEach(() => {
  test.setTimeout(240_000);
  expect(ffmpeg, 'the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs)').not.toBeNull();
});

test('a recording that does not say how long it is plays at once, with its sound, and is made into one that does', async () => {
  const { app, win, hall, dir } = await hallUp();
  try {
    // Written to a pipe, FFmpeg cannot go back and say the length, as a recorder that was cut off never did.
    const made = spawnSync(
      ffmpeg ?? '',
      [
        ...['-hide_banner', '-loglevel', 'error'],
        ...['-f', 'lavfi', '-i', 'color=c=0xd9480f:s=320x180:r=30:d=20'],
        ...['-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=20'],
        ...[
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-f',
          'matroska',
          '-',
        ],
      ],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    expect(made.status, made.stderr.toString()).toBe(0);
    const file = join(dir, 'Placeholder cut off.mkv');
    writeFileSync(file, made.stdout);
    const [id = ''] = await importAndGetIds(win, [file]);
    await videoUp(win, id);
    await expect.poll(async () => (await videosOn(hall))[0]?.state, { timeout: 30_000 }).toBe('ready');
    const from = (await videosOn(hall))[0]?.at ?? 0;
    await letTimePass(win, 3000, 'how far it plays in this long');
    const [picture] = await videosOn(hall);
    console.log('A33-VIDEO no length:', JSON.stringify({ from, picture, sounds: await soundsOn(app) }));
    expect((picture?.at ?? 0) - from, 'its picture plays on').toBeGreaterThan(2);
    expect((await soundsOn(app))[0]?.at ?? 0, 'its sound plays on').toBeGreaterThan(2);
    // Taken off, it is made into one that says its length.
    await dispatch(win, { type: 'clearAll' });
    let copy = '';
    await expect
      .poll(
        async () => {
          const jobs = await win.evaluate(() => (globalThis as PageGlobals).drashti.media.conversions());
          const job = jobs.find((j) => j.mediaId === id);
          copy = job?.convertedId ?? '';
          return job?.state ?? 'none';
        },
        { timeout: 120_000, message: 'made into one that says its length, by itself' },
      )
      .toBe('done');
    await videoUp(win, copy);
    await expect
      .poll(
        async () => {
          const bg = (await state(win)).layers.background;
          return bg?.kind === 'media' ? Math.round((bg.durationMs ?? 0) / 1000) : null;
        },
        { timeout: 30_000 },
      )
      .toBe(20);
  } finally {
    await app.close();
  }
});

test('Next as the graphics stop: the next video comes, never the one that failed again in its place', async () => {
  const { app, win, hall, dir } = await hallUp();
  try {
    const [a = '', b = ''] = await importAndGetIds(win, [
      makeClip(join(dir, 'Placeholder first.mp4'), 'h264', 20, 300),
      makeClip(join(dir, 'Placeholder second.mp4'), 'h264', 20, 500),
    ]);
    await videoUp(win, a, true);
    await expect.poll(async () => (await videosOn(hall))[0]?.state, { timeout: 30_000 }).toBe('ready');
    // The second's file comes off a slow drive: 1.5 s before its video has it.
    await hall.evaluate((id) => {
      const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
      Object.defineProperty(HTMLMediaElement.prototype, 'src', {
        ...src,
        set(this: HTMLMediaElement, url: string) {
          if (url.includes(id)) setTimeout(() => src?.set?.call(this, url), 1500);
          else src?.set?.call(this, url);
        },
      });
    }, b);
    expect(await failVideo(hall, a)).toBe(true);
    await videoUp(win, b, true);
    await expect
      .poll(async () => (await videosOn(hall)).find((v) => v.id === b)?.state, { intervals: [20] })
      .toBe('loading');
    await app.evaluate(({ app: electronApp }) => {
      electronApp.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: 11 });
    });
    await letTimePass(win, 4000, 'the second’s file comes in');
    const on = await videosOn(hall);
    console.log('A33-VIDEO next as graphics stop:', JSON.stringify(on));
    expect(on.filter((v) => v.seen).map((v) => [v.id, v.state])).toEqual([[b, 'ready']]);
  } finally {
    await app.close();
  }
});

test('a deck’s hold that fails as it goes round: the step’s last frame, never black', async () => {
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    const files = await makeDeckFiles(win);
    const id = await writeDeck(win, 'Placeholder hold deck', standInDecks(files));
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    await dispatch(win, { type: 'goLive', presentationId: id, slideIndex: 0 });
    for (const _ of [1, 2]) {
      await letTimePass(win, CLIP_MS + 500, 'the step’s clip plays');
      await dispatch(win, { type: 'next' });
    }
    const middle = async () => (await canvasPixels(hall, [{ x: 960, y: 540 }]))[0];
    await expect.poll(async () => near(await middle(), [...HOLD_COLOUR]), { timeout: 20_000 }).toBe(true);
    await hall.evaluate(() => {
      const v = document.querySelector<HTMLVideoElement>('video[data-deck-video="hold"]');
      if (v) v.src = 'drashti-media://media/placeholder-gone';
    });
    await letTimePass(win, 1500, 'the hold has failed');
    const seen = await middle();
    console.log('A33-VIDEO hold failed:', JSON.stringify(seen));
    expect(near(seen, [...STEP_COLOURS[2].last]), `the hall shows ${JSON.stringify(seen)}`).toBe(true);
  } finally {
    await app.close();
  }
});

test('a video of a tenth of a second goes round for ten seconds, never black', async () => {
  const { app, win, hall, dir } = await hallUp();
  try {
    const [id = ''] = await importAndGetIds(win, [makeClip(join(dir, 'Placeholder tiny.mp4'), 'h264', 0.1)]);
    await videoUp(win, id, true);
    await expect.poll(async () => (await videosOn(hall))[0]?.state, { timeout: 30_000 }).toBe('ready');
    const bad: string[] = [];
    for (let i = 0; i < 40; i++) {
      await letTimePass(win, 250, 'it goes round');
      const px = (await canvasPixels(hall, [{ x: 960, y: 540 }]))[0];
      if (!near(px, [217, 72, 15], 45)) bad.push(`${String(i)}: ${JSON.stringify(px)}`);
    }
    expect(bad).toEqual([]);
  } finally {
    await app.close();
  }
});

test('sixty videos put up one over the other, 40 ms apart: the last plays, alone, its sound with it', async () => {
  const { app, win, hall, dir } = await hallUp();
  try {
    const ids = await importAndGetIds(
      win,
      [300, 400, 500].map((hz) => makeClip(join(dir, `Placeholder ${String(hz)}.mp4`), 'h264', 30, hz)),
    );
    await win.evaluate(async (ids) => {
      const { engine } = (globalThis as PageGlobals).drashti;
      for (let i = 0; i < 60; i++) {
        await engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId: ids[i % 3] ?? '', media: 'video', fit: 'fill', loop: true },
        });
        // eslint-disable-next-line no-restricted-syntax -- a hurried hand's presses, this far apart
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    }, ids);
    const last = ids[59 % 3] ?? '';
    await letTimePass(win, 5000, 'the last settles');
    const [videos, sounds] = await Promise.all([videosOn(hall), soundsOn(app)]);
    console.log('A33-VIDEO sixty:', JSON.stringify({ videos, sounds }));
    expect(videos).toMatchObject([{ id: last, state: 'ready', paused: false, seen: true }]);
    expect(sounds).toMatchObject([{ id: last, paused: false }]);
    expect(Math.abs((videos[0]?.at ?? 0) - (sounds[0]?.at ?? 99)), 'sound and picture together').toBeLessThan(
      0.5,
    );
  } finally {
    await app.close();
  }
});
