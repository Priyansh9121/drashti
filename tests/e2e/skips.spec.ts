import { expect, test } from '@playwright/test';
import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from './a11y';
import type { PageGlobals } from './helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  setUpScreen,
} from './helpers';
import { makeTestTone, makeTestVideo } from './test-media';

/*
 * Back 15 s and Forward 15 s (Session 50): under the live picture for the background video and a single sound,
 * and beside an audio playlist's Play and Pause, in Pro Mode; Last 10 s is no more (alpha.21, the owner's "remove
 * last 10s whole concept", 22 Nov 2026). Each lands in step on two screens and the audio player, as a jump to a
 * marker does, never past the file's start or end: Back within the first 15 s goes to the start, Forward within the
 * last 15 s to the end (a file played once holds it); an audio playlist goes on to its next track; paused, it moves
 * where playing will start. Simple Mode has an audio playlist's, in its Audio (Session 56: Pro Mode's own), and none under
 * the live picture. Generated media only, quiet, on displays no wider than 1024.
 */

async function audioPage(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => app.windows().some((w) => w.url().includes('audio.html'))).toBe(true);
  const page = app.windows().find((w) => w.url().includes('audio.html'));
  if (!page) throw new Error('no audio player');
  return page;
}

/** When a file started and where it jumped to, as the engine has it. */
interface Timing {
  startedAt: number;
  seek?: { at: number; toMs: number };
}

const backgroundLayer = (win: Page) =>
  win.evaluate(async () => {
    const bg = (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.background;
    return bg?.kind === 'media' ? bg : null;
  });

const audioLayer = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.audio);

const timingOf = (layer: { startedAt: number; seek?: { at: number; toMs: number } } | null): Timing => {
  if (!layer) throw new Error('nothing playing');
  return { startedAt: layer.startedAt, ...(layer.seek ? { seek: layer.seek } : {}) };
};

/**
 * How far a window's copy of a file played once (no start or end points) is from where the clock says, in
 * seconds, the median of a few samples; null while it is not there, has no length yet, or is not playing.
 */
function offsetOf(page: Page, selector: string, t: Timing): Promise<number | null> {
  return page.evaluate(
    async ({ selector, t }) => {
      const samples: number[] = [];
      for (let i = 0; i < 7; i++) {
        const v = document.querySelector<HTMLMediaElement>(selector);
        if (!v || !Number.isFinite(v.duration) || v.paused) return null;
        const from = t.seek ? t.seek.toMs / 1000 : 0;
        const elapsed = (Date.now() - (t.seek ? t.seek.at : t.startedAt)) / 1000;
        samples.push(v.currentTime - Math.min(v.duration, from + elapsed));
        // eslint-disable-next-line no-restricted-syntax -- in the page: samples 60 ms apart while it plays
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      samples.sort((a, b) => a - b);
      return samples[3] ?? null;
    },
    { selector, t },
  );
}

/** Each copy held at its end: paused there, as a file played once holds its last frame. */
const heldAtEnd = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const v = document.querySelector<HTMLMediaElement>(s);
    return (
      v !== null && Number.isFinite(v.duration) && v.paused && Math.abs(v.currentTime - v.duration) < 0.1
    );
  }, selector);

const FRAME = 1 / 30;
/** The sound near the screens (as markers.spec.ts allows a jump: within what broadcasters accept). */
const SOUND_MARGIN = 0.15;

/** Wait until every copy is near the clock, the screens within two frames of each other, the sound near them. */
async function inStep(copies: { page: Page; selector: string }[], t: Timing, what: string): Promise<void> {
  const end = Date.now() + 15_000;
  const seen: string[] = [];
  for (;;) {
    const offsets = await Promise.all(copies.map((c) => offsetOf(c.page, c.selector, t)));
    seen.push(offsets.map((o) => (o === null ? 'none' : o.toFixed(3))).join(' '));
    // Two screens and the audio player, or the audio player alone.
    const [first, second, heard] = offsets;
    const near = offsets.every((o) => o !== null && Math.abs(o) < 0.25);
    const screens = first == null || second == null || Math.abs(first - second) < 2 * FRAME;
    const sound =
      first == null ||
      second == null ||
      heard == null ||
      Math.abs(heard - (first + second) / 2) < SOUND_MARGIN;
    if (near && screens && sound) return;
    if (Date.now() > end)
      throw new Error(`${what}: not in step after 15 s. Offsets, each look:\n${seen.join('\n')}`);
  }
}

/** A skip button in a place (a row under the live picture, or the Music panel's), once it can be pressed. */
async function skipButton(place: Locator, name: 'Back 15 s' | 'Forward 15 s'): Promise<Locator> {
  const button = place.getByRole('button', { name });
  await expect(button).toBeEnabled({ timeout: 15_000 });
  return button;
}

test('the background video: Back 15 s and Forward 15 s under the live picture land in step on two screens and the audio player, and there is no Last 10 s', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-skips-video-'));
  // Shorter than 10 s and than 15 s: every skip meets its start or its end. Long enough that a slow computer's
  // in-step wait after Back never lets it reach its end by itself before Forward.
  const file = await makeTestVideo(win, join(dir, 'Placeholder skip clip.webm'), {
    seconds: 9,
    hue: 30,
    tone: 520,
  });
  const [mediaId = ''] = await importAndGetIds(win, [file]);
  await setUpScreen(win, 'Main Hall', 0);
  await setUpScreen(win, 'Overflow', 1);
  await expect.poll(() => outputPages(app).length).toBe(2);
  const [a, b] = outputPages(app) as [Page, Page];
  for (const o of [a, b]) await outputReady(o);
  const audio = await audioPage(app);
  const picture = `[data-layer="background"] video[data-media-id="${mediaId}"]`;
  const copies = [
    { page: a, selector: picture },
    { page: b, selector: picture },
    { page: audio, selector: `audio[data-media-id="${mediaId}"]` },
  ];

  // A video played once as the background: its row under the live picture has the two, once its length is known.
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'setBackground',
        background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: false },
      }),
    mediaId,
  );
  const row = win.getByTestId('playing-background');
  const back = await skipButton(row, 'Back 15 s');
  const forward = await skipButton(row, 'Forward 15 s');
  await expect(row.getByRole('button', { name: 'Last 10 s' })).toHaveCount(0);
  await inStep(copies, timingOf(await backgroundLayer(win)), 'playing');
  await expectNoSeriousA11yIssues(win, 'the background video’s skip buttons');
  const length = (await backgroundLayer(win))?.durationMs ?? 0;
  expect(length).toBeGreaterThan(5000);

  // Back within the first 15 s: to the start, everywhere.
  await letTimePass(win, 2000, 'the video plays two seconds in, within its first 15 s');
  await back.click();
  await expect.poll(async () => (await backgroundLayer(win))?.seek?.toMs).toBe(0);
  await inStep(copies, timingOf(await backgroundLayer(win)), 'Back 15 s to the start');

  // Forward within the last 15 s: to the end, where each copy holds (it is played once).
  await forward.click();
  await expect.poll(async () => (await backgroundLayer(win))?.seek?.toMs).toBe(length);
  for (const c of copies) await expect.poll(() => heldAtEnd(c.page, c.selector)).toBe(true);

  // Back 15 s from the end: the start again, playing in step.
  await back.click();
  await expect.poll(async () => (await backgroundLayer(win))?.seek?.toMs).toBe(0);
  await inStep(copies, timingOf(await backgroundLayer(win)), 'Back 15 s from the end');
  await app.close();
});

test('the sound: a single sound’s under the live picture, an audio playlist’s beside its Play and Pause, on to the next track and while paused; in Simple Mode Audio’s alone', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-skips-sound-'));
  const [long = '', one = '', two = ''] = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder long tone.wav'), { seconds: 40, hz: 440 }),
    makeTestTone(join(dir, 'Placeholder track one.wav'), { seconds: 20, hz: 330 }),
    makeTestTone(join(dir, 'Placeholder track two.wav'), { seconds: 12, hz: 550 }),
  ]);
  const audio = await audioPage(app);
  const copy = (id: string) => [{ page: audio, selector: `audio[data-media-id="${id}"]` }];

  // A single sound: its row under the live picture.
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'playAudio',
        audio: { id: 'placeholder-sound', title: 'Placeholder sound', mediaId: id, volume: 1, loop: false },
      }),
    long,
  );
  const row = win.getByTestId('playing-sound');
  const back = await skipButton(row, 'Back 15 s');
  const forward = await skipButton(row, 'Forward 15 s');
  await expect(row.getByRole('button', { name: 'Last 10 s' })).toHaveCount(0);
  await expectNoSeriousA11yIssues(win, 'the sound’s skip buttons');
  await letTimePass(win, 2000, 'the sound plays two seconds in, within its first 15 s');
  await back.click();
  await expect.poll(async () => (await audioLayer(win))?.seek?.toMs).toBe(0);
  await inStep(copy(long), timingOf(await audioLayer(win)), 'Back 15 s to the start');
  await forward.click();
  await expect.poll(async () => (await audioLayer(win))?.seek?.toMs ?? 0).toBeGreaterThanOrEqual(15_000);
  await inStep(copy(long), timingOf(await audioLayer(win)), 'Forward 15 s');
  await forward.click();
  await expect.poll(async () => (await audioLayer(win))?.seek?.toMs ?? 0).toBeGreaterThanOrEqual(30_000);
  await inStep(copy(long), timingOf(await audioLayer(win)), 'Forward 15 s again');
  // Within the last 15 s: to the end, where it stops.
  await forward.click();
  await expect.poll(async () => (await audioLayer(win))?.seek?.toMs).toBe(40_000);
  await expect.poll(() => heldAtEnd(audio, `audio[data-media-id="${long}"]`)).toBe(true);
  // Back 15 s from the end, where it held: 25 s in, exactly.
  await back.click();
  await expect.poll(async () => (await audioLayer(win))?.seek?.toMs).toBe(25_000);
  await inStep(copy(long), timingOf(await audioLayer(win)), 'Back 15 s from the end');

  // An audio playlist: its two are beside Play and Pause in the Music panel, not under the live picture.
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
  await openSection(win, 'audio');
  const panel = win.getByTestId('music-panel');
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 0), listId);
  await expect.poll(async () => (await audioLayer(win))?.mediaId).toBe(one);
  const skips = panel.getByTestId('music-skips');
  const musicForward = await skipButton(skips, 'Forward 15 s');
  await expect(row).toHaveCount(0);
  await expectNoSeriousA11yIssues(win, 'the Music panel’s skip buttons');
  await musicForward.click();
  await expect.poll(async () => (await audioLayer(win))?.seek?.toMs ?? 0).toBeGreaterThanOrEqual(15_000);
  // Within the last 15 s of track one: on to track two, as at any end.
  await musicForward.click();
  await expect.poll(async () => (await audioLayer(win))?.mediaId).toBe(two);
  await inStep(copy(two), timingOf(await audioLayer(win)), 'the next track');

  // Paused: the skips move where playing will start, and nothing sounds meanwhile.
  await panel.getByTestId('music-pause').click();
  await expect.poll(async () => (await audioLayer(win))?.pausedAtMs).toBeGreaterThanOrEqual(0);
  await expect(skips.getByRole('button', { name: 'Last 10 s' })).toHaveCount(0);
  await expect(audio.locator(`audio[data-media-id="${two}"]`)).toHaveCount(0);
  await (await skipButton(skips, 'Back 15 s')).click();
  await expect.poll(async () => (await audioLayer(win))?.pausedAtMs).toBe(0);
  await panel.getByTestId('music-play').click();
  await expect.poll(async () => (await audioLayer(win))?.pausedAtMs).toBeUndefined();
  await inStep(copy(two), timingOf(await audioLayer(win)), 'playing from where the skips left it');

  // Simple Mode (Session 56, the owner: Pro Mode's Audio there too): the track's two in Audio, beside its Play and
  // Pause, as in Pro Mode, and they move it there too; none under the live picture.
  await win.getByRole('button', { name: 'Simple Mode' }).dblclick();
  const simple = win.getByTestId('simple-mode');
  await expect(simple.getByTestId('time-bars')).toBeVisible();
  await expect(simple.getByTestId('marker-jumps')).toHaveCount(0);
  for (const name of ['Back 15 s', 'Forward 15 s'])
    await expect(simple.getByRole('button', { name })).toHaveCount(1);
  await expect(simple.getByRole('button', { name: 'Last 10 s' })).toHaveCount(0);
  // Back 15 s within track two's first 15 s (12 s long): to its start.
  await (await skipButton(simple.getByTestId('music-skips'), 'Back 15 s')).click();
  await expect.poll(async () => (await audioLayer(win))?.seek?.toMs).toBe(0);
  await app.close();
});

test('an audio playlist’s two sit in the row with its Play and Pause, in a window 1024 wide (Session 51)', async () => {
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  // CI's operator window, about 1024 × 645, with the live column as wide as it starts.
  await win.setViewportSize({ width: 1024, height: 645 });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-skips-row-'));
  const [one = '', two = ''] = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder row one.wav'), { seconds: 20, hz: 330 }),
    makeTestTone(join(dir, 'Placeholder row two.wav'), { seconds: 12, hz: 550 }),
  ]);
  const listId = await win.evaluate(
    async ({ one, two }) => {
      const d = (globalThis as PageGlobals).drashti;
      const list = await d.music.create('Placeholder row');
      if (!list.ok || !list.id) throw new Error('not made');
      await d.music.addTracks(list.id, [one, two], null);
      return list.id;
    },
    { one, two },
  );
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id, 0), listId);
  await openSection(win, 'audio');
  const row = win.getByTestId('music-panel').getByRole('group', { name: 'Play the music' });
  const pause = row.getByTestId('music-pause');
  await expect(pause).toBeVisible();
  // In the row itself (Session 50 put them in a row of their own under it), pressable once the length is known.
  await expect(row.getByTestId('music-skips')).toHaveCount(1);
  const controls = [
    row.getByRole('button', { name: 'Previous track' }),
    pause,
    row.getByRole('button', { name: 'Next track' }),
    await skipButton(row, 'Back 15 s'),
    await skipButton(row, 'Forward 15 s'),
    row.getByTestId('music-loop'),
    row.getByTestId('music-shuffle'),
  ];
  // One line: every control's middle level with Pause's, and nothing past the column's edge.
  const middles = await Promise.all(
    controls.map(async (control) => {
      const box = await control.boundingBox();
      if (!box) throw new Error('a control is not drawn');
      return box.y + box.height / 2;
    }),
  );
  const level = middles[1] ?? 0;
  expect(
    middles.every((y) => Math.abs(y - level) < 2),
    `each control's middle, from the top (px): ${middles.map((y) => y.toFixed(1)).join(' ')}`,
  ).toBe(true);
  expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await app.close();
});

test('interior Back 15 s and Forward 15 s buttons present their new position in LIVE and two outputs, with the audio player in step', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' });
  let stopPictures: () => Promise<void> = () => Promise.resolve();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-skips-interior-'));
    // The original 9 s fixture above still exercises the bounds. This separate ordinary clip leaves room for
    // two interior 15 s moves and the existing sync waits; encoding/quality/keyframe defaults are unchanged.
    const file = await makeTestVideo(win, join(dir, 'Placeholder interior skip clip.webm'), {
      seconds: 90,
      hue: 30,
      tone: 520,
    });
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    await setUpScreen(win, 'Main Hall', 0);
    await setUpScreen(win, 'Overflow', 1);
    await expect.poll(() => outputPages(app).length).toBe(2);
    const [a, b] = outputPages(app) as [Page, Page];
    for (const output of [a, b]) await outputReady(output);
    const audio = await audioPage(app);
    const picture = `[data-layer="background"] video[data-media-id="${mediaId}"]`;
    const live = `[data-testid="live-preview"] ${picture}`;
    const heard = { page: audio, selector: `audio[data-media-id="${mediaId}"]` };
    const copies = [{ page: a, selector: picture }, { page: b, selector: picture }, heard];
    const up = await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: false },
        }),
      mediaId,
    );
    expect(up.ok).toBe(true);
    const row = win.getByTestId('playing-background');
    const back = await skipButton(row, 'Back 15 s');
    const forward = await skipButton(row, 'Forward 15 s');
    const durationMs = (await backgroundLayer(win))?.durationMs ?? 0;
    expect(durationMs, 'a separate clip longer than the two jumps').toBeGreaterThan(45_000);

    // Set up in the interior through the real time bar, before testing the real skip buttons.
    const bar = win
      .locator('[data-testid="time-bar-row"][data-playing="background"]')
      .getByRole('slider', { name: 'Time of the background video', exact: true });
    await expect(bar).toBeVisible();
    await bar.scrollIntoViewIfNeeded();
    const box = await bar.boundingBox();
    if (!box) throw new Error('The background time bar is not drawn.');
    await win.mouse.click(box.x + box.width / 4, box.y + box.height / 2);
    await expect.poll(async () => (await backgroundLayer(win))?.seek?.toMs ?? 0).toBeGreaterThan(15_000);
    await inStep(copies, timingOf(await backgroundLayer(win)), 'the interior setup');

    const pictures = [
      { page: win, selector: live },
      { page: a, selector: picture },
      { page: b, selector: picture },
    ];
    const watched = await Promise.all(
      pictures.map(async (copy) => {
        await expect(copy.page.locator(copy.selector)).toBeVisible();
        const watch = await copy.page.evaluateHandle((selector) => {
          const video = document.querySelector<HTMLVideoElement>(selector);
          if (!video) throw new Error('The video to observe is not drawn.');
          const state: { count: number; atMs: number; mediaTime: number | null } = {
            count: 0,
            atMs: 0,
            mediaTime: null,
          };
          let active = true;
          let callback = 0;
          const presented: VideoFrameRequestCallback = (_now, frame) => {
            if (!active) return;
            state.count++;
            state.atMs = Date.now();
            state.mediaTime = frame.mediaTime;
            callback = video.requestVideoFrameCallback(presented);
          };
          callback = video.requestVideoFrameCallback(presented);
          return {
            state,
            video,
            stop: () => {
              active = false;
              video.cancelVideoFrameCallback(callback);
            },
          };
        }, copy.selector);
        return { ...copy, watch };
      }),
    );
    stopPictures = async () => {
      await Promise.all(
        watched.map(async ({ watch }) => {
          await watch.evaluate((observation) => observation.stop());
          await watch.dispose();
        }),
      );
    };
    const frames = () =>
      Promise.all(
        watched.map(({ watch, selector }) =>
          watch.evaluate(
            (observation, selected) => ({
              ...observation.state,
              connected:
                observation.video.isConnected && observation.video === document.querySelector(selected),
            }),
            selector,
          ),
        ),
      );

    for (const [name, button, jumpMs] of [
      ['Forward 15 s', forward, 15_000],
      ['Back 15 s', back, -15_000],
    ] as const) {
      const before = timingOf(await backgroundLayer(win));
      const counts = (await frames()).map((frame) => frame.count);
      await button.click();
      await expect
        .poll(async () => (await backgroundLayer(win))?.seek?.at ?? 0)
        .toBeGreaterThan(before.seek?.at ?? before.startedAt);
      const timing = timingOf(await backgroundLayer(win));
      const seek = timing.seek;
      if (!seek) throw new Error(`${name} did not produce a seek.`);
      const beforeAt = before.seek?.at ?? before.startedAt;
      const beforeMs = (before.seek?.toMs ?? 0) + Math.max(0, seek.at - beforeAt);
      expect(seek.toMs, `${name}: the full 15 s move at its accepted engine time`).toBe(beforeMs + jumpMs);
      expect(seek.toMs, 'the move did not clamp at the start').toBeGreaterThan(0);
      expect(seek.toMs, 'the move did not clamp at the end').toBeLessThan(durationMs);
      await inStep(copies, timing, `${name}: the two outputs and audio`);
      await inStep(
        [{ page: win, selector: live }, { page: a, selector: picture }, heard],
        timing,
        `${name}: LIVE, an output and audio`,
      );
      let receipt: unknown = null;
      try {
        await expect
          .poll(
            async () => {
              const [shown, sound] = await Promise.all([frames(), offsetOf(audio, heard.selector, timing)]);
              const offsets = shown.map((frame) =>
                frame.mediaTime === null
                  ? null
                  : frame.mediaTime -
                    Math.min(durationMs / 1000, (seek.toMs + Math.max(0, frame.atMs - seek.at)) / 1000),
              );
              receipt = { shown, offsets, sound };
              if (
                !shown.every(
                  (frame, i) => frame.connected && frame.count > (counts[i] ?? 0) && frame.atMs >= seek.at,
                ) ||
                !offsets.every((offset) => offset !== null && Math.abs(offset) < 0.25) ||
                sound === null
              )
                return false;
              const positions = offsets as number[];
              const mean = positions.reduce((sum, position) => sum + position, 0) / positions.length;
              return (
                Math.max(...positions) - Math.min(...positions) < 2 * FRAME &&
                Math.abs(sound - mean) < SOUND_MARGIN
              );
            },
            { timeout: 15_000, message: `${name}: post-jump presented frames in the original sync margins` },
          )
          .toBe(true);
      } finally {
        // Observed positions only: this case does not guarantee seek overlap or click-to-frame latency.
        console.log(`SEEK15_NATIVE ${JSON.stringify({ action: name, seek, receipt })}`);
      }
    }
  } finally {
    try {
      await stopPictures();
    } finally {
      await app.close();
    }
  }
});

// NEVERMERGE (a-seekcold, 9 Dec 2026, scratch measurement): the same case in four timings, to tell a cold first
// seek from a jump that comes soon after a far jump or the start. 'today': as before (the time bar's move, then
// Forward as soon as in step). 'settled': Forward 10 s after the time bar's move. 'no-time-bar': no time-bar move,
// Forward 14 s after the start (each picture's first far seek after steady playing). 'young-start': no time-bar move,
// Forward as soon as in step after the start. Every seek's cost and decoded-frame count is logged.
type SeekColdVariant = 'today' | 'settled' | 'no-time-bar' | 'young-start';
const representativeCase = async (variant: SeekColdVariant) => {
  test.setTimeout(180_000);
  const fixtureStarted = performance.now();
  const fixtureDeadline = fixtureStarted + 150_000;
  const caseDeadline = fixtureStarted + 180_000;
  const [{ spawn }, { createReadStream }, { createHash }, fs, nodePath, { testFfmpeg }, pins, digests] =
    await Promise.all([
      import('node:child_process'),
      import('node:fs'),
      import('node:crypto'),
      import('node:fs/promises'),
      import('node:path'),
      import('./stream-helpers'),
      import('../../scripts/ffmpeg-pins.mjs'),
      import('../../scripts/tree-digest.mjs'),
    ]);
  const directory = await fs.realpath(mkdtempSync(join(tmpdir(), 'drashti-skips-1080p-')));
  const directoryStat = await fs.lstat(directory, { bigint: true });
  const file = join(directory, 'Placeholder representative h264-1080p30 90s.mp4');
  const fileStat = (path: string) => fs.lstat(path, { bigint: true });
  const stamp = (s: Awaited<ReturnType<typeof fileStat>>) => ({
    dev: String(s.dev),
    ino: String(s.ino),
    size: String(s.size),
    mtimeNs: String(s.mtimeNs),
    ctimeNs: String(s.ctimeNs),
    nlink: String(s.nlink),
  });
  type FileStamp = ReturnType<typeof stamp>;
  let ownedFile: FileStamp | null = null;
  let acceptedFixtureSha: string | null = null;
  let app: ElectronApplication | null = null;
  let primaryError: Error | null = null;
  const cleanups: (() => Promise<void>)[] = [];
  const diagnostics: Record<string, unknown> = {
    profile: 'h264-1080p30',
    seconds: 90,
    sharedFixtureBudgetMs: 150_000,
    caseTimeoutMs: 180_000,
  };
  interface ToolClose {
    code: number | null;
    signal: NodeJS.Signals | null;
  }
  const toolOwner: { active: { child: ReturnType<typeof spawn>; closed: Promise<ToolClose> } | null } = {
    active: null,
  };
  const sha = async (path: string) => {
    const hash = createHash('sha256');
    // Node's default, unencoded ReadStream yields Buffers.
    for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
    return hash.digest('hex');
  };
  const ffmpeg = testFfmpeg();
  const ownsDirectory = async () => {
    const current = await fs.lstat(directory, { bigint: true });
    return (
      current.isDirectory() &&
      !current.isSymbolicLink() &&
      current.dev === directoryStat.dev &&
      current.ino === directoryStat.ino &&
      (await fs.realpath(directory)) === directory
    );
  };
  const runTool = async (label: string, args: string[], requestedMs: number) => {
    if (!ffmpeg) throw new Error('This source requires the existing pinned FFmpeg.');
    const budgetMs = Math.min(
      requestedMs,
      fixtureDeadline - performance.now(),
      caseDeadline - performance.now() - 20_000,
    );
    if (budgetMs < 6000)
      throw new Error('No bounded fixture-child budget remains within the original case timeout.');
    const started = performance.now();
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    interface Captured {
      bytes: Buffer;
      seen: number;
      dropped: number;
    }
    const streams: Record<'stdout' | 'stderr', Captured> = {
      stdout: { bytes: Buffer.alloc(0), seen: 0, dropped: 0 },
      stderr: { bytes: Buffer.alloc(0), seen: 0, dropped: 0 },
    };
    const spawnFailure: { message: string | null } = { message: null };
    const capture = (which: 'stdout' | 'stderr', chunk: Buffer) => {
      const stream = streams[which];
      const kept = chunk.subarray(0, Math.max(0, 16_384 - stream.bytes.length));
      stream.seen += chunk.length;
      stream.dropped += chunk.length - kept.length;
      if (kept.length) stream.bytes = Buffer.concat([stream.bytes, kept]);
    };
    child.stdout.on('data', (chunk: Buffer) => capture('stdout', chunk));
    child.stderr.on('data', (chunk: Buffer) => capture('stderr', chunk));
    child.once('error', (error) => {
      spawnFailure.message = error.message;
    });
    const signals: string[] = [];
    const signal = (name: 'SIGTERM' | 'SIGKILL') => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      signals.push(name);
      child.kill(name);
    };
    const soft = setTimeout(() => signal('SIGTERM'), budgetMs - 5000);
    const hard = setTimeout(() => signal('SIGKILL'), budgetMs - 2000);
    const closed = new Promise<ToolClose>((resolve) => {
      child.once('close', (code, exitSignal) => resolve({ code, signal: exitSignal }));
    });
    toolOwner.active = { child, closed };
    try {
      const result = await closed;
      const elapsedMs = performance.now() - started;
      const summarize = (stream: typeof streams.stdout) => ({
        seenBytes: stream.seen,
        capturedBytes: stream.bytes.length,
        droppedBytes: stream.dropped,
        firstLines: stream.bytes
          .toString()
          .split('\n')
          .slice(0, 8)
          .map((line) => line.slice(0, 512)),
      });
      const receipt = {
        label,
        args,
        ...result,
        elapsedMs,
        budgetMs,
        sharedFixtureElapsedMs: performance.now() - fixtureStarted,
        signals,
        spawnError: spawnFailure.message,
      };
      // Keep at most 16 KiB per stream in memory; completed-text logs get only bounded phase summaries.
      diagnostics[label] = {
        ...receipt,
        stdout: summarize(streams.stdout),
        stderr: summarize(streams.stderr),
      };
      if (elapsedMs > budgetMs || signals.length !== 0 || spawnFailure.message !== null)
        throw new Error(`The owned ${label} child did not complete within its original bounded budget.`);
      return { ...receipt, stdout: streams.stdout.bytes.toString(), stderr: streams.stderr.bytes.toString() };
    } finally {
      clearTimeout(soft);
      clearTimeout(hard);
      toolOwner.active = null;
    }
  };

  try {
    if (!ffmpeg) throw new Error('No existing pinned FFmpeg; no easier fixture fallback is permitted.');
    const target = `${process.platform}-${process.arch}`;
    const build = Object.entries(pins.FFMPEG_BUILDS).find(([key]) => key === target)?.[1];
    if (!build) throw new Error(`No existing bundled FFmpeg pin for ${target}.`);
    const binaryDirectory = nodePath.dirname(ffmpeg);
    const sourceStamp = await fs.readFile(join(binaryDirectory, 'SOURCE.txt'), 'utf8');
    expect(
      digests.stillAsUnpacked(sourceStamp, binaryDirectory, build.sha256),
      'the existing platform pin',
    ).toBe(true);
    const version = await runTool('fixture-version', ['-version'], 10_000);
    expect(version.code).toBe(0);
    expect(version.stdout.split('\n')[0]).toContain(`ffmpeg version ${pins.FFMPEG_VERSION}`);
    diagnostics['binary'] = {
      target,
      version: version.stdout.split('\n')[0],
      sha256: await sha(ffmpeg),
      pinnedDownloadSha: build.sha256,
    };

    // Exact existing h264-1080p30 profile/input/tone. Only duration and fresh temporary filename differ.
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=1920x1080:r=30,noise=alls=10:allf=t+u,format=yuv420p',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=330:sample_rate=48000',
      '-t',
      '90',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-profile:v',
      'high',
      '-b:v',
      '8M',
      '-g',
      '150',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-shortest',
      '-movflags',
      '+faststart',
      file,
    ];
    expect(await ownsDirectory(), 'the original private fixture directory').toBe(true);
    const made = await runTool('fixture-producer', args, 150_000);
    expect(made.code, made.stderr).toBe(0);
    expect(await ownsDirectory(), 'the producer still wrote in its original private directory').toBe(true);
    const madeStat = await fileStat(file);
    expect(madeStat.isFile() && !madeStat.isSymbolicLink()).toBe(true);
    expect(madeStat.nlink).toBe(1n);
    expect(madeStat.size).toBeGreaterThan(0n);
    ownedFile = stamp(madeStat);
    const fixtureSha = await sha(file);
    expect(stamp(await fileStat(file)), 'fixture identity through its complete hash').toEqual(ownedFile);
    acceptedFixtureSha = fixtureSha;
    diagnostics['fixture'] = {
      bytes: Number(madeStat.size),
      sha256: fixtureSha,
      identity: ownedFile,
      declaredType: 'video/mp4; codecs="avc1.640028"',
      threadArgumentsAdded: [],
      fallback: false,
    };
    const probe = await runTool('fixture-probe', ['-hide_banner', '-i', file], 10_000);
    expect(probe.code, 'input inspection with no output').toBe(1);
    expect(probe.stderr).toMatch(/Video: h264 \(High\)/u);
    expect(probe.stderr).toMatch(/1920x1080/u);
    expect(probe.stderr).toMatch(/, 30 fps/u);
    expect(probe.stderr).toMatch(/yuv420p/u);
    expect(probe.stderr).toMatch(/Audio: aac.*48000 Hz/u);
    diagnostics['allFixtureChildrenClosedMs'] = performance.now() - fixtureStarted;
    expect(
      performance.now(),
      'all fixture children close within one shared 150 s budget',
    ).toBeLessThanOrEqual(fixtureDeadline);

    // Normal production admission: no GPU/decoder/proxy override, cache reset, or cold/overlap actor.
    const runningApp = (await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' })).app;
    app = runningApp;
    const win = await operatorPage(runningApp);
    await operatorReady(win);
    const [mediaId = ''] = await importAndGetIds(win, [file]);
    expect(mediaId).not.toBe('');
    const imported = await win.evaluate(async (id) => {
      const api = (globalThis as PageGlobals).drashti;
      const [items, information] = await Promise.all([api.library.listMedia(), api.media.details(id)]);
      return { row: items.find((item) => item.id === id) ?? null, information };
    }, mediaId);
    diagnostics['imported'] = imported;
    expect(imported.row).toMatchObject({
      id: mediaId,
      kind: 'video',
      missing: false,
      unplayable: null,
      convertedTo: null,
    });
    if (!imported.information.ok) throw new Error(imported.information.message);
    const information = imported.information.details;
    expect(information).toMatchObject({
      mediaId,
      kind: 'video',
      bytes: Number(madeStat.size),
      problem: null,
    });
    expect(['plays', 'maybe'], 'normal admission still names the original, never a converted copy').toContain(
      information.inDrashti.state,
    );
    expect(information.read?.pictures).toHaveLength(1);
    expect(information.read?.pictures[0]).toMatchObject({
      codec: 'h264',
      profile: 'High',
      pixFmt: 'yuv420p',
      width: 1920,
      height: 1080,
      fps: 30,
    });
    expect(information.read?.sounds).toHaveLength(1);
    expect(information.read?.sounds[0]).toMatchObject({ codec: 'aac', sampleRateHz: 48_000 });
    await setUpScreen(win, 'Main Hall', 0);
    await setUpScreen(win, 'Overflow', 1);
    await expect.poll(() => outputPages(runningApp).length).toBe(2);
    const [a, b] = outputPages(runningApp) as [Page, Page];
    for (const output of [a, b]) await outputReady(output);
    const audio = await audioPage(runningApp);
    const picture = `[data-layer="background"] video[data-media-id="${mediaId}"]`;
    const live = `[data-testid="live-preview"] ${picture}`;
    const heard = { page: audio, selector: `audio[data-media-id="${mediaId}"]` };
    const copies = [{ page: a, selector: picture }, { page: b, selector: picture }, heard];
    const up = await win.evaluate(
      (id) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({
          type: 'setBackground',
          background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: false },
        }),
      mediaId,
    );
    expect(up.ok).toBe(true);
    expect((await backgroundLayer(win))?.mediaId, 'the engine selected the imported original').toBe(mediaId);
    const skipRow = win.getByTestId('playing-background');
    const back = await skipButton(skipRow, 'Back 15 s');
    const forward = await skipButton(skipRow, 'Forward 15 s');
    const durationMs = (await backgroundLayer(win))?.durationMs ?? 0;
    expect(durationMs).toBeGreaterThan(45_000);
    // NEVERMERGE (a-seekcold): every seeking/seeked of each picture from here on, its own decoded-frame count with it.
    const seekLogged = [
      { page: win, selector: live, role: 'LIVE' },
      { page: a, selector: picture, role: 'Main Hall' },
      { page: b, selector: picture, role: 'Overflow' },
    ];
    await Promise.all(
      seekLogged.map(async (copy) => {
        await expect(copy.page.locator(copy.selector)).toBeAttached();
        await copy.page.locator(copy.selector).evaluate((video: HTMLVideoElement) => {
          const log: Record<string, unknown>[] = [];
          (globalThis as { seekColdLog?: Record<string, unknown>[] }).seekColdLog = log;
          const note = (event: Event) => {
            if (log.length >= 64) return;
            const quality = video.getVideoPlaybackQuality();
            let bufferedEnd = -1;
            for (let index = 0; index < video.buffered.length; index++)
              if (
                video.buffered.start(index) <= video.currentTime &&
                video.currentTime <= video.buffered.end(index)
              )
                bufferedEnd = Math.round(video.buffered.end(index) * 1000) / 1000;
            log.push({
              type: event.type,
              wallMs: Math.round(performance.timeOrigin + event.timeStamp),
              currentTime: Math.round(video.currentTime * 1000) / 1000,
              decoded: quality.totalVideoFrames,
              dropped: quality.droppedVideoFrames,
              readyState: video.readyState,
              rate: video.playbackRate,
              bufferedEnd,
            });
          };
          for (const type of ['seeking', 'seeked']) video.addEventListener(type, note, { passive: true });
        });
      }),
    );
    if (variant === 'no-time-bar' || variant === 'young-start') {
      // Played from its start, never moved: Forward 14 s after the start, or as soon as in step.
      const startedAt = (await backgroundLayer(win))?.startedAt ?? 0;
      if (variant === 'no-time-bar')
        await expect
          .poll(() => Date.now() - startedAt, { timeout: 30_000, intervals: [250] })
          .toBeGreaterThanOrEqual(14_000);
      await inStep(copies, timingOf(await backgroundLayer(win)), 'the established-playback interior setup');
    } else {
      const bar = win
        .locator('[data-testid="time-bar-row"][data-playing="background"]')
        .getByRole('slider', { name: 'Time of the background video', exact: true });
      await expect(bar).toBeVisible();
      await bar.scrollIntoViewIfNeeded();
      const box = await bar.boundingBox();
      if (!box) throw new Error('The actual background time bar is not drawn.');
      await win.mouse.click(box.x + box.width / 4, box.y + box.height / 2);
      await expect.poll(async () => (await backgroundLayer(win))?.seek?.toMs ?? 0).toBeGreaterThan(15_000);
      await inStep(copies, timingOf(await backgroundLayer(win)), 'the established-playback interior setup');
    }

    const pictures = [
      { page: win, selector: live },
      { page: a, selector: picture },
      { page: b, selector: picture },
    ];
    const watchResults = await Promise.allSettled(
      pictures.map(async (copy) => {
        await expect(copy.page.locator(copy.selector)).toBeVisible();
        await expect
          .poll(
            () =>
              copy.page
                .locator(copy.selector)
                .evaluate((video: HTMLVideoElement) => [video.videoWidth, video.videoHeight]),
            { timeout: 15_000 },
          )
          .toEqual([1920, 1080]);
        const handle = await copy.page.evaluateHandle(
          ({ selector }) => {
            const video = document.querySelector<HTMLVideoElement>(selector);
            if (!video) throw new Error('No real picture to observe.');
            const source = video.currentSrc;
            interface Frame {
              sequence: number;
              mediaTime: number;
              callbackWallMs: number;
              callbackMonoMs: number;
              callbackNow: number;
              presentationTime: number;
              expectedDisplayTime: number;
              presentedFrames: number;
              linked: boolean;
              sameSource: boolean;
              videoWidth: number;
              videoHeight: number;
              currentTime: number;
              playbackRate: number;
              seeking: boolean;
              readyState: number;
            }
            interface Goal {
              at: number;
              toMs: number;
              durationMs: number;
            }
            let active = true,
              callback = 0,
              sequence = 0,
              armed = false,
              baseline = 0,
              dropped = 0;
            let baselinePresentedFrames: number | null = null;
            let goal: Goal | null = null,
              first: Frame | null = null,
              latest: Frame | null = null;
            const ring: Frame[] = [];
            const observedMediaId = video.dataset['mediaId'];
            // The data in hand and the seekable span at each receipt (triage 8 (b), next evidence 1): how many ranges,
            // and up to 8 of them as [start, end] in seconds to the millisecond.
            const spans = (ranges: TimeRanges) => {
              const kept: [number, number][] = [];
              for (let index = 0; index < Math.min(ranges.length, 8); index++)
                kept.push([
                  Math.round(ranges.start(index) * 1000) / 1000,
                  Math.round(ranges.end(index) * 1000) / 1000,
                ]);
              return { count: ranges.length, kept };
            };
            const nativeState = () => ({
              callbackWallMs: Date.now(),
              callbackMonoMs: performance.now(),
              currentTime: video.currentTime,
              playbackRate: video.playbackRate,
              seeking: video.seeking,
              paused: video.paused,
              readyState: video.readyState,
              networkState: video.networkState,
              linked: video.isConnected && video === document.querySelector(selector),
              sameSource: video.currentSrc === source,
              buffered: spans(video.buffered),
              seekable: spans(video.seekable),
              // NEVERMERGE (a-seekcold): frames decoded and dropped so far.
              decoded: video.getVideoPlaybackQuality().totalVideoFrames,
              droppedFrames: video.getVideoPlaybackQuality().droppedVideoFrames,
            });
            interface NativeReceipt {
              sequence: number;
              type: string;
              eventTimeStamp: number;
              state: ReturnType<typeof nativeState>;
            }
            interface UpdateReceipt {
              sequence: number;
              kind: 'snapshot' | 'patch';
              rev: number;
              baseRev: number | null;
              sentAt: number;
              seekAt: number;
              toMs: number;
              startedAt: number;
              listenerWallMs: number;
              listenerMonoMs: number;
              state: ReturnType<typeof nativeState>;
            }
            interface Step {
              mediaTime: number;
              callbackMonoMs: number;
              playbackRate: number;
            }
            // Bounded lists (review 8, F1, F3): seeking/seeked keep their own first 32 slots, so ratechange, waiting and
            // playing never push them out; the counts, rate range and first landmarks below are never dropped.
            const seekEvents: NativeReceipt[] = [];
            const otherEvents: NativeReceipt[] = [];
            const updates: UpdateReceipt[] = [];
            // The frames after the first post-jump frame, as they catch up (or not): up to 32, about 2 KB as JSON.
            const afterJump: Step[] = [];
            const nativeTypes = ['seeking', 'seeked', 'ratechange', 'waiting', 'playing'] as const;
            const eventCounts = { seeking: 0, seeked: 0, ratechange: 0, waiting: 0, playing: 0 };
            let nativeSequence = 0,
              updateSequence = 0,
              seekEventsDropped = 0,
              otherEventsDropped = 0,
              updatesDropped = 0;
            let minRate = video.playbackRate,
              maxRate = video.playbackRate;
            let baselineMediaTime: number | null = null;
            let latestNative: NativeReceipt | null = null,
              latestUpdate: UpdateReceipt | null = null;
            let firstSeeking: NativeReceipt | null = null,
              firstSeekedAfterSeeking: NativeReceipt | null = null;
            let firstDeliveredSeeked: NativeReceipt | null = null,
              firstPostSeeked: Frame | null = null;
            let firstJumpFrame: Frame | null = null,
              replayedJumpSequence: number | null = null;
            const noteRate = (rate: number) => {
              minRate = Math.min(minRate, rate);
              maxRate = Math.max(maxRate, rate);
            };
            // The 15 s jump has landed: a frame more than 1 s from the frame before it, whichever of the seeked
            // event and the frame callback ran first (review 8, F2). Re-aims and easing move a picture far less.
            const jumped = (previousMediaTime: number, frame: Frame) =>
              frame.linked && frame.sameSource && Math.abs(frame.mediaTime - previousMediaTime) > 1;
            const recordNative = (event: Event) => {
              if (!active || !armed) return;
              const receipt: NativeReceipt = {
                sequence: ++nativeSequence,
                type: event.type,
                eventTimeStamp: event.timeStamp,
                state: nativeState(),
              };
              latestNative = receipt;
              noteRate(receipt.state.playbackRate);
              const counted = nativeTypes.find((type) => type === event.type);
              if (counted) eventCounts[counted]++;
              if (event.type === 'seeking' || event.type === 'seeked') {
                if (seekEvents.length < 32) seekEvents.push(receipt);
                else seekEventsDropped++;
              } else if (otherEvents.length < 8) otherEvents.push(receipt);
              else otherEventsDropped++;
              // Latched from begin(), whatever the test has learned of the goal yet (review 8, F1).
              if (event.type === 'seeking') firstSeeking ??= receipt;
              if (event.type === 'seeked' && firstSeeking && !firstSeekedAfterSeeking)
                firstSeekedAfterSeeking = receipt;
              // A delivered event can already describe another seek; retain its raw state, without pairing it.
              if (
                event.type === 'seeked' &&
                goal &&
                receipt.state.callbackWallMs >= goal.at &&
                firstDeliveredSeeked === null
              )
                firstDeliveredSeeked = receipt;
            };
            const stopUpdates = (globalThis as PageGlobals).drashti.engine.onMessage((message) => {
              if (!active || !armed) return;
              const listenerWallMs = Date.now(),
                listenerMonoMs = performance.now();
              const background: unknown =
                message.kind === 'snapshot'
                  ? message.state.layers.background
                  : message.ops.find(
                      (op) => op.path.length === 2 && op.path[0] === 'layers' && op.path[1] === 'background',
                    )?.value;
              if (
                !background ||
                typeof background !== 'object' ||
                !('mediaId' in background) ||
                background.mediaId !== observedMediaId ||
                !('startedAt' in background) ||
                typeof background.startedAt !== 'number' ||
                !('seek' in background)
              )
                return;
              const seek = background.seek;
              if (
                !seek ||
                typeof seek !== 'object' ||
                !('at' in seek) ||
                typeof seek.at !== 'number' ||
                !('toMs' in seek) ||
                typeof seek.toMs !== 'number'
              )
                return;
              const receipt: UpdateReceipt = {
                sequence: ++updateSequence,
                kind: message.kind,
                rev: message.rev,
                baseRev: message.kind === 'patch' ? message.baseRev : null,
                sentAt: message.sentAt,
                seekAt: seek.at,
                toMs: seek.toMs,
                startedAt: background.startedAt,
                listenerWallMs,
                listenerMonoMs,
                state: nativeState(),
              };
              latestUpdate = receipt;
              noteRate(receipt.state.playbackRate);
              if (updates.length < 4) updates.push(receipt);
              else updatesDropped++;
            });
            // Only once the engine listener is in place (review 8, F6): a failed install leaves no native listener.
            for (const type of nativeTypes) video.addEventListener(type, recordNative, { passive: true });
            const matches = (frame: Frame, target: Goal) =>
              frame.sequence > baseline &&
              frame.callbackWallMs >= target.at &&
              frame.linked &&
              frame.sameSource &&
              Math.abs(
                frame.mediaTime -
                  Math.min(
                    target.durationMs / 1000,
                    (target.toMs + Math.max(0, frame.callbackWallMs - target.at)) / 1000,
                  ),
              ) < 0.25;
            const presented: VideoFrameRequestCallback = (now, metadata) => {
              if (!active) return;
              const frame: Frame = {
                sequence: ++sequence,
                mediaTime: metadata.mediaTime,
                callbackWallMs: Date.now(),
                callbackMonoMs: performance.now(),
                callbackNow: now,
                presentationTime: metadata.presentationTime,
                expectedDisplayTime: metadata.expectedDisplayTime,
                presentedFrames: metadata.presentedFrames,
                linked: video.isConnected && video === document.querySelector(selector),
                sameSource: video.currentSrc === source,
                videoWidth: video.videoWidth,
                videoHeight: video.videoHeight,
                currentTime: video.currentTime,
                playbackRate: video.playbackRate,
                seeking: video.seeking,
                readyState: video.readyState,
              };
              const previous = latest;
              latest = frame;
              if (armed && frame.sequence > baseline) {
                noteRate(frame.playbackRate);
                if (firstJumpFrame === null) {
                  if (previous && jumped(previous.mediaTime, frame)) firstJumpFrame = frame;
                } else if (afterJump.length < 32)
                  afterJump.push({
                    mediaTime: frame.mediaTime,
                    callbackMonoMs: frame.callbackMonoMs,
                    playbackRate: frame.playbackRate,
                  });
              }
              const delivered = firstDeliveredSeeked;
              if (
                armed &&
                goal &&
                delivered &&
                firstPostSeeked === null &&
                frame.sequence > baseline &&
                frame.callbackMonoMs >= delivered.state.callbackMonoMs &&
                frame.linked &&
                frame.sameSource
              )
                firstPostSeeked = frame;
              if (armed && !first) {
                if (!goal) {
                  if (ring.length === 512) {
                    ring.shift();
                    dropped++;
                  }
                  ring.push(frame);
                } else if (matches(frame, goal)) first = frame;
              }
              callback = video.requestVideoFrameCallback(presented);
            };
            callback = video.requestVideoFrameCallback(presented);
            return {
              begin: () => {
                armed = true;
                baseline = sequence;
                baselinePresentedFrames = latest?.presentedFrames ?? null;
                baselineMediaTime = latest?.mediaTime ?? null;
                goal = null;
                first = null;
                dropped = 0;
                ring.length = 0;
                seekEvents.length = 0;
                otherEvents.length = 0;
                updates.length = 0;
                afterJump.length = 0;
                for (const type of nativeTypes) eventCounts[type] = 0;
                nativeSequence = 0;
                updateSequence = 0;
                seekEventsDropped = 0;
                otherEventsDropped = 0;
                updatesDropped = 0;
                minRate = video.playbackRate;
                maxRate = video.playbackRate;
                latestNative = null;
                latestUpdate = null;
                firstSeeking = null;
                firstSeekedAfterSeeking = null;
                firstDeliveredSeeked = null;
                firstPostSeeked = null;
                firstJumpFrame = null;
                replayedJumpSequence = null;
                return baseline;
              },
              target: (next: Goal) => {
                goal = next;
                first = ring.find((frame) => matches(frame, next)) ?? null;
                const delivered =
                  seekEvents.find(
                    (event) => event.type === 'seeked' && event.state.callbackWallMs >= next.at,
                  ) ?? null;
                firstDeliveredSeeked = delivered;
                firstPostSeeked = delivered
                  ? (ring.find(
                      (frame) =>
                        frame.sequence > baseline &&
                        frame.callbackMonoMs >= delivered.state.callbackMonoMs &&
                        frame.linked &&
                        frame.sameSource,
                    ) ?? null)
                  : null;
                // The jump rule again over the frames kept before target() (review 8, F2): the live latch's frame when
                // the jump landed before target(), null when it landed after.
                replayedJumpSequence = null;
                let previousMediaTime = dropped === 0 ? baselineMediaTime : null;
                for (const frame of ring) {
                  if (previousMediaTime !== null && jumped(previousMediaTime, frame)) {
                    replayedJumpSequence = frame.sequence;
                    break;
                  }
                  previousMediaTime = frame.mediaTime;
                }
                ring.length = 0;
              },
              read: () => ({
                baseline,
                baselinePresentedFrames,
                goal,
                first,
                latest,
                dropped,
                buffered: ring.length,
                bufferedFirst: ring[0] ?? null,
                bufferedLast: ring.at(-1) ?? null,
                firstComplete: dropped === 0,
                linkedNow: video.isConnected && video === document.querySelector(selector),
                source,
                currentSource: video.currentSrc,
                currentMediaId: video.dataset['mediaId'],
                sameSourceNow: video.currentSrc === source,
                timeOrigin: performance.timeOrigin,
                viewport: { width: innerWidth, height: innerHeight, ratio: devicePixelRatio },
                rendered: { width: video.clientWidth, height: video.clientHeight },
                phases: {
                  // Never dropped, since begin() (review 8, F1).
                  seekingCount: eventCounts.seeking,
                  seekedCount: eventCounts.seeked,
                  eventCounts,
                  minRate,
                  maxRate,
                  firstSeeking,
                  firstSeekedAfterSeeking,
                  // Order-independent landing and the catch-up after it (F2, F3).
                  firstJumpFrame,
                  replayedJumpSequence,
                  afterJump,
                  // Delivery-anchored: the first callback after the test's own seeked listener (secondary).
                  firstDeliveredSeeked,
                  firstPostSeeked,
                  firstUpdateForGoal:
                    updates.find(
                      (update) => goal !== null && update.seekAt === goal.at && update.toMs === goal.toMs,
                    ) ?? null,
                  updates,
                  latestUpdate,
                  seekEvents,
                  otherEvents,
                  latestNative,
                  seekEventsDropped,
                  otherEventsDropped,
                  updatesDropped,
                  partial:
                    seekEventsDropped > 0 || otherEventsDropped > 0 || updatesDropped > 0 || dropped > 0,
                  limits:
                    'event receipts snapshot state at delivery; counts, rate range and first landmarks never dropped; jump frame = first >1 s mediaTime step; post-seeked frame follows the test listener; no Main-entry time',
                },
              }),
              stop: () => {
                active = false;
                // Each part is removed even if an earlier one throws (review 8, F6).
                try {
                  stopUpdates();
                } finally {
                  try {
                    for (const type of nativeTypes) video.removeEventListener(type, recordNative);
                  } finally {
                    try {
                      video.cancelVideoFrameCallback(callback);
                    } finally {
                      ring.length = 0;
                      seekEvents.length = 0;
                      otherEvents.length = 0;
                      updates.length = 0;
                      afterJump.length = 0;
                    }
                  }
                }
              },
            };
          },
          { selector: copy.selector },
        );
        cleanups.push(async () => {
          await handle.evaluate((watch) => watch.stop());
          await handle.dispose();
        });
        return { ...copy, handle };
      }),
    );
    const watched = watchResults.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const watchError = watchResults.find((result) => result.status === 'rejected');
    if (watchError?.status === 'rejected') {
      if (watchError.reason instanceof Error) throw watchError.reason;
      throw new Error('A passive picture observer could not be installed.', { cause: watchError.reason });
    }
    const readFrames = () =>
      Promise.all(watched.map(({ handle }) => handle.evaluate((watch) => watch.read())));
    const sources = await Promise.all(
      [...pictures, heard].map((copy) =>
        copy.page.locator(copy.selector).evaluate((media: HTMLMediaElement) => ({
          mediaId: media.dataset['mediaId'],
          currentSrc: media.currentSrc,
        })),
      ),
    );
    diagnostics['playbackSources'] = sources;
    for (const source of sources) {
      const url = new URL(source.currentSrc);
      expect(source.mediaId).toBe(mediaId);
      expect(url.protocol).toBe('drashti-media:');
      expect(url.hostname).toBe('media');
      expect(url.pathname, 'direct original bytes, not a display rendition or another media ID').toBe(
        `/${mediaId}`,
      );
      expect(
        url.search === '' || /^\?try=[1-9]\d*$/u.test(url.search),
        'only the existing URL retry query',
      ).toBe(true);
      expect(url.hash).toBe('');
    }

    if (variant === 'settled') {
      // NEVERMERGE (a-seekcold): Forward 10 s after the time bar's move, not as soon as every copy is in step.
      const movedAt = (await backgroundLayer(win))?.seek?.at ?? 0;
      await expect
        .poll(() => Date.now() - movedAt, { timeout: 20_000, intervals: [250] })
        .toBeGreaterThanOrEqual(10_000);
    }

    for (const [name, button, jumpMs] of [
      ['Forward 15 s', forward, 15_000],
      ['Back 15 s', back, -15_000],
    ] as const) {
      const before = timingOf(await backgroundLayer(win));
      await Promise.all(watched.map(({ handle }) => handle.evaluate((watch) => watch.begin())));
      const click = await button.evaluateHandle(
        (element, { name, live }) => {
          const events: {
            wallMs: number;
            monoMs: number;
            eventTimeStamp: number;
            timeOrigin: number;
            trusted: boolean;
            liveSeeking: boolean | null;
            name: string;
          }[] = [];
          let dropped = 0;
          const listener = (event: Event) => {
            if (events.length === 4) {
              dropped++;
              return;
            }
            const video = document.querySelector<HTMLVideoElement>(live);
            events.push({
              wallMs: Date.now(),
              monoMs: performance.now(),
              eventTimeStamp: event.timeStamp,
              timeOrigin: performance.timeOrigin,
              trusted: event.isTrusted,
              liveSeeking: video?.seeking ?? null,
              name,
            });
          };
          element.addEventListener('click', listener, { capture: true, passive: true });
          return {
            read: () => ({ events, dropped }),
            stop: () => element.removeEventListener('click', listener, true),
          };
        },
        { name, live },
      );
      cleanups.push(async () => {
        await click.evaluate((watch) => watch.stop());
        await click.dispose();
      });
      let automationBeforeWallMs: number | null = null;
      let automationAfterWallMs: number | null = null;
      let acceptedTiming: Timing | null = null;
      let acceptedSeek: Timing['seek'] | null = null;
      let observed: Awaited<ReturnType<typeof readFrames>> | null = null;
      let sound: number | null = null;
      let operationFailed = false;
      let operationError: unknown;
      try {
        automationBeforeWallMs = Date.now();
        try {
          await button.click();
        } finally {
          automationAfterWallMs = Date.now();
        }
        await expect
          .poll(async () => (await backgroundLayer(win))?.seek?.at ?? 0)
          .toBeGreaterThan(before.seek?.at ?? before.startedAt);
        const acceptedLayer = await backgroundLayer(win);
        const timing = timingOf(acceptedLayer);
        acceptedTiming = timing;
        const seek = timing.seek;
        acceptedSeek = seek ?? null;
        expect(acceptedLayer?.mediaId, 'the jump retains the imported original').toBe(mediaId);
        if (!seek) throw new Error(`${name} produced no accepted seek.`);
        const fromMs =
          (before.seek?.toMs ?? 0) + Math.max(0, seek.at - (before.seek?.at ?? before.startedAt));
        expect(seek.toMs).toBe(fromMs + jumpMs);
        expect(seek.toMs).toBeGreaterThan(0);
        expect(seek.toMs).toBeLessThan(durationMs);
        await Promise.all(
          watched.map(({ handle }) =>
            handle.evaluate((watch, target) => watch.target(target), { ...seek, durationMs }),
          ),
        );
        const clicked = await click.evaluate((watch) => watch.read());
        expect(clicked.dropped).toBe(0);
        expect(clicked.events).toHaveLength(1);
        if (!clicked.events[0]) throw new Error('No actual click-listener receipt.');
        // First-frame latches run during these original waits; latest-frame sync stays a separate gate.
        await inStep(copies, timing, `${name}: original outputs and audio`);
        await inStep(
          [{ page: win, selector: live }, { page: a, selector: picture }, heard],
          timing,
          `${name}: original LIVE/output/audio`,
        );
        await expect
          .poll(
            async () => {
              const [states, heardOffset] = await Promise.all([
                readFrames(),
                offsetOf(audio, heard.selector, timing),
              ]);
              observed = states;
              sound = heardOffset;
              if (
                heardOffset === null ||
                !states.every(
                  (state) =>
                    state.linkedNow &&
                    state.sameSourceNow &&
                    state.currentMediaId === mediaId &&
                    state.firstComplete &&
                    state.dropped === 0 &&
                    state.first &&
                    state.latest &&
                    state.latest.sequence > state.baseline &&
                    state.latest.callbackWallMs >= seek.at,
                )
              )
                return false;
              const offsets = states.map((state) => {
                const frame = state.latest;
                return frame
                  ? frame.mediaTime -
                      Math.min(
                        durationMs / 1000,
                        (seek.toMs + Math.max(0, frame.callbackWallMs - seek.at)) / 1000,
                      )
                  : Infinity;
              });
              return (
                offsets.every((offset) => Math.abs(offset) < 0.25) &&
                Math.max(...offsets) - Math.min(...offsets) < 2 * FRAME &&
                Math.abs(heardOffset - offsets.reduce((sum, offset) => sum + offset, 0) / offsets.length) <
                  SOUND_MARGIN
              );
            },
            {
              timeout: 15_000,
              message: `${name}: original sync bars and complete passive callback receipts`,
            },
          )
          .toBe(true);
      } catch (error) {
        operationFailed = true;
        operationError = error;
      } finally {
        // This covers click/poll/jump/target/count failures too; diagnostic failures cannot replace the first failure.
        const [clickReads, pictureReads] = await Promise.all([
          Promise.allSettled([click.evaluate((watch) => watch.read())] as const),
          Promise.allSettled(watched.map(({ handle }) => handle.evaluate((watch) => watch.read()))),
        ]);
        const clickRead = clickReads[0];
        const clicked = clickRead.status === 'fulfilled' ? clickRead.value : null;
        const realClick = clicked?.events[0] ?? null;
        const clickMonoMs = realClick?.monoMs;
        const clickWallMs = realClick?.wallMs;
        const clickTimeOrigin = realClick?.timeOrigin;
        const states = pictureReads.map((result, index) => ({
          index,
          role: ['LIVE', 'Main Hall', 'Overflow'][index] ?? `picture ${index}`,
          state: result.status === 'fulfilled' ? result.value : (observed?.[index] ?? null),
          snapshot:
            result.status === 'fulfilled'
              ? 'final read'
              : observed?.[index]
                ? 'last sync poll'
                : 'unavailable',
          readError: result.status === 'rejected' ? String(result.reason).slice(0, 2048) : null,
        }));
        const receiptErrors = [
          ...(clickRead.status === 'rejected' ? [`click: ${String(clickRead.reason).slice(0, 2048)}`] : []),
          ...states.flatMap(({ role, readError }) => (readError === null ? [] : [`${role}: ${readError}`])),
        ];
        console.log(
          `SEEK15_NATIVE ${JSON.stringify({
            kind: 'representative-1080p-jump',
            profile: 'h264-1080p30',
            variant,
            action: name,
            before,
            acceptedTiming,
            seek: acceptedSeek,
            click: realClick,
            clicks: clicked,
            automationBeforeWallMs,
            automationAfterWallMs,
            sound,
            receiptErrors,
            pictures: states.map(({ index, role, state, snapshot, readError }) => ({
              index,
              role,
              snapshot,
              readError,
              ...(state ?? {}),
              // Only LIVE shares the click listener's monotonic origin. Outputs keep labelled raw wall intervals.
              listenerToCallbackMonoMs:
                index === 0 &&
                state?.first &&
                clickMonoMs !== undefined &&
                state.timeOrigin === clickTimeOrigin
                  ? state.first.callbackMonoMs - clickMonoMs
                  : null,
              crossContextRawWallMs:
                index !== 0 && state?.first && clickWallMs !== undefined
                  ? state.first.callbackWallMs - clickWallMs
                  : null,
            })),
            limits:
              'first observed matching callback; no latency bar, physical-display, forced-overlap, cold, owner-codec or Intel claim',
          })}`,
        );
        if (!operationFailed && receiptErrors.length) {
          operationFailed = true;
          operationError = new Error('A passive operation receipt could not be read.');
        }
      }
      if (operationFailed) {
        if (operationError instanceof Error) throw operationError;
        throw new Error('The real jump failed.', { cause: operationError });
      }
    }

    // Passive, never a verdict (triage 8 (b), next evidence 3; the lead's yes, 8 Dec 2026): once the original pair
    // above has passed, the same case's Back then Forward as a second observed pair, which separates a jump's
    // direction from its order (the original pair is Forward then Back). No expect and no verdict: it clicks, waits
    // for conditions within its own bounds, reads the same observers and prints one SEEK15_NATIVE line a jump. Every
    // wait ends by pairDeadline, 30 s before the case's 180 s (its cleanup took under 8 s in full native #1, where a
    // fixed 75 s guard skipped the pair in every part with 52-73 s left); it starts only with 15 s of that, a jump only
    // with 5 s. Anything failing in it is printed, never thrown.
    const pairHead = {
      kind: 'representative-1080p-pair2',
      profile: 'h264-1080p30',
      variant,
      order: 'Back then Forward',
    };
    const pairRoles = ['LIVE', 'Main Hall', 'Overflow'];
    const message = (error: unknown) =>
      (error instanceof Error ? error.message : String(error)).slice(0, 2048);
    const pairDeadline = caseDeadline - 30_000;
    // A wait's own cap, never past pairDeadline (at least 1 ms, as Playwright takes no 0 for a bound).
    const within = (capMs: number) => Math.max(1, Math.min(capMs, pairDeadline - performance.now()));
    try {
      const left = pairDeadline - performance.now();
      if (left < 15_000) {
        console.log(
          `SEEK15_NATIVE ${JSON.stringify({ ...pairHead, skipped: 'under 15 s before its deadline', leftMs: Math.round(left) })}`,
        );
      } else {
        // The original Back's catch-up ends first: each picture back at rate 1, 5 s at most (a condition, no verdict).
        const settleFrom = performance.now();
        const settling = await Promise.allSettled(
          watched.map(({ page, handle }) =>
            page.waitForFunction(
              (watch) => {
                const latest = watch.read().latest;
                return latest !== null && Math.abs(latest.playbackRate - 1) < 0.005;
              },
              handle,
              { polling: 100, timeout: within(5_000) },
            ),
          ),
        );
        const settle = {
          settled: settling.every((result) => result.status === 'fulfilled'),
          settleMs: Math.round(performance.now() - settleFrom),
        };
        for (const [name, button] of [
          ['Back 15 s', back],
          ['Forward 15 s', forward],
        ] as const) {
          const receipt: Record<string, unknown> = { ...pairHead, ...settle, action: name };
          let landed = false;
          if (pairDeadline - performance.now() < 5_000) {
            receipt['skipped'] = 'under 5 s before its deadline';
            console.log(`SEEK15_NATIVE ${JSON.stringify(receipt)}`);
            break;
          }
          try {
            const before = timingOf(await backgroundLayer(win));
            receipt['before'] = before;
            await Promise.all(watched.map(({ handle }) => handle.evaluate((watch) => watch.begin())));
            const clickedMono = performance.now();
            receipt['automationBeforeWallMs'] = Date.now();
            await button.click({ timeout: within(3_000) });
            receipt['automationAfterWallMs'] = Date.now();
            // LIVE's own seeking event (its observer, since begin()), 3 s at most; then the engine's seek, read once.
            const [liveWatch] = watched;
            if (liveWatch)
              await liveWatch.page.waitForFunction(
                (watch) => watch.read().phases.firstSeeking !== null,
                liveWatch.handle,
                { polling: 50, timeout: within(3_000) },
              );
            const accepted = timingOf(await backgroundLayer(win));
            const seek =
              accepted.seek && accepted.seek.at > (before.seek?.at ?? before.startedAt)
                ? accepted.seek
                : null;
            receipt['seek'] = seek;
            receipt['seekingAfterMs'] = Math.round(performance.now() - clickedMono);
            if (seek) {
              await Promise.all(
                watched.map(({ handle }) =>
                  handle.evaluate((watch, target) => watch.target(target), { ...seek, durationMs }),
                ),
              );
              // Each picture within the original bar's 0.25 s of the clock, 10 s from the click at most.
              const landing = await Promise.allSettled(
                watched.map(async ({ page, handle }) => {
                  await page.waitForFunction(
                    ({ watch, seek: goal, durationMs: length }) => {
                      const state = watch.read();
                      const frame = state.latest;
                      return (
                        frame !== null &&
                        frame.sequence > state.baseline &&
                        frame.callbackWallMs >= goal.at &&
                        Math.abs(
                          frame.mediaTime -
                            Math.min(
                              length / 1000,
                              (goal.toMs + Math.max(0, frame.callbackWallMs - goal.at)) / 1000,
                            ),
                        ) < 0.25
                      );
                    },
                    { watch: handle, seek, durationMs },
                    { polling: 100, timeout: within(10_000 - (performance.now() - clickedMono)) },
                  );
                  return Math.round(performance.now() - clickedMono);
                }),
              );
              landed = landing.every((result) => result.status === 'fulfilled');
              receipt['landedAfterMs'] = landing.map((result) =>
                result.status === 'fulfilled' ? result.value : null,
              );
              receipt['sound'] = await offsetOf(audio, heard.selector, accepted);
            }
          } catch (error) {
            receipt['error'] = message(error);
          }
          const reads = await Promise.allSettled(
            watched.map(({ handle }) => handle.evaluate((watch) => watch.read())),
          );
          receipt['pictures'] = reads.map((result, index) => ({
            index,
            role: pairRoles[index] ?? `picture ${index}`,
            ...(result.status === 'fulfilled' ? result.value : { readError: message(result.reason) }),
          }));
          receipt['limits'] =
            'passive second pair: no expect or verdict, bounded condition waits, the same observers and bar as above';
          console.log(`SEEK15_NATIVE ${JSON.stringify(receipt)}`);
          if (!landed) break;
        }
      }
    } catch (error) {
      console.log(`SEEK15_NATIVE ${JSON.stringify({ ...pairHead, error: message(error) })}`);
    }
    // NEVERMERGE (a-seekcold): each picture's seek log, the time bar's move included.
    const logs = await Promise.allSettled(
      seekLogged.map((copy) =>
        copy.page.evaluate(
          () => (globalThis as { seekColdLog?: Record<string, unknown>[] }).seekColdLog ?? null,
        ),
      ),
    );
    console.log(
      `SEEK15_NATIVE ${JSON.stringify({
        kind: 'seekcold-log',
        variant,
        startedAt: (await backgroundLayer(win))?.startedAt ?? null,
        pictures: logs.map((result, index) => ({
          role: seekLogged[index]?.role ?? `picture ${index}`,
          log: result.status === 'fulfilled' ? result.value : null,
          error: result.status === 'rejected' ? message(result.reason) : null,
        })),
      })}`,
    );
  } catch (error) {
    primaryError =
      error instanceof Error ? error : new Error('The representative seek case failed.', { cause: error });
  } finally {
    const cleanupErrors: unknown[] = [];
    if (toolOwner.active) {
      if (toolOwner.active.child.exitCode === null && toolOwner.active.child.signalCode === null)
        toolOwner.active.child.kill('SIGKILL');
      await toolOwner.active.closed;
    }
    const stopped = await Promise.allSettled(cleanups.map((cleanup) => cleanup()));
    for (const result of stopped) if (result.status === 'rejected') cleanupErrors.push(result.reason);
    if (app) {
      try {
        await app.close();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    try {
      const sameDirectory = await ownsDirectory();
      const current = await fileStat(file).catch((error: unknown) => {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT')
          return null;
        throw error;
      });
      if (sameDirectory && current?.isFile() && !current.isSymbolicLink()) {
        const currentStamp = stamp(current);
        if (!ownedFile || !acceptedFixtureSha)
          diagnostics['cleanup'] = {
            removed: false,
            reason: 'Unbound failed/partial output retained without adopting or hashing its pathname.',
            observedIdentity: currentStamp,
          };
        else if (JSON.stringify(currentStamp) === JSON.stringify(ownedFile)) {
          await fs.unlink(file);
          diagnostics['cleanup'] = {
            removed: true,
            acceptedIdentity: ownedFile,
            acceptedSha256: acceptedFixtureSha,
          };
        } else cleanupErrors.push(new Error('Generated fixture changed; retained its uncertain bytes.'));
      }
      if (sameDirectory && (await fs.readdir(directory)).length === 0) await fs.rmdir(directory);
    } catch (error) {
      cleanupErrors.push(error);
    }
    console.log(
      `SEEK15_NATIVE ${JSON.stringify({ kind: 'representative-fixture', variant, ...diagnostics, primaryError: primaryError?.message ?? null, cleanupErrors: cleanupErrors.map((error) => (error instanceof Error ? error.message : String(error))) })}`,
    );
    if (primaryError === null && cleanupErrors.length)
      primaryError = new AggregateError(cleanupErrors, 'Owned fixture/observer cleanup failed.');
  }
  if (primaryError !== null) throw primaryError;
};

for (const variant of ['today', 'settled', 'no-time-bar', 'young-start'] as const)
  test(`a representative 1080p H.264 source: real interior 15 s buttons present their targets and retain passive response receipts (seekcold ${variant})`, () =>
    representativeCase(variant));
