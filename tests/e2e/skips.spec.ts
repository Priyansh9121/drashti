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
