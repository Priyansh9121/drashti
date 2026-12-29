import { type ChildProcess, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { launchApp, letTimePass, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { logLines } from '../helpers/log-lines';
import {
  freePort,
  rtmpListener,
  setUpStream,
  streamPage,
  TEST_KEY,
  testFfmpeg,
} from '../helpers/shows/stream-helpers';

/*
 * The recording and the stream, hard (alpha.33): Record and Stop as fast as they can be pressed, the stream's worker
 * killed before its first word and again and again after, the page's frames in another layout in the middle, the place
 * it streams to gone and back while it records, and the made-up key nowhere on the disk. This computer only. By hand:
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts a33-stream
 */

const ffmpeg = testFfmpeg() ?? '';
let app: ElectronApplication | undefined;
let listener: ChildProcess | undefined;
test.beforeEach(() => {
  test.setTimeout(240_000);
});
test.afterEach(async () => {
  listener?.kill('SIGKILL');
  await app?.close();
  app = undefined;
});

async function open(): Promise<{ win: Page; folder: string; port: number; userData: string }> {
  const folder = test.info().outputPath('recordings');
  mkdirSync(folder, { recursive: true });
  const launched = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
  app = launched.app;
  const win = await operatorPage(app);
  await operatorReady(win);
  const port = await freePort();
  await setUpStream(app, win, port, folder);
  return { win, folder, port, userData: launched.userData };
}

const status = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());
const record = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording());
const stop = (win: Page) => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.stopRecording());
/** Recording, with this much in its file. */
const recorded = (win: Page, bytes = 20_000) =>
  expect
    .poll(
      async () => {
        const { recording } = await status(win);
        return recording.state === 'recording' && recording.bytes > bytes;
      },
      { timeout: 60_000 },
    )
    .toBe(true);

/** Every file in the folder, with its length as FFmpeg decodes it whole (0: it plays nothing). */
function played(folder: string): { name: string; seconds: number }[] {
  return readdirSync(folder)
    .sort()
    .map((name) => {
      const args = ['-hide_banner', '-i', join(folder, name), '-map', '0:v:0', '-f', 'null', '-'];
      const said = spawnSync(ffmpeg, args, { encoding: 'utf8' }).stderr;
      const at = [...said.matchAll(/time=(\d+):(\d+):([\d.]+)/gu)].at(-1);
      return { name, seconds: at ? Number(at[1]) * 3600 + Number(at[2]) * 60 + Number(at[3]) : 0 };
    });
}

/** The picture's mean red, green and blue, this many seconds into the file, read by BT.709 as players read HD. */
function colour(file: string, at: number): number[] {
  const { stdout } = spawnSync(ffmpeg, [
    ...['-loglevel', 'error', '-ss', String(at), '-i', file, '-frames:v', '1'],
    ...['-vf', 'scale=1:1:flags=area:in_color_matrix=bt709', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
  ]);
  return [...stdout];
}

const workerPid = () =>
  app?.evaluate(({ app: a }) => a.getAppMetrics().find((m) => m.name === 'Drashti stream')?.pid ?? null);

test('Record and Stop as fast as they are pressed: the last is recorded, offered, and no empty file is left', async () => {
  const { win, folder } = await open();
  const answers = await win.evaluate(async () => {
    const { stream } = (globalThis as PageGlobals).drashti;
    const all: boolean[] = [];
    for (let n = 0; n < 6; n++) {
      all.push((await stream.startRecording()).ok);
      all.push((await stream.stopRecording()).ok);
    }
    all.push((await stream.startRecording()).ok);
    return all;
  });
  expect(answers).toEqual(Array<boolean>(13).fill(true));
  await recorded(win);
  expect(await stop(win)).toMatchObject({ ok: true });
  await expect
    .poll(async () => (await status(win)).lastCompletion?.kind, { message: 'the recording is offered' })
    .toBe('video');
  const { lastCompletion } = await status(win);
  await expect(win.getByTestId('stream-completion30')).toContainText('Video recording saved');
  // The six before it end by themselves.
  await expect.poll(workerPid, { timeout: 20_000 }).toBeNull();
  const files = played(folder);
  console.log(`a33-stream quick: ${JSON.stringify(files)}`);
  expect(files.map((f) => f.name)).toContain(lastCompletion?.file);
  for (const file of files) expect(file.seconds, file.name).toBeGreaterThan(0);
});

test('the stream’s worker killed before its first word, then three times more: it is recorded again each time', async () => {
  const { win, folder } = await open();
  expect(await record(win)).toMatchObject({ ok: true });
  for (let n = 0; n < 4; n++) {
    if (n > 0) await recorded(win);
    let pid: number | null | undefined;
    await expect
      .poll(async () => (pid = await workerPid()), { intervals: [5], timeout: 20_000 })
      .not.toBeNull();
    process.kill(pid ?? 0, 'SIGKILL');
    await expect.poll(workerPid, { intervals: [20] }).not.toBe(pid);
  }
  await recorded(win);
  await stop(win);
  await expect.poll(async () => (await status(win)).lastCompletion?.kind).toBe('video');
  const files = played(folder).filter((f) => f.seconds > 0);
  console.log(`a33-stream killed: ${JSON.stringify(files)}`);
  expect(files.length).toBeGreaterThanOrEqual(4);
});

test('the page’s frames come in another layout in the middle of a recording: the picture stays as it was', async () => {
  const { win, folder } = await open();
  if (!app) throw new Error('Drashti is not open');
  const page = await streamPage(app);
  await record(win);
  await recorded(win);
  await letTimePass(win, 3000, 'the recording grows');
  // A layout FFmpeg cannot read is given as RGBA (capture.ts): the same picture, laid out another way.
  await page.evaluate(() => {
    Object.defineProperty(VideoFrame.prototype, 'format', { get: () => null });
  });
  await expect.poll(() => readdirSync(folder).length, { timeout: 30_000 }).toBe(2);
  await recorded(win);
  // And as a graphics driver that fails does it: Chromium starts its GPU process again.
  await page.evaluate(() => {
    Reflect.deleteProperty(VideoFrame.prototype, 'format');
  });
  await letTimePass(win, 3000, 'the recording grows');
  const gpu = await app.evaluate(({ app: a }) => a.getAppMetrics().find((m) => m.type === 'GPU')?.pid ?? 0);
  if (gpu) process.kill(gpu, 'SIGKILL');
  await letTimePass(win, 8000, 'the recording grows after its graphics process went');
  await stop(win);
  await expect.poll(async () => (await status(win)).lastCompletion?.kind).toBe('video');
  const colours = played(folder).map(({ name, seconds }) => ({
    name,
    seconds,
    colour: colour(join(folder, name), seconds / 2),
  }));
  console.log(`a33-stream layout: ${JSON.stringify(colours)}`);
  const [first] = colours;
  for (const part of colours) {
    expect(part.colour, part.name).toHaveLength(3);
    for (const [i, light] of part.colour.entries())
      expect(Math.abs(light - (first?.colour[i] ?? 0)), `${part.name}: ${String(part.colour)}`).toBeLessThan(
        15,
      );
  }
});

test('the place it streams to goes and comes back while it records: one whole recording, and the key nowhere on the disk', async () => {
  const { win, folder, port, userData } = await open();
  const listen = (n: number) => {
    listener = rtmpListener(ffmpeg, port, test.info().outputPath(`received ${String(n)}.flv`));
  };
  const live = (state: string) =>
    expect
      .poll(async () => (await status(win)).live.state, { timeout: 60_000, intervals: [100] })
      .toBe(state);
  listen(0);
  const asked = Date.now();
  await record(win);
  // Its first picture, as it reaches the disk: the encoder waits for the page's show before that (capture.ts).
  const first = () => readdirSync(folder).find((name) => statSync(join(folder, name)).size > 0);
  await expect.poll(first, { timeout: 60_000, intervals: [50] }).toBeTruthy();
  const begun = Date.now();
  await recorded(win);
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.goLive({ confirmed: true })),
  ).toMatchObject({ ok: true });
  await live('live');
  for (let n = 1; n <= 3; n++) {
    await letTimePass(win, 4000, 'the stream is on air');
    listener?.kill('SIGKILL');
    await live('reconnecting');
    await letTimePass(win, 1500, 'the network is away');
    listen(n);
    await live('live');
  }
  const { since } = (await status(win)).recording;
  await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.end({ confirmed: true }));
  const length = (Date.now() - begun) / 1000;
  await stop(win);
  await expect.poll(async () => (await status(win)).lastCompletion?.kind).toBe('video');
  const files = played(folder);
  const told = logLines(userData).filter((line) => /\[stream\]|\[program\]|Warm-up/u.test(line));
  console.log(
    `a33-stream away: ${length.toFixed(1)} s from its first picture, ${String(begun - asked)} ms after Record, ${String(begun - (since ?? 0))} ms after its “since”, ${JSON.stringify(files)}\n${told.slice(0, 40).join('\n')}`,
  );
  expect(files).toHaveLength(1);
  expect(Math.abs((files[0]?.seconds ?? 0) - length)).toBeLessThan(3);
  expect(logLines(userData).some((line) => line.includes('Connecting'))).toBe(true);
  const holding = readdirSync(userData, { recursive: true, encoding: 'utf8' }).filter((name) => {
    const file = join(userData, name);
    try {
      return lstatSync(file).isFile() && readFileSync(file).includes(TEST_KEY);
    } catch {
      return false; // Gone since it was listed.
    }
  });
  expect(holding).toEqual([]);
});
