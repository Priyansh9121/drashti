import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { ChildProcess } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { MkvCluster } from '../../../src/main/stream/worker/mkv';
import { MkvSplitter } from '../../../src/main/stream/worker/mkv';
import { SIMPLE_MODE_REFUSAL } from '../../../src/shared/controls/mode';
import type { StreamStatus } from '../../../src/shared/stream/stream';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import { expectFits } from '../helpers/seeing/fit';
import { logLines, logText } from '../helpers/log-lines';
import { filesUnder, findSecrets } from '../access/secrets';
import {
  chooseMenuItem,
  holdStill,
  killApp,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
} from '../helpers/helpers';
import {
  freePort,
  readFlv,
  rtmpListener,
  type RtmpReceiverObservation,
  setUpStream as setUp,
  streamPage,
  TEST_KEY,
  testFfmpeg,
} from '../helpers/shows/stream-helpers';

/*
 * Going live and recording, against FFmpeg listening for RTMP on this
 * computer: nothing ever goes to YouTube or anywhere else on the internet.
 * Chromium's fake camera and microphone, generated pictures, placeholder
 * words, and a made-up key only.
 */

const ffmpeg = testFfmpeg();
// CI fetches FFmpeg first (scripts/fetch-ffmpeg.mjs): there, a missing one is a failure, not a skip.
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

const FAKE = { DRASHTI_TEST_FAKE_DEVICES: '1' };
const listeners: ChildProcess[] = [];

test.afterEach(() => {
  for (const l of listeners.splice(0)) l.kill('SIGKILL');
});

const bridge = (win: Page) => ({
  status: () => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status()),
});

const live = (s: StreamStatus) => s.live.state;

/** The stream's lines from Drashti's log (already without the key), to see why a wait failed. */
function streamLog(userData: string): string {
  if (!existsSync(join(userData, 'logs'))) return '(no log)';
  // Every file of the log, in the order written (log-lines.ts).
  return logLines(userData)
    .filter((l) => /stream|encoder|Program|[Rr]ecording/u.test(l))
    .slice(-60)
    .join('\n');
}

/** Wait for the stream to be in this state; on failure, show the stream's log. */
async function waitLive(
  win: Page,
  userData: string,
  state: StreamStatus['live']['state'],
  timeout = 45_000,
): Promise<void> {
  try {
    await expect.poll(async () => live(await bridge(win).status()), { timeout }).toBe(state);
  } catch (error) {
    console.log(`The stream did not reach ${state}. Its log:\n${streamLog(userData)}`);
    throw error;
  }
}

/** A recording's clusters, read back as a player would. */
function readRecording(file: string): {
  header: boolean;
  clusters: MkvCluster[];
  seconds: number[];
  bytes: number;
} {
  let header = false;
  const clusters: MkvCluster[] = [];
  const splitter = new MkvSplitter(
    () => {
      header = true;
    },
    (c) => clusters.push(c),
  );
  const bytes = readFileSync(file);
  splitter.push(bytes);
  const seconds = clusters.map((c) => (c.timestamp * splitter.timestampScaleNs) / 1e9);
  return { header, clusters, seconds, bytes: bytes.length };
}

test('go live to the stand-in for YouTube: H.264 and AAC, a keyframe every 2 s; then end', async () => {
  test.setTimeout(90_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-live-'));
  const got = join(dir, 'received.flv');
  listeners.push(rtmpListener(ffmpeg ?? '', port, got));
  const { app, userData } = await launchApp(FAKE);
  const win = await operatorPage(app);
  await win.setViewportSize({ width: 1280, height: 720 });
  await operatorReady(win);
  await setUp(app, win, port, dir);

  // Going live asks first; Cancel changes nothing.
  const panel = win.getByTestId('stream-panel');
  await panel.getByTestId('go-live').click();
  const confirm = win.getByTestId('go-live-confirm');
  await expect(confirm).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the go-live question');
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  expect(live(await bridge(win).status())).toBe('off');
  await panel.getByTestId('go-live').click();
  await confirm.getByRole('button', { name: 'Go live' }).click();

  await waitLive(win, userData, 'live', 30_000);
  await expect(win.getByTestId('on-air')).toHaveText('On air');
  // The window's own title says so too.
  const title = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().includes('index.html'))
        ?.getTitle(),
    );
  await expect.poll(title).toBe('Drashti — ON AIR');
  await expect(panel.getByTestId('stream-health')).toContainText('Good');
  await expect(panel.getByTestId('stream-bitrate')).not.toHaveText('—', { timeout: 10_000 });
  await expect(panel.getByText(/Encoder: /u)).toBeVisible();
  await expectNoSeriousA11yIssues(win, 'the Stream panel on air');
  await expectFits(panel, 'the Stream panel on air at 1280 x 720');
  await letTimePass(win, 7000, 'several keyframes’ worth of stream');

  await panel.getByTestId('end-stream').click();
  const end = win.getByTestId('end-confirm');
  await end.getByRole('button', { name: 'End the stream' }).click();
  await expect.poll(async () => live(await bridge(win).status())).toBe('off');
  await expect(win.getByTestId('on-air')).toHaveCount(0);
  await expect.poll(title).toBe('Drashti');
  await app.close();

  // What the stand-in received.
  await expect.poll(() => existsSync(got) && statSync(got).size > 0).toBe(true);
  const flv = readFlv(got);
  expect(flv.videoFrames).toBeGreaterThan(100);
  expect(flv.audioFrames).toBeGreaterThan(100);
  expect(flv.aacSampleRate).toBe(48_000);
  expect(flv.aacChannels).toBe(2);
  expect(flv.keyframeTimes.length).toBeGreaterThanOrEqual(3);
  const gaps = flv.keyframeTimes.slice(1).map((t, i) => t - (flv.keyframeTimes[i] ?? 0));
  for (const gap of gaps)
    expect(Math.abs(gap - 2000), `keyframes ${gaps.join(', ')} ms apart`).toBeLessThanOrEqual(100);
});

test('cut the connection mid-stream: it reconnects by itself, and the recording carries on unbroken', async () => {
  test.setTimeout(120_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-reconnect-'));
  const observedSince = Date.now();
  const observations: ({ receiver: 'first' | 'second'; atMs: number } & RtmpReceiverObservation)[] = [];
  const note = (receiver: 'first' | 'second') => (event: RtmpReceiverObservation) => {
    observations.push({ receiver, atMs: Date.now() - observedSince, ...event });
  };
  const first = rtmpListener(ffmpeg ?? '', port, join(dir, 'first.flv'), note('first'));
  listeners.push(first);
  const receivers = [first];
  const { app, userData } = await launchApp(FAKE);
  let activePage: Page | undefined;
  let closed = false;
  const attachReconnectFacts = async () => {
    const output = resolve(test.info().outputPath('reconnect-diagnostics'));
    const underResults = relative(resolve(process.cwd(), 'test-results'), output);
    if (!underResults || underResults.startsWith('..') || isAbsolute(underResults)) return;
    mkdirSync(output, { recursive: true });
    const status = activePage
      ? await bridge(activePage)
          .status()
          .catch(() => null)
      : null;
    const encoder = status?.encoder?.includes('VideoToolbox')
      ? 'videotoolbox'
      : status?.encoder?.includes('x264')
        ? 'x264'
        : status?.encoder?.includes('NVENC')
          ? 'nvenc'
          : status?.encoder?.includes('Quick Sync')
            ? 'qsv'
            : status?.encoder?.includes('AMD')
              ? 'amf'
              : status?.encoder
                ? 'other'
                : 'none';
    const telemetry = status
      ? {
          encoder,
          programOn: status.programOn,
          fps: status.live.fps,
          droppedFrames: status.live.droppedFrames,
          liveState: status.live.state,
          reconnects: status.live.reconnects,
          retryAt: status.live.retryAt,
          bitrateKbps: status.live.bitrateKbps,
          recordingState: status.recording.state,
          recordingBytes: status.recording.bytes,
        }
      : null;
    const preserveGenerated = (file: string, name: string): boolean => {
      try {
        copyFileSync(file, join(output, name));
        return true;
      } catch {
        return false;
      }
    };
    const received = ['first.flv', 'second.flv'].map((name, index) => {
      const file = join(dir, name);
      try {
        const bytes = statSync(file).size;
        const preserved = preserveGenerated(file, `receiver-${String(index + 1)}.flv`);
        return { receiver: index === 0 ? 'first' : 'second', exists: true, bytes, preserved };
      } catch {
        return { receiver: index === 0 ? 'first' : 'second', exists: false, bytes: null };
      }
    });
    const recordings = readdirSync(dir, { withFileTypes: true })
      .filter((file) => file.isFile() && file.name.endsWith('.mkv'))
      .map((file, index) => {
        try {
          const parsed = readRecording(join(dir, file.name));
          const preserved = preserveGenerated(join(dir, file.name), `recording-${String(index + 1)}.mkv`);
          const pictures = parsed.clusters.flatMap((cluster, at) =>
            cluster.startsPicture ? [parsed.seconds[at] ?? null] : [],
          );
          return {
            index,
            readable: true,
            preserved,
            bytes: parsed.bytes,
            header: parsed.header,
            clusters: parsed.clusters.length,
            keyframes: pictures.length,
            firstSeconds: parsed.seconds[0] ?? null,
            lastSeconds: parsed.seconds.at(-1) ?? null,
            keyframeSeconds: pictures,
          };
        } catch {
          return { index, readable: false };
        }
      });
    const facts = {
      atMs: Date.now() - observedSince,
      telemetry,
      receiverEvents: observations,
      receivers: receivers.map((child, index) => ({
        receiver: index === 0 ? 'first' : 'second',
        exitCode: child.exitCode,
        signal: child.signalCode,
        killed: child.killed,
      })),
      received,
      recordings,
      publicStatusDoesNotExposeEncodingBacklogOrRecordingRate: true,
    };
    await test.info().attach('reconnect-failure-facts', {
      body: JSON.stringify(facts, null, 2),
      contentType: 'application/json',
    });
  };
  try {
    const win = await operatorPage(app);
    activePage = win;
    await operatorReady(win);
    await setUp(app, win, port, dir);
    const started = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const rec = await d.stream.startRecording();
      const on = await d.stream.goLive({ confirmed: true });
      return [rec.ok, on.ok];
    });
    expect(started).toEqual([true, true]);
    await waitLive(win, userData, 'live', 30_000);
    await expect(win.getByTestId('rec')).toBeVisible();
    const recordingSince = Date.now();
    await letTimePass(win, 3000, 'the stream and the recording run a few seconds');

    // The far end goes away, as when the internet drops.
    first.kill('SIGKILL');
    await waitLive(win, userData, 'reconnecting', 30_000);
    await expect(win.getByTestId('stream-live-message')).toContainText('Trying again');
    await expect(win.getByTestId('on-air')).toContainText('reconnecting');
    // Recording goes on meanwhile.
    expect((await bridge(win).status()).recording.state).toBe('recording');
    await letTimePass(win, 2000, 'the recording goes on while the stream tries again');

    // It comes back: Drashti connects again by itself.
    const second = rtmpListener(ffmpeg ?? '', port, join(dir, 'second.flv'), note('second'));
    receivers.push(second);
    listeners.push(second);
    await waitLive(win, userData, 'live', 45_000);
    const after = await bridge(win).status();
    expect(after.live.reconnects).toBeGreaterThanOrEqual(1);
    await letTimePass(win, 3000, 'the stream and the recording run on once it is back');
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      await d.stream.end({ confirmed: true });
      await d.stream.stopRecording();
    });
    const recordedFor = (Date.now() - recordingSince) / 1000;
    await expect.poll(async () => (await bridge(win).status()).recording.state).toBe('off');
    await app.close();
    closed = true;

    // One recording, from start to end, with no gap where the connection dropped.
    const files = readdirSync(dir).filter((f) => f.endsWith('.mkv'));
    expect(files).toHaveLength(1);
    const { header, clusters, seconds: times } = readRecording(join(dir, files[0] ?? ''));
    expect(header).toBe(true);
    expect(clusters[0]?.startsPicture).toBe(true);
    // Clusters are up to a keyframe apart (2 s): a dropped connection would leave a longer gap.
    const longestGap = Math.max(...times.slice(1).map((t, i) => t - (times[i] ?? 0)));
    expect(longestGap).toBeLessThan(2.5);
    expect(times.at(-1) ?? 0).toBeGreaterThan(recordedFor - 3);
    expect(existsSync(join(dir, 'second.flv'))).toBe(true);
  } catch (error) {
    try {
      await attachReconnectFacts();
    } catch {
      // Preserve the original failure even if its strictly filtered diagnostics cannot be collected.
    }
    throw error;
  } finally {
    if (!closed) await app.close().catch(() => undefined);
  }
});

test('after a run, the made-up key is nowhere: not in the logs, diagnostics, database, backups or the windows', async () => {
  test.setTimeout(120_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-key-'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'received.flv')));
  const { app, userData } = await launchApp(FAKE);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUp(app, win, port, dir);
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.goLive({ confirmed: true });
  });
  await waitLive(win, userData, 'live', 30_000);
  // A connection dropped and made again puts the address (with the key) through FFmpeg's messages.
  listeners.splice(0).forEach((l) => l.kill('SIGKILL'));
  await waitLive(win, userData, 'reconnecting', 30_000);
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'again.flv')));
  await waitLive(win, userData, 'live', 45_000);

  // The windows: the operator's page, its storage, every answer it gets about the stream, and the stream's page.
  const program = await streamPage(app);
  const seen = await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    return [
      document.documentElement.outerHTML,
      JSON.stringify(Object.entries(localStorage)),
      JSON.stringify(await d.stream.status()),
      JSON.stringify(await d.stream.profiles()),
    ].join('\n');
  });
  expect(seen).not.toContain(TEST_KEY);
  expect(await program.evaluate(() => document.documentElement.outerHTML)).not.toContain(TEST_KEY);
  await win.getByTestId('open-stream-settings').click();
  await expect(win.getByTestId('stream-key-saved')).toBeVisible();
  expect(await win.evaluate(() => document.documentElement.outerHTML)).not.toContain(TEST_KEY);
  await win.getByRole('button', { name: 'Close stream settings' }).click();

  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.end({ confirmed: true });
  });
  await expect.poll(async () => live(await bridge(win).status())).toBe('off');

  // Diagnostics and a backup.
  const desktop = mkdtempSync(join(tmpdir(), 'drashti-key-desktop-'));
  const backups = mkdtempSync(join(tmpdir(), 'drashti-key-backups-'));
  await app.evaluate(
    ({ app: electronApp, dialog }, { desk, into }) => {
      electronApp.setPath('desktop', desk);
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: true });
    },
    { desk: desktop, into: backups },
  );
  await chooseMenuItem(app, 'save-diagnostics');
  await expect(win.getByRole('alert').filter({ hasText: 'Diagnostics saved on the Desktop' })).toBeVisible();
  await chooseMenuItem(app, 'backup-library');
  await expect(win.getByRole('alert').filter({ hasText: 'Library backed up to' })).toBeVisible();
  await app.close();

  // Every file Drashti wrote: its data folder (library, logs, settings), the diagnostics and the backup
  // (the search shared with the network's secrets, Session 31: tests/e2e/access/secrets.ts).
  const all = filesUnder(userData, desktop, backups);
  expect(all.some((f) => f.endsWith('.log'))).toBe(true);
  expect(all.some((f) => f.endsWith('drashti.sqlite'))).toBe(true);
  const keyFile = all.find((f) => f.endsWith('stream-keys.json'));
  expect(keyFile).toBeDefined();
  expect(findSecrets(all, [{ label: 'the stream key', value: TEST_KEY }])).toEqual([]);
  // The library's database holds no key column, and the backup never takes the key file.
  expect(filesUnder(backups).some((f) => f.endsWith('stream-keys.json'))).toBe(false);
});

test('without the system’s secure storage, no key is kept, and the settings say why', async () => {
  const { app, userData } = await launchApp({ ...FAKE, DRASHTI_TEST_NO_SAFE_STORAGE: '1' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await win.getByTestId('open-stream').click();
  await win.getByTestId('open-stream-settings').click();
  await expect(win.getByTestId('stream-key-unavailable')).toContainText('plain text');
  await expect(win.getByTestId('stream-key-input')).toHaveCount(0);
  // What the stream needs of the internet, a sentence of its own (Session 55: it began in lower case).
  await expect(win.getByTestId('stream-upload-needed')).toHaveText(
    /^Needs an upload of about \d+ Mbps \(compare it with a speed test on this computer\)\.$/u,
  );
  const tried = await win.evaluate(async (key) => {
    const d = (globalThis as PageGlobals).drashti;
    const { activeId } = await d.stream.profiles();
    const kept = await d.stream.setKey(activeId ?? '', key);
    const live = await d.stream.goLive({ confirmed: true });
    return { kept: kept.ok ? 'kept' : kept.message, live: live.ok ? 'live' : live.message };
  }, TEST_KEY);
  expect(tried.kept).toContain('plain text');
  expect(tried.live).toContain('plain text');
  expect(existsSync(join(userData, 'stream-keys.json'))).toBe(false);
  await expectNoSeriousA11yIssues(win, 'the stream settings without secure storage');
  await app.close();
});

test('Simple Mode can change recordings while on air and keeps live stream controls locked', async () => {
  test.setTimeout(90_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-simple-stream-'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'received.flv')));
  const { app, userData } = await launchApp(FAKE);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUp(app, win, port, dir);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.stream.startRecording();
    await d.stream.goLive({ confirmed: true });
  });
  await waitLive(win, userData, 'live', 30_000);
  await win.getByRole('button', { name: 'Close stream' }).click();
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('simple'));
  await expect(win.getByTestId('simple-mode')).toBeVisible();
  await expect(win.getByTestId('on-air')).toBeVisible();
  await expect(win.getByTestId('rec')).toBeVisible();
  const answers = await win.evaluate(async (key) => {
    const s = (globalThis as PageGlobals).drashti.stream;
    const { profiles, activeId } = await s.profiles();
    const p = profiles.find((x) => x.id === activeId);
    const input = p
      ? {
          name: p.name,
          url: p.url,
          preset: p.preset,
          camera: p.camera,
          sound: p.sound,
          soundDelayMs: 0,
          mixOwnSound: false,
        }
      : null;
    const all = await Promise.all([
      s.end({ confirmed: true }),
      s.goLive({ confirmed: true }),
      s.setLayout('slides'),
      s.saveProfile(activeId, input ?? ({} as never)),
      s.saveProfile(null, input ?? ({} as never)),
      s.removeProfile(activeId ?? ''),
      s.useProfile(activeId ?? ''),
      s.setKey(activeId ?? '', key),
      s.removeKey(activeId ?? ''),
    ]);
    return all.map((r) => (r.ok ? 'done' : r.message));
  }, TEST_KEY);
  for (const a of answers) expect(a).toBe(SIMPLE_MODE_REFUSAL);
  // Still on air and recording: nothing changed.
  const after = await bridge(win).status();
  expect([after.live.state, after.recording.state, after.layout]).toEqual(['live', 'recording', 'camera']);
  await expectNoSeriousA11yIssues(win, 'Simple Mode on air and recording');
  await win.getByRole('button', { name: 'Stop video recording' }).click();
  await expect.poll(async () => (await bridge(win).status()).recording.state).toBe('off');
  await win.getByRole('button', { name: 'Record', exact: true }).click();
  await win.getByRole('menuitem', { name: 'Record sound', exact: true }).click();
  await expect
    .poll(async () => (await bridge(win).status()).recording)
    .toMatchObject({
      kind: 'sound',
      state: 'recording',
    });
  await expect(win.getByTestId('on-air')).toBeVisible();
  await win.getByRole('button', { name: 'Stop sound recording' }).click();
  await expect.poll(async () => (await bridge(win).status()).recording.state).toBe('off');
  await win.getByRole('button', { name: 'Record', exact: true }).click();
  await win.getByRole('menuitem', { name: 'Record video', exact: true }).click();
  await expect
    .poll(async () => (await bridge(win).status()).recording)
    .toMatchObject({
      kind: 'video',
      state: 'recording',
    });
  await expect(win.getByTestId('on-air')).toBeVisible();
  await win.evaluate(() => (globalThis as PageGlobals).drashti.app.setMode('pro'));
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.stream.end({ confirmed: true });
    await d.stream.stopRecording();
  });
  await app.close();
});

test('a port lost on its way to the stream’s page is given again, so the stream still goes live', async () => {
  test.setTimeout(90_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-lost-port-'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'lost.flv')));
  const { app, userData } = await launchApp(FAKE);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUp(app, win, port, dir);
  // The first port for the encoder never reaches the page (as if it arrived before the page listened).
  await app.evaluate(({ webContents }) => {
    const any = webContents.getAllWebContents()[0];
    if (!any) throw new Error('no web contents');
    const proto = Object.getPrototypeOf(any) as {
      postMessage: (this: unknown, channel: string, message: unknown, transfer?: unknown[]) => void;
    };
    const real = proto.postMessage;
    let dropped = false;
    proto.postMessage = function (this: unknown, channel: string, message: unknown, transfer?: unknown[]) {
      if (
        !dropped &&
        channel === 'stream:port' &&
        (message as { role?: string } | null)?.role === 'encoder'
      ) {
        dropped = true;
        return;
      }
      real.call(this, channel, message, transfer);
    };
  });
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.goLive({ confirmed: true });
  });
  await waitLive(win, userData, 'live', 45_000);
  expect(streamLog(userData)).toContain('no picture from its page for 5 s: connecting it again');
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.end({ confirmed: true });
  });
  await app.close();
});

test('on air, and on air again, with the preview watched and a picture standing still (no camera)', async () => {
  test.setTimeout(150_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-still-'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'still.flv')));
  const { app, userData } = await launchApp(FAKE);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUp(app, win, port, dir, false);
  // The preview is watched, so the stream page's capture is already going. With no camera, nothing on
  // the Program moves, and a capture gives a frame only when the picture changes (Session 18: on CI's
  // Mac a still picture over the camera kept the stream "starting" after the pause between sabhas).
  const page = await streamPage(app);
  // Its show drawn first: fonts in and its warm-up over (stream-warm.spec.ts reads the same). Until its show is on
  // screen the page gives an encoder none of its frames (Session 58, h-black2), and a warm-up is unseen, so its black
  // stands still too: on GitHub's Mac (reh1 mac-R11, 0db3c5ec4a) the stream's page still warmed up 3.6 s after it
  // opened when this went live, and Main's picture watch, given nothing for 5 s, connected it again (sc-warm-2).
  await expect(page.getByTestId('program-root')).toHaveAttribute('data-fonts', 'ready', { timeout: 60_000 });
  const frames = () => page.evaluate(() => Number(document.body.dataset['frames'] ?? '0'));
  await expect.poll(frames, { timeout: 20_000 }).toBeGreaterThan(0);
  // The picture stands still: the capture gives no new frame for 2.5 s (once it has settled: a capture
  // that starts may give a second frame as the page finishes drawing).
  const standsStill = () =>
    expect
      .poll(
        async () => {
          const before = await frames();
          await letTimePass(win, 2500, 'the stream’s frames are counted again a moment later');
          return (await frames()) === before;
        },
        { message: 'the capture gives no new frame: the picture stands still', timeout: 30_000 },
      )
      .toBe(true);
  const goLive = () =>
    win.evaluate(async () => {
      await (globalThis as PageGlobals).drashti.stream.goLive({ confirmed: true });
    });
  await standsStill();
  await goLive();
  await waitLive(win, userData, 'live', 30_000);
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.end({ confirmed: true });
  });
  await waitLive(win, userData, 'off');
  // The stand-in for YouTube takes one stream: a new one listens for the next.
  listeners.splice(0).forEach((l) => l.kill('SIGKILL'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'still-again.flv')));
  // On air again: the picture still stands still, and the stream has it at once.
  await standsStill();
  await goLive();
  await waitLive(win, userData, 'live', 30_000);
  expect(streamLog(userData)).not.toContain('no picture from its page');
  expect(streamLog(userData)).toContain('the newest frame goes at once');
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.end({ confirmed: true });
  });
  await app.close();
});

test('a slow search for the encoder is not taken for no picture: on air from the page’s first frame, its port given once', async () => {
  // Alpha.14's gate on CI's Mac (3 Nov 2026): the worker took 15 s to choose its encoder (VideoToolbox's test encode
  // hung until its 15 s limit, then x264), and those 15 s were counted as no picture from the stream's page, although
  // the page had sent its first frame at once. Here the search takes 8 s, more than the 5 s the picture is given.
  test.setTimeout(120_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-slow-search-'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'slow-search.flv')));
  const { app, userData } = await launchApp({ ...FAKE, DRASHTI_TEST_ENCODER_SEARCH_MS: '8000' });
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUp(app, win, port, dir, false);
  // The stream's page's warm-up over first, untimed (O42, FINAL's Mac, 17 Dec): its page gives the encoder no frame
  // until its show is on screen (capture.ts), and on a slow computer a warm-up still going 5 s after the search ended
  // was taken for no picture too. What this test measures is the search alone.
  const program = await streamPage(app);
  await expect(program.getByTestId('program-root')).toHaveAttribute(
    'data-warm-up',
    /^(done|not-needed|skipped)$/u,
    {
      timeout: 60_000,
    },
  );
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.goLive({ confirmed: true });
  });
  await waitLive(win, userData, 'live', 45_000);
  expect(streamLog(userData)).not.toContain('no picture from its page');
  expect(streamLog(userData).match(/The stream's page was given the encoder/gu)).toHaveLength(1);
  await win.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.end({ confirmed: true });
  });
  await app.close();
});

test('a quit on purpose while on air and recording: the next start is off air, not recording, and says nothing stopped', async () => {
  // Session 23: the library closed before the stream service saved that the stream had ended, so the
  // save threw, stream-state.json kept "live", and a start within 5 minutes went live again by itself.
  test.setTimeout(150_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-quit-stream-'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'before.flv')));
  const { app, userData } = await launchApp(FAKE);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUp(app, win, port, dir);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.stream.startRecording();
    await d.stream.goLive({ confirmed: true });
  });
  await waitLive(win, userData, 'live', 30_000);
  const stateFile = join(userData, 'stream-state.json');
  const saved = () =>
    existsSync(stateFile)
      ? (JSON.parse(readFileSync(stateFile, 'utf8')) as { live: boolean; recording: boolean })
      : null;
  await expect.poll(saved).toMatchObject({ live: true, recording: true });
  await app.close();
  expect(saved()).toMatchObject({ live: false, recording: false });
  const log = () => logText(userData);
  expect(log()).not.toContain('Uncaught exception');

  // Started again at once: nothing goes on air or records by itself, and nothing says it stopped.
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'after.flv')));
  const again = await relaunchApp(userData, FAKE);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  // The stream resumes (when it does) as the operator window finishes loading: give it time to.
  await holdStill(
    async () => (await bridge(win2).status()).live.state === 'off',
    5000,
    'after a quit on purpose, the stream does not go live again by itself',
  );
  const after = await bridge(win2).status();
  expect(after.recording.state).toBe('off');
  expect(after.resume).toBeNull();
  await expect(win2.getByRole('alert').filter({ hasText: 'stopped unexpectedly' })).toHaveCount(0);
  expect(log()).not.toContain('starts again by itself');
  expect(readdirSync(dir).filter((f) => f.endsWith('.mkv'))).toHaveLength(1);
  await again.app.close();
  expect(log()).not.toContain('Uncaught exception');
});

test('after a crash on air: back on air by itself within 5 minutes, in a new recording file; later, only offered', async () => {
  test.setTimeout(150_000);
  const port = await freePort();
  const dir = mkdtempSync(join(tmpdir(), 'drashti-crash-stream-'));
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'before.flv')));
  const { app, userData } = await launchApp(FAKE);
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUp(app, win, port, dir);
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.stream.startRecording();
    await d.stream.goLive({ confirmed: true });
  });
  await waitLive(win, userData, 'live', 30_000);
  await letTimePass(win, 3000, 'the recording has a few seconds in it before the crash');
  // On Windows, safeStorage's own key lives in Chromium's Local State file, written a few seconds after
  // it is made: a crash before that leaves the stream key unreadable (a real crash that soon after
  // saving a key would too; the operator is then asked to paste it again).
  if (process.platform === 'win32')
    await expect
      .poll(
        () =>
          existsSync(join(userData, 'Local State')) &&
          readFileSync(join(userData, 'Local State'), 'utf8').includes('encrypted_key'),
        {
          timeout: 60_000,
        },
      )
      .toBe(true);
  await killApp(app);

  // Started again soon after: on air and recording again by itself, and says so.
  listeners.push(rtmpListener(ffmpeg ?? '', port, join(dir, 'after.flv')));
  const again = await relaunchApp(userData, FAKE);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  await waitLive(win2, userData, 'live', 45_000);
  await expect(win2.getByRole('alert').filter({ hasText: 'went live again by itself' })).toBeVisible({
    timeout: 20_000,
  });
  expect((await bridge(win2).status()).recording.state).toBe('recording');
  await letTimePass(win2, 3000, 'the new recording has a few seconds in it');
  await win2.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    await d.stream.end({ confirmed: true });
    await d.stream.stopRecording();
  });
  await expect.poll(async () => (await bridge(win2).status()).recording.state).toBe('off');
  // Two recordings: the one cut short by the crash still reads from the start (it plays), and a new one.
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.mkv'))
    .sort();
  if (files.length !== 2)
    console.log(`Recordings: ${files.join(', ')}. The stream's log:\n${streamLog(userData)}`);
  expect(files).toHaveLength(2);
  for (const f of files) {
    const { header, clusters, seconds } = readRecording(join(dir, f));
    expect(header, f).toBe(true);
    expect(clusters[0]?.startsPicture, f).toBe(true);
    expect(seconds.at(-1) ?? 0, f).toBeGreaterThan(2);
  }

  // Stopped again, and started 6 minutes later: only offered.
  await win2.evaluate(async () => {
    await (globalThis as PageGlobals).drashti.stream.goLive({ confirmed: true });
  });
  await expect.poll(async () => live(await bridge(win2).status()), { timeout: 30_000 }).not.toBe('off');
  await killApp(again.app);
  const stateFile = join(userData, 'stream-state.json');
  const state = JSON.parse(readFileSync(stateFile, 'utf8')) as { at: number };
  writeFileSync(stateFile, JSON.stringify({ ...state, at: Date.now() - 6 * 60 * 1000 }));
  const later = await relaunchApp(userData, FAKE);
  const win3 = await operatorPage(later.app);
  await operatorReady(win3);
  await expect(win3.getByRole('alert').filter({ hasText: 'more than 5 minutes ago' })).toBeVisible({
    timeout: 20_000,
  });
  const offered = await bridge(win3).status();
  expect(offered.live.state).toBe('off');
  expect(offered.resume).toMatchObject({ live: true, profileName: 'Local test' });
  await win3.getByTestId('open-stream').click();
  await expect(win3.getByRole('button', { name: 'Go live again' })).toBeVisible();
  await later.app.close();
});
