import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  killMainOnly,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
} from '../helpers/helpers';
import { CONVERTING_DIR } from '../../../src/main/import/media/media-store';
import { logText } from '../helpers/log-lines';
import { type Proc, stillRunning, under } from '../helpers/processes';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Videos Drashti prepares, on a computer somebody works at (alpha.33): on one core while they do, a save they asked for
 * first, stopped the moment something goes up, Next as quick as ever, and nothing left running or lost after a crash.
 * Generated media only.
 */
const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

let dir = '';
test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-a33-convert-'));
});
test.afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

function make(args: string[]): void {
  const r = spawnSync(ffmpeg ?? '', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(r.stderr.toString());
}
/** `seconds` of a moving picture, made quickly: ten seconds of it, again and again. */
function long(name: string, seconds: number, size: string, encoded: string[]): string {
  const [ten, file] = [join(dir, `ten ${name}`), join(dir, name)];
  make([
    '-f',
    'lavfi',
    '-i',
    `testsrc2=s=${size}:r=30:d=10`,
    '-f',
    'lavfi',
    '-i',
    'sine=d=10',
    ...encoded,
    ten,
  ]);
  make(['-stream_loop', String(seconds / 10 - 1), '-i', ten, '-c', 'copy', file]);
  return file;
}
const H264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2'];

const conversions = (win: Page) =>
  win.evaluate(() => (globalThis as PageGlobals).drashti.media.conversions());
const mainOf = (app: ElectronApplication) => app.evaluate(() => process.pid);
/** The FFmpegs under this Drashti: the shell that starts one counts once it has become it. */
const ffmpegs = (root: number): Proc[] => under(root).filter((p) => /ffmpeg/iu.test(p.name));
/** The command a process was started with. */
function commandOf({ pid }: Proc): string {
  if (process.platform !== 'win32')
    return spawnSync('ps', ['-ww', '-o', 'args=', '-p', String(pid)], { encoding: 'utf8' }).stdout;
  const env = { ...process.env };
  delete env['PSModulePath'];
  const ask = `(Get-CimInstance Win32_Process -Filter 'ProcessId=${String(pid)}').CommandLine`;
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ask], {
    ...{ encoding: 'utf8', env },
  }).stdout;
}
/** The conversion's own FFmpeg: a song's or a video's loudness is measured after an import by another. */
const converters = (root: number) =>
  ffmpegs(root)
    .map((p) => ({ ...p, command: commandOf(p) }))
    .filter(({ command }) => command.includes(CONVERTING_DIR));
/** The threads its reading, its filters and its encoding were given. */
const threadsOf = (procs: { command: string }[]): string[][] =>
  procs.map(({ command }) => [...command.matchAll(/ -(?:filter_)?threads (\d+)/gu)].map(([, n]) => n ?? ''));
/** How long ago somebody touched this computer, as Drashti is told (s). */
const idleFor = (app: ElectronApplication, seconds: number) =>
  app.evaluate(({ powerMonitor }, s) => {
    powerMonitor.getSystemIdleTime = () => s;
  }, seconds);

test('a long video an import converts: one core while somebody is there, a save first, stopped by a slide, and begun again after a crash', async () => {
  test.setTimeout(300_000);
  const old = long('Placeholder long.avi', 900, '1920x1080', [
    '-c:v',
    'mpeg4',
    '-q:v',
    '5',
    '-c:a',
    'libmp3lame',
  ]);
  const clip = long('Placeholder clip.mp4', 60, '640x360', H264);
  const pictures = Array.from({ length: 6 }, (_, n) => join(dir, `Placeholder picture ${String(n)}.png`));
  for (const [n, picture] of pictures.entries())
    make([
      '-f',
      'lavfi',
      '-i',
      `color=c=0x${String(n + 1).repeat(6)}:s=1920x1080`,
      '-frames:v',
      '1',
      picture,
    ]);
  const env = { DRASHTI_TEST_PLAYS_HEVC: '1' };
  const { app, userData } = await launchApp(env);
  const win = await operatorPage(app);
  await operatorReady(win);
  const main = await mainOf(app);
  // Nobody there: it has every core.
  await idleFor(app, 600);
  const [, clipId = '', ...pictureIds] = await importAndGetIds(win, [old, clip, ...pictures]);
  const progress = async () => (await conversions(win))[0]?.progress ?? 0;
  await expect.poll(progress, { timeout: 60_000 }).toBeGreaterThan(0.001);
  const [first, ...more] = converters(main);
  expect(first).toBeDefined();
  expect(more).toEqual([]);
  expect(threadsOf(first ? [first] : [])[0]).not.toContain('1');

  // Somebody comes back: on one, begun again once.
  await idleFor(app, 0);
  await expect
    .poll(() => converters(main).map(({ pid }) => pid !== first?.pid), { timeout: 20_000 })
    .toEqual([true]);
  await expect.poll(progress, { timeout: 60_000 }).toBeGreaterThan(0.001);
  expect(threadsOf(converters(main))).toEqual([['1', '1', '1']]);

  // Save as MP4… is done long before the conversion could be.
  const out = join(dir, 'Saved');
  mkdirSync(out);
  await app.evaluate(
    ({ dialog }, path) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
    },
    join(out, 'Placeholder part.mp4'),
  );
  const asked = Date.now();
  await win.evaluate(
    (mediaId) =>
      (globalThis as PageGlobals).drashti.media.saveTrim({
        ...{ mediaId, startMs: null, endMs: 20_000, addToLibrary: false },
      }),
    clipId,
  );
  await expect
    .poll(
      async () => (await win.evaluate(() => (globalThis as PageGlobals).drashti.media.saves()))[0]?.state,
      { timeout: 20_000 },
    )
    .toBe('done');
  console.log(`a33-convert: the save took ${String(Date.now() - asked)} ms beside a conversion`);
  expect(readdirSync(out)).toEqual(['Placeholder part.mp4']);
  expect((await conversions(win))[0]?.state).not.toBe('done');

  // It goes on by itself; a picture that goes up stops it at once, and Next is as quick as ever at that very moment.
  await expect.poll(progress, { timeout: 60_000 }).toBeGreaterThan(0.001);
  const presses = await win.evaluate(async (ids) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.playlists.create('Placeholder running order', null, false);
    if (!made.ok) throw new Error(made.message);
    const playlistId = made.ids[0] ?? '';
    const added = await d.playlists.addItems(
      playlistId,
      null,
      ids.map((mediaId) => ({ kind: 'media' as const, mediaId })),
    );
    if (!added.ok) throw new Error(added.message);
    const took: number[] = [];
    for (const itemId of added.ids) {
      const from = performance.now();
      const said = await d.engine.dispatch({ type: 'playItem', playlistId, itemId });
      if (!said.ok) throw new Error(JSON.stringify(said));
      took.push(performance.now() - from);
    }
    return took;
  }, pictureIds);
  console.log(`a33-convert: pictures up in ${presses.map((ms) => ms.toFixed(1)).join(', ')} ms`);
  expect(Math.max(...presses)).toBeLessThan(250);
  await expect.poll(() => ffmpegs(main), { timeout: 5000 }).toEqual([]);
  expect((await conversions(win))[0]).toMatchObject({ state: 'waiting' });

  // Cleared, it goes on; Drashti stopped dead then, and started again: none left, and it begins again by itself.
  await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));
  await expect.poll(progress, { timeout: 60_000 }).toBeGreaterThan(0.001);
  const running = converters(main);
  expect(running).toHaveLength(1);
  await killMainOnly(app);
  const again = await relaunchApp(userData, env);
  await expect.poll(() => stillRunning(running), { timeout: 20_000 }).toEqual([]);
  const next = await operatorPage(again.app);
  await operatorReady(next);
  await idleFor(again.app, 0);
  expect(await conversions(next)).toMatchObject([{ state: 'waiting', name: 'Placeholder long.avi' }]);
  await expect.poll(async () => (await conversions(next))[0]?.state, { timeout: 60_000 }).toBe('converting');
  const last = ffmpegs(await mainOf(again.app));
  await again.app.close();
  await expect.poll(() => stillRunning(last), { timeout: 10_000 }).toEqual([]);
  expect(logText(userData)).not.toMatch(/Uncaught|Unhandled/u);
});

test('Drashti stopped dead in the middle of Combine videos…: the next start stops every FFmpeg it left', async () => {
  test.setTimeout(240_000);
  // Two sizes: the second is made anew, all of it, minutes of work.
  const videos = [
    long('Placeholder one.mp4', 600, '1920x1080', H264),
    long('Placeholder two.mp4', 600, '1280x720', H264),
  ];
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  const mediaIds = await importAndGetIds(win, videos);
  const started = await win.evaluate(
    (ids) =>
      (globalThis as PageGlobals).drashti.media.combineVideos({
        ...{ mediaIds: ids, transition: 'cut', transitionMs: 1000, saveCopy: false },
      }),
    mediaIds,
  );
  expect(started).toMatchObject({ ok: true });
  const main = await mainOf(app);
  // One that has gone on for a while.
  let before: Proc[] = [];
  await expect
    .poll(
      () => {
        before = ffmpegs(main).filter((p) => Date.now() - p.started > 2500);
        return before.length;
      },
      { timeout: 120_000, intervals: [500] },
    )
    .toBeGreaterThan(0);
  await killMainOnly(app);
  const left = stillRunning(before);
  console.log(`a33-convert: ${String(left.length)} FFmpeg went on after the crash`);
  const again = await relaunchApp(userData);
  await operatorReady(await operatorPage(again.app));
  await expect.poll(() => stillRunning(before), { timeout: 5000 }).toEqual([]);
  if (left.length > 0)
    expect(logText(userData)).toContain('Stopped a conversion left running by the last run');
  await again.app.close();
});
