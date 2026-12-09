import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importAndGetIds, launchApp, letTimePass, operatorPage, operatorReady } from './helpers';
import {
  audienceScreen,
  backgroundUp,
  dispatch,
  installLooks,
  notices,
  OUT,
  SCREENS,
  shown,
  wallpaperAndPicture,
} from './hall-looks';
import { logLines } from './log-lines';
import { testFfmpeg } from './stream-helpers';

/*
 * Slow is not "cannot play" (Q60-51, the owner's "Yes, A" of 20 Nov 2026, from x52's A11: under a heavy load a file
 * that plays fine was taken off at 10 s as "damaged", the hall black under the picture-in-picture box meanwhile). A
 * video comes off only after 10 s with no progress at all; one still loading gets up to 30 s and is then said not to
 * have started in time, never damaged; the Wallpaper stays meanwhile, under the box too, never black. A first frame is
 * made slow by sending every file at a test pace (DRASHTI_TEST_MEDIA_PACE_BPS), stalled by holding every file back
 * (DRASHTI_TEST_MEDIA_DELAY_MS). One lossless frame of noise (a few MB) only; placeholder names.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

/**
 * Ten seconds at 1920 × 1080 whose first frame is noise of a few MB around the test video's orange in its middle (where
 * a look reads the screen: hall-looks.ts `shown`), and every frame after it the same (a few bytes each): H.264 High
 * 8-bit 4:2:0, which every player here decodes, so its first frame comes late at a slow pace and nothing else stops it.
 * (A lossless frame is High 4:4:4 Predictive, which this computer's player cannot draw: it came off at once as a file
 * that cannot play, so the first CI runs never reached the start watch: x47-1120-194410-66097. Noise alone in its
 * middle never read as the video's picture.)
 */
function bigFirstFrame(file: string): string {
  const r = spawnSync(
    ffmpeg ?? '',
    [
      ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
      ...[
        '-f',
        'lavfi',
        '-i',
        'nullsrc=s=1920x1080:r=25,geq=lum=random(1)*255:cb=128:cr=128,drawbox=x=760:y=336:w=400:h=300:color=0xd9480f:t=fill,trim=end_frame=1,loop=loop=249:size=1:start=0,setpts=N/25/TB',
      ],
      ...[
        '-frames:v',
        '250',
        '-c:v',
        'libx264',
        '-qp',
        '1',
        '-profile:v',
        'high',
        '-g',
        '250',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        file,
      ],
    ],
    { timeout: 120_000 },
  );
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return file;
}

/** The video made, and the pace (bytes a second) at which its file takes `seconds` to come. */
function slowVideo(seconds: number): { file: string; pace: string } {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-first-frame-'));
  const file = bigFirstFrame(join(dir, 'Placeholder slow start.mp4'));
  return { file, pace: String(Math.max(4096, Math.floor(statSync(file).size / seconds))) };
}

async function start(env: Record<string, string>) {
  const { app, userData } = await launchApp({ ...SCREENS, ...env });
  const win = await operatorPage(app);
  await operatorReady(win);
  const hall = await audienceScreen(app, win);
  await installLooks(hall.page, OUT);
  // Main's lines about videos (which page's word took one off, with what its watch saw), said by a failure.
  const mainSaid = (): string =>
    existsSync(join(userData, 'logs'))
      ? logLines(userData)
          .filter((l) => l.includes('A video'))
          .slice(-6)
          .join(' | ')
      : '(no log)';
  return { app, win, hall, mainSaid };
}

/**
 * Put the video up as the background: taken, and up, before any time is counted. It goes round, so its own end never
 * takes it off: by the show's time a 10 s video ends at 10 s, loaded or not, and with a wallpaper chosen it goes then
 * (When it ends, the Wallpaper: the default), which was all that took it off in every earlier run (x54-1121-023104-76071:
 * Main logged no video that could not play, on either system).
 */
async function upAsBackground(win: Page, mediaId: string): Promise<void> {
  const result = await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  expect(result.ok, 'the background is taken').toBe(true);
  expect(await backgroundUp(win), 'the video is up').toBe(mediaId);
}

/**
 * Every look at the hall until `until` says so, each a few hundred ms apart: what it showed. `times`, if given, gets
 * when each look began (ms since the epoch).
 */
async function looksUntil(
  win: Page,
  hall: Page,
  done: () => Promise<boolean>,
  ms: number,
  times?: number[],
): Promise<string[]> {
  const seen: string[] = [];
  const end = Date.now() + ms;
  while (Date.now() < end && !(await done())) {
    times?.push(Date.now());
    seen.push(await shown(hall, OUT));
    await letTimePass(win, 300, 'the hall looked at again');
  }
  return seen;
}

/*
 * The no-black probe (alpha.27, a-noblack): the test below saw one BLACK look between the Wallpaper and the video on
 * CI's Windows twice on 9 Dec (B's gate 48268564037, A's trial4 48278969160), the screen's black showing with the
 * Wallpaper gone and no frame of the video drawn. The Wallpaper goes once the video's slot is ready
 * (render/present-wait.ts): at a frame of it presented while shown (requestVideoFrameCallback), or 300 ms after it
 * held still (paused, at its end, or at rate 0: no new frame to come). Records only, nothing judged by them: the hall
 * page notes as it happens when the Wallpaper went and how the video stood then, and Main reads the hall window's
 * middle back as fast as it comes (as background-handover.spec.ts does). Said by a failure, and on one NOBLACK_PROBE
 * line each try.
 */

/** How the video stood (render/present-wait.ts holdsStill: `still`). */
interface VideoStand {
  paused: boolean;
  ended: boolean;
  rate: number;
  seeking: boolean;
  readyState: number;
  currentTime: number;
  opacity: string;
  still: boolean;
}

/** What the hall page noted, times in ms since `since` (ms since the epoch). */
interface HallProbe {
  since: number;
  /** The Wallpaper's pictures drawn as it began. */
  wallpapers: number;
  /** When the video's element came, and when it was first shown (computed opacity 1). */
  videoAt: number | null;
  shownAt: number | null;
  /** Its frames presented (its frame callbacks): all, and those while it was shown. */
  presented: number;
  presentedShown: number;
  /** The latest frame presented while shown. */
  lastShownFrameAt: number | null;
  /** The first frames presented: when, its opacity, and the frame's own presentedFrames and mediaTime. */
  frames: string[];
  /** Its own events as they came, with how it stood. */
  events: string[];
  /** When the Wallpaper went, and then: frames presented (all, while shown), the latest while shown, how it stood. */
  wallGoneAt: number | null;
  atGone: {
    presented: number;
    presentedShown: number;
    lastShownFrameAt: number | null;
    stand: VideoStand | null;
  } | null;
}

/** The hall page starts noting (HallProbe) for the video `video`, before it goes up. */
async function probeHall(hall: Page, video: string): Promise<void> {
  await hall.evaluate(
    ({ root, video }) => {
      const g = globalThis as { noblack?: HallProbe; noblackStop?: () => void };
      g.noblackStop?.();
      const scene = document.querySelector(root);
      if (!scene) throw new Error('no output root');
      const wallpapers = () => scene.querySelectorAll('[data-layer="wallpaper-picture"]').length;
      const since = Date.now();
      const p: HallProbe = {
        since,
        wallpapers: wallpapers(),
        videoAt: null,
        shownAt: null,
        presented: 0,
        presentedShown: 0,
        lastShownFrameAt: null,
        frames: [],
        events: [],
        wallGoneAt: null,
        atGone: null,
      };
      g.noblack = p;
      const now = () => Date.now() - since;
      const standOf = (v: HTMLVideoElement): VideoStand => ({
        paused: v.paused,
        ended: v.ended,
        rate: v.playbackRate,
        seeking: v.seeking,
        readyState: v.readyState,
        currentTime: v.currentTime,
        opacity: getComputedStyle(v).opacity,
        still: (v.paused || v.ended || v.playbackRate === 0) && !v.seeking && v.readyState >= 2,
      });
      const said = (s: VideoStand) =>
        `${s.paused ? 'paused' : 'playing'} rate ${String(s.rate)}${s.seeking ? ' seeking' : ''}${
          s.ended ? ' ended' : ''
        } ready ${String(s.readyState)} at ${s.currentTime.toFixed(3)} opacity ${s.opacity}${s.still ? ' STILL' : ''}`;
      const EVENTS = [
        'loadedmetadata',
        'loadeddata',
        'canplay',
        'play',
        'playing',
        'waiting',
        'stalled',
        'seeking',
        'seeked',
        'ratechange',
        'pause',
        'ended',
      ];
      let element: HTMLVideoElement | null = null;
      const hook = (v: HTMLVideoElement) => {
        element = v;
        p.videoAt = now();
        for (const event of EVENTS)
          v.addEventListener(event, () => {
            if (p.events.length < 60) p.events.push(`${String(now())} ${event}: ${said(standOf(v))}`);
          });
        const presented = (_at: number, meta: { presentedFrames: number; mediaTime: number }) => {
          const opacity = getComputedStyle(v).opacity;
          p.presented++;
          if (opacity === '1') {
            p.presentedShown++;
            p.lastShownFrameAt = now();
          }
          if (p.frames.length < 30)
            p.frames.push(
              `${String(now())} opacity ${opacity} frame ${String(meta.presentedFrames)} at ${meta.mediaTime.toFixed(3)}`,
            );
          if (v.isConnected) v.requestVideoFrameCallback(presented);
        };
        v.requestVideoFrameCallback(presented);
      };
      const look = () => {
        const v = scene.querySelector<HTMLVideoElement>(`video[data-media-id="${video}"]`);
        if (v && v !== element) hook(v);
        if (v && p.shownAt === null && getComputedStyle(v).opacity === '1') p.shownAt = now();
        if (p.wallGoneAt === null && p.wallpapers > 0 && wallpapers() === 0) {
          p.wallGoneAt = now();
          p.atGone = {
            presented: p.presented,
            presentedShown: p.presentedShown,
            lastShownFrameAt: p.lastShownFrameAt,
            stand: v ? standOf(v) : null,
          };
        }
      };
      const watcher = new MutationObserver(look);
      watcher.observe(scene, { subtree: true, childList: true, attributes: true });
      look();
      g.noblackStop = () => {
        watcher.disconnect();
      };
    },
    { root: OUT, video },
  );
}

/** What the hall page noted by now (and it stops noting). */
const hallProbe = (hall: Page): Promise<HallProbe | null> =>
  hall
    .evaluate(() => {
      const g = globalThis as { noblack?: HallProbe; noblackStop?: () => void };
      g.noblackStop?.();
      return g.noblack ?? null;
    })
    .catch(() => null);

/**
 * Main's own readback of the hall window's middle (where `shown` looks), as fast as it comes, until stopped
 * (stopReadBack) or `ms` gone: each change of what it reads (VIDEO, WALL, BLACK or OTHER, as `shown` tells them), as
 * "ms-since-`since` WHAT r,g,b", then how many reads in all.
 */
function readBack(
  app: ElectronApplication,
  hall: Page,
  at: { x: number; y: number },
  since: number,
  ms: number,
): Promise<string[]> {
  return app
    .evaluate(
      async ({ BrowserWindow }, { url, at, since, ms }) => {
        const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL() === url);
        if (!w) return ['no hall window'];
        const g = globalThis as { noblackReadStop?: boolean };
        g.noblackReadStop = false;
        // Read afresh at each turn: stopReadBack sets it from another evaluate meanwhile.
        const stopped = () => g.noblackReadStop === true;
        const near = (rgb: number[], to: number[], within: number) =>
          to.every((c, i) => Math.abs((rgb[i] ?? -999) - c) <= within);
        const what = (rgb: number[]) =>
          near(rgb, [217, 72, 15], 45)
            ? 'VIDEO'
            : near(rgb, [30, 58, 138], 40)
              ? 'WALL'
              : near(rgb, [0, 0, 0], 12)
                ? 'BLACK'
                : 'OTHER';
        const out: string[] = [];
        let last = '';
        let reads = 0;
        const end = Date.now() + ms;
        while (Date.now() < end && !stopped() && !w.isDestroyed()) {
          const b = (await w.webContents.capturePage({ x: at.x, y: at.y, width: 2, height: 2 })).toBitmap();
          reads++;
          const rgb = [b[2] ?? -1, b[1] ?? -1, b[0] ?? -1];
          const seen = what(rgb);
          if (seen !== last && out.length < 200)
            out.push(`${String(Date.now() - since)} ${seen} ${rgb.join(',')}`);
          last = seen;
        }
        out.push(`${String(Date.now() - since)} END ${String(reads)} reads`);
        return out;
      },
      { url: hall.url(), at, since, ms },
    )
    .catch((e: unknown) => [`readback failed: ${String(e)}`]);
}

/** Main's readback stopped (readBack). */
const stopReadBack = (app: ElectronApplication): Promise<void> =>
  app
    .evaluate(() => {
      (globalThis as { noblackReadStop?: boolean }).noblackReadStop = true;
    })
    .catch(() => undefined);

/** The middle of the hall's scene, where `shown` looks (CSS pixels). */
async function middleOf(hall: Page): Promise<{ x: number; y: number }> {
  const at = await hall.evaluate((root) => {
    const scene = document.querySelector(`${root} [data-testid="scene"]`)?.getBoundingClientRect();
    return scene
      ? { x: Math.round(scene.left + scene.width / 2), y: Math.round(scene.top + scene.height * 0.45) }
      : null;
  }, OUT);
  expect(at, 'the hall’s scene').not.toBeNull();
  return at ?? { x: 0, y: 0 };
}

test('a video that still loads is not taken off at 10 s: the Wallpaper meanwhile, never black, then it plays, and nobody is told it failed', async () => {
  test.setTimeout(180_000);
  const video = slowVideo(18);
  const { app, win, hall, mainSaid } = await start({ DRASHTI_TEST_MEDIA_PACE_BPS: video.pace });
  try {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-first-frame-wall-'));
    await wallpaperAndPicture(win, dir);
    await expect.poll(() => shown(hall.page, OUT), { timeout: 30_000 }).toBe('WALL');
    const [id = ''] = await importAndGetIds(win, [video.file]);
    expect(id).not.toBe('');
    // The no-black probe (above): the hall page's notes and Main's readback, from before the video goes up.
    await probeHall(hall.page, id);
    const since = Date.now();
    const native = readBack(app, hall.page, await middleOf(hall.page), since, 75_000);
    const times: number[] = [];
    let went = 0;
    let seen: string[] = [];
    try {
      await upAsBackground(win, id);
      went = Date.now();
      seen = await looksUntil(
        win,
        hall.page,
        async () => (await shown(hall.page, OUT)) === 'VIDEO',
        60_000,
        times,
      );
    } finally {
      await stopReadBack(app);
    }
    // Main's readback done before anything is judged (a failure closes the app under it otherwise).
    const readback = await native;
    const probe = await hallProbe(hall.page);
    const records = JSON.stringify({
      went: went - since,
      looks: seen.map((s, i) => `${String((times[i] ?? since) - since)} ${s}`),
      hall: probe,
      main: readback,
    });
    console.log(`NOBLACK_PROBE ${records}`);
    await test.info().attach('noblack-probe.json', { body: records, contentType: 'application/json' });
    expect(seen, `never black while it started; the probe: ${records}`).not.toContain('BLACK');
    expect(await shown(hall.page, OUT), `it plays once its first frame comes; Main: ${mainSaid()}`).toBe(
      'VIDEO',
    );
    expect(
      Date.now() - went,
      'its first frame came after 10 s (the old bound would have taken it off)',
    ).toBeGreaterThan(10_000);
    expect(await backgroundUp(win)).toBe(id);
    expect((await notices(win)).filter((n) => n.includes('could not'))).toEqual([]);
  } finally {
    await app.close();
  }
});

test('while the hall waits for a video’s first frame (the owner’s QA23-HALLDROP-1 (a), “Words during the wait”), LIVE says “Starting on the screen …” from about 2 s after it went up, and the line goes once the hall draws it', async () => {
  test.setTimeout(180_000);
  const video = slowVideo(12);
  const { app, win, hall, mainSaid } = await start({ DRASHTI_TEST_MEDIA_PACE_BPS: video.pace });
  try {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-first-frame-words-'));
    await wallpaperAndPicture(win, dir);
    await expect.poll(() => shown(hall.page, OUT), { timeout: 30_000 }).toBe('WALL');
    const [id = ''] = await importAndGetIds(win, [video.file]);
    expect(id).not.toBe('');
    await upAsBackground(win, id);
    const line = win.getByTestId('live-starting');
    await expect(line, `LIVE says it is starting there; Main: ${mainSaid()}`).toContainText(
      `Starting on the screen “${hall.name}”…`,
      { timeout: 10_000 },
    );
    await expect.poll(() => shown(hall.page, OUT), { timeout: 60_000, message: 'it plays' }).toBe('VIDEO');
    await expect(line, 'the line goes once the hall draws it')
      .toHaveCount(0, { timeout: 10_000 })
      .catch(async (e: unknown) => {
        // What Main and the hall's videos said by then, for the failure's words.
        const videos = await hall.page.evaluate(() =>
          [...document.querySelectorAll('video')]
            .map(
              (v) =>
                `${v.dataset['mediaId'] ?? '?'} ready ${String(v.readyState)} ${v.dataset['state'] ?? ''}`,
            )
            .join(' | '),
        );
        throw new Error(`${String(e)}\nMain: ${mainSaid()}\nThe hall's videos: ${videos}`);
      });
    expect((await notices(win)).filter((n) => n.includes('could not'))).toEqual([]);
  } finally {
    await app.close();
  }
});

test('a video still loading with no first frame by 30 s comes off then, said not to have started in time, never damaged; the Wallpaper meanwhile', async () => {
  test.setTimeout(180_000);
  const video = slowVideo(60);
  const { app, win, hall, mainSaid } = await start({ DRASHTI_TEST_MEDIA_PACE_BPS: video.pace });
  try {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-first-frame-wall-'));
    await wallpaperAndPicture(win, dir);
    await expect.poll(() => shown(hall.page, OUT), { timeout: 30_000 }).toBe('WALL');
    const [id = ''] = await importAndGetIds(win, [video.file]);
    await upAsBackground(win, id);
    const went = Date.now();
    const seen = await looksUntil(win, hall.page, async () => (await backgroundUp(win)) !== id, 60_000);
    const after = Date.now() - went;
    expect(seen, 'never black while it tried to start').not.toContain('BLACK');
    expect(await backgroundUp(win), 'taken off').not.toBe(id);
    expect(after, `not before 30 s, while it still loaded; Main: ${mainSaid()}`).toBeGreaterThan(29_000);
    expect(after, 'soon after 30 s').toBeLessThan(40_000);
    await expect
      .poll(() => notices(win), { timeout: 10_000 })
      .toContainEqual(expect.stringContaining('could not start in time'));
    expect((await notices(win)).some((n) => n.includes('damaged'))).toBe(false);
  } finally {
    await app.close();
  }
});

test('a video with no progress at all still comes off at 10 s, as before', async () => {
  test.setTimeout(180_000);
  const video = slowVideo(1);
  const { app, win } = await start({ DRASHTI_TEST_MEDIA_DELAY_MS: '60000' });
  try {
    const [id = ''] = await importAndGetIds(win, [video.file]);
    await upAsBackground(win, id);
    const went = Date.now();
    await expect.poll(() => backgroundUp(win), { timeout: 30_000 }).not.toBe(id);
    const after = Date.now() - went;
    expect(after, 'not before 10 s').toBeGreaterThan(9000);
    expect(after, 'soon after 10 s').toBeLessThan(20_000);
  } finally {
    await app.close();
  }
});

test('with the picture-in-picture box up, the hall under it shows the Wallpaper until the background’s first frame, never black; swapped, the box’s own picture', async () => {
  test.setTimeout(180_000);
  const video = slowVideo(18);
  const { app, win, hall } = await start({ DRASHTI_TEST_MEDIA_PACE_BPS: video.pace });
  try {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-first-frame-wall-'));
    const pictureId = await wallpaperAndPicture(win, dir);
    const scene = hall.page.getByTestId('scene');
    await expect(scene).toHaveAttribute('data-nothing-up', 'wallpaper', { timeout: 30_000 });
    expect((await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: pictureId } })).ok).toBe(
      true,
    );
    const [id = ''] = await importAndGetIds(win, [video.file]);
    await upAsBackground(win, id);
    // The background's first frame pending: the Wallpaper under the box, as with no box.
    await letTimePass(win, 3000, 'the background is loading');
    await expect(scene).toHaveAttribute('data-pip', 'up');
    await expect(scene).toHaveAttribute('data-nothing-up', 'wallpaper');
    // Swapped: the box's own picture is in the background's place, so nothing-up is not drawn over it.
    expect((await dispatch(win, { type: 'swapPip' })).ok).toBe(true);
    await expect(scene).toHaveAttribute('data-pip', 'swapped');
    await expect(scene).not.toHaveAttribute('data-nothing-up', /./u);
  } finally {
    await app.close();
  }
});
