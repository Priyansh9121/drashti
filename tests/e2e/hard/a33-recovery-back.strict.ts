import { expect, type Page, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  killApp,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  type PageGlobals,
  relaunchApp,
  savedLive,
  setUpScreen,
} from '../helpers/helpers';
import { engineState, goLive, makeSlides } from '../helpers/shows/placeholder-slides';
import { freePort, setUpStream } from '../helpers/shows/stream-helpers';
import { makeTestTone } from '../helpers/shows/test-media';

/*
 * alpha.33: what a stop at a bad moment did not bring back as it was, or brought back though nobody wanted it. By hand:
 *   DRASHTI_E2E_APP_DIR=<a build> ... playwright test -c tests/settings/strict.playwright.config.ts a33-recovery-back
 */
let dir = '';
test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-a33-back-'));
});
test.afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A sound's element in the audio player: where in its file it plays now, or null while it does not. */
async function heardAt(pages: Page[], mediaId: string): Promise<number | null> {
  const player = pages.find((p) => p.url().includes('audio.html'));
  if (!player) return null;
  return player.evaluate((id) => {
    const audio = document.querySelector<HTMLMediaElement>(`audio[data-media-id="${id}"]`);
    return audio && !audio.paused ? audio.currentTime : null;
  }, mediaId);
}

test('after a crash a sound going round from A to B plays on from inside A to B', async () => {
  test.setTimeout(150_000);
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await operatorReady(win);
  const [mediaId = ''] = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder round.wav'), { seconds: 120, hz: 330 }),
  ]);
  await win.evaluate(async (mediaId) => {
    const { engine } = (globalThis as PageGlobals).drashti;
    await engine.dispatch({
      type: 'playAudio',
      audio: { id: 'placeholder-round', title: 'Placeholder round', mediaId, volume: 1, loop: false },
    });
  }, mediaId);
  await expect.poll(async () => (await engineState(win)).layers.audio?.durationMs).toBeGreaterThan(100_000);
  const asked = await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({
      type: 'repeatAb',
      playing: { layer: 'audio' },
      fromMs: 10_000,
      toMs: 12_000,
    }),
  );
  expect(asked).toMatchObject({ ok: true });
  await savedLive(first.userData, (saved) => 'seek' in (saved.audio ?? {}));
  await letTimePass(win, 9000, 'the part from A to B goes round some times');
  await killApp(first.app);

  const second = await relaunchApp(first.userData);
  const win2 = await operatorPage(second.app);
  await operatorReady(win2);
  await expect
    .poll(() => heardAt(second.app.windows(), mediaId), { timeout: 20_000, intervals: [50] })
    .not.toBeNull();
  const [heard, audio] = [
    await heardAt(second.app.windows(), mediaId),
    (await engineState(win2)).layers.audio,
  ];
  console.log(`put back: ${JSON.stringify(audio?.seek)}, heard at ${String(heard)} s`);
  expect(audio).toMatchObject({ mediaId, loop: false });
  expect(audio?.seek?.toMs).toBeGreaterThanOrEqual(10_000);
  expect(audio?.seek?.toMs).toBeLessThanOrEqual(12_000);
  // By how long it has played since it was put back, and no more, it is past that.
  const since = (Date.now() - (audio?.seek?.at ?? 0)) / 1000;
  expect(since).toBeLessThan(60);
  expect(heard).toBeLessThan(12.5 + since);
  await second.app.close();
});

test('after a crash the music of an audio playlist of 1,500 sounds comes back', async () => {
  test.setTimeout(150_000);
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await operatorReady(win);
  const [mediaId = ''] = await importAndGetIds(win, [
    makeTestTone(join(dir, 'Placeholder long.wav'), { seconds: 120, hz: 330 }),
  ]);
  await win.evaluate(async (mediaId) => {
    const { music } = (globalThis as PageGlobals).drashti;
    const list = await music.create('Placeholder long list');
    if (!list.ok || !list.id) throw new Error('no audio playlist');
    for (let i = 0; i < 3; i++) {
      const added = await music.addTracks(list.id, Array<string>(500).fill(mediaId), null);
      if (!added.ok) throw new Error(added.message);
    }
    const played = await music.play(list.id, 1200);
    if (!played.ok) throw new Error(played.message);
  }, mediaId);
  await savedLive(first.userData, (saved) => saved.audio?.mediaId === mediaId);
  await killApp(first.app);

  const second = await relaunchApp(first.userData);
  const win2 = await operatorPage(second.app);
  await operatorReady(win2);
  const { audio } = (await engineState(win2)).layers;
  expect(audio).toMatchObject({ mediaId, music: { index: 1200 } });
  expect(audio?.music?.tracks).toHaveLength(1500);
  await second.app.close();
});

test('a quit on purpose whose mark cannot be written: nothing comes back; a crash after it is one', async () => {
  test.setTimeout(200_000);
  const first = await launchApp();
  const win = await operatorPage(first.app);
  await operatorReady(win);
  await setUpScreen(win);
  await outputPage(first.app);
  const slides = await makeSlides(win, 'Placeholder quit', [{ words: 'Placeholder quit line' }], {
    kind: 'cut',
    durationMs: 0,
  });
  await goLive(win, slides, 0);
  await savedLive(first.userData, (saved) => saved.slide?.presentationId === slides);
  // Nothing takes the place of a folder that is not empty: the mark fails as on a full drive.
  const mark = join(first.userData, 'live-state.clean');
  rmSync(mark, { force: true });
  mkdirSync(join(mark, 'held'), { recursive: true });
  await first.app.close();

  const second = await relaunchApp(first.userData);
  const win2 = await operatorPage(second.app);
  await operatorReady(win2);
  expect((await engineState(win2)).layers.slide).toBeNull();
  expect(await win2.evaluate(() => (globalThis as PageGlobals).drashti.app.recovery())).toBeNull();
  await goLive(win2, slides, 0);
  await savedLive(first.userData, (saved) => saved.slide?.presentationId === slides);
  await killApp(second.app);

  const third = await relaunchApp(first.userData);
  const win3 = await operatorPage(third.app);
  await operatorReady(win3);
  await expect
    .poll(async () => (await engineState(win3)).layers.slide?.presentationId, { timeout: 20_000 })
    .toBe(slides);
  await third.app.close();
});

test('after a power cut that emptied what the stream saved last, the recording goes on in a new file', async () => {
  test.setTimeout(200_000);
  const env = { DRASHTI_TEST_FAKE_DEVICES: '1' };
  const first = await launchApp(env);
  const win = await operatorPage(first.app);
  await operatorReady(win);
  await setUpStream(first.app, win, await freePort(), dir);
  const recording = (page: Page) =>
    page.evaluate(async () => (await (globalThis as PageGlobals).drashti.stream.status()).recording.state);
  // It says so before its first picture; stopped then, it leaves no file (pipeline.ts removeEmpty).
  const written = (page: Page) =>
    page.evaluate(async () => (await (globalThis as PageGlobals).drashti.stream.status()).recording.bytes);
  await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording());
  await expect.poll(() => recording(win), { timeout: 30_000 }).toBe('recording');
  const stateFile = join(first.userData, 'stream-state.json');
  await expect.poll(() => readFileSync(stateFile, 'utf8'), { timeout: 15_000 }).toContain('"recording":true');
  await expect.poll(() => written(win), { timeout: 45_000 }).toBeGreaterThan(0);
  await killApp(first.app);
  writeFileSync(stateFile, '');

  const second = await relaunchApp(first.userData, env);
  const win2 = await operatorPage(second.app);
  await operatorReady(win2);
  await expect.poll(() => recording(win2), { timeout: 45_000 }).toBe('recording');
  await expect.poll(() => written(win2), { timeout: 45_000 }).toBeGreaterThan(0);
  await win2.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording());
  await expect.poll(() => recording(win2), { timeout: 30_000 }).toBe('off');
  expect(readdirSync(dir).filter((f) => f.endsWith('.mkv'))).toHaveLength(2);
  await second.app.close();
});
