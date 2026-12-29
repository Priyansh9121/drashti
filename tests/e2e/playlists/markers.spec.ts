import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { device, NETWORK_ENV, networkOn, pairByQr, pairingCode } from '../helpers/shows/devices';
import type { PageGlobals } from '../helpers/helpers';
import {
  holdStill,
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  setUpScreen,
} from '../helpers/helpers';
import { waitsFor } from '../helpers/ci-virtual-mac';
import { FRAME_60, pastEndBound } from './markers-vm';
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * Playback markers (Session 14): a video's start and end points and a named
 * marker, set from its Markers button in the media list; as a background it
 * loops between its points, and a jump to the marker from under the live
 * picture lands in step on two output windows and the audio player (which
 * plays its sound). Since Session 52 a video on a slide loops between its points
 * too. A phone's jump is refused in words (alpha.23, QA23-PHONE-1). A generated video with a tone only.
 */

async function audioPage(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => app.windows().some((w) => w.url().includes('audio.html'))).toBe(true);
  const page = app.windows().find((w) => w.url().includes('audio.html'));
  if (!page) throw new Error('no audio player');
  return page;
}

const FRAME = 1 / 30;
/**
 * How near the sound must be to the screens. A clip going round (or a jump) lands by seeking,
 * and a sound is then put right gently (never faster than 2%, so it is never heard): for a
 * moment after it can be a few frames out. Within 0.15 s is inside what broadcasters accept
 * (ITU-R BT.1359: up to about 90 ms early and 185 ms late); the screens must agree to two frames.
 */
const SOUND_MARGIN = 0.15;

interface Timing {
  startedAt: number;
  clip: { startMs: number; endMs: number | null };
  seek?: { at: number; toMs: number };
}

/** How far a window's copy is from where the clock says (seconds), the median of a few samples. */
function offsetOf(page: Page, selector: string, t: Timing): Promise<number | null> {
  return page.evaluate(
    async ({ selector, t }) => {
      const samples: number[] = [];
      for (let i = 0; i < 7; i++) {
        const v = document.querySelector<HTMLMediaElement>(selector);
        if (!v || !Number.isFinite(v.duration) || v.paused) return null;
        const start = t.clip.startMs / 1000;
        const end = Math.min(v.duration, (t.clip.endMs ?? v.duration * 1000) / 1000);
        const span = end - start;
        const from = t.seek ? t.seek.toMs / 1000 : start;
        const elapsed = (Date.now() - (t.seek ? t.seek.at : t.startedAt)) / 1000;
        const expected = start + ((from - start + elapsed) % span);
        const off = v.currentTime - expected;
        samples.push(((((off + span / 2) % span) + span) % span) - span / 2);
        // eslint-disable-next-line no-restricted-syntax -- in the page: samples 60 ms apart while the video plays
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      samples.sort((a, b) => a - b);
      return samples[3] ?? null;
    },
    { selector, t },
  );
}

/** Where a window's copy plays, sampled for a while (seconds). */
function positions(page: Page, selector: string, ms: number): Promise<number[]> {
  return page.evaluate(
    ({ selector, ms }) =>
      new Promise<number[]>((resolve) => {
        const seen: number[] = [];
        const t = setInterval(() => {
          const v = document.querySelector<HTMLMediaElement>(selector);
          if (v && Number.isFinite(v.duration)) seen.push(v.currentTime);
        }, 50);
        setTimeout(() => {
          clearInterval(t);
          resolve(seen);
        }, ms);
      }),
    { selector, ms },
  );
}

test('a background loops between its points; a jump to a marker lands in step on two screens and the audio player', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({
    ...NETWORK_ENV,
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '1',
  });
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-markers-e2e-'));
  const video = await makeTestVideo(win, join(dir, 'Placeholder marked clip.webm'), {
    seconds: 8,
    hue: 200,
    tone: 330,
  });
  await importAndGetIds(win, [video]);
  const mediaId =
    (await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia()))[0]?.id ?? '';

  // Its Markers button in the media list: start 0:02, end 0:06, a marker at 0:04.
  await openLibrary(win);
  await win.getByRole('tab', { name: 'Media' }).click();
  await win.getByTestId('media-markers').first().click();
  const dialog = win.getByTestId('edit-video');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('markers-start').fill('0:02.0');
  await dialog.getByTestId('markers-end').fill('0:06.0');
  await dialog.getByRole('button', { name: 'More', exact: true }).click();
  const preview = dialog.getByTestId('edit-video-preview');
  await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(1);
  await preview.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 4;
  });
  await expect.poll(() => preview.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(4, 1);
  await dialog.getByTestId('marker-name').fill('Placeholder chorus');
  await dialog.getByTestId('marker-add').click();
  await expect(dialog.getByTestId('markers-list')).toContainText('Placeholder chorus');
  await expectNoSeriousA11yIssues(win, 'setting markers');
  await dialog.getByTestId('markers-save').click();
  await expect(dialog).toHaveCount(0);
  const kept = await win.evaluate((id) => (globalThis as PageGlobals).drashti.media.markers(id), mediaId);
  expect(kept).toMatchObject({
    startMs: 2000,
    endMs: 6000,
    markers: [{ name: 'Placeholder chorus', atMs: 4000 }],
  });

  // Two screens and the background, looping.
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const [a, b] = outputPages(app) as [Page, Page];
  for (const o of [a, b]) await outputReady(o);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: true },
      }),
    mediaId,
  );
  const picture = `[data-layer="background"] video[data-media-id="${mediaId}"]`;
  const sound = `audio[data-media-id="${mediaId}"]`;
  const audio = await audioPage(app);
  for (const [page, selector] of [
    [a, picture],
    [b, picture],
    [audio, sound],
  ] as const)
    await expect
      .poll(() =>
        page.evaluate((s) => !(document.querySelector<HTMLMediaElement>(s)?.paused ?? true), selector),
      )
      .toBe(true);
  // Between its points only, going round: never before 0:02 or (much) after 0:06.
  const seen = await positions(a, picture, 6000);
  expect(seen.length).toBeGreaterThan(20);
  expect(Math.min(...seen)).toBeGreaterThan(1.8);
  expect(Math.max(...seen)).toBeLessThan(6.35);
  expect(seen.some((p, i) => i > 0 && p < (seen[i - 1] ?? 0) - 2)).toBe(true);
  const state = async (): Promise<Timing> => {
    const bg = await win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.background,
    );
    if (bg?.kind !== 'media' || !bg.clip) throw new Error('no clip');
    return { startedAt: bg.startedAt, clip: bg.clip, ...(bg.seek ? { seek: bg.seek } : {}) };
  };
  /** Wait until the two screens are within two frames of each other, the sound near them, and each near the clock. */
  const inStep = async (t: Timing) => {
    const end = Date.now() + 15_000;
    // Every look, for a failure's message: how each copy moved (Sessions 31–36, the named flakes).
    const seen: string[] = [];
    for (;;) {
      const offsets = await Promise.all([
        offsetOf(a, picture, t),
        offsetOf(b, picture, t),
        offsetOf(audio, sound, t),
      ]);
      seen.push(offsets.map((o) => (o === null ? 'none' : o.toFixed(3))).join(' '));
      const [pa, pb, heard] = offsets;
      if (
        pa != null &&
        pb != null &&
        heard != null &&
        [pa, pb, heard].every((o) => Math.abs(o) < 0.25) &&
        Math.abs(pa - pb) < 2 * FRAME &&
        Math.abs(heard - (pa + pb) / 2) < SOUND_MARGIN
      )
        return;
      if (Date.now() > end)
        throw new Error(
          `Not in step after 15 s. Offsets (screen, screen, sound), each look:\n${seen.join('\n')}`,
        );
    }
  };
  await inStep(await state());

  // Jump to the marker from under the live picture: every copy is there, in step.
  const jumps = win.getByTestId('marker-jumps');
  await expect(jumps).toContainText('Placeholder chorus');
  await jumps.getByTestId('marker-jump').click();
  await expect.poll(async () => (await state()).seek?.toMs).toBe(4000);
  await inStep(await state());

  // From a phone remote no more (alpha.23, QA23-PHONE-1: "they cant change videos"): its tap on the marker is
  // refused in words, every copy where it was. Moved to the window (was the phone's tap): a second jump from under
  // the live picture lands there again, in step everywhere.
  const { base } = await networkOn(win);
  const phone = await device('webkit');
  try {
    await pairByQr(phone.page, base, await pairingCode(win, 'remote', 'Placeholder phone'), '/remote');
    await expect(phone.page.getByTestId('connection')).toHaveText('Connected');
    const markerId = kept.markers[0]?.id ?? '';
    expect(markerId).not.toBe('');
    await expectPhoneRefuses(
      { win, page: phone.page },
      'POST',
      `/api/v1/markers/${markerId}/jump`,
      { layer: 'background' },
      'media',
    );
    await expectNoSeriousA11yIssues(win, 'the marker jumps under LIVE', '[data-testid="marker-jumps"]');
    const before = (await state()).seek?.at ?? 0;
    await jumps.getByTestId('marker-jump').click();
    await expect.poll(async () => (await state()).seek?.at ?? 0).toBeGreaterThan(before);
    await inStep(await state());
  } finally {
    await phone.close();
  }
  await app.close();
});

/**
 * Note in a window, from now on, the furthest its copy plays: where the element is (every few
 * milliseconds) and, for a picture, the media time of every frame it puts on the screen.
 */
function watchFurthest(page: Page, selector: string): Promise<void> {
  return page.evaluate((s) => {
    const seen = { furthest: 0, samples: 0 };
    (globalThis as { endWatch?: typeof seen }).endWatch = seen;
    const framed = new WeakSet<HTMLVideoElement>();
    setInterval(() => {
      const v = document.querySelector<HTMLMediaElement>(s);
      if (!v || !Number.isFinite(v.duration)) return;
      seen.furthest = Math.max(seen.furthest, v.currentTime);
      seen.samples++;
      if (v instanceof HTMLVideoElement && !framed.has(v)) {
        framed.add(v);
        const onFrame = (_now: number, frame: VideoFrameCallbackMetadata) => {
          seen.furthest = Math.max(seen.furthest, frame.mediaTime);
          v.requestVideoFrameCallback(onFrame);
        };
        v.requestVideoFrameCallback(onFrame);
      }
    }, 2);
  }, selector);
}

test('a file played once stops at its end point, within two frames, on two screens and the audio player', async () => {
  test.setTimeout(120_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  // CI's virtual Mac alone lets a copy play on a little further before its stop (O68: markers-vm.ts).
  const waits = await waitsFor(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-end-point-e2e-'));
  const video = await makeTestVideo(win, join(dir, 'Placeholder end point clip.webm'), {
    seconds: 5,
    hue: 120,
    tone: 440,
  });
  await importAndGetIds(win, [video]);
  const mediaId =
    (await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia()))[0]?.id ?? '';
  // An end point between two of playback's quarter-second checks, which used to run up to 0.25 s past it.
  const END = 2.137;
  const set = await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.media.setMarkers(id, { startMs: null, endMs: 2137, markers: [] }),
    mediaId,
  );
  expect(set.ok).toBe(true);
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const [a, b] = outputPages(app) as [Page, Page];
  for (const o of [a, b]) await outputReady(o);
  const audio = await audioPage(app);
  const picture = `[data-layer="background"] video[data-media-id="${mediaId}"]`;
  const sound = `audio[data-media-id="${mediaId}"]`;
  const copies = [
    { name: 'the first screen', page: a, selector: picture },
    { name: 'the second screen', page: b, selector: picture },
    { name: 'the audio player', page: audio, selector: sound },
  ];
  for (const c of copies) await watchFurthest(c.page, c.selector);

  // Played once as the background: every copy plays to the end point and holds there.
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: false },
      }),
    mediaId,
  );
  const watched = (page: Page, selector: string) =>
    page.evaluate((s) => {
      const v = document.querySelector<HTMLMediaElement>(s);
      const seen = (globalThis as { endWatch?: { furthest: number; samples: number } }).endWatch;
      return { paused: v?.paused ?? null, at: v?.currentTime ?? null, ...seen };
    }, selector);
  for (const c of copies)
    await expect
      .poll(
        async () => {
          const w = await watched(c.page, c.selector);
          return w.paused === true && (w.at ?? 0) > 2 && (w.samples ?? 0) > 50;
        },
        { timeout: 30_000, message: `${c.name} holds at its end point` },
      )
      .toBe(true);
  // A moment more: nothing moves on from there.
  await holdStill(
    async () => {
      for (const c of copies) if ((await watched(c.page, c.selector)).paused !== true) return false;
      return true;
    },
    1000,
    'held at the end point, nothing moves on',
  );
  for (const c of copies) {
    const w = await watched(c.page, c.selector);
    console.log(
      `${c.name}: held at ${String(w.at)} s, furthest ${String(w.furthest)} s (end point ${END} s)`,
    );
    expect(w.paused, c.name).toBe(true);
    expect(Math.abs((w.at ?? 0) - END), `${c.name} is held at the end point`).toBeLessThanOrEqual(
      2 * FRAME_60,
    );
    const furthest = w.furthest ?? Infinity;
    if (waits.vm && furthest > pastEndBound(END, false))
      console.log(
        `MARKERS-VM-CAP ${JSON.stringify({
          copy: c.name,
          furthest,
          END,
          overMs: Math.round((furthest - pastEndBound(END, false)) * 10_000) / 10,
          heldAt: w.at,
          ...waits.vm,
        })}`,
      );
    expect(furthest, `${c.name} never plays past it`).toBeLessThanOrEqual(
      pastEndBound(END, waits.vm !== null),
    );
  }
  await app.close();
});

test('a video on a slide loops between its file’s start and end points, in step on two screens and the audio player (Session 52)', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-slide-points-e2e-'));
  const video = await makeTestVideo(win, join(dir, 'Placeholder slide points clip.webm'), {
    seconds: 8,
    hue: 280,
    tone: 330,
  });
  const [mediaId = ''] = await importAndGetIds(win, [video]);
  const words = join(dir, 'Placeholder Slide Points.txt');
  writeFileSync(words, '[Verse]\nPlaceholder words over a video\n');
  const [presentationId = ''] = await importAndGetIds(win, [words]);
  // Its start and end points, as Media's Markers keeps them: it plays between 0:02 and 0:06.
  const set = await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.media.setMarkers(id, { startMs: 2000, endMs: 6000, markers: [] }),
    mediaId,
  );
  expect(set.ok).toBe(true);
  // The slide's own video, looping (not a background: it goes and comes with the slide).
  await win.evaluate(
    async ({ presentationId, mediaId }) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(presentationId);
      if (!opened.ok) throw new Error(opened.message);
      const slide = opened.doc.groups[0]?.slides[0];
      if (!slide) throw new Error('The presentation has no slide.');
      slide.elements = [
        {
          id: 'placeholder-slide-video',
          kind: 'video',
          mediaId,
          frame: { x: 0, y: 0, width: 1920, height: 1080 },
          fit: 'fit',
          loop: true,
        },
        ...slide.elements,
      ];
      const saved = await d.library.saveSlides(presentationId, opened.doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
    },
    { presentationId, mediaId },
  );
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const [a, b] = outputPages(app) as [Page, Page];
  for (const o of [a, b]) await outputReady(o);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    presentationId,
  );
  const picture = `[data-layer="slide"] video[data-media-id="${mediaId}"]`;
  const sound = `audio[data-key^="slide:"][data-media-id="${mediaId}"]`;
  const audio = await audioPage(app);
  const copies = [
    { name: 'the first screen', page: a, selector: picture },
    { name: 'the second screen', page: b, selector: picture },
    { name: 'the audio player', page: audio, selector: sound },
  ];
  for (const c of copies)
    await expect
      .poll(
        () =>
          c.page.evaluate((s) => !(document.querySelector<HTMLMediaElement>(s)?.paused ?? true), c.selector),
        { message: `${c.name} plays it` },
      )
      .toBe(true);
  // Between its points only, going round: never before 0:02 or (much) after 0:06. Before, it played the whole file.
  const seen = await positions(a, picture, 6000);
  expect(seen.length).toBeGreaterThan(20);
  expect(Math.min(...seen)).toBeGreaterThan(1.8);
  expect(Math.max(...seen)).toBeLessThan(6.35);
  expect(seen.some((p, i) => i > 0 && p < (seen[i - 1] ?? 0) - 2)).toBe(true);
  // The points come from the engine (the slide layer's clips), from when the slide went up.
  const slideNow = () =>
    win.evaluate(
      async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide,
    );
  const slide = await slideNow();
  const clip = slide?.clips?.[mediaId];
  expect(clip).toEqual({ startMs: 2000, endMs: 6000 });
  if (!slide || !clip) throw new Error('The slide has no points.');
  /** Wait until the two screens are within two frames of each other, the sound near them, and each near the clock. */
  const inStep = async (t: Timing, what: string) => {
    const end = Date.now() + 15_000;
    const looks: string[] = [];
    for (;;) {
      const [pa, pb, heard] = await Promise.all(copies.map((c) => offsetOf(c.page, c.selector, t)));
      looks.push([pa, pb, heard].map((o) => (o == null ? 'none' : o.toFixed(3))).join(' '));
      if (
        pa != null &&
        pb != null &&
        heard != null &&
        [pa, pb, heard].every((o) => Math.abs(o) < 0.25) &&
        Math.abs(pa - pb) < 2 * FRAME &&
        Math.abs(heard - (pa + pb) / 2) < SOUND_MARGIN
      )
        return;
      if (Date.now() > end)
        throw new Error(
          `${what}: not in step after 15 s. Offsets (screen, screen, sound), each look:\n${looks.join('\n')}`,
        );
    }
  };
  await inStep({ startedAt: slide.shownAt, clip }, 'between 0:02 and 0:06');

  // New points saved while it plays (Media's Markers): both screens and its sound move between them, from the
  // slide's time as before, in step (SlideView.tsx's resync, the audio player's soundMoved).
  const moved = { startMs: 3000, endMs: 7000 };
  const saved = await win.evaluate(
    ({ id, moved }) => (globalThis as PageGlobals).drashti.media.setMarkers(id, { ...moved, markers: [] }),
    { id: mediaId, moved },
  );
  expect(saved.ok).toBe(true);
  await expect.poll(async () => (await slideNow())?.clips?.[mediaId]).toEqual(moved);
  expect((await slideNow())?.shownAt).toBe(slide.shownAt);
  await inStep({ startedAt: slide.shownAt, clip: moved }, 'between 0:03 and 0:07');
  const after = await positions(a, picture, 6000);
  expect(after.length).toBeGreaterThan(20);
  expect(Math.min(...after)).toBeGreaterThan(2.8);
  expect(Math.max(...after)).toBeLessThan(7.35);
  expect(after.some((p, i) => i > 0 && p < (after[i - 1] ?? 0) - 2)).toBe(true);
  await app.close();
});
