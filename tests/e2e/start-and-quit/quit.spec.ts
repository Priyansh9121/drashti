import { expect, test } from '@playwright/test';
import { type ChildProcess, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { networkOn } from '../helpers/shows/devices';
import { dropboxStandIn, fileLink } from '../helpers/shows/dropbox-stand-in';
import {
  importAndGetIds,
  killMainOnly,
  launchApp,
  operatorPage,
  operatorReady,
  relaunchApp,
  setUpScreen,
  type PageGlobals,
} from '../helpers/helpers';
import { logText } from '../helpers/log-lines';
import { launchMain, launchNode, pairNode } from '../helpers/shows/nodes';
import { releaseServer } from '../helpers/shows/release-server';
import { startAlone } from '../helpers/started-alone';
import { alive, type Proc, stillRunning, under } from '../helpers/processes';
import { freePort, rtmpListener, setUpStream, testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * Quitting with everything going on (Session 23): the stream on air and
 * recording to FFmpeg listening on this computer, a conversion waiting for the
 * stream (conversions wait while the stream is in use), an import running, a
 * node paired, the network on, and an update set to install at quit (its test
 * hook writes what it would run). Every service stops in order (src/main/
 * lifecycle.ts): nothing throws, the quit is clean, the update installs, and
 * no FFmpeg is left behind. Generated media and placeholder words only.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

const listeners: ChildProcess[] = [];
test.afterEach(() => {
  for (const l of listeners.splice(0)) l.kill('SIGKILL');
});

/** The FFmpeg processes started under this process (by its workers). */
function ffmpegUnder(root: number): Proc[] {
  return under(root).filter((p) => /ffmpeg/iu.test(p.name));
}

/** A placeholder song with enough verses to give the import real work. */
function song(i: number): string {
  const lines = ['[Chorus]', `Placeholder chorus ${i}`, ''];
  for (let v = 1; v <= 16; v++)
    lines.push(`[Verse ${v}]`, `Placeholder song ${i}, verse ${v}, line one`, 'Placeholder line two', '');
  return lines.join('\n');
}

test('quitting with everything going on: each service stops in order, cleanly, with nothing left running', async () => {
  test.setTimeout(300_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-quit-all-'));
  const installer = randomBytes(256 * 1024);
  const release = await releaseServer({ '9.9.9': installer }, '9.9.9');
  const installLog = join(dir, 'install.json');
  const node = await launchNode();
  try {
    const main = await launchMain({
      DRASHTI_TEST_FAKE_DEVICES: '1',
      DRASHTI_UPDATE_URL: release.base,
      DRASHTI_TEST_UPDATE_INSTALL: installLog,
    });
    const { app, win, userData } = main;

    // An update, downloaded (before going on air: downloads wait while on air) and set to install at quit.
    await win.evaluate(async () => {
      const u = (globalThis as PageGlobals).drashti.updates;
      const checked = await u.check();
      if (!checked.ok) throw new Error(checked.message);
      const got = await u.download();
      if (!got.ok) throw new Error(got.message);
    });
    await expect
      .poll(
        async () => (await win.evaluate(() => (globalThis as PageGlobals).drashti.updates.view())).phase,
        {
          timeout: 30_000,
        },
      )
      .toBe('ready');
    await win.evaluate(() => (globalThis as PageGlobals).drashti.updates.setInstallOnQuit(true));

    // The network on, and a node paired and following.
    await networkOn(win);
    await pairNode(main, node);

    // On air and recording.
    const port = await freePort();
    listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'received.flv')));
    await setUpStream(app, win, port, dir);
    await win.evaluate(async () => {
      const s = (globalThis as PageGlobals).drashti.stream;
      await s.startRecording();
      await s.goLive({ confirmed: true });
    });
    await expect
      .poll(
        async () =>
          (await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status())).live.state,
        {
          timeout: 45_000,
        },
      )
      .toBe('live');
    // A clip Drashti converts before it plays it (ProRes): it waits, as conversions do while the stream is in use.
    const clip = join(dir, 'Placeholder clip.mov');
    const made = spawnSync(ffmpeg ?? '', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=640x360:r=25',
      '-t',
      '4',
      '-c:v',
      'prores_ks',
      '-profile:v',
      '0',
      clip,
    ]);
    expect(made.status, made.stderr.toString()).toBe(0);
    const [clipId] = await importAndGetIds(win, [clip]);
    const converting = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.media.convert([id]),
      clipId ?? '',
    );
    expect(converting.ok).toBe(true);
    const conversion = () =>
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.media.conversions()).at(-1)?.state);

    await expect.poll(conversion).toBe('waiting');

    // An import, still going when Drashti quits.
    const songs = join(dir, 'songs');
    mkdirSync(songs);
    const files: string[] = [];
    for (let i = 1; i <= 800; i++) {
      const file = join(songs, `Placeholder Song ${String(i).padStart(3, '0')}.txt`);
      writeFileSync(file, song(i));
      files.push(file);
    }
    await win.evaluate((paths) => {
      const g = globalThis as PageGlobals & { importProgress?: unknown };
      g.drashti.library.onImportProgress((p) => {
        g.importProgress = p;
      });
      void g.drashti.library.importPaths(paths);
    }, files);
    // Importing (not finished) as Drashti quits.
    await expect
      .poll(() =>
        win.evaluate(() => {
          const p = (globalThis as { importProgress?: { phase: string } }).importProgress;
          return p?.phase ?? 'none';
        }),
      )
      .toBe('importing');

    // Quit on purpose.
    const mainPid = await app.evaluate(() => process.pid);
    const ffmpegs = ffmpegUnder(mainPid);
    expect(ffmpegs.length, 'the stream’s encoder and connection').toBeGreaterThanOrEqual(2);
    expect(existsSync(installLog)).toBe(false);
    await app.close();

    const log = logText(userData);
    expect(log).not.toContain('Uncaught exception');
    expect(log).not.toContain('did not stop cleanly');
    // A clean quit: the mark names the run the saved show belongs to.
    const saved = JSON.parse(readFileSync(join(userData, 'live-state.json'), 'utf8')) as { session: string };
    const mark = JSON.parse(readFileSync(join(userData, 'live-state.clean'), 'utf8')) as { session: string };
    expect(mark.session).toBe(saved.session);
    expect(JSON.parse(readFileSync(join(userData, 'stream-state.json'), 'utf8'))).toMatchObject({
      live: false,
      recording: false,
    });
    // The update installed (its test hook wrote what it would run).
    const ran = JSON.parse(readFileSync(installLog, 'utf8')) as { file: string };
    expect(readFileSync(ran.file).equals(installer)).toBe(true);
    // The quit waited for the stream's FFmpegs (S14, stream/quit-hold.ts): none is left the moment Drashti has exited.
    expect(log).toMatch(/Quit: the stream's FFmpegs had gone after \d+ ms/u);
    expect(stillRunning(ffmpegs), 'no FFmpeg left once Drashti has exited').toEqual([]);
  } finally {
    release.close();
    await node.app.close();
  }
});

test('quitting during a download from a link (Session 25b): nothing of it is left behind', async () => {
  test.setTimeout(120_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-quit-link-'));
  const chosen = join(dir, 'Chosen folder');
  // Placeholder bytes, sent slowly: still downloading when Drashti quits.
  const standIn = await dropboxStandIn(
    {
      slowAAAAAAAAAAA: {
        name: 'Placeholder clip.mp4',
        body: randomBytes(16 * 1024 * 1024),
        type: 'video/mp4',
        slowMs: 50,
      },
    },
    {},
  );
  try {
    const { app, userData } = await launchApp({
      DRASHTI_TEST_LINK_ORIGIN: standIn.origin,
      DRASHTI_TEST_DOWNLOADS_DIR: dir,
    });
    const win = await operatorPage(app);
    await operatorReady(win);
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
    }, chosen);
    const view = () => win.evaluate(() => (globalThis as PageGlobals).drashti.links.view());
    await win.evaluate(
      (link) => (globalThis as PageGlobals).drashti.links.look('dropbox', link),
      fileLink('slowAAAAAAAAAAA', 'Placeholder clip.mp4'),
    );
    await expect.poll(async () => (await view()).phase).toBe('looked');
    await win.evaluate(async () => {
      const links = (globalThis as PageGlobals).drashti.links;
      await links.pickFolder();
      const started = await links.download();
      if (!started.ok) throw new Error(started.message);
    });
    // Downloading: some bytes are in its part-file (under a hidden name), more on the way.
    await expect
      .poll(async () => (await view()).progress?.done ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(256 * 1024);
    const parts = readdirSync(chosen);
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatch(/^\.drashti-download-.+\.part$/u);

    const mainPid = await app.evaluate(() => process.pid);
    const helpers = under(mainPid);
    expect(helpers.length).toBeGreaterThan(0);
    await app.close();

    // Nothing of the download is left: no part-file, no record of one, and no process of Drashti's.
    expect(readdirSync(chosen)).toEqual([]);
    expect(existsSync(join(userData, 'link-downloads.json'))).toBe(false);
    await expect.poll(() => stillRunning(helpers), { timeout: 15_000 }).toEqual([]);
    const log = logText(userData);
    expect(log).not.toContain('Uncaught exception');
    expect(log).not.toContain('did not stop cleanly');
  } finally {
    await standIn.close();
  }
});

test('quitting during Save as MP4 (Session 26e): no file under its name, no part-file, and no FFmpeg left', async () => {
  test.skip(!ffmpeg, 'needs the bundled FFmpeg');
  test.setTimeout(120_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-quit-save-'));
  const source = join(dir, 'Placeholder long.mp4');
  const made = spawnSync(ffmpeg ?? '', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=320x180:r=25',
    '-t',
    '20',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    source,
  ]);
  expect(made.status).toBe(0);
  const out = join(dir, 'Saved');
  mkdirSync(out);
  // The save reads no faster than the video plays (a test switch): still going when Drashti quits.
  const { app, userData } = await launchApp({ DRASHTI_TEST_SAVE_READRATE: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  const [mediaId = ''] = await importAndGetIds(win, [source]);
  await app.evaluate(
    ({ dialog }, path) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
    },
    join(out, 'Placeholder long (0m 18s).mp4'),
  );
  const started = await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.media.saveTrim({
        mediaId: id,
        startMs: null,
        endMs: 18_000,
        addToLibrary: false,
      }),
    mediaId,
  );
  expect(started).toMatchObject({ ok: true });
  // Saving: into a part-file under a hidden name, FFmpeg running.
  await expect
    .poll(
      async () =>
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.media.saves()))[0]?.progress ?? 0,
      {
        timeout: 30_000,
      },
    )
    .toBeGreaterThan(0.05);
  const parts = readdirSync(out);
  expect(parts).toHaveLength(1);
  expect(parts[0]).toMatch(/^\..+\.mp4$/u);
  const mainPid = await app.evaluate(() => process.pid);
  const running = ffmpegUnder(mainPid);
  expect(running.length).toBeGreaterThan(0);
  await app.close();
  // Nothing of it is left: no file under its name, no part-file, no FFmpeg.
  expect(readdirSync(out)).toEqual([]);
  await expect.poll(() => stillRunning(running), { timeout: 15_000 }).toEqual([]);
  const log = logText(userData);
  expect(log).not.toContain('Uncaught exception');
  expect(log).not.toContain('did not stop cleanly');
});

test('Drashti stopped dead during Save as MP4: on a Mac its FFmpeg runs on and the next start stops that very one, on Windows it ends with Drashti; either way the next start removes its part-file and says so (Session 31, ROB-3)', async () => {
  test.skip(!ffmpeg, 'needs the bundled FFmpeg');
  test.setTimeout(180_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-crash-save-'));
  const source = join(dir, 'Placeholder long.mp4');
  const made = spawnSync(ffmpeg ?? '', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=320x180:r=25',
    '-t',
    '90',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    source,
  ]);
  expect(made.status).toBe(0);
  const out = join(dir, 'Saved');
  mkdirSync(out);
  // The save reads no faster than the video plays (a test switch): still going long after the crash.
  const env = { DRASHTI_TEST_SAVE_READRATE: '1' };
  const { app, userData } = await launchApp(env);
  const win = await operatorPage(app);
  await operatorReady(win);
  const [mediaId = ''] = await importAndGetIds(win, [source]);
  await app.evaluate(
    ({ dialog }, path) => {
      dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath: path });
    },
    join(out, 'Placeholder long (1m 25s).mp4'),
  );
  const started = await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.media.saveTrim({
        mediaId: id,
        startMs: null,
        endMs: 85_000,
        addToLibrary: false,
      }),
    mediaId,
  );
  expect(started).toMatchObject({ ok: true });
  await expect
    .poll(
      async () =>
        (await win.evaluate(() => (globalThis as PageGlobals).drashti.media.saves()))[0]?.progress ?? 0,
      { timeout: 30_000 },
    )
    .toBeGreaterThan(0.02);
  const mainPid = await app.evaluate(() => process.pid);
  const running = ffmpegUnder(mainPid);
  expect(running.length).toBeGreaterThan(0);
  // A crash of Drashti's main process alone. On a Mac what it started carries on by itself. On Windows,
  // Node starts each program in a job that Windows closes, ending them, when Drashti's process ends.
  await killMainOnly(app);
  if (process.platform === 'win32')
    await expect.poll(() => stillRunning(running), { timeout: 10_000 }).toEqual([]);
  else await expect.poll(() => stillRunning(running).length, { timeout: 3000 }).toBeGreaterThan(0);
  expect(readdirSync(out).filter((f) => f.startsWith('.'))).toHaveLength(1);
  // The next start stops one still running before anything else, removes the part-file it was writing,
  // and says so.
  const again = await relaunchApp(userData, env);
  await expect.poll(() => stillRunning(running), { timeout: 20_000 }).toEqual([]);
  await expect.poll(() => readdirSync(out), { timeout: 10_000 }).toEqual([]);
  // Said as it is removed, by Drashti's own process a moment after the file goes: waited for, not read once
  // (CI's Mac read the log in that moment, run 39054667458).
  const logged = () => logText(userData);
  await expect.poll(logged, { timeout: 10_000 }).toContain('Removed a part-file left by the last run');
  const log = logged();
  if (process.platform === 'win32') expect(log).not.toContain('left running by the last run');
  else expect(log).toContain('Stopped a conversion left running by the last run');
  // Quit once it has started, as a person would (Session 37). Playwright's quit runs in the middle of whatever
  // the main process is doing, and Electron itself crashes (SIGSEGV) on a quit inside the making of a window,
  // which a start is full of: the audio player is the last window it makes.
  await operatorReady(await operatorPage(again.app));
  await expect.poll(() => again.app.windows().some((w) => w.url().includes('audio.html'))).toBe(true);
  await again.app.close();
});

test('quitting during a YouTube download (Session 25c): no part-file, and no yt-dlp, Deno or FFmpeg left', async () => {
  test.setTimeout(120_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-quit-youtube-'));
  const chosen = join(dir, 'Chosen folder');
  const log = join(dir, 'fake.log');
  // The fake yt-dlp (never the real one), slow: still downloading when Drashti quits.
  const { app, userData } = await launchApp({
    DRASHTI_TEST_FAKE_YT_DLP: join(__dirname, '../helpers/shows/fake-yt-dlp.cjs'),
    DRASHTI_TEST_FAKE_YT_DLP_CONFIG: JSON.stringify({
      log,
      title: 'Placeholder video',
      steps: 400,
      stepMs: 50,
    }),
    DRASHTI_TEST_DOWNLOADS_DIR: dir,
  });
  const win = await operatorPage(app);
  await operatorReady(win);
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
  }, chosen);
  const view = () => win.evaluate(() => (globalThis as PageGlobals).drashti.links.view());
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.links.look('youtube', 'https://youtu.be/AAAAAAAAAAA'),
  );
  await expect.poll(async () => (await view()).phase, { timeout: 60_000 }).toBe('looked');
  await win.evaluate(async () => {
    const links = (globalThis as PageGlobals).drashti.links;
    await links.pickFolder();
    const started = await links.download({ type: 'mp4', height: 1080 });
    if (!started.ok) throw new Error(started.message);
  });
  await expect
    .poll(async () => (await view()).progress?.done ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(2000);
  // yt-dlp writes under a hidden name in the folder chosen.
  const parts = readdirSync(chosen);
  expect(parts).toHaveLength(1);
  expect(parts[0]).toMatch(/^\.drashti-youtube-[0-9a-f-]+$/u);
  expect(readdirSync(join(chosen, parts[0] ?? '')).some((n) => n.endsWith('.part'))).toBe(true);
  // The fake and the child it started (as yt-dlp starts Deno and FFmpeg), both running.
  const started = readFileSync(log, 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('start download'))
    .map((l) => l.split(' '))
    .flatMap((p) => [Number(p[4]), Number(p[6])]);
  expect(started).toHaveLength(2);
  expect(started.filter(alive)).toEqual(started);

  const mainPid = await app.evaluate(() => process.pid);
  const helpers = under(mainPid);
  for (const pid of started) expect(helpers.map((p) => p.pid)).toContain(pid);
  await app.close();

  // Nothing of it is left: no part-file or work folder, and no yt-dlp (the fake), no child of it.
  expect(readdirSync(chosen)).toEqual([]);
  await expect
    .poll(() => stillRunning(helpers.filter((p) => started.includes(p.pid))), { timeout: 15_000 })
    .toEqual([]);
  await expect.poll(() => stillRunning(helpers), { timeout: 15_000 }).toEqual([]);
  expect(
    existsSync(join(userData, 'Link downloads')) ? readdirSync(join(userData, 'Link downloads')) : [],
  ).toEqual([]);
  const drashtiLog = logText(userData);
  expect(drashtiLog).not.toContain('Uncaught exception');
  expect(drashtiLog).not.toContain('did not stop cleanly');
});

test('quitting while the HEVC question still holds its own page (question 36): at once and cleanly, with nothing of it left running', async () => {
  test.setTimeout(180_000);
  // Its answer two minutes away, as if the GPU process took that long to say which video decoders it has.
  const { app, userData } = await launchApp({ DRASHTI_TEST_HEVC_ANSWER_MS: '120000' });
  await operatorReady(await operatorPage(app));
  // The question's own page, held meanwhile: a renderer process of its own, never the operator window's.
  const pids = () =>
    app.evaluate(({ BrowserWindow, webContents }) => ({
      page:
        webContents
          .getAllWebContents()
          .find((c) => c.getURL() === 'about:blank')
          ?.getOSProcessId() ?? 0,
      operator:
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().includes('index.html'))
          ?.webContents.getOSProcessId() ?? 0,
    }));
  await expect.poll(async () => (await pids()).page).toBeGreaterThan(0);
  const { page, operator } = await pids();
  expect(operator).toBeGreaterThan(0);
  expect(page).not.toBe(operator);
  const mainPid = await app.evaluate(() => process.pid);
  const helpers = under(mainPid);
  expect(helpers.map((p) => p.pid)).toContain(page);
  const asked = Date.now();
  await app.close();
  // The quit never waits for the answer, and nothing of Drashti is left running.
  expect(Date.now() - asked).toBeLessThan(60_000);
  await expect.poll(() => stillRunning(helpers), { timeout: 15_000 }).toEqual([]);
  const drashtiLog = logText(userData);
  expect(drashtiLog).toContain("Quit: Drashti's own stops took");
  expect(drashtiLog).not.toMatch(/HEVC video/u);
  expect(drashtiLog).not.toContain('Uncaught exception');
  expect(drashtiLog).not.toContain('did not stop cleanly');
});

test('whoever started Drashti has gone (alpha.31): its log stays small, and it goes on and quits as ever', async () => {
  test.setTimeout(120_000);
  const [asked, said] = [test.info().outputPath('asked'), test.info().outputPath('said')];
  // A terminal closed, or a helper that ended: nobody reads what Drashti writes there any more.
  const { pid, userData } = await startAlone(
    ({ app, BrowserWindow, screen }, { existsSync, writeFileSync }, [asked = '', said = '']) => {
      const look = setInterval(() => {
        if (!existsSync(asked)) return;
        clearInterval(look);
        for (let line = 1; line <= 5; line++) {
          console.log(`Placeholder line ${String(line)}`);
          console.error(`Placeholder error line ${String(line)}`);
        }
        const operator = BrowserWindow.getAllWindows().find((w) =>
          w.webContents.getURL().includes('index.html'),
        );
        const setUp = `(async () => {
          const { groups } = (await drashti.screens.createGroup('Main Hall')).snapshot;
          const set = await drashti.screens.assignDisplay(groups[0].id, ${String(screen.getPrimaryDisplay().id)}, { coverOperator: true });
          return set.ok ? set.snapshot.groups[0].screens.length + ' screen' : set.message;
        })()`;
        void operator?.webContents
          .executeJavaScript(setUp)
          .catch(String)
          .then((words: string) => {
            writeFileSync(said, words);
            app.quit();
          });
      }, 50);
    },
    [asked, said],
  );
  try {
    writeFileSync(asked, '');
    // It goes on: the main process still answers its operator window. Then it quits, as a person asks it to.
    await expect
      .poll(() => existsSync(said) && readFileSync(said, 'utf8'), 'what its operator window was answered')
      .toBe('1 screen');
    await expect
      .poll(() => alive(pid), { timeout: 20_000, message: 'Drashti said Quitting and never quit' })
      .toBe(false);
  } finally {
    if (alive(pid)) process.kill(pid, 'SIGKILL');
  }
  const log = logText(userData);
  expect(log).toContain("Quit: Drashti's own stops took");
  expect(log).not.toContain('Uncaught exception');
  expect(log.length, 'the log of two short runs, in letters').toBeLessThan(200_000);
});

test('a step of the quit that never comes back (alpha.31): Drashti goes all the same, and it was a quit on purpose', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp({ DRASHTI_TEST_QUIT_DEADLINE_MS: '3000' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  await win.evaluate(() =>
    (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'setBlackout', on: true }),
  );
  await expect
    .poll(() => {
      const file = join(userData, 'live-state.json');
      return existsSync(file) && readFileSync(file, 'utf8').includes('"blackout":true');
    })
    .toBe(true);
  const mainPid = await app.evaluate(() => process.pid);
  // The first service made stops last, before the library closes: there the main thread stands still.
  await app.evaluate(({ app: drashti, globalShortcut }) => {
    globalShortcut.unregisterAll = () => {
      for (;;) if (process.uptime() < 0) return;
    };
    setImmediate(() => {
      drashti.quit();
    });
  });
  try {
    await expect
      .poll(() => alive(mainPid), { timeout: 20_000, message: 'Drashti stands in its quit for ever' })
      .toBe(false);
  } finally {
    if (alive(mainPid)) process.kill(mainPid, 'SIGKILL');
  }
  expect(logText(userData), 'it did stand there').not.toContain("Quit: Drashti's own stops took");
  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  expect(
    await win2.evaluate(() => (globalThis as PageGlobals).drashti.app.recovery()),
    'taken for a crash: the show would come back on the screens',
  ).toBeNull();
  await again.app.close();
});

test('a window whose closing never comes back (alpha.31): Drashti goes all the same; and a quit refused before it ends nothing', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp({ DRASHTI_TEST_QUIT_DEADLINE_MS: '3000' });
  await operatorReady(await operatorPage(app));
  const mainPid = await app.evaluate(() => process.pid);
  // Refused, as by a window's "Save changes?": Drashti runs on, well past that quit's last deadline.
  const refusedAt = await app.evaluate(({ app: drashti, BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows())
      window.once('close', (event) => {
        event.preventDefault();
      });
    drashti.quit();
    return process.uptime();
  });
  await expect
    .poll(() => app.evaluate(() => process.uptime()), { timeout: 20_000 })
    .toBeGreaterThan(refusedAt + 6);

  // As with a hung graphics process: the main thread stands still while the windows close, before will-quit.
  await app.evaluate(({ app: drashti, BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows())
      window.on('close', () => {
        for (;;) if (process.uptime() < 0) return;
      });
    setImmediate(() => {
      drashti.quit();
    });
  });
  try {
    await expect
      .poll(() => alive(mainPid), { timeout: 20_000, message: 'Drashti stands in its quit for ever' })
      .toBe(false);
  } finally {
    if (alive(mainPid)) process.kill(mainPid, 'SIGKILL');
  }
  expect(logText(userData), 'it stood before will-quit').not.toContain("Quit: Drashti's own stops took");
  const again = await relaunchApp(userData);
  await operatorReady(await operatorPage(again.app));
  await again.app.close();
});

test('the operator window closed by its own X, and its closing never comes back (alpha.31): Drashti goes all the same', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp({ DRASHTI_TEST_QUIT_DEADLINE_MS: '3000' });
  await operatorReady(await operatorPage(app));
  const mainPid = await app.evaluate(() => process.pid);
  // Before Drashti has heard of any quit (before-quit comes once this window has closed), the main thread stands still.
  await app.evaluate(({ BrowserWindow }) => {
    const operator = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index.html'));
    operator?.on('close', () => {
      for (;;) if (process.uptime() < 0) return;
    });
    setImmediate(() => {
      operator?.close();
    });
  });
  try {
    await expect
      .poll(() => alive(mainPid), {
        timeout: 20_000,
        message: 'Drashti stands there for ever, its window gone',
      })
      .toBe(false);
  } finally {
    if (alive(mainPid)) process.kill(mainPid, 'SIGKILL');
  }
  const again = await relaunchApp(userData);
  const win = await operatorPage(again.app);
  await operatorReady(win);
  expect(
    await win.evaluate(() => (globalThis as PageGlobals).drashti.app.recovery()),
    'taken for a crash',
  ).toBeNull();
  await again.app.close();
});

for (const stands of ['a window’s closing', 'a step of its quit'])
  test(`a node, and ${stands} never comes back (alpha.31): it goes all the same`, async () => {
    test.setTimeout(120_000);
    const { app } = await launchNode({ DRASHTI_TEST_QUIT_DEADLINE_MS: '3000' });
    const pid = await app.evaluate(() => process.pid);
    await app.evaluate(({ app: drashti, BrowserWindow, globalShortcut }, closing) => {
      const still = () => {
        for (;;) if (process.uptime() < 0) return;
      };
      if (closing) for (const window of BrowserWindow.getAllWindows()) window.on('close', still);
      else globalShortcut.unregisterAll = still;
      setImmediate(() => {
        drashti.quit();
      });
    }, stands === 'a window’s closing');
    try {
      await expect
        .poll(() => alive(pid), { timeout: 20_000, message: 'the node stands in its quit for ever' })
        .toBe(false);
    } finally {
      if (alive(pid)) process.kill(pid, 'SIGKILL');
    }
  });
