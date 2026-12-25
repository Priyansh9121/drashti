import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { BIG_MOMENTS_30 } from '../../../src/shared/wallpapers/big-moments';
import {
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  openLibrary,
  setUpScreen,
  outputPage,
  outputPages,
  outputReady,
  importAndGetIds,
  type PageGlobals,
} from '../helpers/helpers';
import {
  changeOver,
  drawPicture,
  engineState,
  goLive,
  halves,
  holdClock,
  makeSlides,
  setTransition,
} from '../helpers/shows/placeholder-slides';
import { recordMomentHall, timeMomentHall } from './big-moment-recording';
import { makeTestVideo } from '../helpers/shows/test-media';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { pressDuringMoment } from './big-moment-controls';
import { dispatch, streamWatched } from '../helpers/seeing/hall-looks';
import { gridOf } from '../helpers/seeing/pixels';
import { momentOccupancy } from './big-moment-occupancy';
import { decodePng } from '../helpers/seeing/png-decode';

/** Diagnostics only: the assertion still compares the complete PNG bytes exactly. */
function frameDifference(actual: Buffer, expected: Buffer) {
  if (expected.length === 0) return { missingExpected: true };
  const a = decodePng(actual),
    b = decodePng(expected);
  if (a.width !== b.width || a.height !== b.height)
    return { actual: [a.width, a.height], expected: [b.width, b.height] };
  let differingPixels = 0,
    largestChannelDifference = 0,
    left = a.width,
    top = a.height,
    right = -1,
    bottom = -1;
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      let difference = 0;
      for (let c = 0; c < 4; c++) {
        const i = (y * a.width + x) * 4 + c;
        difference = Math.max(difference, Math.abs((a.rgba[i] ?? 0) - (b.rgba[i] ?? 0)));
      }
      if (difference === 0) continue;
      differingPixels++;
      largestChannelDifference = Math.max(largestChannelDifference, difference);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  return {
    differingPixels,
    largestChannelDifference,
    bounds: differingPixels ? { left, top, right, bottom } : null,
  };
}

/**
 * The bundled photo with every pixel as it is, but as a PNG: one JPEG is not always drawn with the same colours (up to
 * 25 of 255 apart in a few pixels, here and on GitHub's Mac, 25 Dec), and the ends below are compared exactly.
 */
async function photo(app: ElectronApplication): Promise<string> {
  const png = await app.evaluate(
    ({ nativeImage }, file) => nativeImage.createFromPath(file).toPNG().toString('base64'),
    resolve('resources/opening/default.jpg'),
  );
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-moment-')), 'Placeholder photo.png');
  writeFileSync(file, Buffer.from(png, 'base64'));
  return file;
}

const asked = process.env['A30_MOMENT'];
if (asked && !BIG_MOMENTS_30.some((item) => item.kind === asked))
  throw new Error('Unknown requested Big moment');
const moments = BIG_MOMENTS_30.filter((item) => !asked || item.kind === asked);
async function outputFor(app: ElectronApplication, screen: string) {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const page of outputPages(app))
        if ((await page.getByTestId('output-root').getAttribute('data-screen')) === screen) found = page;
      return Boolean(found);
    })
    .toBe(true);
  if (!found) throw new Error('No native output for assigned screen');
  await outputReady(found);
  return found;
}
for (const moment of moments)
  test(`${moment.kind}: real shapes in default Calm, exact Fade end, Stage immediate, reduced fallback`, async () => {
    test.setTimeout(360_000);
    const { app } = await launchApp({
      DRASHTI_TEST_CLOCK_HOLD: '1',
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      DRASHTI_EXTRA_DISPLAYS: '1',
      DRASHTI_WINDOWED_OUTPUTS: '1',
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await setUpScreen(win, 'Moment hall', 0);
      const hall = await outputPage(app);
      await outputReady(hall);
      const stageId = await setUpScreen(win, 'Moment stage', 1);
      expect(
        await win.evaluate(async (id) => {
          const d = (globalThis as PageGlobals).drashti,
            state = await d.screens.get();
          const group = state.groups.find((g) => g.screens.some((s) => s.id === id));
          if (!group) throw new Error('Missing stage group');
          return d.screens.setGroupRole(group.id, 'stage');
        }, stageId),
      ).toMatchObject({ ok: true });
      const stage = await outputFor(app, stageId);
      await expect(stage.getByTestId('output-root')).toHaveAttribute('data-role', 'stage');
      const stream = await streamWatched(app, win);
      // Each Electron page owns its media preference. Start the real-effect/stage-policy proof
      // explicitly unreduced; the separate Reduced fallback below remains unchanged.
      for (const page of [hall, stream, stage]) {
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false);
      }
      for (const page of [hall, stream])
        page.on('console', (message) => {
          if (message.type() === 'warning' || message.type() === 'error')
            console.log('NATIVE_LOG', message.text());
        });
      await win.evaluate(() => (globalThis as PageGlobals).drashti.appearance.setMotion('off'));
      // Drawn here for the one that throws the slide away into space: the bundled one is a portrait of a saint.
      const file =
        moment.kind === 'universes'
          ? await drawPicture(
              win,
              join(mkdtempSync(join(tmpdir(), 'drashti-moment-')), 'Placeholder place.png'),
              halves('200,120,40', '40,90,160'),
            )
          : await photo(app);
      const [picture] = await importAndGetIds(win, [file]);
      if (!picture) throw new Error('Bundled picture not imported');
      const id = await makeSlides(
        win,
        'Big moment proof',
        [
          { words: 'Welcome to the sabha', wordsColor: '#faf0d4', background: '#101b2e' },
          { words: 'જય સ્વામિનારાયણ', wordsColor: '#faf0d4', background: '#101b2e' },
          { picture, background: '#101b2e' },
          { words: 'स्वागत और कीर्तन', wordsColor: '#faf0d4', background: '#101b2e' },
        ],
        { kind: moment.kind, durationMs: moment.durationMs },
      );
      // Preserve this bundled photo's aspect within the presentation canvas.
      await win.evaluate(async (id) => {
        const d = (globalThis as PageGlobals).drashti,
          opened = await d.library.slidesForEdit(id);
        if (!opened.ok) throw new Error(opened.message);
        for (const slide of opened.doc.groups.flatMap((group) => group.slides))
          for (const element of slide.elements)
            if (element.kind === 'image')
              element.frame = {
                x: (opened.doc.width - opened.doc.height * 1.5) / 2,
                y: 0,
                width: opened.doc.height * 1.5,
                height: opened.doc.height,
              };
        const saved = await d.library.saveSlides(id, opened.doc, opened.stamp);
        if (!saved.ok) throw new Error(saved.message);
      }, id);
      await openLibrary(win);
      await win
        .getByTestId('presentation-list')
        .getByRole('button', { name: /^Big moment proof/ })
        .click();
      await expect(win.getByTestId('slide-thumb')).toHaveCount(4);
      await win.getByTestId('slide-thumb').first().click();
      const start = async (index: number, held = true) => {
        // The one that is a Fade when it is pressed in the middle of another.
        if (moment.kind === 'universes') await changeOver(win);
        // Freeze before Go: a slow test-driver RPC must not retire the real transition before setup seeks it.
        await holdClock(app, held ? await app.evaluate(() => Date.now()) : null);
        expect(await goLive(win, id, index)).toMatchObject({ ok: true });
        const at = (await engineState(win)).layers.slide?.shownAt;
        if (!at) throw new Error('No real shownAt');
        return at;
      };
      const fadeStart = async (at: number) => {
        // Keep the real clock from finishing a cold decode's transition before the held-clock proof starts.
        await holdClock(app, at);
        // Photo decode can begin the real reveal after Main's request. Freeze the actual output clock,
        // rather than accidentally holding a just-decoded photo at its first (zero-ink) dust frame.
        await expect
          .poll(async () => {
            const starts = await Promise.all(
              [hall, stream].map((page) =>
                page.locator('[data-layer="slide"]').getAttribute('data-fade-start'),
              ),
            );
            return starts.every((value) => value !== null && Number(value) >= at);
          })
          .toBe(true);
        return Math.max(
          ...(await Promise.all(
            [hall, stream].map(async (page) =>
              Number(await page.locator('[data-layer="slide"]').getAttribute('data-fade-start')),
            ),
          )),
        );
      };
      const revealStart = async (at: number) => {
        const revealAt = await fadeStart(at);
        // Its worlds are made while Next shows the slide, and the clock moves here in one leap: what the hall has some
        // 170 ms for, and leaves to a fade when it comes too late, is waited for at the change's own first frame.
        if (moment.kind === 'universes')
          for (const page of [hall, stream])
            await expect(page.locator('[data-transition-shader="universes"]')).toBeVisible();
        return revealAt;
      };
      const occupancy = [];
      for (const index of [1, 2, 3]) {
        await holdClock(app, (await start(index)) + moment.durationMs + 80);
        const endInk = (await momentOccupancy(app, hall, await hall.screenshot())).ink;
        await holdClock(app, (await start(index - 1)) + moment.durationMs + 80);
        const baseline = await momentOccupancy(app, hall, await hall.screenshot());
        console.log('MOMENT_CASE', index);
        const at = await start(index);
        const revealAt = await revealStart(at);
        await holdClock(app, revealAt + moment.durationMs * 0.3);
        for (const [label, page] of [
          ['hall', hall],
          ['stream', stream],
        ] as const) {
          await expect(page.locator('[data-layer="slide"]')).toHaveAttribute('data-transition', moment.kind);
          const canvas = page.locator(`[data-transition-shader="${moment.kind}"]`);
          await expect(canvas).toBeVisible();
          if (moment.kind === 'letter-portal')
            await expect(canvas).toHaveAttribute(
              'data-portal-shape',
              index === 3 ? 'middle' : /^(hole|stroke)$/u,
            );

          expect(
            await canvas.evaluate((node) => {
              const c = node as HTMLCanvasElement,
                data = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
              if (!data) throw new Error('No actual native point surface');
              let ink = 0;
              for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) ink++;
              return ink;
            }),
          ).toBeGreaterThan(100);
          await page.screenshot({
            path: test.info().outputPath(`${moment.kind}-${index}-${label}-middle.png`),
          });
        }
        // Every100ms, on both real outputs: no nearly empty middle even when the endpoint is sparse words.
        // The floor is15% of the sparser actual endpoint's ink, never fewer than24px at320px wide.
        const floor = Math.max(24, Math.min(baseline.ink, endInk) * 0.15);
        for (let elapsed = 100; elapsed < moment.durationMs; elapsed += 100) {
          await holdClock(app, revealAt + elapsed);
          for (const [label, page] of [
            ['hall', hall],
            ['stream', stream],
          ] as const) {
            const png = await page.screenshot({
              path: test
                .info()
                .outputPath(`${moment.kind}-${index}-${label}-${String(elapsed).padStart(4, '0')}ms.png`),
            });
            const sample = await momentOccupancy(app, page, png);
            occupancy.push({ index, label, elapsed, floor, baseline: baseline.ink, endInk, ...sample });
            expect
              .soft(sample.ink, `${moment.kind} ${index} ${label} ${elapsed}ms: no nearly empty middle`)
              .toBeGreaterThanOrEqual(floor);
            if (moment.kind === 'gold-dust' && index === 1)
              for (const [channel, want] of [16, 27, 46].entries())
                expect
                  .soft(
                    Math.abs((sample.corner[channel] ?? 0) - want),
                    'unchanged navy background must not dip to black',
                  )
                  .toBeLessThanOrEqual(2);
          }
        }
        if (index === 1) await expect(stage.getByTestId('stage-view')).toContainText('જય સ્વામિનારાયણ');
        if (index === 3) await expect(stage.getByTestId('stage-view')).toContainText('स्वागत और कीर्तन');
        await expect(stage.locator('[data-transition]')).toHaveCount(0);
        await holdClock(app, revealAt + moment.durationMs + 80);
        const finals: Buffer[] = [];
        for (const [label, page] of [
          ['hall', hall],
          ['stream', stream],
        ] as const) {
          await expect(page.locator('[data-layer="slide"]')).not.toHaveAttribute('data-fading', 'true');
          const picture = await page.screenshot({
            path: test.info().outputPath(`${moment.kind}-${index}-${label}-end.png`),
          });
          finals.push(picture);
          await expect(page.locator(`[data-transition-shader="${moment.kind}"]:visible`)).toHaveCount(0);
        }
        await setTransition(win, id, { kind: 'dissolve', durationMs: 500 });
        await holdClock(app, (await start(0)) + 600);
        // From its own first frame, as the moment's end: one whose photo is decoded late begins after Main's request.
        await holdClock(app, (await fadeStart(await start(index))) + 600);
        for (const [i, page] of [hall, stream].entries()) {
          await expect(page.locator('[data-layer="slide"]')).not.toHaveAttribute('data-fading', 'true');
          const actual = await page.screenshot(),
            expected = finals[i] ?? Buffer.alloc(0),
            exact = actual.equals(expected);
          if (!exact) {
            await test
              .info()
              .attach('native-settled-reference', { body: expected, contentType: 'image/png' });
            await test.info().attach('canonical-fade-settled', { body: actual, contentType: 'image/png' });
            console.log('MOMENT_END_CLOCK', {
              kind: moment.kind,
              index,
              revealAt,
              duration: moment.durationMs,
              attributes: await page
                .locator('[data-layer="slide"]')
                .evaluate((node) => Object.fromEntries(Object.entries((node as HTMLElement).dataset))),
              nativeCount: await page.locator('canvas[data-transition-shader]').count(),
            });
          }
          expect(
            exact,
            `exact incoming pixels as Fade: ${moment.kind}, slide ${index}, ${i === 0 ? 'hall' : 'stream'}${exact ? '' : `; ${JSON.stringify(frameDifference(actual, expected))}`}`,
          ).toBe(true);
        }
        await setTransition(win, id, { kind: moment.kind, durationMs: moment.durationMs });
      }
      writeFileSync(
        test.info().outputPath(`${moment.kind}-occupancy.json`),
        JSON.stringify(occupancy, null, 2),
      );
      const controls = [];
      for (const action of [
        { selector: '[data-testid="show-next"]', from: 1, to: [{ slide: 2, blackout: false }] },
        { selector: '[data-testid="show-back"]', from: 2, to: [{ slide: 1, blackout: false }] },
        { selector: '[data-testid="show-oops"]', from: 2, to: [{ slide: 0, blackout: false }] },
        { selector: '[data-testid="blackout-button"]', from: 1, to: [{ slide: 1, blackout: true }] },
        { selector: '[data-bar-room="clear-all"] button', from: 1, to: [{ slide: null, blackout: false }] },
        {
          selector: '[data-testid="show-next"]',
          from: 1,
          to: [
            { slide: 2, blackout: false },
            { slide: 3, blackout: false },
          ],
        },
      ]) {
        console.log('MOMENT_CONTROL', action.selector, action.to);
        await holdClock(app, (await start(0)) + moment.durationMs + 80);
        const shownAt = await start(action.from);
        const revealAt = await revealStart(shownAt);
        await holdClock(app, revealAt + moment.durationMs / 2);
        await expect(hall.locator(`[data-transition-shader="${moment.kind}"]`)).toBeVisible();
        controls.push(...(await pressDuringMoment(win, hall, action.selector, action.to)));
        if (action.to[0]?.blackout) await win.getByTestId('blackout-button').click();
      }
      writeFileSync(
        test.info().outputPath(`${moment.kind}-midpoint-controls.json`),
        JSON.stringify(controls, null, 2),
      );
      for (const page of [hall, stream]) await page.emulateMedia({ reducedMotion: 'reduce' });
      await holdClock(app, (await start(0)) + moment.durationMs + 80);
      const reducedAt = await start(1);
      await holdClock(app, reducedAt + 200);
      for (const page of [hall, stream]) {
        await expect(page.locator('[data-layer="slide"]')).toHaveAttribute('data-transition', 'dissolve');
        await expect(page.locator('[data-layer="slide"]')).toHaveAttribute('data-transition-ms', '500');
        await expect(page.locator(`[data-transition-shader="${moment.kind}"]`)).toHaveCount(0);
      }
      for (const page of [hall, stream]) await page.emulateMedia({ reducedMotion: 'no-preference' });
      await holdClock(app, null);
      const play = async (index: number) => {
        const at = await start(index, false);
        await hall.waitForFunction(({ at, ms }) => Date.now() > at + ms + 150, { at, ms: moment.durationMs });
        await expect(hall.locator('[data-layer="slide"]')).not.toHaveAttribute('data-fading', 'true');
      };
      await play(0);
      const finishRecording = await recordMomentHall(
        hall,
        test.info().outputPath(`${moment.kind}-recording`),
      );
      for (const index of [1, 2, 3, 0]) await play(index);
      const recording = await finishRecording();
      writeFileSync(
        test.info().outputPath(`${moment.kind}-recording.json`),
        JSON.stringify(recording, null, 2),
      );
      const video = await makeTestVideo(hall, test.info().outputPath('background.mp4'), {
        seconds: 8,
        width: 1280,
        height: 720,
        fps: 30,
        h264: true,
      });
      await playBehind(win, hall, video);
      const timing = [];
      for (const kind of ['dissolve', moment.kind] as const) {
        await setTransition(win, id, { kind, durationMs: kind === 'dissolve' ? 500 : moment.durationMs });
        await play(0);
        const stop = await timeMomentHall(hall);
        for (const index of [1, 2, 3, 0, 1, 2]) await play(index);
        const frames = await stop();
        expect(frames.count).toBeGreaterThan(100);
        expect(frames.p95, 'hall p95 gap with a decoding background video').toBeLessThan(50);
        timing.push({ kind, frames });
      }
      writeFileSync(
        test.info().outputPath(`${moment.kind}-background-timing.json`),
        JSON.stringify(timing, null, 2),
      );
    } finally {
      await holdClock(app, null);
      await app.close();
    }
  });

/** A film goes round behind the slides, in the hall. */
async function playBehind(win: Page, hall: Page, file: string): Promise<void> {
  const [mediaId] = await importAndGetIds(win, [file]);
  if (!mediaId) throw new Error('No background video');
  const background = { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true };
  expect(await dispatch(win, { type: 'setBackground', background })).toMatchObject({ ok: true });
  await hall.waitForFunction((selector) => {
    const v = document.querySelector<HTMLVideoElement>(selector);
    return v && !v.paused && v.readyState >= 2 && v.currentTime > 0;
  }, `[data-layer="background"] video[data-media-id="${mediaId}"]`);
}

/** The worlds' pictures are held back in the hall, as on a slow disk or the mandir's Wi-Fi, and counted as asked for. */
const holdWorldPictures = (hall: Page) =>
  hall.evaluate(() => {
    const files = { asked: 0, come: false };
    (globalThis as { momentFiles?: typeof files }).momentFiles = files;
    const get = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (...what) => {
      if (typeof what[0] === 'string' && what[0].includes('webp')) {
        files.asked++;
        // eslint-disable-next-line no-restricted-syntax -- in the page: a picture is held back until it may come
        while (!files.come) await new Promise((later) => setTimeout(later, 20));
      }
      return get(...what);
    };
  });
const worldPicturesAsked = (hall: Page) =>
  hall.evaluate(() => (globalThis as { momentFiles?: { asked: number } }).momentFiles?.asked ?? 0);
/** They come from now on. Gives how many were asked for before. */
const letWorldPicturesCome = async (hall: Page): Promise<number> => {
  await hall.evaluate(() => {
    const { momentFiles } = globalThis as { momentFiles?: { come: boolean } };
    if (momentFiles) momentFiles.come = true;
  });
  return worldPicturesAsked(hall);
};

/** A film of its own for what waits while one moves. */
const FILM = { seconds: 8, width: 640, height: 360, fps: 30, h264: true };

/** Drashti with one hall screen whose motion is not reduced. */
async function inTheHall(run: (its: { app: ElectronApplication; win: Page; hall: Page }) => Promise<void>) {
  const { app } = await launchApp({
    DRASHTI_TEST_CLOCK_HOLD: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
    DRASHTI_WINDOWED_OUTPUTS: '1',
  });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await setUpScreen(win, 'Moment hall', 0);
    const hall = await outputPage(app);
    await outputReady(hall);
    await hall.emulateMedia({ reducedMotion: 'no-preference' });
    await run({ app, win, hall });
  } finally {
    await holdClock(app, null);
    await app.close();
  }
}

if (!asked || asked === 'universes') {
  test('universes, open in the window and never live yet: its worlds are made before its first press', async () => {
    test.setTimeout(120_000);
    await inTheHall(async ({ app, win, hall }) => {
      const words = ['Placeholder one', 'Placeholder two', 'Placeholder three'].map((words) => ({ words }));
      const cut = { kind: 'cut', durationMs: 0 } as const;
      const live = await makeSlides(win, 'Big moment before', words, cut);
      const id = await makeSlides(win, 'Big moment open', words, cut);
      await openLibrary(win);
      await win.getByTestId('presentation-row').filter({ hasText: 'Big moment open' }).click();
      expect(await goLive(win, live, 0)).toMatchObject({ ok: true });
      await changeOver(win);
      await holdWorldPictures(hall);
      await letTimePass(hall, 1000, 'nothing that is live or open comes with them');
      expect(await worldPicturesAsked(hall)).toBe(0);
      // Chosen for its last slide, with another presentation on the screens: the hall begins, and nobody has pressed.
      await setTransition(win, id, { kind: 'universes', durationMs: 2800 }, 2);
      // Once the show has stood still for three seconds.
      await expect.poll(() => worldPicturesAsked(hall), { timeout: 15_000 }).toBeGreaterThan(0);
      await letWorldPicturesCome(hall);
      await expect(hall.locator('html')).toHaveAttribute('data-worlds', 'ready');
      // That slide is pressed itself: neither the first nor the one that Next would have shown.
      await holdClock(app, await app.evaluate(() => Date.now()));
      expect(await goLive(win, id, 2)).toMatchObject({ ok: true });
      await holdClock(app, (await engineState(win)).layers.slide?.shownAt ?? 0);
      await expect(hall.locator('[data-transition-shader="universes"]')).toBeVisible();
      await expect(hall.locator('[data-layer="slide"]')).toHaveAttribute('data-transition', 'universes');
    });
  });

  test('universes, open beside a film that moves: its worlds are made once the film stands, not before', async () => {
    test.setTimeout(120_000);
    await inTheHall(async ({ app, win, hall }) => {
      const words = ['Placeholder one', 'Placeholder two', 'Placeholder three'].map((words) => ({ words }));
      const cut = { kind: 'cut', durationMs: 0 } as const;
      const live = await makeSlides(win, 'Big moment before', words, cut);
      const id = await makeSlides(win, 'Big moment open', words, cut);
      await setTransition(win, id, { kind: 'universes', durationMs: 2800 }, 2);
      expect(await goLive(win, live, 0)).toMatchObject({ ok: true });
      await playBehind(win, hall, await makeTestVideo(hall, test.info().outputPath('behind.mp4'), FILM));
      await holdWorldPictures(hall);
      await openLibrary(win);
      await win.getByTestId('presentation-row').filter({ hasText: 'Big moment open' }).click();
      await letTimePass(hall, 6000, 'they would have been made twice over, had the film stood');
      expect(await worldPicturesAsked(hall)).toBe(0);
      const playing = { layer: 'background' };
      expect(await dispatch(win, { type: 'pausePlaying', playing })).toMatchObject({ ok: true });
      await expect.poll(() => worldPicturesAsked(hall), { timeout: 15_000 }).toBeGreaterThan(0);
      await letWorldPicturesCome(hall);
      await expect(hall.locator('html')).toHaveAttribute('data-worlds', 'ready');
      // The film goes on, and the change is itself beside it.
      expect(await dispatch(win, { type: 'resumePlaying', playing })).toMatchObject({ ok: true });
      await holdClock(app, await app.evaluate(() => Date.now()));
      expect(await goLive(win, id, 2)).toMatchObject({ ok: true });
      await holdClock(app, (await engineState(win)).layers.slide?.shownAt ?? 0);
      await expect(hall.locator('[data-transition-shader="universes"]')).toBeVisible();
    });
  });

  test('universes, live over a film that moves: its worlds are made as Next comes to it, and it is itself', async () => {
    test.setTimeout(120_000);
    await inTheHall(async ({ app, win, hall }) => {
      const words = ['Placeholder one', 'Placeholder two', 'Placeholder three'].map((words) => ({ words }));
      const id = await makeSlides(win, 'Big moment live', words, { kind: 'cut', durationMs: 0 });
      await setTransition(win, id, { kind: 'universes', durationMs: 2800 }, 2);
      await playBehind(win, hall, await makeTestVideo(hall, test.info().outputPath('behind.mp4'), FILM));
      await holdWorldPictures(hall);
      expect(await goLive(win, id, 0)).toMatchObject({ ok: true });
      await letTimePass(hall, 6000, 'Next is a cut: they are not wanted yet');
      expect(await worldPicturesAsked(hall)).toBe(0);
      expect(await dispatch(win, { type: 'next' })).toMatchObject({ ok: true });
      await expect.poll(() => worldPicturesAsked(hall)).toBeGreaterThan(0);
      await letWorldPicturesCome(hall);
      await expect(hall.locator('html')).toHaveAttribute('data-worlds', 'ready');
      await holdClock(app, await app.evaluate(() => Date.now()));
      expect(await dispatch(win, { type: 'next' })).toMatchObject({ ok: true });
      await holdClock(app, (await engineState(win)).layers.slide?.shownAt ?? 0);
      await expect(hall.locator('[data-transition-shader="universes"]')).toBeVisible();
      await expect(hall.locator('[data-layer="slide"]')).toHaveAttribute('data-transition', 'universes');
    });
  });

  test('universes, with its worlds not ready: a Fade to its end, never black, and nothing of them late', async () => {
    test.setTimeout(180_000);
    await inTheHall(async ({ app, win, hall }) => {
      await holdWorldPictures(hall);
      const id = await makeSlides(
        win,
        'Big moment late',
        [
          { words: 'Placeholder one', wordsColor: '#ffffff', background: '#5a6f9a' },
          { words: 'Placeholder two', wordsColor: '#101b2e', background: '#f3e3c3' },
        ],
        { kind: 'universes', durationMs: 2800 },
      );
      const canvas = hall.locator('[data-transition-shader="universes"]');
      const layer = hall.locator('[data-layer="slide"]');
      const light = async () => {
        const { light } = await gridOf(hall);
        return light.reduce((sum, v) => sum + v, 0) / light.length;
      };
      const start = async (index: number) => {
        await changeOver(win);
        await holdClock(app, await app.evaluate(() => Date.now()));
        expect(await goLive(win, id, index)).toMatchObject({ ok: true });
        const shownAt = (await engineState(win)).layers.slide?.shownAt;
        if (!shownAt) throw new Error('No real shownAt');
        return shownAt;
      };
      await holdClock(app, (await start(0)) + 2900);
      await expect(layer).not.toHaveAttribute('data-fading', 'true');
      const before = await light();
      const at = await start(1);
      const seen: number[] = [];
      for (let elapsed = 0; elapsed <= 2800; elapsed += 100) {
        await holdClock(app, at + elapsed);
        if (elapsed === 1400) {
          // Half-way they come after all: made and ready, they are left alone until the next change.
          expect(await letWorldPicturesCome(hall)).toBeGreaterThan(0);
          await letTimePass(hall, 2000, 'the worlds are made, and would be drawn if they were let');
        }
        seen.push(await light());
        await expect(canvas.locator('visible=true'), `${String(elapsed)} ms`).toHaveCount(0);
      }
      await holdClock(app, at + 2900);
      await expect(layer).not.toHaveAttribute('data-fading', 'true');
      const after = await light();
      expect(after).toBeGreaterThan(before + 0.1);
      // From the darker slide to the lighter one it only grows lighter: no black between them, and no way back.
      for (const [i, now] of [...seen, after].entries())
        expect(now, `${String(i * 100)} ms of ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(
          (seen[i - 1] ?? before) - 0.005,
        );
      expect(seen[14]).toBeGreaterThan(before + 0.02);
      expect(seen[14]).toBeLessThan(after - 0.02);
      // They are there for the next one, which comes as itself.
      const next = await start(0);
      await holdClock(app, next);
      await expect(canvas).toBeVisible();
      await holdClock(app, next + 1400);
      await expect(canvas).toBeVisible();
    });
  });
}
