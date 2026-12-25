import { expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { NETWORK_ENV, networkOn, pairToken } from '../helpers/shows/devices';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  killApp,
  launchApp,
  letTimePass,
  openSection,
  operatorPage,
  operatorReady,
  relaunchApp,
} from '../helpers/helpers';
import { expectPhoneRefuses } from '../helpers/shows/phone-refuses';
import { makeTestTone } from '../helpers/shows/test-media';

/*
 * Audio playlists (Session 14): tracks one after another on the one audio
 * player, with fades; pause and play on; how they meet Clear audio, Put it
 * back and a sound put up; recovery; Simple Mode's Play and Pause; and the
 * remote's (the API's) play and pause refused (alpha.23, QA23-PHONE-1). Generated tones only.
 */

async function audioPage(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => app.windows().some((w) => w.url().includes('audio.html'))).toBe(true);
  const page = app.windows().find((w) => w.url().includes('audio.html'));
  if (!page) throw new Error('no audio player');
  return page;
}

const audioLayer = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.audio);

const dispatch = (win: Page, type: 'pauseMusic' | 'resumeMusic' | 'clearAll' | 'putBack' | 'musicNext') =>
  win.evaluate((t) => (globalThis as PageGlobals).drashti.engine.dispatch({ type: t }), type);

interface VolumeSamples {
  volumeSamples?: { seen: number[]; timer: ReturnType<typeof setInterval> };
}

/**
 * The volumes an audio element has, sampled every 20 ms (fades show as steps; -1 while it is not there), from
 * before what changes it until collected. Started before the click, it sees the whole fade however late the
 * click takes effect (a CI Mac, its operator window busy warming up, acted on Pause after the second it was
 * sampled for: no step seen).
 */
async function sampleVolumes(audio: Page, mediaId: string): Promise<() => Promise<number[]>> {
  await audio.evaluate((id) => {
    const seen: number[] = [];
    const timer = setInterval(() => {
      const el = document.querySelector<HTMLAudioElement>(`audio[data-media-id="${id}"]`);
      seen.push(el ? el.volume : -1);
    }, 20);
    (globalThis as VolumeSamples).volumeSamples = { seen, timer };
  }, mediaId);
  return async () => {
    await letTimePass(audio, 60, 'the last volume samples come after what the test waited for');
    return audio.evaluate(() => {
      const samples = (globalThis as VolumeSamples).volumeSamples;
      if (samples) clearInterval(samples.timer);
      return samples?.seen ?? [];
    });
  };
}

/** The volume an audio element has now (-1 while it is not there). */
const volumeOf = (audio: Page, mediaId: string) =>
  audio.evaluate(
    (id) => document.querySelector<HTMLAudioElement>(`audio[data-media-id="${id}"]`)?.volume ?? -1,
    mediaId,
  );

test('tracks play one after another with fades; pause, Clear audio, Put it back, a sound put up and recovery', async () => {
  test.setTimeout(150_000);
  const first = await launchApp(NETWORK_ENV);
  const win = await operatorPage(first.app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-music-e2e-'));
  const one = makeTestTone(join(dir, 'Placeholder tone one.wav'), { seconds: 3, hz: 440 });
  const two = makeTestTone(join(dir, 'Placeholder tone two.wav'), { seconds: 20, hz: 330 });
  await importAndGetIds(win, [one, two]);
  const media = await win.evaluate(() => (globalThis as PageGlobals).drashti.library.listMedia());
  const idOf = (name: string) => media.find((m) => m.name.startsWith(name))?.id ?? '';
  const [toneOne, toneTwo] = [idOf('Placeholder tone one'), idOf('Placeholder tone two')];

  // A list from Audio's + (Session 44): Create playlist, named in place, then the two sounds.
  await openSection(win, 'audio');
  const panel = win.getByTestId('music-panel');
  await win.getByTestId('audio-add').click();
  await win.getByRole('menuitem', { name: 'Create playlist' }).click();
  const name = win.getByRole('textbox', { name: 'Name of the audio playlist' });
  await name.fill('Music before sabha');
  await name.press('Enter');
  await panel.getByTestId('music-add').click();
  const add = win.getByTestId('music-add-dialog');
  await add.getByLabel('Placeholder tone one.wav').check();
  await add.getByLabel('Placeholder tone two.wav').check();
  await expectNoSeriousA11yIssues(win, 'adding sounds to music');
  await add.getByTestId('music-add-ticked').click();
  await expect(panel.getByTestId('music-track')).toHaveCount(2);
  await expectNoSeriousA11yIssues(win, 'the Music panel');

  // Play: the first track fades in on the audio player.
  const audio = await audioPage(first.app);
  const fadingIn = await sampleVolumes(audio, toneOne);
  await panel.getByTestId('music-play').click();
  await expect.poll(async () => (await audioLayer(win))?.mediaId).toBe(toneOne);
  await expect.poll(() => volumeOf(audio, toneOne)).toBeGreaterThan(0.99);
  const fadeIn = await fadingIn();
  expect(fadeIn.some((v) => v >= 0 && v < 0.6)).toBe(true);
  expect(fadeIn.at(-1)).toBeCloseTo(1, 1);
  // Three seconds on, the next starts where it ended (its length learned by the audio player).
  const started = (await audioLayer(win))?.startedAt ?? 0;
  await expect.poll(async () => (await audioLayer(win))?.mediaId, { timeout: 15_000 }).toBe(toneTwo);
  const second = await audioLayer(win);
  expect(Math.abs((second?.startedAt ?? 0) - (started + 3000))).toBeLessThan(100);
  await expect(panel.getByTestId('music-now')).toContainText('Placeholder tone two');
  // Heard before it is paused: a track whose sound has not begun yet (still at 0) has nothing to fade, and stops at
  // once (the final CI on CI's Mac paused it 11 ms after it went up, lead-1121-212601-final).
  await expect.poll(() => volumeOf(audio, toneTwo)).toBeGreaterThan(0.99);

  // Pause: it fades out and makes no sound; Play goes on from where it was.
  const fadingOut = await sampleVolumes(audio, toneTwo);
  await panel.getByTestId('music-pause').click();
  await expect(audio.locator(`audio[data-media-id="${toneTwo}"]`)).toHaveCount(0);
  const fadeOut = await fadingOut();
  expect(fadeOut.filter((v) => v > 0 && v < 0.95).length).toBeGreaterThan(2);
  expect(fadeOut.at(-1)).toBe(-1);
  const paused = await audioLayer(win);
  expect(paused?.pausedAtMs).toBeGreaterThan(0);
  await panel.getByTestId('music-play').click();
  await expect.poll(async () => (await audioLayer(win))?.pausedAtMs).toBeUndefined();
  await expect(audio.locator(`audio[data-media-id="${toneTwo}"]`)).toHaveCount(1);

  // Clear all stops it; Put it back brings it back where it would be by now.
  await dispatch(win, 'clearAll');
  await expect.poll(() => audioLayer(win)).toBeNull();
  await dispatch(win, 'putBack');
  await expect.poll(async () => (await audioLayer(win))?.mediaId).toBe(toneTwo);

  // A sound put up takes the audio layer: the music stops.
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'playAudio',
        audio: { id: 'placeholder-cue', title: 'Placeholder cue', mediaId: id, volume: 1, loop: false },
      }),
    toneOne,
  );
  await expect.poll(async () => (await audioLayer(win))?.music).toBeUndefined();

  // The remote (the API) plays and pauses it no more (alpha.23, QA23-PHONE-1: a phone plays no sound): each refused in
  // words, the sound as it was. Moved to the window: the Music panel's Play brings the list back, Pause and Play.
  const { port } = await networkOn(win);
  const token = await pairToken(win, port, 'remote', 'Placeholder phone');
  const fromPhone = { win, port, token };
  await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/music/play', undefined, 'media');
  await panel.getByTestId('music-play').click();
  await expect.poll(async () => (await audioLayer(win))?.music?.name).toBe('Music before sabha');
  await expect.poll(async () => (await audioLayer(win))?.pausedAtMs).toBeUndefined();
  await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/music/pause', undefined, 'media');
  await panel.getByTestId('music-pause').click();
  await expect.poll(async () => (await audioLayer(win))?.pausedAtMs).toBeGreaterThanOrEqual(0);
  await expectPhoneRefuses(fromPhone, 'POST', '/api/v1/music/play', undefined, 'media');
  await panel.getByTestId('music-play').click();
  await expect.poll(async () => (await audioLayer(win))?.pausedAtMs).toBeUndefined();

  // After an unexpected stop it comes back, playing on where it would be.
  const liveFile = join(first.userData, 'live-state.json');
  // Saved as it is now: playing (no longer paused).
  await expect
    .poll(() => {
      const text = existsSync(liveFile) ? readFileSync(liveFile, 'utf8') : '';
      return text.includes('"music"') && !text.includes('"pausedAtMs"');
    })
    .toBe(true);
  await killApp(first.app);
  const second2 = await relaunchApp(first.userData, NETWORK_ENV);
  const win2 = await operatorPage(second2.app);
  await operatorReady(win2);
  await expect.poll(async () => (await audioLayer(win2))?.music?.name).toBe('Music before sabha');
  expect((await audioLayer(win2))?.pausedAtMs).toBeUndefined();
  const audio2 = await audioPage(second2.app);
  await expect(audio2.locator('audio')).toHaveCount(1);
  await second2.app.close();
});

test('Simple Mode has Pro Mode’s Audio (Session 56): the music playing shows there and in its time bar, Clear all takes it off, and its lists change as in Pro Mode', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  // The system's media controls and media keys never reach the show's sound (Session 15).
  expect(await app.evaluate(({ app: a }) => a.commandLine.getSwitchValue('disable-features'))).toContain(
    'HardwareMediaKeyHandling',
  );
  const dir = mkdtempSync(join(tmpdir(), 'drashti-music-simple-'));
  const tone = makeTestTone(join(dir, 'Placeholder simple tone.wav'), { seconds: 30 });
  await importAndGetIds(win, [tone]);
  const made = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const media = await d.library.listMedia();
    const list = await d.music.create('Placeholder before sabha');
    if (!list.ok || !list.id) throw new Error('not made');
    await d.music.addTracks(list.id, [media[0]?.id ?? ''], null);
    return list.id;
  });
  // Started in Pro Mode, as Audio's Play starts it.
  await win.evaluate((id) => (globalThis as PageGlobals).drashti.music.play(id), made);
  await expect.poll(async () => (await audioLayer(win))?.music?.playlistId).toBe(made);
  await win.getByRole('button', { name: 'Simple Mode' }).dblclick();
  const simple = win.getByTestId('simple-mode');
  // Pro Mode's Audio under LIVE (the owner, 11 Nov 2026: "build nothing new for it, just make it reachable"), no strip
  // of its own: the track there, and its time bar under Next and Back.
  await expect(simple.getByTestId('simple-music')).toHaveCount(0);
  await expect(simple.getByTestId('group-audio-toggle')).toHaveCount(1);
  await expect(simple.getByTestId('music-now')).toContainText('Placeholder simple tone');
  await expect(simple.getByTestId('time-bars')).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'Simple Mode with music');
  // Clear all takes it off (and Put it back would bring it back).
  await simple.getByTestId('simple-clear-all').click();
  await expect.poll(async () => (await audioLayer(win))?.music?.playlistId ?? null).toBeNull();
  // Its lists change in Simple Mode as in Pro Mode, within Simple Mode's bounds (main/modes/simple-mode.ts).
  const renamed = await win.evaluate(
    (id) => (globalThis as PageGlobals).drashti.music.rename(id, 'Placeholder changed'),
    made,
  );
  expect(renamed.ok).toBe(true);
  // It still fits at 1280 x 720 with nothing scrolling (the live column scrolls on its own).
  const scrolls = await win.evaluate(() => document.scrollingElement?.scrollHeight ?? 0);
  expect(scrolls).toBeLessThanOrEqual(720);
  await app.close();
});
