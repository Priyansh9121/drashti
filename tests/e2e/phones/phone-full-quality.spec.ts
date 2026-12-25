import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { nativeDeckFixture } from '../../../src/main/import/deck/powerpoint/native-deck-fixture';
import { editablePicture, REL_NS } from '../../../src/main/import/testing/editable-pptx-fixture';
import { makeZip } from '../../../src/main/import/testing/zip-writer';
import { readZipEntries } from '../../../src/main/import/files/zip';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { PLACEHOLDER_PERSON, revoke, standInOf } from '../helpers/access';
import { ffmpeg as deckFfmpeg, makeDeckFiles, standInDecks, writeDeck } from '../decks/deck-stand-in';
import {
  device,
  type Engine,
  NETWORK_ENV,
  networkOn,
  pairByQr,
  pairingCode,
  PHONE,
  TABLET,
} from '../helpers/shows/devices';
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
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import { KIRTAN, setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * Phones and tablets as a full Drashti (Session 54). D1, full quality: a picture on a phone or tablet is as sharp
 * as its screen allows, up to the original (never the 320-pixel preview again), larger still when it is looked at
 * closer and zoomed with two fingers, on the device only; a video plays on the device at its original quality, in
 * pieces as it plays. D2: while the zoomed picture is the one on the screens, a large button at the side puts that
 * zoom on the screens (the live zoom, Session 26e), and Back to Whole undoes it; on anything not live, neither is
 * there. At 375 × 812 and 768 × 1024, in Safari's engine and Chrome's, with axe and every target 44 px or more.
 * Under the phone rule (alpha.23, QA23-PHONE-1, the owner: "no video access in either of simple or pro mode in
 * phone"; his Q8: "View only": Look closer stays a view, no zoom on the screens, Save picture removed) the pictures
 * stay as sharp and Look closer as it was, but a video's own file and its link, the zoom on the screens and Back to
 * Whole, the library and a click's picture are refused in words; the live zoom on the screens moved to the operator
 * window. Pictures and the video are generated here; placeholder words only.
 */

const PICTURE_WIDTH = 3200;

/** A detailed picture, wider than any phone draws it whole: fine stripes and squares, drawn in the page. */
async function finePicture(win: Page, file: string): Promise<string> {
  const base64 = await win.evaluate((width) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round((width * 9) / 16);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    ctx.fillStyle = '#1d4e89';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f5f5f7';
    for (let x = 0; x < canvas.width; x += 8) ctx.fillRect(x, 0, 2, canvas.height);
    ctx.fillStyle = '#c03030';
    for (let y = 0; y < canvas.height; y += 200)
      for (let x = 0; x < canvas.width; x += 200) ctx.fillRect(x, y, 100, 100);
    return canvas.toDataURL('image/png').split(',')[1] ?? '';
  }, PICTURE_WIDTH);
  writeFileSync(file, Buffer.from(base64, 'base64'));
  return file;
}

const snapshot = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state);

const dispatch = (win: Page, command: unknown) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

const showBackground = (win: Page, mediaId: string) =>
  dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'image', fit: 'fit', loop: false },
  });

/** How a screen draws its background picture's zoom (its transform; none while it is plain). */
const screenZoom = (output: Page, layer: 'background' | 'slide' = 'background') =>
  output
    .locator(`[data-layer="${layer}"] [data-look-picture]`)
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).style.transform).join(' '));

/** How many pixels wide the picture a place draws is, as the device has it. */
const naturalWidth = (page: Page, within: string, mediaId: string) =>
  page
    .locator(`${within} img[data-preview="shown"][data-media-id="${mediaId}"]`)
    .first()
    .evaluate((img: HTMLImageElement) => img.naturalWidth)
    .catch(() => 0);

/** Every visible control under 44 × 44 CSS pixels (as phone-pages.spec.ts measures them). */
const tooSmall = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        'button, a[href], input:not([type="hidden"]), select, textarea, [role="tab"], [role="button"], [role="slider"]',
      ),
    ]
      .filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: (el.getAttribute('aria-label') ?? el.textContent).trim().slice(0, 30),
          w: r.width,
          h: r.height,
        };
      })
      .filter(({ w, h }) => w < 44 || h < 44),
  );

/**
 * Two fingers on the viewer's picture, spread from `from` to `to` pixels apart about its middle: the pointer
 * events a phone's touches make (Playwright has no second finger of its own).
 */
async function pinch(page: Page, from: number, to: number): Promise<void> {
  await page.getByTestId('viewer-surface').evaluate(
    (el, { from, to }) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const touch = (type: string, id: number, apart: number) =>
        el.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType: 'touch',
            isPrimary: id === 1,
            clientX: id === 1 ? x - apart / 2 : x + apart / 2,
            clientY: y,
            bubbles: true,
            cancelable: true,
          }),
        );
      touch('pointerdown', 1, from);
      touch('pointerdown', 2, from);
      for (let step = 1; step <= 6; step++) {
        const apart = from + ((to - from) * step) / 6;
        touch('pointermove', 1, apart);
        touch('pointermove', 2, apart);
      }
      touch('pointerup', 1, to);
      touch('pointerup', 2, to);
    },
    { from, to },
  );
}

const SIZES = [
  { name: 'a phone', width: 375, height: 812, device: PHONE },
  { name: 'a tablet', width: 768, height: 1024, device: { webkit: TABLET, chromium: 'Galaxy Tab S4' } },
] as const satisfies readonly {
  name: string;
  width: number;
  height: number;
  device: Record<Engine, string>;
}[];

for (const engine of ['chromium', 'webkit'] as const satisfies readonly Engine[])
  for (const size of SIZES)
    test(`pictures on ${size.name} (${String(size.width)} × ${String(size.height)}, ${engine === 'webkit' ? 'Safari’s' : 'Chrome’s'} engine) are as sharp as its screen allows, up to the original, and sharper zoomed (Session 54, D1)`, async () => {
      test.setTimeout(240_000);
      const { app } = await launchApp(NETWORK_ENV);
      const win = await operatorPage(app);
      await operatorReady(win);
      const dir = mkdtempSync(join(tmpdir(), 'drashti-full-quality-'));
      const [pictureId = ''] = await importAndGetIds(win, [
        await finePicture(win, join(dir, 'Placeholder fine lines.png')),
      ]);
      await showBackground(win, pictureId);
      const { base } = await networkOn(win);
      const code = await pairingCode(win, 'remote', 'Placeholder phone');
      const phone = await device(engine, size.device[engine]);
      const p = phone.page;
      await p.setViewportSize({ width: size.width, height: size.height });
      const asked: string[] = [];
      p.on('request', (r) => {
        const url = new URL(r.url());
        if (url.pathname.startsWith('/api/v1/media/')) asked.push(url.pathname);
      });
      const at = `${String(size.width)} × ${String(size.height)} (${engine})`;
      try {
        await pairByQr(p, base, code, '/remote');
        await expect(p.getByTestId('connection')).toHaveText('Connected');
        // The live picture: as many pixels wide as it is drawn on this screen (its device pixels), far past 320.
        const drawn = await p
          .getByTestId('remote-live')
          .evaluate((el) => Math.floor(el.getBoundingClientRect().width * devicePixelRatio));
        expect(drawn).toBeGreaterThan(320);
        await expect
          .poll(() => naturalWidth(p, '[data-testid="remote-live"]', pictureId), { timeout: 60_000 })
          .toBeGreaterThanOrEqual(Math.min(PICTURE_WIDTH, drawn));
        // Pictures at a width, never the small preview, never a file in pieces.
        expect(asked.filter((path) => !path.endsWith('/picture'))).toEqual([]);

        // Looked at closer: the screens' picture, full screen; zoomed in as far as it goes, it is the picture
        // itself (narrower than the screen's pixels at 400 %).
        await p.getByTestId('remote-look-closer').click();
        const viewer = p.getByTestId('viewer');
        await expect(viewer).toBeVisible();
        await expect(viewer).toHaveAttribute('data-live', 'true');
        for (let i = 0; i < 4; i++) await p.getByTestId('viewer-zoom-in').click();
        await expect(p.getByTestId('viewer-zoom-level')).toHaveText('400%');
        const wanted = await p
          .getByTestId('viewer-surface')
          .evaluate((el) => Math.floor(el.getBoundingClientRect().width * devicePixelRatio * 4));
        await expect
          .poll(() => naturalWidth(p, '[data-testid="viewer"]', pictureId), { timeout: 60_000 })
          .toBeGreaterThanOrEqual(Math.min(PICTURE_WIDTH, wanted));
        // The device's own zoom: the screens are as they were.
        expect((await snapshot(win)).liveZoom).toBeNull();
        // The side button's request, this zoom on the screens (the picture is the one live), is refused in words (Q8:
        // no zoom on the screens from a phone; the button goes with the phone's page, the UI builder's).
        await expectPhoneRefuses({ win, page: p }, 'POST', '/api/v1/zoom', { zoom: 4, x: 0, y: 0 }, 'media');
        // Its buttons: axe, and 44 px each.
        await expectNoSeriousA11yIssues(p, `the viewer, zoomed, at ${at}`);
        expect.soft(await tooSmall(p), `targets under 44 px: the viewer at ${at}`).toEqual([]);
        await p.getByTestId('viewer-close').click();
        await expect(viewer).toHaveCount(0);
      } finally {
        await phone.close();
      }
      await app.close();
    });

for (const engine of ['chromium', 'webkit'] as const satisfies readonly Engine[])
  test(`two fingers zoom on the phone only; its zoom on the screens and Back to Whole are refused in words, the window’s live zoom taking their place; the library and a kirtan’s Next refused (Session 54, D1 and D2; ${engine})`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp(NETWORK_ENV);
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    await setUpScreen(win);
    const output = await outputPage(app);
    await outputReady(output);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-phone-zoom-'));
    const [pictureId = ''] = await importAndGetIds(win, [
      await finePicture(win, join(dir, 'Placeholder fine lines.png')),
    ]);
    await showBackground(win, pictureId);
    const { base } = await networkOn(win);
    const code = await pairingCode(win, 'remote', 'Placeholder phone');
    const phone = await device(engine);
    const p = phone.page;
    await p.setViewportSize({ width: 375, height: 812 });
    try {
      await pairByQr(p, base, code, '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');

      // A tap on the live picture opens it too. Two fingers spread: zoomed here, and only here.
      await p.getByTestId('remote-live-look').click();
      const surface = p.getByTestId('viewer-surface');
      await expect(surface).toBeVisible();
      await expect(p.getByTestId('viewer-show-zoom')).toHaveCount(0);
      await pinch(p, 60, 120);
      await expect.poll(async () => Number(await surface.getAttribute('data-zoom'))).toBeCloseTo(2, 1);
      expect((await snapshot(win)).liveZoom).toBeNull();
      expect(await screenZoom(output)).toBe('');

      // The picture is the one on the screens: the side button's request, this zoom there, is refused in words (Q8:
      // no zoom on the screens from a phone), and Back to Whole's too; nothing moves on the screens.
      const fromPhone = { win, page: p };
      await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/zoom', { zoom: 2, x: 0, y: 0 }, 'media');
      await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/zoom', { zoom: 2, x: -0.2, y: 0 }, 'media');
      await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/zoom/whole', {}, 'media');
      expect(await screenZoom(output)).toBe('');
      await p.getByTestId('viewer-close').click();

      // Moved to the operator window (was the phone's side button, its arrow keys and Back to Whole): the live zoom at
      // 200 %, a fifth of the picture to the left, which the screens take in step; then back to whole.
      expect(await dispatch(win, { type: 'zoomLive', zoom: 2, x: 0, y: 0 })).toMatchObject({ ok: true });
      await expect.poll(async () => (await snapshot(win)).liveZoom?.zoom ?? 0).toBeCloseTo(2, 1);
      await expect.poll(() => screenZoom(output)).toMatch(/scale\(2(\.\d+)?\)/u);
      expect(await dispatch(win, { type: 'zoomLive', zoom: 2, x: -0.2, y: 0 })).toMatchObject({ ok: true });
      await expect.poll(async () => (await snapshot(win)).liveZoom?.x ?? 0).toBeCloseTo(-0.2, 2);
      expect((await snapshot(win)).liveZoom?.y ?? 1).toBeCloseTo(0, 3);
      await expect
        .poll(async () => {
          const m = /translate\((-?[\d.]+)%, (-?[\d.]+)%\) scale\(([\d.]+)\)/u.exec(await screenZoom(output));
          return m ? [Number(m[1]).toFixed(1), Number(m[2]).toFixed(1), Number(m[3]).toFixed(1)] : null;
        })
        .toEqual(['-20.0', '0.0', '2.0']);
      // A phone's Back to Whole, while the window's zoom is on the screens: refused, the zoom kept.
      await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/zoom/whole', {}, 'media');
      expect(await dispatch(win, { type: 'resetLiveZoom' })).toMatchObject({ ok: true });
      await expect.poll(async () => (await snapshot(win)).liveZoom?.zoom ?? 1).toBe(1);
      await expect.poll(() => screenZoom(output)).toBe('');

      // The library, where a presentation not on the screens was looked through, is refused (the owner's Q2: the
      // playlist only), its search too.
      await expectPhoneRefuses(fromPhone, 'GET', '/api/v1/presentations', undefined, 'library');
      await expectPhoneRefuses(
        fromPhone,
        'GET',
        `/api/v1/search?q=${encodeURIComponent(KIRTAN)}`,
        undefined,
        'library',
      );

      // A kirtan's slide of words on the screens, over the picture: the phone's Next (not a PowerPoint or a PDF) is
      // refused, the screens as they were; Look closer still opens what is live, zoomed on the phone alone.
      await dispatch(win, { type: 'goLive', presentationId: show.kirtanId, slideIndex: 1 });
      await expect.poll(async () => (await snapshot(win)).layers.slide?.slideIndex).toBe(1);
      await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/trigger/next', {}, 'noDeck');
      expect((await snapshot(win)).layers.slide?.slideIndex).toBe(1);
      await p.getByTestId('remote-look-closer').click();
      await expect(p.getByTestId('viewer')).toHaveAttribute('data-live', 'true');
      await p.getByTestId('viewer-zoom-in').click();
      await expect(p.getByTestId('viewer-zoom-level')).toHaveText('150%');
      await expectNoSeriousA11yIssues(p, `the viewer looking closer at a kirtan’s slide (${engine})`);
      expect((await snapshot(win)).liveZoom?.zoom ?? 1).toBe(1);
    } finally {
      await phone.close();
    }
    await app.close();
  });

test('a video’s own file and its link are refused to a phone in words, never played there or on the screens (Session 54, D1; alpha.23, QA23-PHONE-1)', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win, { video: true });
  expect(show.videoMediaId).not.toBeNull();
  const videoId = show.videoMediaId ?? '';
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  try {
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    // The video's row looked at on the phone asked for a link made for it, then the file in pieces (206) as it played,
    // with B's time bar: each refused in words now ("they cant change videos"), the file in pieces too.
    const fromPhone = { win, page: p };
    await expectPhoneRefuses(fromPhone, 'GET', `/api/v1/media/${videoId}/link`, undefined, 'media');
    await expectPhoneRefuses(fromPhone, 'GET', `/api/v1/media/${videoId}/original`, undefined, 'media');
    // Nothing of it on the screens, and nothing playing on the phone.
    expect((await snapshot(win)).layers.background).toBeNull();
    await expect(p.locator('video')).toHaveCount(0);
  } finally {
    await phone.close();
  }
  await app.close();
});

test('a deck’s slide on the screens, zoomed on a phone alone (its zoom on the screens refused in words); the window’s live zoom zooms the step drawn in its picture’s place, and back to whole undoes it (Session 54, D2 review)', async () => {
  test.skip(deckFfmpeg === null, 'needs the bundled FFmpeg (pnpm fetch-ffmpeg)');
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const deckId = await writeDeck(win, 'Placeholder deck', standInDecks(await makeDeckFiles(win)));
  await setUpScreen(win);
  const output = await outputPage(app);
  await outputReady(output);
  await dispatch(win, { type: 'goLive', presentationId: deckId, slideIndex: 0 });
  await expect.poll(async () => (await snapshot(win)).layers.slide?.presentationId).toBe(deckId);
  await expect(output.locator('[data-layer="slide"] [data-deck-step="0"]')).toHaveCount(1);
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  await p.setViewportSize({ width: 375, height: 812 });
  try {
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    // The deck's picture is the slide's own: zoomed on the phone alone; the side button's request, that zoom on the
    // screens, is refused in words (the owner's Q8), Back to Whole's too, nothing zoomed there.
    await p.getByTestId('remote-look-closer').click();
    await expect(p.getByTestId('viewer')).toHaveAttribute('data-live', 'true');
    await pinch(p, 60, 120);
    const fromPhone = { win, page: p };
    await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/zoom', { zoom: 2, x: 0, y: 0 }, 'media');
    expect(await screenZoom(output, 'slide')).toBe('');
    // Moved to the operator window: its live zoom. The step drawn in the picture's place zooms on the screens, as
    // the picture itself would.
    expect(await dispatch(win, { type: 'zoomLive', zoom: 2, x: 0, y: 0 })).toMatchObject({ ok: true });
    await expect.poll(async () => (await snapshot(win)).liveZoom?.zoom ?? 0).toBeCloseTo(2, 1);
    await expect.poll(() => screenZoom(output, 'slide')).toMatch(/scale\(2(\.\d+)?\)/u);
    await expect(output.locator('[data-layer="slide"] [data-look-picture] [data-deck-step="0"]')).toHaveCount(
      1,
    );
    await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/zoom/whole', {}, 'media');
    expect(await dispatch(win, { type: 'resetLiveZoom' })).toMatchObject({ ok: true });
    await expect.poll(async () => (await snapshot(win)).liveZoom?.zoom ?? 1).toBe(1);
    await expect.poll(() => screenZoom(output, 'slide')).toBe('');
  } finally {
    await phone.close();
  }
  await app.close();
});

test('a deck looked through on a phone shows each click’s last frame at once, no video playing, Next and Previous going click by click on the phone only; its library and every click’s motion (link and file) refused in words (Session 54, D1/D2 review; alpha.23, QA23-PHONE-1)', async () => {
  test.skip(deckFfmpeg === null, 'needs the bundled FFmpeg (pnpm fetch-ffmpeg)');
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const files = await makeDeckFiles(win);
  const deckId = await writeDeck(win, 'Placeholder deck', standInDecks(files));
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  await p.setViewportSize({ width: 375, height: 812 });
  const asked: string[] = [];
  p.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith('/api/v1/media/')) asked.push(url.pathname);
  });
  try {
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    const fromPhone = { win, page: p };
    // The library (the owner's Q2: the playlist only), where the deck was found to look through.
    await expectPhoneRefuses(fromPhone, 'GET', '/api/v1/presentations', undefined, 'library');
    // Each click's motion was a video, asked for through a link made for this phone and played there first: its link
    // and its file are refused ("no video access in either of simple or pro mode in phone").
    for (const clip of [...files.clips, files.nextClip]) {
      await expectPhoneRefuses(fromPhone, 'GET', `/api/v1/media/${clip}/link`, undefined, 'media');
      await expectPhoneRefuses(fromPhone, 'GET', `/api/v1/media/${clip}/original`, undefined, 'media');
    }
    asked.length = 0;

    // The deck up from the window (a phone finds it under what is on the screens now, not in the library); looked
    // through on the phone, from its slide: three clicks' pages for the first slide, one for the second.
    await dispatch(win, { type: 'goLive', presentationId: deckId, slideIndex: 0 });
    await expect.poll(async () => (await snapshot(win)).layers.slide?.presentationId).toBe(deckId);
    const onScreens = (await snapshot(win)).layers.slide;
    await p.getByTestId('remote-look-through').click();
    const viewer = p.getByTestId('viewer');
    const step = p.getByTestId('viewer-deck-step');
    await expect(viewer).toHaveAttribute('data-page', /:step:0$/u);
    await expect(p.locator('#viewer-place')).toContainText('1 of 4');
    // The slide coming in: its last frame at once, at the width the phone draws it (its motion, a video, never plays
    // on a phone now: no <video> on the page, no link asked for).
    await expect(step).toHaveAttribute('data-phase', 'held');
    await expect(step.locator(`img[data-media-id="${files.lasts[0] ?? ''}"]`)).toHaveCount(1, {
      timeout: 30_000,
    });
    await expect(p.locator('video')).toHaveCount(0);
    // Next: the first click, its own last frame at once.
    await p.getByTestId('viewer-next').click();
    await expect(viewer).toHaveAttribute('data-page', /:step:1$/u);
    await expect(p.getByTestId('viewer-title')).toContainText('click 1 of 2');
    await expect(step).toHaveAttribute('data-phase', 'held');
    await expect(step.locator(`img[data-media-id="${files.lasts[1] ?? ''}"]`)).toHaveCount(1, {
      timeout: 30_000,
    });
    await expect(p.locator('video')).toHaveCount(0);
    // Previous: the slide coming in again, its last frame, as Back shows a step.
    await p.getByTestId('viewer-previous').click();
    await expect(viewer).toHaveAttribute('data-page', /:step:0$/u);
    await expect(step.locator(`img[data-media-id="${files.lasts[0] ?? ''}"]`)).toHaveCount(1, {
      timeout: 30_000,
    });
    // Past the first slide's last click: the second slide's coming in, its last frame.
    for (let i = 0; i < 3; i++) await p.getByTestId('viewer-next').click();
    await expect(p.locator('#viewer-place')).toContainText('4 of 4');
    await expect(step.locator(`img[data-media-id="${files.nextLast}"]`)).toHaveCount(1, { timeout: 30_000 });
    await expect(p.locator('video')).toHaveCount(0);
    // Never a link or a file in pieces asked for, only pictures; and on the phone only: the screens where they were.
    expect(asked.filter((path) => !path.endsWith('/picture') && !path.endsWith('/preview'))).toEqual([]);
    expect((await snapshot(win)).layers.slide).toEqual(onScreens);
    await expectNoSeriousA11yIssues(p, 'the viewer looking through a deck (chromium)');
  } finally {
    await phone.close();
  }
  await app.close();
});

async function writePhoneSaveDeck(file: string): Promise<void> {
  writeFileSync(file, nativeDeckFixture());
  const parts = await readZipEntries(file, () => true);
  const slideName = 'ppt/slides/slide1.xml';
  const relName = 'ppt/slides/_rels/slide1.xml.rels';
  const slide = parts.get(slideName)?.toString();
  const rel = parts.get(relName)?.toString();
  if (!slide || !rel || !slide.includes('id="131" dur="300"'))
    throw new Error('The generated phone Save deck is missing its wipe.');
  const picture =
    '<p:pic><p:nvPicPr><p:cNvPr id="7" name="Placeholder blue picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>' +
    '<p:blipFill><a:blip r:embed="rSavePicture"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
    '<p:spPr><a:xfrm><a:off x="8229600" y="4572000"/><a:ext cx="1828800" cy="1371600"/></a:xfrm>' +
    '<a:prstGeom prst="rect"/></p:spPr></p:pic>';
  parts.set(
    slideName,
    Buffer.from(
      slide
        .replace('</p:spTree>', `${picture}</p:spTree>`)
        .replace('id="131" dur="300"', 'id="131" dur="20000"'),
    ),
  );
  parts.set(
    relName,
    Buffer.from(
      rel.replace(
        '</Relationships>',
        `<Relationship Id="rSavePicture" Type="${REL_NS}/image" Target="../media/placeholder.png"/></Relationships>`,
      ),
    ),
  );
  parts.set('ppt/media/placeholder.png', editablePicture());
  writeFileSync(file, makeZip([...parts].map(([name, data]) => ({ name, data, deflate: true }))));
}

test('Look closer shows the native deck click on the screens; saving that click’s picture is refused in words, on air and while the screens move (the owner’s Q8)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-save-native-deck-'));
  const file = join(dir, 'Placeholder Save click.pptx');
  await writePhoneSaveDeck(file);
  const { app } = await launchApp({
    ...NETWORK_ENV,
    DRASHTI_TEST_DECK_CONVERTER: '1',
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '1',
    DRASHTI_TEST_ON_AIR_HOOK: '1',
  });
  const phone = await device('chromium');
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const [id = ''] = await importAndGetIds(win, [file]);
    expect(id).not.toBe('');
    await setUpScreen(win, 'Main Hall', 1);
    const out = await outputPage(app);
    await outputReady(out);
    const { base } = await networkOn(win);
    const p = phone.page;
    await p.setViewportSize({ width: 375, height: 812 });
    await pairByQr(p, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    await win.evaluate(
      (presentationId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'goLive',
          presentationId,
          slideIndex: 0,
        }),
      id,
    );
    const slideId =
      (await win.evaluate(
        async (presentationId) =>
          (await (globalThis as PageGlobals).drashti.library.getPresentation(presentationId))?.groups[0]
            ?.slides[0]?.id,
        id,
      )) ?? '';
    expect(slideId).not.toBe('');
    // Look closer: the click on the screens, as a view (Q8: "View only").
    await p.getByTestId('remote-look-closer').click();
    const viewer = p.getByTestId('viewer');
    const target = viewer.locator('[data-deck-motion-target="2"]');
    await expect(target).toHaveCSS('opacity', '0');
    // Save picture (removed with the phone's page, the UI builder's): the click's picture it asked for is refused in
    // words, whichever click, on air or while the screens move.
    const fromPhone = { win, page: p };
    const saving = (click: number) =>
      expectPhoneRefuses(
        fromPhone,
        'GET',
        `/api/v1/presentations/${id}?format=png&slide=${slideId}&click=${String(click)}`,
        undefined,
        'media',
      );
    await saving(0);
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'next' }));
    await expect(out.locator('[data-deck-motion-target="2"]')).toHaveCSS('opacity', '1');
    await expect(target).toHaveCSS('opacity', '1');
    await saving(1);
    const onAir = (on: boolean) =>
      app.evaluate((_electron, value) => {
        (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir?.(value);
      }, on);
    await onAir(true);
    await saving(1);
    await onAir(false);

    await dispatch(win, { type: 'next' });
    const wiping = '[data-deck-motion-target="4"]';
    // The Wipe on its way on the screen: its soft band as a mask (PowerPoint's own movie of run 7, 11 Dec 2026), no clip.
    await expect(out.locator(wiping)).toHaveCSS('mask-image', /^linear-gradient\(to right, /u);
    await expect(out.locator(wiping)).toHaveCSS('clip-path', 'none');
    await expect(viewer.locator(wiping)).toHaveCSS('opacity', '1');
    await saving(2);
  } finally {
    await phone.close();
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a phone’s viewer closes the moment Drashti stops, and nothing plays under it; a video’s link is refused to it before (Session 54, D1/D2 review; alpha.23, QA23-PHONE-1)', async () => {
  test.setTimeout(240_000);
  // Drashti's checks of the access list every 6 s, so a revoke stops it soon (access-devices.spec.ts).
  const { app, userData } = await launchApp({
    ...NETWORK_ENV,
    DRASHTI_TEST_ACCESS_CHECK_MS: '6000',
    DRASHTI_TEST_ACCESS_STOP_MS: '20000',
    DRASHTI_TEST_ACCESS_TIMEOUT_MS: '2000',
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  const show = await setUpPlaceholderShow(win, { video: true });
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  try {
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    // The video's row looked at on the phone played it there: its link is refused now.
    await expectPhoneRefuses(
      { win, page: p },
      'GET',
      `/api/v1/media/${show.videoMediaId ?? ''}/link`,
      undefined,
      'media',
    );
    // Look closer open (a view) as Drashti stops.
    await p.getByTestId('remote-look-closer').click();
    await expect(p.getByTestId('viewer')).toBeVisible();
    // Drashti stops: the phone's page says so, the viewer closes, and nothing goes on playing under it.
    revoke(standInOf(userData), PLACEHOLDER_PERSON);
    await expect(p.getByTestId('phone-stopped')).toBeVisible({ timeout: 30_000 });
    await expect(p.getByTestId('viewer')).toHaveCount(0);
    await expect(p.locator('video, audio')).toHaveCount(0);
  } finally {
    await phone.close();
  }
  await app.close();
});

test('the phone’s own Back closes the viewer and leaves the remote, and Close leaves no entry behind (Session 54, D1/D2 review)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  const { base } = await networkOn(win);
  const code = await pairingCode(win, 'remote', 'Placeholder phone');
  const phone = await device('chromium');
  const p = phone.page;
  try {
    await pairByQr(p, base, code, '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    await p.getByTestId('remote-look-closer').click();
    await expect(p.getByTestId('viewer')).toBeVisible();
    // Android's back gesture, an iPhone's edge swipe: the browser's Back.
    await p.evaluate(() => {
      history.back();
    });
    await expect(p.getByTestId('viewer')).toHaveCount(0);
    await expect(p).toHaveURL(/\/remote$/u);
    await expect(p.getByTestId('remote')).toBeVisible();
    // Closed with Close: its entry taken off, so the phone's Back would leave the remote no sooner than before.
    await p.getByTestId('remote-look-closer').click();
    await expect(p.getByTestId('viewer')).toBeVisible();
    await p.getByTestId('viewer-close').click();
    await expect(p.getByTestId('viewer')).toHaveCount(0);
    await expect.poll(() => p.evaluate(() => history.state as unknown)).toBeNull();
    await expect(p).toHaveURL(/\/remote$/u);
  } finally {
    await phone.close();
  }
  await app.close();
});
