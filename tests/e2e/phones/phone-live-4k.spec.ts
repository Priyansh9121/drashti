import type { CDPSession, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * The phone's live picture, sharp (alpha.28, a28-phone-4k; the owner, 11 Dec: "make sure that the phone live isnt
 * blurred, the video if 4k should show in 4k in phone"). A 4K video on the screens plays on the phone from its own file
 * at 3840 × 2160, through a link made for that phone and that video, in step with the hall, following Pause and a move
 * on the time bar; nothing of it is fetched without that link, and nothing once the video is off. A slide's picture is
 * drawn from at least as many pixels as the phone's screen has across it. The 4K video is made here by the bundled
 * FFmpeg into a folder of the computer's own temporary files; placeholder words only.
 *
 * DRASHTI_TEST_GPU_COMPOSITING=enabled: Drashti treats the computer as one with a graphics chip, as the owner's are, so
 * no lighter copy is made of the 4K video for the hall (the phone plays the original either way).
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg, 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

/** Where the before-and-after pictures go (a28-phone-4k's handover); none unless set. */
const PICTURES = process.env['DRASHTI_PHONE4K_PICTURES'] ?? '';
/** Which build the pictures are of ("before" or "after"). */
const LABEL = process.env['DRASHTI_PHONE4K_LABEL'] ?? 'after';

const VIDEO_WIDTH = 3840;
const VIDEO_HEIGHT = 2160;

/** A 4K H.264 video, 30 frames a second, `seconds` long: a counter and fine lines, made by the bundled FFmpeg. */
function make4k(dir: string, seconds: number): string {
  const file = join(dir, 'Placeholder 4K clip.mp4');
  const made = spawnSync(
    ffmpeg ?? '',
    [
      ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
      ...[
        '-f',
        'lavfi',
        '-i',
        `testsrc=s=${String(VIDEO_WIDTH)}x${String(VIDEO_HEIGHT)}:r=30:d=${String(seconds)}`,
      ],
      ...[
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-profile:v',
        'high',
        '-level',
        '5.1',
        '-pix_fmt',
        'yuv420p',
      ],
      ...['-g', '30', '-movflags', '+faststart', file],
    ],
    { timeout: 300_000 },
  );
  if (made.status !== 0) throw new Error(`FFmpeg: ${made.stderr.toString().slice(-300)}`);
  expect(statSync(file).size).toBeGreaterThan(0);
  return file;
}

/** A detailed picture far wider than any phone draws it whole, drawn in the page. */
async function finePicture(win: Page, file: string, width: number): Promise<string> {
  const base64 = await win.evaluate((w) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = Math.round((w * 9) / 16);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.fillStyle = '#1d4e89';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f5f5f7';
    for (let x = 0; x < canvas.width; x += 6) ctx.fillRect(x, 0, 2, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  }, width);
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const snapshot = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

/** The phone's video in a place (LIVE: remote-live; Look closer: viewer): its size, place, and whether it shows. */
const phoneVideo = (p: Page, within: string) =>
  p
    .locator(`[data-testid="${within}"] video[data-live-video]`)
    .first()
    .evaluate((v: HTMLVideoElement) => ({
      width: v.videoWidth,
      height: v.videoHeight,
      at: v.currentTime,
      paused: v.paused,
      shown: v.dataset['shown'] === 'true',
      src: v.getAttribute('src') ?? '',
    }))
    .catch(() => null);

/** The phone's page out of sight, or back in sight (its screen locked, another app in front): as the page is told. */
const lookAway = (p: Page, away: boolean) =>
  p.evaluate((a) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (a ? 'hidden' : 'visible'),
    });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => a });
    document.dispatchEvent(new Event('visibilitychange'));
  }, away);

/** Where the hall's video is now by the engine's clock (s), from its start, any move and its pause. */
async function hallAt(win: Page, lengthS: number): Promise<number> {
  const s = await snapshot(win);
  const b = s.layers.background;
  if (b?.kind !== 'media') throw new Error('no video on the screens');
  const seek = b.seek;
  const now = Date.now();
  const from = seek ? seek.toMs + (seek.paused ? 0 : now - seek.at) : now - b.startedAt;
  return (from / 1000) % lengthS;
}

const BACKGROUND = { layer: 'background' } as const;

test('a 4K video on the screens plays on the phone at 4K from its own file, in step with the hall, through its link alone; one place at a time; off the screens, nothing more (alpha.28, a28-phone-4k)', async () => {
  test.setTimeout(300_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-phone-4k-'));
  const LENGTH_S = 20;
  const clip = make4k(dir, LENGTH_S);
  const { app } = await launchApp({ ...NETWORK_ENV, DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const [videoId = ''] = await importAndGetIds(win, [clip]);
  expect(videoId).not.toBe('');
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fit', loop: true },
  });
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  await p.emulateMedia({ colorScheme: 'light' });
  const asked: string[] = [];
  p.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith('/api/v1/media/')) asked.push(`${url.pathname}${url.search}`);
  });
  try {
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    // The pictures for the handover (before and after this change): LIVE as the phone shows it, twice 3 s apart, once
    // its still is in (the video's counter stands still on a still, and counts on with the hall on the video).
    if (PICTURES) {
      mkdirSync(PICTURES, { recursive: true });
      await expect(p.locator('[data-testid="remote-live"] img[data-preview="shown"]').first()).toBeVisible({
        timeout: 60_000,
      });
      await letTimePass(p, 5000, 'the video plays a while before its first picture');
      await p.getByTestId('remote-live').screenshot({ path: join(PICTURES, `live-${LABEL}-1.png`) });
      await letTimePass(p, 3000, 'the video moves on between the two pictures');
      await p.getByTestId('remote-live').screenshot({ path: join(PICTURES, `live-${LABEL}-2.png`) });
      await p.screenshot({ path: join(PICTURES, `remote-${LABEL}.png`) });
    }
    // LIVE: the video itself, its own 3840 × 2160, shown over its still once its first frame is in.
    await expect
      .poll(async () => (await phoneVideo(p, 'remote-live'))?.width ?? 0, { timeout: 60_000 })
      .toBe(VIDEO_WIDTH);
    await expect
      .poll(async () => (await phoneVideo(p, 'remote-live'))?.shown, { timeout: 30_000 })
      .toBe(true);
    const playing = await phoneVideo(p, 'remote-live');
    expect(playing?.height).toBe(VIDEO_HEIGHT);
    expect(playing?.paused).toBe(false);
    // Its file only through the link made for this phone and this video: never the original or its link.
    expect(playing?.src).toMatch(new RegExp(`^/api/v1/media/${videoId}/live\\?link=[^&]+$`, 'u'));
    expect(asked.filter((a) => /\/(original|link)(\?|$)/u.test(a))).toEqual([]);
    expect(asked.filter((a) => a.includes('/live?') && !a.includes('link='))).toEqual([]);

    // In step with the hall: within half a second of where the screens are, a few times over.
    for (let i = 0; i < 3; i++) {
      await letTimePass(p, 1000, 'the hall and the phone play on a second between looks');
      const phoneAt = (await phoneVideo(p, 'remote-live'))?.at ?? -1;
      const hall = await hallAt(win, LENGTH_S);
      const off = Math.min(Math.abs(phoneAt - hall), LENGTH_S - Math.abs(phoneAt - hall));
      expect(off, `phone ${String(phoneAt)} s, hall ${String(hall)} s`).toBeLessThan(0.5);
    }

    // Paused on the screens: it waits where they wait.
    await dispatch(win, { type: 'pausePlaying', playing: BACKGROUND });
    await expect
      .poll(async () => (await phoneVideo(p, 'remote-live'))?.paused, { timeout: 10_000 })
      .toBe(true);
    const pausedHall = await hallAt(win, LENGTH_S);
    await expect
      .poll(async () => Math.abs(((await phoneVideo(p, 'remote-live'))?.at ?? -1) - pausedHall), {
        timeout: 10_000,
      })
      .toBeLessThan(0.2);
    // Moved on the time bar (paused still): it goes there.
    await dispatch(win, { type: 'moveTo', playing: BACKGROUND, toMs: 12_000 });
    await expect
      .poll(async () => Math.abs(((await phoneVideo(p, 'remote-live'))?.at ?? -1) - 12), { timeout: 15_000 })
      .toBeLessThan(0.2);
    // Played on: it plays on from there with the hall.
    await dispatch(win, { type: 'resumePlaying', playing: BACKGROUND });
    await expect
      .poll(async () => (await phoneVideo(p, 'remote-live'))?.paused, { timeout: 10_000 })
      .toBe(false);

    // Look closer: its own copy plays it, LIVE's under it lets go of the file (one fetched at a time).
    await p.getByTestId('remote-look-closer').click();
    await expect(p.getByTestId('viewer')).toBeVisible();
    await expect
      .poll(async () => (await phoneVideo(p, 'viewer'))?.width ?? 0, { timeout: 60_000 })
      .toBe(VIDEO_WIDTH);
    await expect.poll(async () => (await phoneVideo(p, 'remote-live'))?.src, { timeout: 10_000 }).toBe('');
    await p.getByTestId('viewer-close').click();
    await expect
      .poll(async () => (await phoneVideo(p, 'remote-live'))?.width ?? 0, { timeout: 60_000 })
      .toBe(VIDEO_WIDTH);

    // Out of sight (the phone locked, another app in front): it lets go of the file, so its place among the three that
    // may play it at once is free (the owner, 11 Dec, Q2); back in sight, it plays again.
    await lookAway(p, true);
    await expect.poll(async () => (await phoneVideo(p, 'remote-live'))?.src, { timeout: 10_000 }).toBe('');
    await lookAway(p, false);
    await expect
      .poll(async () => (await phoneVideo(p, 'remote-live'))?.width ?? 0, { timeout: 60_000 })
      .toBe(VIDEO_WIDTH);

    // Nothing without its link: the address bare, a link altered, the link at the original's address.
    const link = (await phoneVideo(p, 'remote-live'))?.src ?? '';
    const ticket = link.split('link=')[1] ?? '';
    const status = (path: string) =>
      p.evaluate(async (u) => (await fetch(u, { headers: { Range: 'bytes=0-1' } })).status, path);
    expect(await status(link)).toBe(206);
    expect(await status(`/api/v1/media/${videoId}/live`)).toBe(401);
    expect(await status(`/api/v1/media/${videoId}/live?link=${ticket}x`)).toBe(401);
    expect(await status(`/api/v1/media/${videoId}/original?link=${ticket}`)).toBe(401);

    // Off the screens: the phone's video goes, and its link plays nothing more.
    await dispatch(win, { type: 'setBackground', background: { kind: 'color', color: '#000000' } });
    await expect(p.locator('video[data-live-video]')).toHaveCount(0);
    expect(await status(link)).toBe(404);
  } finally {
    await phone.close();
  }
  await app.close();
});

for (const engine of ['chromium', 'webkit'] as const)
  test(`a slide’s picture on the phone is drawn from at least its screen’s pixels across it (${engine === 'webkit' ? 'iPhone, Safari’s engine' : 'Pixel, Chrome’s engine'}; alpha.28, a28-phone-4k)`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp(NETWORK_ENV);
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-phone-slide-picture-'));
    const [pictureId = ''] = await importAndGetIds(win, [
      await finePicture(win, join(dir, 'Placeholder fine slide picture.png'), 3600),
    ]);
    // The kirtan's first slide in playing order holds the picture across the whole slide.
    await win.evaluate(
      async ({ presentationId, pictureId }) => {
        const d = (globalThis as PageGlobals).drashti;
        const opened = await d.library.slidesForEdit(presentationId);
        if (!opened.ok) throw new Error(opened.message);
        for (const group of opened.doc.groups)
          for (const slide of group.slides)
            slide.elements.unshift({
              id: `placeholder-picture-${slide.id}`,
              kind: 'image',
              mediaId: pictureId,
              fit: 'fit',
              frame: { x: 0, y: 0, width: 1920, height: 1080 },
            });
        const saved = await d.library.saveSlides(presentationId, opened.doc, opened.stamp);
        if (!saved.ok) throw new Error(saved.message);
      },
      { presentationId: show.kirtanId, pictureId },
    );
    await dispatch(win, { type: 'goLive', presentationId: show.kirtanId, slideIndex: 0 });
    const { base } = await networkOn(win);
    const code = await pairingCode(win, 'remote', 'Placeholder phone');
    const phone = await device(engine);
    const p = phone.page;
    await p.emulateMedia({ colorScheme: 'light' });
    try {
      await pairByQr(p, base, code, '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      const picture = p.locator(
        `[data-testid="remote-live"] img[data-preview="shown"][data-media-id="${pictureId}"]`,
      );
      // Its device pixels across: its CSS width times the screen's devicePixelRatio (3 on the iPhone, 2.625 on the Pixel).
      const wanted = async () =>
        picture
          .first()
          .evaluate((img: HTMLImageElement) =>
            Math.floor(img.getBoundingClientRect().width * devicePixelRatio),
          );
      await expect(picture.first()).toBeVisible({ timeout: 60_000 });
      const ratio = await p.evaluate(() => devicePixelRatio);
      expect(ratio).toBeGreaterThan(2);
      await expect
        .poll(
          async () =>
            (await picture.first().evaluate((img: HTMLImageElement) => img.naturalWidth)) - (await wanted()),
          {
            timeout: 60_000,
          },
        )
        .toBeGreaterThanOrEqual(0);
      if (PICTURES) await p.screenshot({ path: join(PICTURES, `slide-picture-${engine}-${LABEL}.png`) });
    } finally {
      await phone.close();
    }
    await app.close();
  });

/**
 * The Wi-Fi a phone takes (a28-phone-4k's measurement, not a check of the product): a 60 s 4K H.264 video on the
 * screens, played on one phone; every byte of its file the phone receives, counted by Chrome's own network events, over
 * 30 s. Runs only with DRASHTI_PHONE4K_MEASURE set (to the file to write the figures to).
 */
const MEASURE = process.env['DRASHTI_PHONE4K_MEASURE'] ?? '';
test('the Wi-Fi one phone takes for a 4K video on the screens (a measurement; alpha.28, a28-phone-4k)', async () => {
  test.skip(!MEASURE, 'A measurement: set DRASHTI_PHONE4K_MEASURE to the file for its figures');
  test.setTimeout(600_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-phone-4k-measure-'));
  const clip = process.env['DRASHTI_PHONE4K_CLIP'] ?? make4k(dir, 60);
  const fileBytes = statSync(clip).size;
  const { app } = await launchApp({ ...NETWORK_ENV, DRASHTI_TEST_GPU_COMPOSITING: 'enabled' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const [videoId = ''] = await importAndGetIds(win, [clip]);
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId: videoId, media: 'video', fit: 'fit', loop: true },
  });
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  const cdp: CDPSession = await phone.context.newCDPSession(p);
  await cdp.send('Network.enable');
  const live = new Set<string>();
  const marks: { t: number; bytes: number }[] = [];
  let bytes = 0;
  cdp.on('Network.requestWillBeSent', (e) => {
    if (e.request.url.includes(`/api/v1/media/${videoId}/live?`)) live.add(e.requestId);
  });
  cdp.on('Network.dataReceived', (e) => {
    if (live.has(e.requestId)) bytes += e.encodedDataLength;
  });
  try {
    await pairByQr(p, base, code, '/remote');
    await expect
      .poll(async () => (await phoneVideo(p, 'remote-live'))?.width ?? 0, { timeout: 60_000 })
      .toBe(VIDEO_WIDTH);
    const start = Date.now();
    for (let s = 0; s <= 30; s++) {
      marks.push({ t: (Date.now() - start) / 1000, bytes });
      await letTimePass(p, 1000, 'the bytes are counted once a second');
    }
    const seconds = (marks.at(-1)?.t ?? 1) - (marks[0]?.t ?? 0);
    const got = (marks.at(-1)?.bytes ?? 0) - (marks[0]?.bytes ?? 0);
    const firstFive = (marks[5]?.bytes ?? 0) - (marks[0]?.bytes ?? 0);
    const lastTen = (marks.at(-1)?.bytes ?? 0) - (marks.at(-11)?.bytes ?? 0);
    const mbps = (b: number, s: number) => Math.round(((b * 8) / s / 1e6) * 10) / 10;
    const figures = {
      fileBytes,
      fileMbps: mbps(fileBytes, 60),
      measuredSeconds: Math.round(seconds),
      phoneMbps: mbps(got, seconds),
      firstFiveSecondsMbps: mbps(firstFive, 5),
      lastTenSecondsMbps: mbps(lastTen, 10),
      marks,
    };
    writeFileSync(MEASURE, `${JSON.stringify(figures, null, 2)}\n`);
  } finally {
    await phone.close();
  }
  await app.close();
});
