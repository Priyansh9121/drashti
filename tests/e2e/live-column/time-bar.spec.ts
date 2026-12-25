import { expect, test } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { ciVirtualMacProcessor } from '../helpers/ci-virtual-mac';
import {
  device,
  type Engine,
  NETWORK_ENV,
  networkOn,
  pairByQr,
  pairingCode,
  pairToken,
} from '../helpers/shows/devices';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPage,
  outputPages,
  outputReady,
  setUpScreen,
  sizeSlideEditor,
  slideEditorClosed,
  slideEditorWindow,
} from '../helpers/helpers';
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import { holdClock } from '../helpers/shows/placeholder-slides';
import { makeTestTone, makeTestVideo } from '../helpers/shows/test-media';
import {
  audioPage,
  backgroundTiming,
  boxTiming,
  clickAlong,
  type Copy,
  dispatch,
  heldAt,
  inStep,
  row,
  slideTiming,
  slideWithVideo,
  snapshot,
  soundTiming,
} from '../helpers/seeing/time-bar-helpers';

/** A terminal colour code, left out of O92's line. */
const COLOUR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'gu');

/*
 * The time bar (Session 54): under LIVE, one row for each thing playing (the background video, a video on the slide,
 * the picture-in-picture box's video, a single sound, an audio playlist's track, which Music has too), each with its
 * elapsed time and time left, its start and end points and its markers as ticks. In Pro Mode a click or a drag moves
 * it (a drag shows the time under the finger and moves once, on release) and Play and Pause sit beside it: every
 * screen and the audio player land there in step, as a jump to a marker does. Simple Mode shows the bar and its time
 * left and moves nothing. Each fits CI's operator window, 1024 × 645, in both modes. A phone's remote had the same
 * bar (B2): under the phone rule (alpha.23, QA23-PHONE-1) its move, Pause and Play are refused in words, in both modes.
 * Generated media only, quiet, on displays no wider than 1024; codes and tokens made at run time.
 */

test('the background video: a click on its bar moves it in step on two screens and the audio player; a drag moves it like an ordinary player, every copy following the finger, paused, and playing on from where it is let go; Pause holds every copy where it is and Play plays them on', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-time-bar-bg-'));
  const file = await makeTestVideo(win, join(dir, 'Placeholder time bar clip.webm'), {
    seconds: 12,
    hue: 30,
    tone: 520,
  });
  const [mediaId = ''] = await importAndGetIds(win, [file]);
  // Measuring the imported clip's loudness changes the engine revision too. Finish that work before the drag,
  // so the exact revision check below measures the drag alone.
  await expect
    .poll(() =>
      win.evaluate(
        async (id) => (await (globalThis as PageGlobals).drashti.sound.file(id))?.measured,
        mediaId,
      ),
    )
    .toBe(true);
  // A marker, a tick on its bar.
  const marked = await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.media.setMarkers(id, {
        startMs: null,
        endMs: null,
        markers: [{ id: 'm1', name: 'Placeholder chorus', atMs: 4000 }],
      }),
    mediaId,
  );
  expect(marked.ok).toBe(true);
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const [a, b] = outputPages(app) as [Page, Page];
  for (const o of [a, b]) await outputReady(o);
  const audio = await audioPage(app);
  const picture = `[data-layer="background"] video[data-media-id="${mediaId}"]`;
  const copies: Copy[] = [
    { name: 'the first screen', page: a, selector: picture },
    { name: 'the second screen', page: b, selector: picture },
    { name: 'the audio player', page: audio, selector: `audio[data-media-id="${mediaId}"]`, sound: true },
  ];
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  // Its row under LIVE: a slider once its length is known, with Pause before it and its marker as a tick.
  const bg = row(win, 'background');
  const bar = bg.getByRole('slider', { name: 'Time of the background video', exact: true });
  await expect(bar).toBeVisible({ timeout: 15_000 });
  await expect(bg.getByRole('button', { name: 'Pause' })).toBeEnabled();
  await expect(bg.locator('[data-marker="m1"]')).toHaveCount(1);
  await expect(bg.getByTestId('time-bar-elapsed')).toHaveText(/^\d+:\d\d$/);
  await expect(bg.getByTestId('time-bar-left')).toHaveText(/^-\d+:\d\d$/);
  await inStep(copies, () => backgroundTiming(win), 'playing');
  await expectNoSeriousA11yIssues(win, 'the background video’s time bar');
  const length = (await snapshot(win)).layers.background;
  const durationMs = length?.kind === 'media' ? (length.durationMs ?? 0) : 0;
  expect(durationMs).toBeGreaterThan(10_000);

  // A click three quarters along: everywhere, there.
  await clickAlong(win, bar, 0.75);
  await expect
    .poll(async () => Math.abs(((await backgroundTiming(win)).seek?.toMs ?? 0) - durationMs * 0.75))
    .toBeLessThan(durationMs * 0.03);
  await inStep(copies, () => backgroundTiming(win), 'clicked three quarters along');

  // A drag, as an ordinary player (Session 56, the owner's words: "Drag LIVE's time bar ... like an ordinary player";
  // until then nothing moved until it was let go, once): the time under the finger shows, and every copy follows the
  // finger, waiting there paused (the sound silent); let go, it plays on from there, and nothing moves it after.
  // In sight first (clickAlong's way): at a squeeze LIVE's bar room is shorter than its row (the lead's split B).
  const under = bg.getByTestId('time-bar-under');
  // Where the last drag's press was made (O92's line says it).
  let pressed: { x: number; y: number } | null = null;
  const drag = async (timeout?: number) => {
    await bar.scrollIntoViewIfNeeded();
    const box = await bar.boundingBox();
    if (!box) throw new Error('the bar is not drawn');
    const y = box.y + box.height / 2;
    pressed = { x: box.x + box.width * 0.2, y };
    await win.mouse.move(box.x + box.width * 0.2, y);
    await win.mouse.down();
    await win.mouse.move(box.x + box.width * 0.4, y, { steps: 6 });
    await win.mouse.move(box.x + box.width * 0.3, y, { steps: 6 });
    await expect(under).toBeVisible(timeout === undefined ? {} : { timeout });
  };
  // O92: on CI's virtual Mac alone, one drag in GA29t (Mac part 2) showed no time under the finger in 20 s (its first
  // try 65 s; the retry, this Mac's five and every earlier run passed). There, a drag that shows nothing is said in a
  // TIME-BAR-VM-DRAG line (what was under the press, where the bar was) and let go, and the drag made once more;
  // everything after is judged as everywhere. Strict everywhere else: one drag.
  if (ciVirtualMacProcessor()) {
    const first = await drag(20_000).then(
      () => null,
      async (error: unknown) => {
        const at = pressed ?? { x: 0, y: 0 };
        const seen = await win.evaluate(({ x, y }) => {
          const named = (el: Element | null) =>
            el ? `${el.tagName.toLowerCase()}[${String(el.getAttribute('data-testid'))}]` : null;
          return {
            underPress: named(document.elementFromPoint(x, y)),
            focused: named(document.activeElement),
          };
        }, at);
        return {
          error: String(error).replace(COLOUR, '').split('\n')[0],
          pressed: at,
          barNow: await bar.boundingBox(),
          held: await bar.getAttribute('data-held'),
          ...seen,
        };
      },
    );
    if (first !== null) {
      console.info(`TIME-BAR-VM-DRAG ${JSON.stringify(first)}`);
      await win.mouse.up();
      await expect(under).toHaveCount(0);
      await drag();
    }
  } else await drag();
  await expect(under).toHaveText(/^\d+:\d\d$/);
  const held = Number(await bar.getAttribute('data-held'));
  expect(Math.abs(held - durationMs * 0.3)).toBeLessThan(durationMs * 0.03);
  await expect
    .poll(async () => (await backgroundTiming(win)).seek)
    .toMatchObject({ toMs: held, paused: true });
  await heldAt(copies, held / 1000, 'held where the finger is, while dragging');
  await win.mouse.up();
  await expect(under).toHaveCount(0);
  await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBeUndefined();
  expect((await backgroundTiming(win)).seek?.toMs).toBe(held);
  const before = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).rev,
  );
  await letTimePass(win, 500, 'nothing else moves it once let go');
  const after = await win.evaluate(
    async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).rev,
  );
  expect(after, 'no move after the drag was let go').toBe(before);
  await inStep(copies, () => backgroundTiming(win), 'dragged to three tenths along');

  // Pause: every copy held where the engine's pause put it; the row says so, and offers Play.
  await bg.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBe(true);
  const paused = (await backgroundTiming(win)).seek?.toMs ?? 0;
  await heldAt(copies, paused / 1000, 'paused');
  await expect(bg).toHaveAttribute('data-paused', 'true');
  await letTimePass(win, 1500, 'paused, it waits');
  await heldAt(copies, paused / 1000, 'still paused');
  // Moved while paused: it waits at its new point.
  await clickAlong(win, bar, 0.5);
  await expect
    .poll(async () => Math.abs(((await backgroundTiming(win)).seek?.toMs ?? 0) - durationMs * 0.5))
    .toBeLessThan(durationMs * 0.03);
  expect((await backgroundTiming(win)).seek?.paused).toBe(true);
  await heldAt(copies, ((await backgroundTiming(win)).seek?.toMs ?? 0) / 1000, 'moved while paused');
  // Play: on from there, in step.
  await bg.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBeUndefined();
  await inStep(copies, () => backgroundTiming(win), 'played on');
  await expect(bg).not.toHaveAttribute('data-paused', 'true');
  await app.close();
});

test('a video on the slide and the picture-in-picture box’s video: each row moves its own in step on two screens (the slide’s sound too), and pauses it there', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-time-bar-slide-'));
  const onSlide = await makeTestVideo(win, join(dir, 'Placeholder slide clip.webm'), {
    seconds: 12,
    hue: 200,
    tone: 330,
  });
  const inBox = await makeTestVideo(win, join(dir, 'Placeholder box clip.webm'), { seconds: 10, hue: 120 });
  const [slideVideo = '', boxVideo = ''] = await importAndGetIds(win, [onSlide, inBox]);
  const presentationId = await slideWithVideo(win, dir, slideVideo);
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const [a, b] = outputPages(app) as [Page, Page];
  for (const o of [a, b]) await outputReady(o);
  const audio = await audioPage(app);
  await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 });
  await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: boxVideo } });

  // The slide's video: its own row, moved in step on both screens and in the audio player (its sound).
  const slidePicture = `[data-layer="slide"] video[data-media-id="${slideVideo}"]`;
  const slideCopies: Copy[] = [
    { name: 'the first screen', page: a, selector: slidePicture },
    { name: 'the second screen', page: b, selector: slidePicture },
    {
      name: 'the audio player',
      page: audio,
      selector: `audio[data-key^="slide:"][data-media-id="${slideVideo}"]`,
      sound: true,
    },
  ];
  const slideRow = row(win, `slide:${slideVideo}`);
  const slideBar = slideRow.getByRole('slider', { name: 'Time of the video on the slide', exact: true });
  await expect(slideBar).toBeVisible({ timeout: 15_000 });
  const slideLength = (await snapshot(win)).videoFiles?.[slideVideo]?.durationMs ?? 0;
  expect(slideLength).toBeGreaterThan(10_000);
  await inStep(slideCopies, () => slideTiming(win, slideVideo, true), 'the slide’s video playing');
  await clickAlong(win, slideBar, 0.6);
  await expect
    .poll(async () =>
      Math.abs(((await slideTiming(win, slideVideo, true)).seek?.toMs ?? 0) - slideLength * 0.6),
    )
    .toBeLessThan(slideLength * 0.03);
  await inStep(slideCopies, () => slideTiming(win, slideVideo, true), 'the slide’s video moved');
  // Paused there: both screens and its sound wait at the same point; played on, in step again.
  await slideRow.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await slideTiming(win, slideVideo, true)).seek?.paused).toBe(true);
  const waits = ((await slideTiming(win, slideVideo, true)).seek?.toMs ?? 0) / 1000;
  await heldAt(slideCopies, waits, 'the slide’s video paused');
  await slideRow.getByRole('button', { name: 'Play' }).click();
  await inStep(slideCopies, () => slideTiming(win, slideVideo, true), 'the slide’s video played on');

  // The box's video: its own row, moved in step on both screens (the box makes no sound).
  const boxPicture = `[data-testid="pip-box"] [data-pip-picture="media"] video[data-media-id="${boxVideo}"]`;
  const boxCopies: Copy[] = [
    { name: 'the first screen', page: a, selector: boxPicture },
    { name: 'the second screen', page: b, selector: boxPicture },
  ];
  const boxRow = row(win, 'pip');
  const boxBar = boxRow.getByRole('slider', {
    name: 'Time of the video in the picture-in-picture box',
    exact: true,
  });
  await expect(boxBar).toBeVisible({ timeout: 15_000 });
  const boxLength = (await snapshot(win)).videoFiles?.[boxVideo]?.durationMs ?? 0;
  expect(boxLength).toBeGreaterThan(8000);
  await clickAlong(win, boxBar, 0.25);
  await expect
    .poll(async () => Math.abs(((await boxTiming(win, boxVideo)).seek?.toMs ?? 0) - boxLength * 0.25))
    .toBeLessThan(boxLength * 0.03);
  await inStep(boxCopies, () => boxTiming(win, boxVideo), 'the box’s video moved');
  await boxRow.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await boxTiming(win, boxVideo)).seek?.paused).toBe(true);
  await heldAt(
    boxCopies,
    ((await boxTiming(win, boxVideo)).seek?.toMs ?? 0) / 1000,
    'the box’s video paused',
  );
  // The slide's video plays on meanwhile: each row moves only its own.
  await inStep(slideCopies, () => slideTiming(win, slideVideo, true), 'the slide’s video, untouched');
  await expectNoSeriousA11yIssues(win, 'the slide’s and the box’s time bars');
  await app.close();
});

test('a single sound and an audio playlist’s track: moved in step in the audio player, the track from Music’s bar too, on to the next track at its end', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-time-bar-sound-'));
  const [long = '', one = '', two = ''] = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder long tone.wav'), { seconds: 40, hz: 440 }),
    makeTestTone(join(dir, 'Placeholder track one.wav'), { seconds: 20, hz: 330 }),
    makeTestTone(join(dir, 'Placeholder track two.wav'), { seconds: 12, hz: 550 }),
  ]);
  const audio = await audioPage(app);
  const copy = (id: string): Copy[] => [
    { name: 'the audio player', page: audio, selector: `audio[data-media-id="${id}"]` },
  ];
  await dispatch(win, {
    type: 'playAudio',
    audio: { id: 'placeholder-sound', title: 'Placeholder sound', mediaId: long, volume: 1, loop: false },
  });
  const soundRow = row(win, 'audio');
  const soundBar = soundRow.getByRole('slider', { name: 'Time of the sound playing', exact: true });
  await expect(soundBar).toBeVisible({ timeout: 15_000 });
  await clickAlong(win, soundBar, 0.5);
  await expect
    .poll(async () => Math.abs(((await soundTiming(win)).seek?.toMs ?? 0) - 20_000))
    .toBeLessThan(1200);
  await inStep(copy(long), () => soundTiming(win), 'the sound moved');
  await soundRow.getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await soundTiming(win)).seek?.paused).toBe(true);
  await heldAt(copy(long), ((await soundTiming(win)).seek?.toMs ?? 0) / 1000, 'the sound paused');
  await soundRow.getByRole('button', { name: 'Play' }).click();
  await inStep(copy(long), () => soundTiming(win), 'the sound played on');

  // An audio playlist's track: under LIVE and in Music, the same bar.
  const listId = await win.evaluate(
    async ({ one, two }) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.music.create('Placeholder before sabha');
      if (!list.ok || !list.id) throw new Error('not made');
      await d.music.addTracks(list.id, [one, two], null);
      return list.id;
    },
    { one, two },
  );
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 0), listId);
  await expect.poll(async () => (await snapshot(win)).layers.audio?.mediaId).toBe(one);
  await openSection(win, 'audio');
  const musicBar = win
    .getByTestId('music-panel')
    .getByRole('slider', { name: 'Time of the track playing', exact: true });
  await expect(musicBar).toBeVisible({ timeout: 15_000 });
  await expect(
    row(win, 'audio').getByRole('slider', { name: 'Time of the music playing', exact: true }),
  ).toBeVisible();
  await clickAlong(win, musicBar, 0.5);
  await expect
    .poll(async () => Math.abs(((await soundTiming(win)).seek?.toMs ?? 0) - 10_000))
    .toBeLessThan(800);
  await inStep(copy(one), () => soundTiming(win), 'the track moved from Music');
  // At its end: on to the next track, as at any end.
  await clickAlong(win, musicBar, 0.995);
  await expect.poll(async () => (await snapshot(win)).layers.audio?.mediaId).toBe(two);
  await inStep(copy(two), () => soundTiming(win), 'the next track');
  await expectNoSeriousA11yIssues(win, 'the sound’s and Music’s time bars');
  await app.close();
});

test('Simple Mode’s bar moves, pauses and plays what plays as Pro Mode’s (no skip), with its time left; the bars fit 1024 × 645 in both modes', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // CI's operator window, about 1024 × 645.
  await win.setViewportSize({ width: 1024, height: 645 });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-time-bar-simple-'));
  const file = await makeTestVideo(win, join(dir, 'Placeholder simple clip.webm'), { seconds: 10, hue: 300 });
  const [mediaId = '', tone = ''] = await importAndGetIds(win, [
    file,
    makeTestTone(join(dir, 'Placeholder simple tone.wav'), { seconds: 30, hz: 440 }),
  ]);
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
  });
  await dispatch(win, {
    type: 'playAudio',
    audio: { id: 'placeholder-sound', title: 'Placeholder sound', mediaId: tone, volume: 1, loop: false },
  });
  /** Each row whole inside the window and its column, nothing past their edges, Next (Pro Mode's, over the bars) in view. */
  const fits = async (mode: string, next: Locator) => {
    const rows = win.getByTestId('time-bar-row');
    await expect(rows).toHaveCount(2);
    for (const r of await rows.all()) {
      await expect(r).toBeVisible();
      const box = await r.boundingBox();
      if (!box) throw new Error(`${mode}: a row is not drawn`);
      expect(box.x + box.width, `${mode}: the row inside the window`).toBeLessThanOrEqual(1024);
      expect(
        await r.evaluate((el) => el.scrollWidth <= el.clientWidth),
        `${mode}: nothing past the row`,
      ).toBe(true);
    }
    const shown = await next.boundingBox();
    if (!shown) throw new Error(`${mode}: Next is not drawn`);
    expect(shown.y + shown.height, `${mode}: Next in view, the bars under it`).toBeLessThanOrEqual(645);
  };

  // Pro Mode: the bars move, with Pause before each.
  await expect(row(win, 'background').getByRole('slider')).toBeVisible({ timeout: 15_000 });
  await expect(row(win, 'audio').getByRole('slider')).toBeVisible({ timeout: 15_000 });
  await fits('Pro Mode', win.getByTestId('show-next'));
  await expectNoSeriousA11yIssues(win, 'the time bars at 1024 × 645, Pro Mode');
  // The sound paused in Pro Mode: Simple Mode plays it on.
  await row(win, 'audio').getByRole('button', { name: 'Pause' }).click();
  await expect.poll(async () => (await soundTiming(win)).seek?.paused).toBe(true);

  // Simple Mode: the bar and its time left (no elapsed time), moved as Pro Mode's, with Pause and Play (Session 56, the
  // owner's words: drag LIVE's time bar in both modes, and Pause under LIVE in Simple Mode; until then it showed the
  // bar, moved nothing and had Play only on what was paused).
  await win.getByTestId('app-header').getByRole('button', { name: 'Simple Mode', exact: true }).dblclick();
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  const bg = row(win, 'background');
  const moves = bg.getByRole('slider', { name: 'Time of the background video', exact: true });
  await expect(moves).toBeVisible();
  await expect(bg.getByRole('progressbar')).toHaveCount(0);
  await expect(bg.getByTestId('time-bar-left')).toHaveText(/^-\d+:\d\d$/);
  await expect(bg.getByTestId('time-bar-elapsed')).toHaveCount(0);
  await expect(bg.getByTestId('time-bar-pause')).toBeEnabled();
  await expect(row(win, 'audio').getByTestId('time-bar-play')).toBeVisible();
  // Pro Mode's layout since Session 55 (Part 18): the bars under Next and Back there too, the bar of clears in view.
  await fits('Simple Mode', win.getByTestId('simple-mode').getByTestId('show-next'));
  await expect(win.getByTestId('simple-buttons')).toBeInViewport({ ratio: 1 });
  const length = (await snapshot(win)).layers.background;
  const durationMs = length?.kind === 'media' ? (length.durationMs ?? 0) : 0;
  await clickAlong(win, moves, 0.8);
  await expect
    .poll(async () => Math.abs(((await backgroundTiming(win)).seek?.toMs ?? 0) - durationMs * 0.8))
    .toBeLessThan(durationMs * 0.05);
  // The engine moves and pauses in Simple Mode, from the window and the API alike, and never refuses Play; Back 15 s
  // and the rest stay Pro Mode's.
  for (const command of [
    { type: 'moveTo', playing: { layer: 'background' }, toMs: 1000 },
    { type: 'pausePlaying', playing: { layer: 'background' } },
  ])
    expect(await dispatch(win, command), JSON.stringify(command)).toMatchObject({ ok: true });
  expect(await dispatch(win, { type: 'skip', layer: 'background', jump: 'back' })).toMatchObject({
    ok: false,
    error: 'forbidden',
  });
  await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBe(true);
  expect(Math.abs(((await backgroundTiming(win)).seek?.toMs ?? 0) - 1000)).toBeLessThan(500);
  await expect(bg).toHaveAttribute('data-paused', 'true');
  await bg.getByTestId('time-bar-play').click();
  await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBeUndefined();
  await expect(row(win, 'audio')).toHaveAttribute('data-paused', 'true');
  await row(win, 'audio').getByTestId('time-bar-play').click();
  await expect.poll(async () => (await soundTiming(win)).seek?.paused).toBeUndefined();
  await expect(row(win, 'audio')).not.toHaveAttribute('data-paused', 'true');
  // Both playing: Pause on each row, no Play.
  await expect(win.getByTestId('time-bar-play')).toHaveCount(0);
  await expect(win.getByTestId('time-bar-pause')).toHaveCount(2);
  await expectNoSeriousA11yIssues(win, 'the time bars at 1024 × 645, Simple Mode');
  await app.close();
});

for (const engine of ['chromium', 'webkit'] as Engine[]) {
  test(`the phone’s bar (${engine}) is refused in words, its move, Pause and Play, in Pro Mode and in Simple Mode; moved to the window’s bar: a click or a drag moves what plays in step on the screen, Pause and Play too, in both modes`, async () => {
    test.setTimeout(180_000);
    const { app } = await launchApp(NETWORK_ENV);
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-time-bar-phone-'));
    const file = await makeTestVideo(win, join(dir, 'Placeholder phone clip.webm'), {
      seconds: 10,
      hue: 60,
      tone: 440,
    });
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await setUpScreen(win);
    const hall = await outputPage(app);
    await outputReady(hall);
    const audio = await audioPage(app);
    const copies: Copy[] = [
      {
        name: 'the screen',
        page: hall,
        selector: `[data-layer="background"] video[data-media-id="${mediaId}"]`,
      },
      { name: 'the audio player', page: audio, selector: `audio[data-media-id="${mediaId}"]`, sound: true },
    ];
    await dispatch(win, {
      type: 'setBackground',
      background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: true },
    });
    const { base, port } = await networkOn(win);
    const code = await pairingCode(win, 'remote', 'Placeholder phone');
    const phone = await device(engine);
    const p = phone.page;
    try {
      await pairByQr(p, base, code, '/remote');
      await expect(p.getByTestId('connection')).toHaveText('Connected');
      // A paired script also asks through the HTTP route.
      // Generated at run time, kept in memory and never printed, as in simple-phone.spec.ts.
      const script = await pairToken(win, port, 'remote', 'Placeholder time-bar script');
      // The window's bar (the phone's under its live picture went with the phone rule, alpha.23, QA23-PHONE-1: "they
      // cant change videos"; its page is the UI builder's).
      const bg = row(win, 'background');
      const bar = bg.getByRole('slider', { name: 'Time of the background video', exact: true });
      await expect(bar).toBeVisible({ timeout: 15_000 });
      await expect(bg.getByTestId('time-bar-left')).toHaveText(/^-\d+:\d\d$/);
      const length = (await snapshot(win)).layers.background;
      const durationMs = length?.kind === 'media' ? (length.durationMs ?? 0) : 0;
      expect(durationMs).toBeGreaterThan(8000);
      const background = { layer: 'background' };
      /** The phone's and the script's move, Pause and Play, each refused in these words, nothing moved. */
      const refused = async (words: 'media' | 'simple') => {
        for (const from of [
          { win, page: p },
          { win, port, token: script },
        ]) {
          await expectPhoneRefuses(
            from,
            'POST',
            '/api/v1/playing/move',
            { playing: background, toMs: Math.round(durationMs * 0.5) },
            words,
          );
          await expectPhoneRefuses(from, 'POST', '/api/v1/playing/pause', { playing: background }, words);
          await expectPhoneRefuses(from, 'POST', '/api/v1/playing/play', { playing: background }, words);
        }
      };

      // Pro Mode: the phone's tap, Pause and Play refused, the video playing on where it was.
      await refused('media');
      expect((await backgroundTiming(win)).seek).toBeUndefined();
      // Moved to the window (was the phone's tap halfway along): the screen and the audio player land there in step.
      await clickAlong(win, bar, 0.5);
      await expect
        .poll(async () => Math.abs(((await backgroundTiming(win)).seek?.toMs ?? 0) - durationMs * 0.5))
        .toBeLessThan(durationMs * 0.04);
      await inStep(copies, () => backgroundTiming(win), 'clicked halfway along in the window');

      // Moved to the window (was the phone's drag): the time under the finger shows, and on letting go it plays on
      // from there. In sight first (clickAlong's way): at a squeeze LIVE's bar room is shorter than its row (split B).
      await bar.scrollIntoViewIfNeeded();
      const box = await bar.boundingBox();
      if (!box) throw new Error('the bar is not drawn');
      await win.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2);
      await win.mouse.down();
      await win.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 6 });
      await expect(bg.getByTestId('time-bar-under')).toBeVisible();
      const held = Number(await bar.getAttribute('data-held'));
      await win.mouse.up();
      await expect.poll(async () => (await backgroundTiming(win)).seek?.toMs).toBe(held);
      await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBeUndefined();
      await inStep(copies, () => backgroundTiming(win), 'dragged in the window');

      // Moved to the window (was the phone's): Pause and Play.
      await bg.getByRole('button', { name: 'Pause' }).click();
      await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBe(true);
      await heldAt(copies, ((await backgroundTiming(win)).seek?.toMs ?? 0) / 1000, 'paused from the window');
      await expect(bg).toHaveAttribute('data-paused', 'true');
      // Paused: the phone's Play refused, still held.
      await refused('media');
      await bg.getByRole('button', { name: 'Play' }).click();
      await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBeUndefined();
      await inStep(copies, () => backgroundTiming(win), 'played on from the window');

      // Simple Mode, with the video paused across the change: the phone and the script refused in Simple Mode's
      // words; the window's bar moves it, Play and Pause (the Simple Mode test above walks it too).
      await bg.getByRole('button', { name: 'Pause' }).click();
      await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBe(true);
      await win
        .getByTestId('app-header')
        .getByRole('button', { name: 'Simple Mode', exact: true })
        .dblclick();
      await expect(win.getByTestId('simple-mode')).toBeVisible();
      await refused('simple');
      const simpleBar = row(win, 'background').getByRole('slider', {
        name: 'Time of the background video',
        exact: true,
      });
      await expect(simpleBar).toBeVisible();
      await clickAlong(win, simpleBar, 0.7);
      await expect
        .poll(async () => Math.abs(((await backgroundTiming(win)).seek?.toMs ?? 0) - durationMs * 0.7))
        .toBeLessThan(durationMs * 0.05);
      expect((await backgroundTiming(win)).seek?.paused).toBe(true);
      await heldAt(
        copies,
        ((await backgroundTiming(win)).seek?.toMs ?? 0) / 1000,
        'moved while paused in Simple Mode',
      );
      await row(win, 'background').getByTestId('time-bar-play').click();
      await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBeUndefined();
      await inStep(copies, () => backgroundTiming(win), 'played on from the window in Simple Mode');
      await row(win, 'background').getByTestId('time-bar-pause').click();
      await expect.poll(async () => (await backgroundTiming(win)).seek?.paused).toBe(true);
      await heldAt(
        copies,
        ((await backgroundTiming(win)).seek?.toMs ?? 0) / 1000,
        'paused from the window in Simple Mode',
      );
    } finally {
      await phone.close();
    }
    await app.close();
  });
}

/** Open the slide editor on a presentation, by its row in the library: its own window (Session 55, Part 17a). */
async function openEditor(
  app: ElectronApplication,
  win: Page,
  name: string,
): Promise<{ ed: Page; editor: Locator }> {
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByTestId('presentation-row')
    .filter({ hasText: name })
    .click();
  await win.getByTestId('edit-slides').click();
  const opened = await slideEditorWindow(app);
  await sizeSlideEditor(app, opened.ed, { width: 1600, height: 900 });
  return opened;
}

/** In the slide editor: the video's own "Show the play bar on the screens", set as asked, then saved. */
async function setPlayBar(app: ElectronApplication, win: Page, on: boolean): Promise<void> {
  const { ed, editor } = await openEditor(app, win, 'Placeholder Play Bar');
  // The video sits in the slide's top right quarter, over the words: a click in its middle chooses it.
  const canvas = editor.getByTestId('editor-canvas');
  const box = await canvas.boundingBox();
  const scale = Number(await canvas.getAttribute('data-scale'));
  if (!box) throw new Error('no canvas');
  await ed.mouse.click(box.x + 1440 * scale, box.y + 270 * scale);
  await expect(editor.getByTestId('inspector-media')).toBeVisible();
  const toggle = editor.getByTestId('field-play-bar');
  await expect(toggle).toHaveAttribute('aria-checked', String(!on));
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', String(on));
  if (on) await expectNoSeriousA11yIssues(ed, 'a video’s settings with its play bar');
  await editor.getByTestId('save-slides').click();
  await slideEditorClosed(app);
}

test('the play bar on the screens: off unless ticked; ticked in the slide editor, both screens draw it along the bottom of the slide’s video, the same at the same moment, its mark following Pause and Play; unticked, gone', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '1',
    DRASHTI_TEST_CLOCK_HOLD: '1',
  });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1600, height: 900 });
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-play-bar-'));
  const file = await makeTestVideo(win, join(dir, 'Placeholder play bar clip.webm'), {
    seconds: 10,
    hue: 160,
  });
  const [mediaId = ''] = await importAndGetIds(win, [file]);
  const presentationId = await slideWithVideo(win, dir, mediaId, true);
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const screens = outputPages(app) as [Page, Page];
  for (const o of screens) await outputReady(o);
  await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 });
  const video = (o: Page) => o.locator(`[data-layer="slide"] video[data-media-id="${mediaId}"]`);
  const playBar = (o: Page) => o.locator('[data-layer="slide"] [data-play-bar]');
  for (const o of screens) await expect(video(o)).toHaveCount(1);
  // Off unless ticked: no bar on either screen.
  for (const o of screens) await expect(playBar(o)).toHaveCount(0);

  // Ticked: both screens draw it along the bottom of the video, playing (a pause mark, as a deck's video shows).
  await setPlayBar(app, win, true);
  const element = await win.evaluate(async (id) => {
    const doc = await (globalThis as PageGlobals).drashti.library.getPresentation(id);
    return doc?.groups[0]?.slides[0]?.slide.elements.find((e) => e.kind === 'video') ?? null;
  }, presentationId);
  expect(element).toMatchObject({ kind: 'video', playBar: true });
  for (const o of screens) {
    await expect(playBar(o)).toHaveAttribute('data-state', 'playing');
    await expect(playBar(o).locator('svg[data-mark="pause"]')).toHaveCount(1);
    await expect(playBar(o).locator('[data-play-bar-time]')).toHaveText(/^\d+:\d\d \/ \d+:\d\d$/);
    const bar = await playBar(o).locator(':scope > div').boundingBox();
    const shown = await video(o).boundingBox();
    if (!bar || !shown) throw new Error('not drawn');
    expect(Math.abs(bar.y + bar.height - (shown.y + shown.height)), 'along the video’s bottom').toBeLessThan(
      1.5,
    );
    expect(Math.abs(bar.width - shown.width), 'as wide as the video').toBeLessThan(1.5);
  }
  // Held at one moment (the engine's time), the two screens draw the same bar.
  const drawn = (o: Page) =>
    playBar(o)
      .locator(':scope > div')
      .evaluate(
        (el) =>
          `${el.dataset['fraction'] ?? ''} ${el.querySelector('[data-play-bar-time]')?.textContent ?? ''}`,
      );
  await holdClock(app, Date.now());
  try {
    await expect.poll(async () => (await drawn(screens[0])) === (await drawn(screens[1]))).toBe(true);
  } finally {
    await holdClock(app, null);
  }

  // Paused from LIVE's time bar: a play mark on both, at the same place, waiting.
  await row(win, `slide:${mediaId}`).getByRole('button', { name: 'Pause' }).click();
  for (const o of screens) {
    await expect(playBar(o)).toHaveAttribute('data-state', 'paused');
    await expect(playBar(o).locator('svg[data-mark="play"]')).toHaveCount(1);
  }
  await expect.poll(async () => (await drawn(screens[0])) === (await drawn(screens[1]))).toBe(true);
  const waiting = await drawn(screens[0]);
  await letTimePass(win, 1000, 'paused, its bar waits');
  expect(await drawn(screens[0])).toBe(waiting);
  await row(win, `slide:${mediaId}`).getByRole('button', { name: 'Play' }).click();
  for (const o of screens) await expect(playBar(o)).toHaveAttribute('data-state', 'playing');

  // Unticked: gone from both screens, the video playing on.
  await setPlayBar(app, win, false);
  for (const o of screens) await expect(playBar(o)).toHaveCount(0);
  for (const o of screens) await expect(video(o)).toHaveCount(1);
  await app.close();
});

/**
 * How much of `target` LIVE's time-bar room shows: "whole" within its client box (what its scroll shows) to half a
 * pixel, "out of sight", or how far it is cut.
 */
const inRoom = (target: Locator): Promise<string> =>
  target.evaluate((el) => {
    const room = el.closest('[data-testid="time-bar-room"]');
    if (!(room instanceof HTMLElement)) return 'not in the room';
    const box = room.getBoundingClientRect();
    const top = box.top + room.clientTop;
    const bottom = top + room.clientHeight;
    const left = box.left + room.clientLeft;
    const drawn = el.getBoundingClientRect();
    const cut = Math.max(
      top - drawn.top,
      drawn.bottom - bottom,
      left - drawn.left,
      drawn.right - (left + room.clientWidth),
    );
    if (cut <= 0.5) return 'whole';
    if (drawn.top >= bottom || drawn.bottom <= top) return 'out of sight';
    return `cut by ${cut.toFixed(1)} px`;
  });

/** Whether focus is on `target` or inside it. */
const holdsFocus = (target: Locator): Promise<boolean> =>
  target.evaluate((el) => el.contains(document.activeElement));

test('two things playing in LIVE’s one-bar room: Tab reaches the second row’s Pause and brings that whole row in; Shift+Tab or the wheel brings the first back whole, its amber last seconds in sight; a click never scrolls it (Y02)', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // 1024 wide, as CI's operator window, and tall enough for LIVE to keep the room's one row: at CI's 1024 × 645, with
  // the background, the box video and Background's skips up, the lead's split (B, 16 Dec) gives the room 13 px of its
  // 68 so the tool keeps its header and a notice (operator/live/live-tool-split.ts); B gives it its whole row from ~757 high.
  await win.setViewportSize({ width: 1024, height: 800 });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-time-bar-two-'));
  const file = await makeTestVideo(win, join(dir, 'Placeholder ending clip.webm'), { seconds: 14, hue: 120 });
  const boxFile = await makeTestVideo(win, join(dir, 'Placeholder box clip.webm'), { seconds: 10, hue: 200 });
  const [mediaId = '', boxId = '', tone = ''] = await importAndGetIds(win, [
    file,
    boxFile,
    makeTestTone(join(dir, 'Placeholder second tone.wav'), { seconds: 90, hz: 440 }),
  ]);
  const room = win.getByTestId('time-bar-room');
  // The background, not going round, held in its last 10 seconds: its time in amber (Session 55). Only the
  // background's row turns amber, and it is always the first row (playingNow).
  await dispatch(win, {
    type: 'setBackground',
    background: { kind: 'media', mediaId, media: 'video', fit: 'fill', loop: false },
  });
  const bg = room.locator('[data-testid="time-bar-row"][data-playing="background"]');
  await expect(bg.getByRole('slider', { name: 'Time of the background video', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await dispatch(win, { type: 'pausePlaying', playing: { layer: 'background' } });
  await dispatch(win, { type: 'moveTo', playing: { layer: 'background' }, toMs: 9000 });
  await expect(bg).toHaveAttribute('data-last-seconds', 'true');
  const amber = bg.getByTestId('time-bar-left');
  await expect(amber).toHaveClass(/text-warning-fg/u);
  // The picture-in-picture box's video as well: the second row, wholly under the room's fold. (alpha.29: the sound's
  // row, this test's second row until alpha.28, is the Sound desk's now, never the room's: CHANGES-29.md Layout §6 and
  // BUILD-SPEC.md §5 "What it replaces: today's audio sliders and Audio row"; PlayingBars excludeAudio, 2d2aa5976f;
  // PlayingAudioRow in the desk, 554e0977d0, 9c3ed8796f. The box's video is the room's own, after the background's in
  // playingNow's order, as the sound's was.)
  await dispatch(win, { type: 'showPip', source: { kind: 'media', mediaId: boxId } });
  const second = room.locator('[data-testid="time-bar-row"][data-playing="pip"]');
  const secondPause = second.getByRole('button', { name: 'Pause' });
  await expect(secondPause).toBeEnabled({ timeout: 15_000 });
  // A sound too: its row in the Sound desk's slot, and none in the room.
  await dispatch(win, {
    type: 'playAudio',
    audio: { id: 'placeholder-second', title: 'Placeholder second', mediaId: tone, volume: 1, loop: false },
  });
  const deskSound = win.locator(
    '[data-arrangement-slot="desk"] [data-testid="time-bar-row"][data-playing="audio"]',
  );
  await expect(deskSound.getByRole('button', { name: 'Pause' })).toBeEnabled({ timeout: 15_000 });
  await expect(room.locator('[data-testid="time-bar-row"][data-playing="audio"]')).toHaveCount(0);
  await expect(room.getByTestId('time-bar-row')).toHaveCount(2);
  expect(await inRoom(bg), 'the background’s row, at first').toBe('whole');
  expect(await inRoom(second), 'the box video’s row, at first').toBe('out of sight');

  // Tab: from the first row's Play on to the second row's Pause, focused and inside the room, and its whole row with
  // it (its bar and time left too, not only the button focus scrolling brings in).
  const tabTo = async (target: Locator, key: 'Tab' | 'Shift+Tab') => {
    for (let i = 0; i < 8 && !(await holdsFocus(target)); i++) await win.keyboard.press(key);
    expect(await holdsFocus(target), `${key} reaches it`).toBe(true);
  };
  await bg.getByRole('button', { name: 'Play' }).focus();
  await tabTo(secondPause, 'Tab');
  await expect(secondPause).toBeFocused();
  await expect.poll(() => inRoom(secondPause), { message: 'the second row’s Pause' }).toBe('whole');
  await expect.poll(() => inRoom(second), { message: 'the second row, whole' }).toBe('whole');
  expect(await inRoom(second.getByTestId('time-bar-left')), 'its time left').toBe('whole');
  // The room is one row high: the background's amber row is out of sight now (the review's "2 playing" point).
  expect(await inRoom(bg), 'the background’s row, the box video’s in').toBe('out of sight');

  // Shift+Tab back into the first row: it comes back whole, its amber time in sight.
  await tabTo(bg, 'Shift+Tab');
  await expect.poll(() => inRoom(bg), { message: 'the background’s row, back' }).toBe('whole');
  expect(await inRoom(amber), 'its amber time left').toBe('whole');
  await expect(bg).toHaveAttribute('data-last-seconds', 'true');

  // The wheel over the room, the box video's row in: scrolled back to the amber row, it shows whole.
  await tabTo(secondPause, 'Tab');
  await expect.poll(() => inRoom(second), { message: 'the second row, whole again' }).toBe('whole');
  const name = second.getByText('Box video', { exact: true });
  const over = await name.boundingBox();
  if (!over) throw new Error('the box video’s name is not drawn');
  await win.mouse.move(over.x + over.width / 2, over.y + over.height / 2);
  await win.mouse.wheel(0, -200);
  await expect.poll(() => inRoom(bg), { message: 'the background’s row, wheeled to' }).toBe('whole');
  expect(await inRoom(amber), 'its amber time left, wheeled to').toBe('whole');

  // A click on a half-shown row's Pause: it pauses, and the room never moves under the pointer.
  await win.evaluate(() => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) focused.blur();
  });
  await room.evaluate((el) => {
    el.scrollTop = 35;
  });
  expect(await inRoom(second), 'the box video’s row, half shown').toMatch(/^cut by/u);
  const press = await secondPause.boundingBox();
  if (!press) throw new Error('the box video’s Pause is not drawn');
  await win.mouse.click(press.x + press.width / 2, press.y + press.height / 2);
  await expect(second).toHaveAttribute('data-paused', 'true');
  await letTimePass(win, 200, 'a frame or more after the click');
  expect(await room.evaluate((el) => el.scrollTop), 'the room after a click').toBe(35);

  // At CI's own window, 1024 × 645, the lead's split as designed (B, 558d131ab9; its unit pins
  // live-tool-split.test.ts:109 and :206): LIVE keeps its picture and Go, the tool its header and a notice, and the room
  // scrolls in what is left. With the box video up that is 13 px of the row's 68 (:109), shorter than the slider's 28,
  // so the room is a scroller shorter than one row. With the background alone (its skips under Go) it is 36 (:206): the
  // slider, brought into sight as an operator scrolls to it, shows whole there and takes a drag.
  await win.setViewportSize({ width: 1024, height: 645 });
  const scrolls = () => room.evaluate((el) => el.scrollHeight > el.clientHeight);
  const rowHeight = await bg.evaluate((el) => el.getBoundingClientRect().height);
  await expect.poll(scrolls, { message: '1024 × 645, the box video up: the room scrolls' }).toBe(true);
  expect(await room.evaluate((el) => el.clientHeight), 'the room, shorter than one row').toBeLessThan(
    rowHeight,
  );
  await dispatch(win, { type: 'hidePip' });
  await expect(room.getByTestId('time-bar-row')).toHaveCount(1);
  await expect.poll(scrolls, { message: '1024 × 645, the background alone: still a scroller' }).toBe(true);
  const slider = bg.getByRole('slider', { name: 'Time of the background video', exact: true });
  await slider.scrollIntoViewIfNeeded();
  await expect
    .poll(() => inRoom(slider), { message: '1024 × 645: the slider, brought into sight' })
    .toBe('whole');
  const box = await slider.boundingBox();
  if (!box) throw new Error('the background’s slider is not drawn');
  await win.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await win.mouse.down();
  await win.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 6 });
  await expect(slider, '1024 × 645: a drag takes').toHaveAttribute('data-held', /^\d+$/u);
  await win.mouse.up();
  await app.close();
});
