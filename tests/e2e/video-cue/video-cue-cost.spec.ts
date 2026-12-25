import { beginCueDiagnostics, retainCueDiagnostics } from '../helpers/shows/video-cue-diagnostics';
import { expect, test } from '@playwright/test';
import type { Page, Worker as BrowserWorker } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import { letTimePass, windowShowing, type PageGlobals } from '../helpers/helpers';
import { pEvidencePrint, pEvidenceWanted, pHostLine } from '../helpers/p-evidence';
import { dispatch, snapshot } from '../helpers/seeing/time-bar-helpers';
import {
  COST_BANDS,
  COST_SWEEPS,
  cueFacts,
  cueReady,
  recordEngineCrossfades,
  setupVideoCue,
  snapshotWithFades,
  type EngineFadeSeen,
} from '../helpers/shows/video-cue-helpers';
import {
  heardFades,
  readSweeps,
  type FadeInput,
  type FadeSound,
} from '../buttons-and-movement/sweep-position';
import {
  ENCODER_STALL_SAID_WITHIN_MS,
  encoderStalls,
  stallInFade,
  stallWords,
  type EncoderStall,
} from './encoder-stalls';
import { logLines } from '../helpers/log-lines';
import { freePort, readFlv, rtmpListener, setUpStream, testFfmpeg } from '../helpers/shows/stream-helpers';
import {
  type PlaybackClock,
  playbackBounds,
  playbackOffset,
  playbackPosition,
} from '../../../src/shared/video-and-sound/media';
import type { VideoCrossfade } from '../../../src/shared/video-and-sound/video-cue';
import { watchPictureJumps, type PictureJump } from '../../../src/main/testing/pictures/picture-jumps';
import { finishFadeObservation } from '../../../src/main/testing/pictures/fade-observation';
import {
  installPictureSeekProbe,
  type PictureSeekProbe,
} from '../../../src/main/testing/pictures/picture-seek-probe';

/** Where one stream sound played (its element on the stream's sound page), every 50 ms. */
interface SoundStep {
  t: number;
  key: string;
  at: number;
  rate: number;
  duration: number;
  /** Jumping: silent until it lands. */
  seeking: boolean;
  /** Aimed this far ahead and heard as late (ms; QA23-FADE-4: a crossfade's incoming sound's lead), 0 for none. */
  lead: number;
}

/** How long into a fade its sounds have to be back in step (QA22-FADE-1), and how close then (ms). */
const FADE_CLOSED_AFTER_MS = 1500;
const FADE_CLOSED_WITHIN_MS = 50;
/** The most a stream sound may be off its clock at any moment of a fade (the owner: "up to ~0.1 s"). */
const FADE_MOST_OFF_MS = 100;
/**
 * How long the outgoing sound plays in step on its clock before Next (ms): its settled seconds, which anchor the
 * recording's clock (QA23-FADE-9, sweep-position's heardFades) from this long before Next.
 */
const OUTGOING_STEADY_MS = 1000;
/** The mark LIVE sets in round 0's media trace as it asks Next: the decode check counts from it. */
const S5_NEXT_MARK = 's5-next';
/**
 * The stream page drawing as it does with nothing extra on the computer, read over a second: its plain rounds on CI's
 * Windows drew 70-71 frames in 2.3 s (30 a second, the stream's rate), its gaps 33 ms. Waited for after round 0's media
 * trace is written (STREAM_RECOVERY_LIMIT_MS at most), before the next round's cut.
 */
const STREAM_DRAWS_AGAIN = { ms: 1000, frames: 24, longestMs: 100 };
const STREAM_RECOVERY_LIMIT_MS = 30_000;

/**
 * QA22-FADE-1 (the owner: "Correct by speed"): each of a fade's two stream sounds, how far it was from its own clock
 * at each step from the moment the crossfade was asked until the fade's end (ms; + ahead, - behind).
 */
/**
 * P_EVIDENCE_V1 (P1): one sound's offsets through a fade as values: how many, the largest |ms| and when (ms into the
 * fade), how many over FADE_MOST_OFF_MS, and how many over FADE_CLOSED_WITHIN_MS from FADE_CLOSED_AFTER_MS on.
 */
function offsetFacts(role: string, list: readonly { t: number; ms: number }[]): Record<string, unknown> {
  const worst = list.reduce<{ t: number; ms: number } | null>(
    (most, r) => (most === null || Math.abs(r.ms) > Math.abs(most.ms) ? r : most),
    null,
  );
  return {
    role,
    n: list.length,
    most: worst ? Math.round(worst.ms) : null,
    at: worst ? Math.round(worst.t) : null,
    over: list.filter((r) => Math.abs(r.ms) > FADE_MOST_OFF_MS).length,
    late: list.filter((r) => r.t >= FADE_CLOSED_AFTER_MS && Math.abs(r.ms) > FADE_CLOSED_WITHIN_MS).length,
  };
}

function fadeOffsets(
  steps: SoundStep[],
  askedAt: number,
  fade: VideoCrossfade,
  to: PlaybackClock & { mediaId: string },
): { role: 'out' | 'in'; key: string; offsets: { t: number; ms: number; rate: number }[] }[] {
  const end = fade.at + fade.durationMs;
  const sounds = [
    { role: 'out' as const, clock: fade.from, mediaId: fade.from.mediaId },
    { role: 'in' as const, clock: to, mediaId: to.mediaId },
  ];
  return sounds.map(({ role, clock, mediaId }) => {
    const key = `background:${mediaId}@${String(clock.startedAt)}`;
    const timing: PlaybackClock = {
      startedAt: clock.startedAt,
      loop: clock.loop,
      clip: clock.clip,
      seek: clock.seek,
    };
    const offsets = steps
      .filter(
        (s) => s.key === key && s.t >= askedAt && s.t < end && Number.isFinite(s.duration) && s.duration > 0,
      )
      .map((s) => {
        const { start, end: last } = playbackBounds(timing.clip, s.duration);
        const expected = playbackPosition(timing, s.duration, s.t);
        // What the mix hears (QA23-FADE-4): its player's position less its lead; before the fade's moment the lead's
        // delay still carries the silence before its start, so it is not yet behind.
        const heard = s.at - s.lead / 1000;
        const at = s.lead > 0 && s.t < fade.at && heard < expected ? expected : heard;
        return {
          t: s.t - fade.at,
          ms: Math.round(playbackOffset(at, expected, last - start, timing.loop) * 1000),
          rate: s.rate,
        };
      });
    return { role, key, offsets };
  });
}

/**
 * The page sampler's median offset for one sound between two engine moments (ms), as fadeOffsets reads it, or null
 * when it read none there: the outgoing sound's settled seconds, which anchor the recording's clock (QA23-FADE-9).
 */
function sampledMedian(
  steps: SoundStep[],
  key: string,
  clock: PlaybackClock,
  from: number,
  to: number,
): number | null {
  const offsets = steps
    .filter((s) => s.key === key && s.t >= from && s.t <= to && Number.isFinite(s.duration) && s.duration > 0)
    .map((s) => {
      const { start, end } = playbackBounds(clock.clip, s.duration);
      return playbackOffset(
        s.at - s.lead / 1000,
        playbackPosition(clock, s.duration, s.t),
        end - start,
        clock.loop,
      );
    })
    .sort((a, b) => a - b);
  const middle = offsets[Math.floor(offsets.length / 2)];
  return middle === undefined ? null : middle * 1000;
}

/**
 * Diagnostics only (a22-cue): each renderer's scheduling class now (Windows: its priority class; macOS: ps's
 * priority and nice), to see whether the stream's hidden sound page runs at a lower class than its picture page.
 */
function schedulingClasses(processes: { role: string; pid?: number }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const { role, pid } of processes) {
    if (!pid) continue;
    const r =
      process.platform === 'win32'
        ? spawnSync(
            `${process.env['SystemRoot'] ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`,
            ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${String(pid)}).PriorityClass`],
            { encoding: 'utf8' },
          )
        : spawnSync('ps', ['-o', 'pri=,nice=', '-p', String(pid)], { encoding: 'utf8' });
    out[role] = r.stdout.trim();
  }
  return out;
}

function powershell(command: string): string {
  const env = { ...process.env };
  delete env['PSModulePath'];
  const exe = `${process.env['SystemRoot'] ?? 'C:\\Windows'}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
  const result = spawnSync(exe, ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    env,
  });
  if (result.status !== 0) throw new Error('The two-core processor-affinity check failed');
  return result.stdout.trim();
}

async function frames(page: Page, ms: number) {
  const measured = await page.evaluate(async (ms) => {
    let before = performance.now();
    const until = before + ms;
    const gaps: number[] = [];
    const decoders = new Map<
      HTMLVideoElement,
      { start: number; droppedStart: number; total: number; dropped: number }
    >();
    const observe = (initial: boolean) => {
      (globalThis as { s5Diagnostics?: { sample: () => void } }).s5Diagnostics?.sample();
      for (const video of document.querySelectorAll<HTMLVideoElement>('video[data-media-id]')) {
        const q = video.getVideoPlaybackQuality();
        let seen = decoders.get(video);
        if (!seen) {
          seen = {
            start: initial ? q.totalVideoFrames : 0,
            droppedStart: initial ? q.droppedVideoFrames : 0,
            total: 0,
            dropped: 0,
          };
          decoders.set(video, seen);
        }
        // Keep the maximum if an outgoing element's cleanup resets its decoder counters.
        seen.total = Math.max(seen.total, q.totalVideoFrames);
        seen.dropped = Math.max(seen.dropped, q.droppedVideoFrames);
      }
    };
    observe(true);
    await new Promise<void>((resolve) => {
      const frame = (now: number) => {
        gaps.push(now - before);
        before = now;
        observe(false);
        if (now >= until) resolve();
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    return {
      gaps,
      decodedVideoFrames: [...decoders.values()].reduce((n, d) => n + Math.max(0, d.total - d.start), 0),
      droppedVideoFrames: [...decoders.values()].reduce(
        (n, d) => n + Math.max(0, d.dropped - d.droppedStart),
        0,
      ),
    };
  }, ms);
  const sorted = [...measured.gaps].sort((a, b) => a - b);
  return {
    frames: measured.gaps.length,
    p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
    longest: sorted.at(-1) ?? 0,
    over50: measured.gaps.filter((x) => x > 50).length,
    decodedVideoFrames: measured.decodedVideoFrames,
    droppedVideoFrames: measured.droppedVideoFrames,
  };
}

/** Read only generated PCM, after the stream has stopped. */
function toneAmplitudes(pcm: Buffer): { a: number; b: number }[] {
  const rate = 48_000,
    size = 4800;
  const amplitudes: { a: number; b: number }[] = [];
  const amplitude = (offset: number, hz: number) => {
    const coefficient = 2 * Math.cos((2 * Math.PI * hz) / rate);
    let one = 0,
      two = 0;
    for (let i = 0; i < size; i++) {
      const next = pcm.readFloatLE((offset + i) * 4) + coefficient * one - two;
      two = one;
      one = next;
    }
    return (2 * Math.sqrt(Math.max(0, one * one + two * two - coefficient * one * two))) / size;
  };
  for (let offset = 0; offset + size <= pcm.length / 4; offset += size)
    amplitudes.push({ a: amplitude(offset, 440), b: amplitude(offset, 880) });
  return amplitudes;
}

/**
 * P_EVIDENCE_V1 (P1): the S5 case's own scenario log, held here so the hook below can print it even when the case runs
 * out of its 180 s (its Windows attempts of 3.0-3.2 min in full native #1 printed nothing). Null outside that case.
 */
let p1Progress: {
  started: number;
  streamAt: number | null;
  actions: { at: number; round: number; mode: string; action: string }[];
} | null = null;

// After each attempt, a timed-out one too: where the S5 case's time went, as values. Prints nothing for another test.
test.afterEach(() => {
  const progress = p1Progress;
  p1Progress = null;
  if (!progress || !pEvidenceWanted()) return;
  const code = (action: string) =>
    ({
      'reset to red': 'r',
      'outgoing settled': 's',
      'outgoing not settled': 'n',
      Go: 'g',
      crossfade: 'x',
      overtaken: 'o',
      'stream drawing again after the trace': 'd',
    })[action] ?? (action.startsWith('whole') ? 'w' : '?');
  pEvidencePrint('P1', {
    kind: 'progress',
    status: test.info().status ?? null,
    elapsedMs: Date.now() - progress.started,
    setupMs: progress.streamAt === null ? null : progress.streamAt - progress.started,
    steps: progress.actions
      .slice(-60)
      .map((a) => [a.round, a.mode.slice(0, 2), code(a.action), a.at - progress.started]),
  });
});

test('S5 drawing and sound cost: actual 1080p cues and two-decoder crossfades while a loopback stream encodes, three rotating rounds', async () => {
  const info = test.info();
  // 180 s, plus room for a round done again after its playlist's own crossfade went first (S5_OVERTAKEN), and (alpha.28,
  // a-s5cue) 7 s after each fade for the Stall watch's word and room for a round done again after an encoder stall.
  test.setTimeout(300_000);
  pHostLine('P1'); // P_EVIDENCE_V1 host line (p-evidence.ts): the runner as this test starts.
  const p1Started = Date.now();
  p1Progress = { started: p1Started, streamAt: null, actions: [] };
  let previousAffinity: string | null = null;
  const ffmpeg = testFfmpeg();
  if (!ffmpeg) throw new Error('The bundled encoder is required for S5 measuring');
  let running: Awaited<ReturnType<typeof setupVideoCue>> | null = null;
  // Diagnostics only (a22-cue): the stream's sound page's record is kept too (its own sounds through each fade).
  let soundRecord: Page | null = null;
  let receiver: ReturnType<typeof rtmpListener> | null = null;
  let tracing = false;
  let captureWorker: BrowserWorker | null = null;
  const retainCapture = async () => {
    const worker = captureWorker;
    captureWorker = null;
    if (!worker) return;
    const samples = await worker
      .evaluate(() => {
        const g = globalThis as { s5CaptureProbe?: { stop: () => unknown } };
        return g.s5CaptureProbe?.stop();
      })
      .catch(() => null);
    await info.attach('s5-capture-queue.json', {
      body: Buffer.from(JSON.stringify(samples)),
      contentType: 'application/json',
    });
  };
  let tracePath: string | null = null;
  try {
    if (process.platform === 'win32') {
      previousAffinity = powershell(
        `$p=Get-Process -Id ${String(process.pid)}; $old=$p.ProcessorAffinity.ToInt64(); $p.ProcessorAffinity=3; $old`,
      );
      expect(previousAffinity).toMatch(/^\d+$/);
    }
    // With each video's position sweep (QA23-FADE-9): where each sound was heard is read back from the recording.
    const setup = await setupVideoCue(true, true);
    running = setup;
    const { app, win, hall, stream, audio, ids, dir } = setup;
    // A30-UNMEASURED-LOUDNESS (alpha.30, the lead): both videos' loudness measured before the first Go, so neither's
    // level steps to its even gain mid-play (on the real Mac the S5 tone played at 0.865 for 100 ms, then 0.24). Its
    // bounds are unchanged; the step itself is audio/even-loudness-landing.test.ts's.
    for (const [n, id] of ids.entries())
      await expect
        .poll(
          () =>
            win.evaluate(
              async (m) => (await (globalThis as PageGlobals).drashti.sound.file(m))?.measured,
              id,
            ),
          { timeout: 30_000, message: `video ${String(n)}'s loudness measured` },
        )
        .toBe(true);
    const streamSound = await windowShowing(
      app,
      (p) => p.url().includes('stream-sound.html'),
      'stream sound',
    );
    tracePath = join(dir, 's5-drawing-trace.json');
    const mainPid = await app.evaluate(() => process.pid);
    if (process.platform === 'win32')
      expect(powershell(`(Get-Process -Id ${String(mainPid)}).ProcessorAffinity.ToInt64()`)).toBe('3');
    const features = await app.evaluate(({ app }) => app.getGPUFeatureStatus());
    // The runner (lead 2, QA23-FADE-9): CI's Windows VMs differ enough between runs (the hall's frame gaps p95 31 ms on
    // one, 94 on another) that runs are compared only beside the processor, its count and the drawing they had.
    const runner = {
      processor: cpus()[0]?.model.trim() ?? 'unknown',
      logicalProcessors: cpus().length,
      gpu: features.gpu_compositing === 'enabled' ? 'hardware' : 'software',
    };
    /** The runner, beside each strict check's message (lead 2, QA23-FADE-9: runs compared fairly). */
    const note = ` [runner: ${runner.processor}, ${String(runner.logicalProcessors)} logical processors (the app held to 2), ${runner.gpu} drawing]`;
    console.log('S5_RUNNER ' + JSON.stringify(runner));
    info.annotations.push({ type: 'runner', description: note.trim() });
    expect(features.gpu_compositing).not.toBe('enabled');
    expect(features.video_decode).not.toBe('enabled');
    const port = await freePort(),
      received = join(dir, 'received.flv');
    receiver = rtmpListener(ffmpeg, port, received);
    const closed = new Promise<void>((resolve) => receiver?.once('close', () => resolve()));
    // The test's own process off the app's two processors from here (a-liveans): it held them only so that the app would
    // start on them, as it has (checked above). Left there, below normal as CI's Windows runner starts every program,
    // under the app's Normal decoders, it read each answer 1-10 s late (rc6 48194268409: a playItem the engine answered
    // in 20 ms came back to the test 9.8 s later). The app, all it starts and the receiver just started stay as they are.
    if (process.platform === 'win32' && previousAffinity !== null) {
      // Imported here so S5 stays at :301 (the release manifest's line).
      const { harnessAffinity } = await import('../../../src/main/testing/sound/harness-affinity');
      const own = harnessAffinity(previousAffinity, '3');
      const me = String(process.pid);
      const [now, priority, appNow] = powershell(
        `$p=Get-Process -Id ${me}; ${own === null ? '' : `$p.ProcessorAffinity=${own}; `}$q=Get-Process -Id ${me}; ` +
          `'' + $q.ProcessorAffinity.ToInt64() + ' ' + $q.PriorityClass + ' ' + ` +
          `(Get-Process -Id ${String(mainPid)}).ProcessorAffinity.ToInt64()`,
      ).split(' ');
      console.log(
        'S5_HARNESS ' + JSON.stringify({ before: previousAffinity, now, priority, moved: own !== null }),
      );
      if (own !== null) expect(now, 'the test’s own process leaves the app’s two processors').toBe(own);
      expect(appNow, 'the app stays held to its two processors').toBe('3');
    }
    await setUpStream(app, win, port, dir, false);
    // When the stream was asked to go live: its recording can't begin before it (heardFades' liveAskedAt, below).
    const liveAskedAt = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const all = await d.stream.profiles(),
        p = all.profiles.find((p) => p.id === all.activeId);
      if (!p) throw new Error('No generated stream profile');
      const result = await d.stream.saveProfile(p.id, {
        name: p.name,
        url: p.url,
        preset: 'weak',
        camera: null,
        sound: null,
        soundDelayMs: 0,
        mixOwnSound: true,
      });
      if (!result.ok) throw new Error(result.message);
      await d.stream.setLayout('slides');
      const asked = Date.now();
      const live = await d.stream.goLive({ confirmed: true });
      if (!live.ok) throw new Error(live.message);
      return asked;
    });
    const status = () => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());
    let startState: {
      programOn: boolean;
      encoder: string | null;
      state: string;
      fps: number | null;
      dropped: number;
      message: string | null;
    } | null = null;
    try {
      await expect
        .poll(
          async () => {
            const s = await status();
            startState = {
              programOn: s.programOn,
              encoder: s.encoder,
              state: s.live.state,
              fps: s.live.fps,
              dropped: s.live.droppedFrames,
              message: s.live.message?.replace(/rtmps?:\/\/\S+/gu, '[loopback destination]') ?? null,
            };
            return s.live.state;
          },
          { timeout: 45_000 },
        )
        .toBe('live');
    } finally {
      await info.attach('s5-stream-start.json', {
        body: Buffer.from(JSON.stringify(startState)),
        contentType: 'application/json',
      });
    }
    const encoder = (await status()).encoder;
    if (process.platform === 'win32') expect(encoder).toMatch(/software/u);
    const playlist = await win.evaluate(async (ids) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.playlists.create('Placeholder cost', null, false);
      if (!made.ok) throw new Error(made.message);
      const id = made.ids[0] ?? '';
      const rows = await d.playlists.addItems(
        id,
        null,
        ids.map((mediaId) => ({ kind: 'media', mediaId })),
      );
      if (!rows.ok) throw new Error(rows.message);
      await d.playlists.setWhenEnds(rows.ids[0] ?? '', 'next');
      await d.playlists.setPlayOptions(id, { shuffle: false, repeatAll: false, crossfadeMs: 2000 });
      return { id, first: rows.ids[0] ?? '' };
    }, ids);
    captureWorker =
      streamSound.workers().find((worker) => worker.url().includes('encoder-audio-worker')) ?? null;
    if (!captureWorker) throw new Error('No native PCM worker for the capture cause observation');
    await captureWorker.evaluate(() => {
      const original = Object.getOwnPropertyDescriptor(AudioData.prototype, 'close');
      if (!original) throw new Error('No native audio frame closer');
      const rows: { at: number; timestamp: number; frames: number }[] = [];
      const post = Object.getOwnPropertyDescriptor(MessagePort.prototype, 'postMessage');
      if (!post) throw new Error('No native PCM port sender');
      const tones: { at: number; a: number; b: number }[] = [];
      const coefficientA = 2 * Math.cos((2 * Math.PI * 440) / 48_000);
      const coefficientB = 2 * Math.cos((2 * Math.PI * 880) / 48_000);
      let count = 0,
        oneA = 0,
        twoA = 0,
        oneB = 0,
        twoB = 0;
      Object.defineProperty(MessagePort.prototype, 'postMessage', {
        ...post,
        value(this: MessagePort, ...args: unknown[]) {
          const message = args[0] as { kind?: string; data?: unknown; frames?: number } | null;
          if (
            message?.kind === 'audio' &&
            message.data instanceof ArrayBuffer &&
            typeof message.frames === 'number'
          ) {
            const values = new Float32Array(message.data);
            for (let frame = 0; frame < message.frames; frame++) {
              const sample = ((values[frame * 2] ?? 0) + (values[frame * 2 + 1] ?? 0)) / 2;
              const nextA = sample + coefficientA * oneA - twoA;
              const nextB = sample + coefficientB * oneB - twoB;
              twoA = oneA;
              oneA = nextA;
              twoB = oneB;
              oneB = nextB;
              if (++count === 4800) {
                tones.push({
                  at: Date.now(),
                  a:
                    (2 * Math.sqrt(Math.max(0, oneA * oneA + twoA * twoA - coefficientA * oneA * twoA))) /
                    4800,
                  b:
                    (2 * Math.sqrt(Math.max(0, oneB * oneB + twoB * twoB - coefficientB * oneB * twoB))) /
                    4800,
                });
                count = oneA = twoA = oneB = twoB = 0;
              }
            }
          }
          (post.value as (this: MessagePort, ...args: unknown[]) => void).apply(this, args);
        },
      });
      Object.defineProperty(AudioData.prototype, 'close', {
        ...original,
        value(this: AudioData) {
          if (rows.length < 60_000)
            rows.push({ at: Date.now(), timestamp: this.timestamp, frames: this.numberOfFrames });
          (original.value as (this: AudioData) => void).call(this);
        },
      });
      (globalThis as { s5CaptureProbe?: { stop: () => unknown } }).s5CaptureProbe = {
        stop: () => {
          Object.defineProperty(AudioData.prototype, 'close', original);
          Object.defineProperty(MessagePort.prototype, 'postMessage', post);
          return { rows, tones };
        },
      };
    });
    await beginCueDiagnostics([hall, win, stream, audio]);
    // The sound page draws nothing: its event loop's lag is recorded too (diagnostics only, a22-cue).
    await beginCueDiagnostics([streamSound], { lag: true });
    soundRecord = streamSound;
    // A sound player that ran out of decoded sound while it played (its 'waiting' after 'playing', not a jump's):
    // a hole in that page's sound. Recorded on the stream's page and, to compare, the hall's audio player.
    const underflowWatch = (page: Page) =>
      page.evaluate(() => {
        const seen: { at: number; key: string; currentTime: number; readyState: number }[] = [];
        const jumps: { at: number; key: string }[] = [];
        (globalThis as { s5SoundJumps?: typeof jumps }).s5SoundJumps = jumps;
        const playing = new WeakSet<EventTarget>();
        const own = (target: EventTarget | null): target is HTMLAudioElement =>
          target instanceof HTMLAudioElement && target.dataset['key'] !== undefined;
        document.addEventListener(
          'playing',
          (e) => {
            if (own(e.target)) playing.add(e.target);
          },
          true,
        );
        document.addEventListener(
          'seeking',
          (e) => {
            if (own(e.target)) {
              playing.delete(e.target);
              jumps.push({ at: Date.now(), key: e.target.dataset['key'] ?? '' });
            }
          },
          true,
        );
        document.addEventListener(
          'waiting',
          (e) => {
            const el = e.target;
            if (!own(el) || !playing.has(el) || el.seeking || el.paused) return;
            playing.delete(el);
            seen.push({
              at: Date.now(),
              key: el.dataset['key'] ?? '',
              currentTime: el.currentTime,
              readyState: el.readyState,
            });
          },
          true,
        );
        (globalThis as { s5SoundUnderflows?: typeof seen }).s5SoundUnderflows = seen;
      });
    await Promise.all([streamSound, audio].map(underflowWatch));
    // QA22-FADE-1: where each stream sound plays, every 50 ms (read against its clock afterwards, by fadeOffsets).
    await streamSound.evaluate(() => {
      const steps: {
        t: number;
        key: string;
        at: number;
        rate: number;
        duration: number;
        seeking: boolean;
        lead: number;
      }[] = [];
      (globalThis as { s5SoundSteps?: typeof steps }).s5SoundSteps = steps;
      setInterval(() => {
        if (steps.length > 60_000) return;
        for (const el of document.querySelectorAll<HTMLAudioElement>('audio[data-key^="background:"]'))
          steps.push({
            t: Date.now(),
            key: el.dataset['key'] ?? '',
            at: el.currentTime,
            rate: el.playbackRate,
            duration: el.duration,
            seeking: el.seeking,
            lead: Number(el.dataset['leadMs'] ?? 0),
          });
      }, 50);
    });
    // a22-review-x86 S7 (166383843's observer, here where it can run: the stream mixes its own sound): each fade's two
    // crossfade gains on the stream's sound page, as each is written. The envelope follows the engine's time, never a
    // player's own position, whatever QA22-FADE-1's speed does to the player.
    await streamSound.evaluate(() => {
      const trace: { t: number; gains: number[] }[] = [];
      (globalThis as { s5SoundGains?: typeof trace }).s5SoundGains = trace;
      new MutationObserver(() => {
        if (trace.length > 20_000) return;
        const gains = [...document.querySelectorAll<HTMLElement>('audio[data-crossfade-gain]')].map((el) =>
          Number(el.dataset['crossfadeGain']),
        );
        if (gains.length === 2 && gains.every(Number.isFinite)) trace.push({ t: Date.now(), gains });
      }).observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-crossfade-gain'],
      });
    });
    // Lead 2's QF-1 (a22-fade-picture): each background picture's jumps on the hall, LIVE and the stream's picture page.
    // A jumping picture is frozen until it lands; one sent again as it lands stays frozen (its 'seeked' comes with it
    // seeking again), and one let go of before it landed was frozen until then.
    const pictureJumpWatch = (page: Page) =>
      page.evaluate(() => {
        // QA23-FADE-6 (B), evidence: each picture's clock as it changes (data-cue-clock: 'graph' a cue's, 'fade' its
        // crossfade's, none its own muted one).
        const clocks: {
          key: string;
          clock: string | null;
          t: number;
          // a22-review-fade's SHOULD: the picture's own time every 20 ms for 600 ms from the change (its sound moved to
          // the graph mid-play: a stall there is not a jump, so the strict check would not see it).
          times: { t: number; at: number; paused: boolean }[];
        }[] = [];
        (globalThis as { s5PictureClocks?: typeof clocks }).s5PictureClocks = clocks;
        new MutationObserver((records) => {
          for (const r of records) {
            const el = r.target;
            if (!(el instanceof HTMLVideoElement) || clocks.length >= 200) continue;
            const change = {
              key: el.dataset['bgSlot'] ?? '',
              clock: el.dataset['cueClock'] ?? null,
              t: Date.now(),
              times: [{ t: Date.now(), at: el.currentTime, paused: el.paused }],
            };
            clocks.push(change);
            const sample = () => {
              change.times.push({ t: Date.now(), at: el.currentTime, paused: el.paused });
              if (Date.now() < change.t + 600 && el.isConnected) setTimeout(sample, 20);
            };
            setTimeout(sample, 20);
          }
        }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-cue-clock'] });
      });
    await Promise.all([hall, win, stream].map((page) => page.evaluate(watchPictureJumps, undefined)));
    await Promise.all([hall, win, stream].map((page) => page.evaluate(installPictureSeekProbe, undefined)));
    await Promise.all([hall, win, stream].map(pictureJumpWatch));
    // Every crossfade the engine begins, kept by LIVE as they come, however late the test reads it (rc6, below).
    await recordEngineCrossfades(win);
    // A playlist's own crossfades that went before the test could read their cue: heard, but not asked about. Near the
    // start of the S5_COST line, and each one in its own S5_OVERTAKEN line as it happens, for the gate's reader.
    // Next's answer kept with a redo at Next (review11): NO_CHANGE, or a refusal of any other kind, in sight.
    type NextAnswer = { ok: true; changed: boolean } | { ok: false; error: string; message: string };
    const overtakenFades: (EngineFadeSeen & {
      round: number;
      step: 'cue' | 'Next';
      next: NextAnswer | null;
    })[] = [];
    // How the stream page drew again after round 0's media trace was written: its last second's reading, and the wait.
    let traceRecovery: {
      waitedMs: number;
      polls: number;
      last: Awaited<ReturnType<typeof frames>> | null;
    } | null = null;
    const fadeClocks: {
      askedAt: number;
      /** From when the outgoing sound played in step on its clock before Next: where its settled seconds may begin. */
      steadyFrom: number | null;
      fade: VideoCrossfade;
      to: PlaybackClock & { mediaId: string };
    }[] = [];
    const decoderProcesses = await app.evaluate(
      ({ BrowserWindow }, pages) =>
        pages.map(({ role, url }) => ({
          role,
          pid: BrowserWindow.getAllWindows()
            .find((w) => w.webContents.getURL() === url)
            ?.webContents.getOSProcessId(),
        })),
      [
        { role: 'hall', url: hall.url() },
        { role: 'LIVE', url: win.url() },
        { role: 'stream', url: stream.url() },
        { role: 'stream sound', url: streamSound.url() },
        { role: 'sound', url: audio.url() },
      ],
    );
    const traceFiles: string[] = [];
    const classes: { round: number; at: number; classes: Record<string, string> }[] = [
      { round: -1, at: Date.now(), classes: schedulingClasses(decoderProcesses) },
    ];
    // Round 0's crossfade's trace, started before its round (below), and again before that round done again.
    const startTrace = () =>
      app.evaluate(async ({ contentTracing }) => {
        await contentTracing.startRecording({ included_categories: ['media', 'blink.user_timing'] });
      });
    // Drashti's log, where the Stall watch says a stall of the stream's encoder (encoder-stalls.ts).
    const userData = await app.evaluate(({ app: electron }) => electron.getPath('userData'));
    // Fades the stream's encoder stalled in, each try set aside and its round done again (alpha.28, a-s5cue).
    const stalledFades: {
      round: number;
      tries: number;
      at: number;
      durationMs: number;
      bands: number[];
      stall: EncoderStall;
    }[] = [];
    const streamAt = Date.now();
    const actions: { at: number; round: number; mode: string; action: string; engineAt?: number }[] = [];
    // The same list the case keeps anyway, shared with the P_EVIDENCE_V1 hook above (P1).
    p1Progress = { started: p1Started, streamAt, actions };
    const samples: {
      round: number;
      mode: string;
      pages: Awaited<ReturnType<typeof frames>>[];
      encoderFps: number | null;
      readyAfterMs?: number;
      dropped: number;
    }[] = [];
    const modes = ['plain', 'cue', 'crossfade'];
    for (let round = 0; round < 3; round++) {
      for (let n = 0; n < 3; n++) {
        const mode = modes[(round + n) % 3] ?? 'plain';
        const resetToRed = async () => {
          actions.push({ at: Date.now(), round, mode, action: 'reset to red' });
          await dispatch(win, { type: 'cancelVideoCue' });
          await dispatch(win, {
            type: 'setBackground',
            background: { kind: 'media', mediaId: ids[0], media: 'video', fit: 'fit', loop: true },
          });
          await dispatch(win, { type: 'moveTo', playing: { layer: 'background' }, toMs: 0 });
          await expect(hall.locator(`video[data-media-id="${ids[0] ?? ''}"]`).first()).toHaveAttribute(
            'data-state',
            'ready',
          );
        };
        if (round === 0 && mode === 'crossfade') {
          // Only 'media' (lead 2, 24 Nov): what the sound renderer's no-picture-decoding check reads
          // (vpx_codec_decode). The wider trace ('cc', 'blink', 'devtools.timeline') starved the stream sound page's
          // 50 ms sampler on CI's two-core Windows: 6 samples in this fade (a22-fade-1124-145657-55108) against the 20
          // its checks need. And 'blink.user_timing', for the one mark LIVE sets as it asks Next (S5_NEXT_MARK): the
          // check counts from there to the fade's end, the overlap and its lead. Started before the round, as its
          // start takes 3.5-3.9 s on CI's Windows: started after the settle wait (48192643898) or after the cue was
          // ready (996b26d6b, 48216030272) it let the playlist's own crossfade go before Next; and the players' loads
          // it now also holds, a picture or two each before audioOnlyTracks (48200206801), come before the mark.
          await startTrace();
          tracing = true;
        }
        // The playlist crossfades by itself 6 s after its 8 s item starts: the test has those seconds to read the cue
        // ready and ask Next. On CI's Windows LIVE answered the test up to 9.8 s late (rc6 48194268409; 48216030272):
        // the playlist crossfaded by itself at its moment, before the cue was read or before Next reached the engine.
        // The engine begins a crossfade only once every page acknowledged its cue (goVideoCue refuses until
        // videoCueReady): ready, but with no Next of the test's to measure. So that try is set aside (its frames too),
        // the crossfade is let end whole (the recording hears it, and heardFades passes over it) and the round is done
        // again, at most twice. Never measured as if Next had begun it.
        attempt: for (let tries = 1; ; tries++) {
          await resetToRed();
          const since = Date.now();
          const overtakenTry = async (
            overtaken: EngineFadeSeen,
            step: 'cue' | 'Next',
            next: NextAnswer | null = null,
          ) => {
            overtakenFades.push({ round, step, next, ...overtaken });
            console.log('S5_OVERTAKEN ' + JSON.stringify({ round, tries, step, next, ...overtaken }));
            actions.push({ at: Date.now(), round, mode, action: 'overtaken', engineAt: overtaken.at });
            expect(
              tries,
              'the test asks Next before its playlist crossfades by itself, in 3 tries',
            ).toBeLessThan(3);
            await letTimePass(
              stream,
              Math.max(0, overtaken.at + overtaken.durationMs + 500 - Date.now()),
              'the playlist’s own crossfade ends whole before the round is done again',
            );
          };
          // The outgoing sound's clock and the fade's length before the crossfade (QA22-FADE-1's offsets).
          let fadeBefore: Awaited<ReturnType<typeof snapshot>> | null = null;
          let crossfadeFacts: Record<string, unknown> = {};
          // From when the outgoing sound played in step on its clock, unbroken, before Next: its settled seconds' start.
          let steadyFrom: number | null = null;
          if (mode === 'crossfade') {
            await dispatch(win, { type: 'playItem', playlistId: playlist.id, itemId: playlist.first });
            const overtaken = await cueReady(win, { overtakenSince: since });
            if (overtaken) {
              await overtakenTry(overtaken, 'cue');
              continue attempt;
            }
            fadeBefore = await snapshot(win);
            // The outgoing sound given its chance to settle first, as a video that has played a while has when it
            // crossfades: playing, not jumping, within 0.05 s of its clock (the fade's own strict bound is 0.1 s). It
            // began only ~3 s before, and on CI's two-core Windows its start's jumps landed 0.9-1.5 s late one by one,
            // so it came into a fade 1.5 s off and jumped there (a22-fade-1124-103850-84601). The wait ends a second
            // before the playlist's own crossfade would start by itself; settled or not, Next then crossfades and the
            // fade's own sound is judged as before (`settled` in the report). CI's Mac (S5's third crossfade, rc3 and
            // rc4): it also stays in step OUTGOING_STEADY_MS, unbroken, before Next, the settled seconds that anchor the
            // recording. That round's reset moved the same background 2.6 s back to 0 only 0.2-0.5 s before Next: in step
            // at once, its seconds before the jump, on its old clock, anchored the recording 67 ms or 2.6 s off.
            const outgoing = fadeBefore.layers.background;
            if (outgoing?.kind !== 'media') throw new Error('No outgoing video before the crossfade');
            const outgoingClock: PlaybackClock = {
              startedAt: outgoing.startedAt,
              loop: outgoing.loop,
              clip: outgoing.clip,
              seek: outgoing.seek,
            };
            const by = (fadeBefore.videoCue?.automatic?.at ?? Date.now()) - 1000;
            let settled = false;
            // Its first reading in step, counted again from any reading out of it.
            const steady: { since: number | null } = { since: null };
            try {
              await expect
                .poll(
                  async () => {
                    const seen = await streamSound.evaluate(
                      (key) => {
                        const el = document.querySelector<HTMLAudioElement>(`audio[data-key="${key}"]`);
                        return el
                          ? {
                              t: Date.now(),
                              at: el.currentTime,
                              seeking: el.seeking,
                              paused: el.paused,
                              duration: el.duration,
                            }
                          : null;
                      },
                      `background:${outgoing.mediaId}@${String(outgoing.startedAt)}`,
                    );
                    if (!seen || seen.seeking || seen.paused || !(seen.duration > 0)) {
                      steady.since = null;
                      return false;
                    }
                    const { start, end } = playbackBounds(outgoingClock.clip, seen.duration);
                    const expected = playbackPosition(outgoingClock, seen.duration, seen.t);
                    if (
                      Math.abs(playbackOffset(seen.at, expected, end - start, outgoingClock.loop)) >= 0.05
                    ) {
                      steady.since = null;
                      return false;
                    }
                    steady.since ??= seen.t;
                    return seen.t - steady.since >= OUTGOING_STEADY_MS;
                  },
                  { timeout: Math.max(1, by - Date.now()) },
                )
                .toBe(true);
              settled = true;
            } catch {
              // Not settled in time: crossfaded as it is, and judged as it is.
            }
            // Never in step: its settled seconds from its clock's own last change (its reset's jump, or its start).
            steadyFrom = steady.since ?? outgoing.seek?.at ?? outgoing.startedAt;
            actions.push({
              at: Date.now(),
              round,
              mode,
              action: settled ? 'outgoing settled' : 'outgoing not settled',
            });
          }
          if (mode === 'cue') {
            const began = Date.now();
            const preparation = Promise.all([hall, win, stream].map((p) => frames(p, 2300)));
            await dispatch(win, { type: 'cueVideo', mediaId: ids[1] });
            await cueReady(win);
            const readyAfterMs = Date.now() - began;
            const pages = await preparation,
              state = await status();
            samples.push({
              round,
              mode: 'cue preparing',
              pages,
              readyAfterMs,
              encoderFps: state.live.fps,
              dropped: state.live.droppedFrames,
            });
          }
          // Start a fresh window after readiness, so slow preparation cannot consume the Go measurement.
          const sampling = Promise.all([hall, win, stream].map((p) => frames(p, 2300)));
          if (mode === 'cue') {
            const cue = (await snapshot(win)).videoCue;
            if (!cue) throw new Error('No prepared cue for the streaming Go measurement');
            expect((await dispatch(win, { type: 'goVideoCue', cueId: cue.id })).ok).toBe(true);
            const armed = (await snapshot(win)).videoStart;
            actions.push({ at: Date.now(), round, mode, action: 'Go', engineAt: armed?.at });
          }
          if (mode === 'crossfade') {
            const askedAt = Date.now();
            const nexted = tracing
              ? await win.evaluate(
                  ({ command, mark }) => {
                    performance.mark(mark);
                    return (globalThis as PageGlobals).drashti.engine.dispatch(command);
                  },
                  { command: { type: 'next' as const }, mark: S5_NEXT_MARK },
                )
              : await dispatch(win, { type: 'next' });
            const { state: after, fades } = await snapshotWithFades(win);
            // Next began nothing, and the playlist's own crossfade went after this try's playItem: overtaken at Next.
            const own = nexted.ok && nexted.changed ? undefined : fades?.find((f) => f.at >= since);
            if (own) {
              await sampling;
              await overtakenTry(
                own,
                'Next',
                nexted.ok
                  ? { ok: true, changed: nexted.changed }
                  : { ok: false, error: nexted.error, message: nexted.message },
              );
              continue attempt;
            }
            const automaticAt = fadeBefore?.videoCue?.automatic?.at;
            const fade = after.videoCrossfade;
            actions.push({ at: Date.now(), round, mode, action: 'crossfade', engineAt: fade?.at });
            // Both sounds' clocks as the engine set them (QA22-FADE-1's offsets): the outgoing is the background before,
            // the incoming starts at the fade's moment (its seek). Not from the fade alone: on a slow computer this
            // snapshot can come after the 2 s fade is over (its pair gone, as in a22-cue-1124-020305-89756).
            const from = fadeBefore?.layers.background,
              to = after.layers.background,
              durationMs = fade?.durationMs ?? fadeBefore?.videoCue?.automatic?.durationMs;
            if (
              from?.kind === 'media' &&
              from.media === 'video' &&
              to?.kind === 'media' &&
              to.seek &&
              durationMs
            )
              fadeClocks.push({
                askedAt,
                steadyFrom,
                fade: { id: fade?.id ?? '', from: { ...from, media: 'video' }, at: to.seek.at, durationMs },
                to,
              });
            // P_EVIDENCE_V1 (P1): what Next and the engine held at this crossfade, kept for the check just below.
            crossfadeFacts = {
              round,
              settle:
                actions.filter((a) => a.round === round && a.action.startsWith('outgoing')).at(-1)?.action ??
                null,
              next: nexted.ok ? { changed: nexted.changed } : { error: nexted.error },
              askedFromAutoMs: automaticAt === undefined ? null : askedAt - automaticAt,
              before: {
                cue: cueFacts(fadeBefore?.videoCue ?? null),
                from: from ? [from.kind, 'media' in from ? from.media : null] : null,
              },
              after: {
                fade: fade
                  ? {
                      durationMs: fade.durationMs,
                      atFromAutoMs: automaticAt === undefined ? null : fade.at - automaticAt,
                    }
                  : null,
                to: to ? [to.kind, 'media' in to ? to.media : null] : null,
                seek:
                  to?.kind === 'media' && to.seek
                    ? automaticAt === undefined
                      ? 'set'
                      : to.seek.at - automaticAt
                    : null,
                sameAsFrom:
                  to?.kind === 'media' && from?.kind === 'media' ? to.mediaId === from.mediaId : null,
                cue: after.videoCue !== null,
              },
              durationMs: durationMs ?? null,
            };
            classes.push({ round, at: Date.now(), classes: schedulingClasses(decoderProcesses) });
          }
          const pages = await sampling,
            state = await status();
          if (mode === 'crossfade') {
            const observed = fadeClocks.at(-1)?.fade;
            if (!observed) {
              if (pEvidenceWanted()) pEvidencePrint('P1', { kind: 'no-crossfade', ...crossfadeFacts });
              throw new Error('No actual engine crossfade to observe');
            }
            // The 2300ms sample began before Next; its engine lead can leave 300–700ms of the 2s fade still to run.
            // Resetting the next scenario there replaces both sounds and creates new seeking pictures inside this fade.
            const finishedAt = await finishFadeObservation(observed, Date.now, (ms) =>
              letTimePass(
                stream,
                ms,
                'observe the entire actual crossfade before the next scenario resets it',
              ),
            );
            actions.push({
              at: finishedAt,
              round,
              mode,
              action: 'whole crossfade observed',
              engineAt: observed.at + observed.durationMs,
            });
          }
          if (tracing && tracePath) {
            await app.evaluate(
              async ({ contentTracing }, path) => contentTracing.stopRecording(path),
              tracePath,
            );
            tracing = false;
            traceFiles.push(tracePath);
            await info.attach('s5-drawing-trace.json', { path: tracePath, contentType: 'application/json' });
            // Writing the trace starves the computer for seconds on CI's Windows (2.3-7.2 s in 48221775238): the stream
            // stood still meanwhile (its encoder repeating the picture), and the next round's cut, 0.4 s after the
            // trace's longest write, sent the stream one black frame between its two pictures (frame 1678). The load is
            // the test's own (a show writes no trace), so the stream page is given it back, by proof, before the next
            // cut: drawing its frames again at its rate. A cut on a page starved for another reason is the product's to
            // mend (render/video/start/present-wait.ts, alpha.28). The black-frame check below is unchanged.
            const recoveryFrom = Date.now();
            const recovery = { polls: 0, last: null as Awaited<ReturnType<typeof frames>> | null };
            await expect
              .poll(
                async () => {
                  recovery.polls++;
                  recovery.last = await frames(stream, STREAM_DRAWS_AGAIN.ms);
                  return (
                    recovery.last.frames >= STREAM_DRAWS_AGAIN.frames &&
                    recovery.last.longest <= STREAM_DRAWS_AGAIN.longestMs
                  );
                },
                {
                  message: `the stream page draws again at its rate after round 0's media trace was written (the trace's recovery), before the next round's cut, within ${String(STREAM_RECOVERY_LIMIT_MS / 1000)} s`,
                  timeout: STREAM_RECOVERY_LIMIT_MS,
                  intervals: [0],
                },
              )
              .toBe(true);
            traceRecovery = {
              waitedMs: Date.now() - recoveryFrom,
              polls: recovery.polls,
              last: recovery.last,
            };
            actions.push({ at: Date.now(), round, mode, action: 'stream drawing again after the trace' });
          }
          if (mode === 'crossfade') {
            // alpha.28 (a-s5cue; held for the owner's yes, as it changes what a round counts): a round counts only if the
            // stream's encoder gave output through its fade. On a starved CI Windows runner it gave nothing for 5.3 s as
            // round 2's fade began, and the recording lost that fade while the page's sampler heard both its sounds (run
            // 48356645230, try 1). The Stall watch says such a stall in Drashti's log once the encoder has been quiet 5 s
            // (encoder-stalls.ts), so the test waits that long after the fade, its playlist stopped first (its own
            // crossfade would come 6 s into its item), and reads the log. A stall of 2 s or more overlapping the fade sets
            // this try aside, as an overtaken one is, its fade passed over in the recording's count (heardFades' `lost`),
            // and the round is done again, at most twice. A fade with no stall said counts, however its recording reads.
            const entry = fadeClocks.at(-1);
            if (!entry) throw new Error('No actual engine crossfade to observe');
            const counted = entry.fade;
            await resetToRed();
            await letTimePass(
              stream,
              Math.max(0, counted.at + counted.durationMs + ENCODER_STALL_SAID_WITHIN_MS - Date.now()),
              'the Stall watch has had time to say a stall of the stream’s encoder in the fade',
            );
            const stall = stallInFade(encoderStalls(logLines(userData)), counted);
            if (stall) {
              fadeClocks.pop();
              stalledFades.push({
                round,
                tries,
                at: counted.at,
                durationMs: counted.durationMs,
                bands: [ids.indexOf(counted.from.mediaId), ids.indexOf(entry.to.mediaId)],
                stall,
              });
              console.log('S5_ENCODER_STALL ' + JSON.stringify({ round, tries, at: counted.at, ...stall }));
              actions.push({
                at: Date.now(),
                round,
                mode,
                action: 'encoder stall in the fade',
                engineAt: counted.at,
              });
              expect(
                tries,
                `the round's fade with the stream's encoder giving output, in 3 tries: ${stallWords(stall, counted)}`,
              ).toBeLessThan(3);
              if (round === 0) {
                // Its decode check reads the trace of the try that counts: this one's is set aside, and traced again.
                traceFiles.pop();
                await startTrace();
                tracing = true;
              }
              continue attempt;
            }
          }
          samples.push({
            round,
            mode: mode === 'cue' ? 'cue Go' : mode,
            pages,
            encoderFps: state.live.fps,
            dropped: state.live.droppedFrames,
          });
          break;
        }
      }
    }
    const audioPictureTracks = await Promise.all(
      [audio, streamSound].map((page) =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLAudioElement>('audio[data-kind="video"]')].map((el) => {
            const tracks = (
              el as HTMLAudioElement & {
                videoTracks?: { length: number; [index: number]: { selected: boolean } };
              }
            ).videoTracks;
            return {
              available: tracks !== undefined,
              videos: tracks?.length ?? 0,
              selected: tracks
                ? Array.from(
                    { length: tracks.length },
                    (_, index) => tracks[index]?.selected === true,
                  ).filter(Boolean).length
                : -1,
            };
          }),
        ),
      ),
    );
    const streamSoundAhead = await streamSound.evaluate(() =>
      [...document.querySelectorAll<HTMLAudioElement>('audio[data-key]')].map((el) => ({
        asked: el.dataset['soundAhead'] ?? null,
        latencyHint: (el as HTMLAudioElement & { latencyHint?: number }).latencyHint ?? null,
      })),
    );
    const soundPid = decoderProcesses.find((p) => p.role === 'sound')?.pid;
    // From the mark LIVE set as it asked Next (its last, after any round done again) to the trace's end, the fade's:
    // the overlap and its lead. Every decode when no mark was kept (checked below).
    const soundDecodeTraces = traceFiles.map((path) => {
      const trace = JSON.parse(readFileSync(path, 'utf8')) as {
        traceEvents?: { pid?: number; name?: string; ph?: string; ts?: number }[];
      };
      const events = trace.traceEvents ?? [];
      const marks = events
        .filter((e) => e.name === S5_NEXT_MARK && typeof e.ts === 'number')
        .map((e) => e.ts ?? 0);
      const from = marks.length > 0 ? Math.max(...marks) : null;
      const decodes = events.filter(
        (e) =>
          (e.pid === soundPid || e.pid === decoderProcesses.find((p) => p.role === 'stream sound')?.pid) &&
          e.ph === 'X' &&
          e.name === 'vpx_codec_decode',
      );
      const after = decodes.filter((e) => from === null || (e.ts ?? 0) >= from).length;
      return { nextMarks: marks.length, decodes: after, beforeNext: decodes.length - after };
    });
    const soundPictureDecodes = soundDecodeTraces.reduce((count, trace) => count + trace.decodes, 0);
    const [streamUnderflows, soundUnderflows] = await Promise.all(
      [streamSound, audio].map((page) =>
        page.evaluate(
          () =>
            (
              globalThis as {
                s5SoundUnderflows?: { at: number; key: string; currentTime: number; readyState: number }[];
              }
            ).s5SoundUnderflows ?? null,
        ),
      ),
    );
    const streamSoundJumps = await streamSound.evaluate(
      () => (globalThis as { s5SoundJumps?: { at: number; key: string }[] }).s5SoundJumps ?? [],
    );
    const fadeJumps = streamSoundJumps.filter((jump) =>
      actions.some(
        (action) =>
          action.action === 'crossfade' &&
          action.engineAt !== undefined &&
          jump.at >= action.engineAt &&
          jump.at < action.engineAt + 2000,
      ),
    );
    // QA22-FADE-1: each fade's two sounds against their clocks, and any moment of a fade a sound was still jumping
    // (a jump begun before the fade that lands inside it is a silence in the fade too: CI Windows, 1.9 s).
    const soundSteps = await streamSound.evaluate(
      () => (globalThis as { s5SoundSteps?: SoundStep[] }).s5SoundSteps ?? [],
    );
    const fadeSteps = fadeClocks.map(({ askedAt, fade, to }) => ({
      at: fade.at,
      durationMs: fade.durationMs,
      sounds: fadeOffsets(soundSteps, askedAt, fade, to),
      silent: soundSteps
        .filter((s) => s.seeking && s.t >= fade.at && s.t < fade.at + fade.durationMs)
        .filter(
          (s) =>
            s.key === `background:${fade.from.mediaId}@${String(fade.from.startedAt)}` ||
            s.key === `background:${to.mediaId}@${String(to.startedAt)}`,
        )
        .map((s) => ({ t: s.t - fade.at, key: s.key })),
    }));
    const soundGains = await streamSound.evaluate(
      () => (globalThis as { s5SoundGains?: { t: number; gains: number[] }[] }).s5SoundGains ?? [],
    );
    const fadeGains = fadeClocks.map(({ fade }) => ({
      at: fade.at,
      durationMs: fade.durationMs,
      gains: soundGains.filter((g) => g.t >= fade.at && g.t < fade.at + fade.durationMs),
    }));
    // Lead 2's QF-1: each moment of a fade a picture on the hall, LIVE or the stream's page was frozen in a jump (one
    // begun before the fade that lands in it counts, as for the sound).
    const pictureJumps = await Promise.all(
      [hall, win, stream].map((page) =>
        page.evaluate(() => (globalThis as { s5PictureJumps?: PictureJump[] }).s5PictureJumps ?? null),
      ),
    );
    const pictureSeekProbes = await Promise.all(
      [hall, win, stream].map((page) =>
        page.evaluate(
          () => (globalThis as { s5PictureSeekProbe?: PictureSeekProbe }).s5PictureSeekProbe ?? null,
        ),
      ),
    );
    const pictureFreezes = fadeClocks.flatMap(({ fade }) =>
      (['hall', 'LIVE', 'stream'] as const).flatMap((role, index) =>
        (pictureJumps[index] ?? [])
          .map((jump) => ({
            key: jump.key,
            from: Math.max(jump.from, fade.at),
            to: Math.min(jump.to ?? Number.POSITIVE_INFINITY, fade.at + fade.durationMs),
          }))
          .filter((jump) => jump.to > jump.from)
          .map((jump) => ({
            fadeAt: fade.at,
            role,
            key: jump.key,
            t: jump.from - fade.at,
            ms: jump.to - jump.from,
          })),
      ),
    );
    await retainCapture();
    const ended = await win.evaluate(() =>
      (globalThis as PageGlobals).drashti.stream.end({ confirmed: true }),
    );
    expect(ended.ok).toBe(true);
    await closed;
    expect(existsSync(received)).toBe(true);
    const media = readFlv(received);
    expect(media.videoFrames).toBeGreaterThan(180);
    expect(media.audioFrames).toBeGreaterThan(100);
    const pixels = spawnSync(
      ffmpeg,
      [
        '-v',
        'error',
        '-i',
        received,
        '-an',
        '-vf',
        'scale=1:1',
        '-pix_fmt',
        'rgb24',
        '-f',
        'rawvideo',
        'pipe:1',
      ],
      { maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    expect(pixels.status).toBe(0);
    let begun = false,
      black = 0,
      // Lead 2's QF-1, evidence only: frames that show the two generated videos (red, blue) blended. CI's Windows
      // recordings had none in 11 of 13 since x69 (the Mac about 40 a fade): its encoder, below normal, dropped them.
      blended = 0;
    const blackFrameIndices: number[] = [];
    for (let at = 0; at + 2 < pixels.stdout.length; at += 3) {
      const red = pixels.stdout[at] ?? 0,
        green = pixels.stdout[at + 1] ?? 0,
        blue = pixels.stdout[at + 2] ?? 0;
      if (Math.max(red, blue) > green + 35) begun = true;
      if (red + blue > 60 && blue / (red + blue) > 0.3 && blue / (red + blue) < 0.7) blended++;
      if (begun && red + green + blue < 30) {
        black++;
        blackFrameIndices.push(at / 3);
      }
    }
    const decoded = spawnSync(
      ffmpeg,
      ['-v', 'error', '-i', received, '-vn', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1'],
      { maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    expect(decoded.status).toBe(0);
    const amplitudes = toneAmplitudes(decoded.stdout),
      maxA = Math.max(...amplitudes.map((x) => x.a)),
      maxB = Math.max(...amplitudes.map((x) => x.b));
    let length = 0,
      longest = 0;
    for (const sample of amplitudes) {
      const a = sample.a / maxA,
        b = sample.b / maxB;
      if (a > 0.1 && a < 0.9 && b > 0.1 && b < 0.9) {
        length++;
        longest = Math.max(longest, length);
      } else length = 0;
    }
    // QA23-FADE-9 (the owner: "Read it from the recording (Rec.)"): where each fade's two sounds were HEARD, from the
    // position sweep in the stream's own recording, every 20 ms where each one's gain is at least 0.1; the recording's
    // clock anchored by the outgoing sound's settled seconds before the ask. No page thread is in the way.
    const recording = Float32Array.from({ length: Math.floor(decoded.stdout.length / 4) }, (_, i) =>
      decoded.stdout.readFloatLE(i * 4),
    );
    const heardSound = (role: 'out' | 'in', clock: PlaybackClock & { mediaId: string }): FadeSound => {
      const key = `background:${clock.mediaId}@${String(clock.startedAt)}`;
      const band = ids.indexOf(clock.mediaId);
      const timing: PlaybackClock = {
        startedAt: clock.startedAt,
        loop: clock.loop,
        clip: clock.clip,
        seek: clock.seek,
      };
      const duration =
        soundSteps.find((s) => s.key === key && Number.isFinite(s.duration) && s.duration > 0)?.duration ??
        NaN;
      return {
        role,
        key,
        band,
        sweep: COST_SWEEPS[band === 1 ? 1 : 0],
        offset: (heard, at) => {
          const { start, end } = playbackBounds(timing.clip, duration);
          return (
            playbackOffset(heard, playbackPosition(timing, duration, at), end - start, timing.loop) * 1000
          );
        },
      };
    };
    const heardInputs: FadeInput[] = fadeClocks.map(({ askedAt, steadyFrom: polled, fade, to }) => {
      const from: PlaybackClock & { mediaId: string } = {
        startedAt: fade.from.startedAt,
        loop: fade.from.loop,
        clip: fade.from.clip,
        seek: fade.from.seek,
        mediaId: fade.from.mediaId,
      };
      const key = `background:${from.mediaId}@${String(from.startedAt)}`;
      // And after its own last jump the page recorded (s5SoundJumps): one between two of the settle wait's readings,
      // up to a second apart, would lie inside the seconds both medians read (a Windows correction 0.75 s before Next).
      const steadyFrom = Math.max(
        polled ?? -Infinity,
        ...streamSoundJumps
          .filter((jump) => jump.key === key && jump.at <= askedAt - 100)
          .map((jump) => jump.at),
      );
      return {
        askedAt,
        at: fade.at,
        durationMs: fade.durationMs,
        sounds: [heardSound('out', from), heardSound('in', to)],
        settledMs: sampledMedian(
          soundSteps,
          key,
          from,
          Math.max(askedAt - OUTGOING_STEADY_MS, steadyFrom),
          askedAt - 100,
        ),
        ...(Number.isFinite(steadyFrom) ? { steadyFrom } : {}),
      };
    });
    // A playlist's own crossfade before a round done again: from its first video (band 0) to its second (band 1).
    const heard = heardFades(readSweeps(recording, 48_000, COST_BANDS), heardInputs, {
      unasked: overtakenFades.map((fade) => ({ at: fade.at, durationMs: fade.durationMs, bands: [0, 1] })),
      // A fade the stream's encoder stalled in (alpha.28, a-s5cue): its round done again, the recording may hold it or not.
      lost: stalledFades.map((fade) => ({ at: fade.at, durationMs: fade.durationMs, bands: fade.bands })),
      // A recording cut short (alpha.28; trial6 244, trial7 255: x264 11-13 s behind under the full suite when the
      // stream ended, so round 3's fade was never encoded): a fade whose window ends past its end is passed over; one
      // that lies inside it is still counted.
      liveAskedAt,
    });
    const pastEnd = 'fades' in heard ? heard.pastEnd : [];
    const report = {
      runner,
      overtakenFades,
      stalledFades,
      pastEnd,
      traceRecovery,
      system:
        process.platform === 'win32'
          ? 'two-core Windows, software drawing and decode'
          : 'Mac, software drawing and decode',
      features,
      encoder,
      samples,
      decoderProcesses,
      classes,
      audioPictureTracks,
      soundPictureDecodes,
      soundDecodeTraces,
      streamAt,
      actions,
      soundUnderflows: { stream: streamUnderflows, sound: soundUnderflows },
      streamSoundAhead,
      streamSoundJumps,
      fadeJumps,
      fadeSteps,
      // Full engine clocks and same-instance preseek/target/landing records, for causal cost-versus-offset analysis.
      fadeClocks,
      pictureSeekProbes,
      seekProbePerturbation:
        'Native setter delegates exactly once; numeric observations add work, never subtracted from a wait or acceptance bound. Superseded, failed and removed/emptied requests are not successful landings.',
      heardFades:
        'error' in heard
          ? heard
          : heard.fades.map((f) => ({
              at: f.at,
              anchor: f.anchor,
              sounds: f.sounds.map((sound) => ({
                role: sound.role,
                key: sound.key,
                readings: sound.readings.map((r) => [Math.round(r.t), Math.round(r.ms)]),
              })),
            })),
      fadeGains,
      encodedFrames: media.videoFrames,
      blackFrames: black,
      blackFrameIndices,
      blendedFrames: blended,
      pictureJumpsSeen: pictureJumps.map((jumps) => jumps?.length ?? null),
      // Preserve exact element identity and observed closure even when the clipped freeze verdict is empty.
      pictureJumps: pictureJumps.map((jumps, index) => ({
        role: (['hall', 'LIVE', 'stream'] as const)[index],
        jumps,
      })),
      pictureClocks: await Promise.all(
        [hall, win, stream].map(async (page) => {
          const changes = await page.evaluate(
            () =>
              (
                globalThis as {
                  s5PictureClocks?: {
                    key: string;
                    clock: string | null;
                    t: number;
                    times: { t: number; at: number; paused: boolean }[];
                  }[];
                }
              ).s5PictureClocks ?? null,
          );
          // Evidence only: the longest its time stood still while playing in those 600 ms (ms).
          return changes?.map((change) => {
            let longestStillMs = 0,
              since: number | null = null;
            for (const [i, sample] of change.times.entries()) {
              const before = change.times[i - 1];
              if (before && !sample.paused && sample.at === before.at) {
                since ??= before.t;
                longestStillMs = Math.max(longestStillMs, sample.t - since);
              } else since = null;
            }
            return { ...change, longestStillMs };
          });
        }),
      ),
      pictureFreezes,
      toneOverlapMs: longest * 100,
      toneMaxima: { a: maxA, b: maxB },
      toneWindows: amplitudes,
    };
    await info.attach('s5-cost.json', {
      body: Buffer.from(JSON.stringify(report, null, 2)),
      contentType: 'application/json',
    });
    await info.attach('s5-received.flv', { body: readFileSync(received), contentType: 'video/x-flv' });
    await info.attach('s5-encoded-pixels.rgb', {
      body: pixels.stdout,
      contentType: 'application/octet-stream',
    });
    const { toneWindows: _toneWindows, ...summary } = report;
    console.log('S5_COST ' + JSON.stringify(summary));
    // P_EVIDENCE_V1 (P1): each fade's two sounds as the page's sampler and the recording read them, as values, before
    // the checks below judge them (their bars unchanged).
    if (pEvidenceWanted())
      pEvidencePrint('P1', {
        kind: 'fades',
        heardError: 'error' in heard ? heard.error.slice(0, 120) : null,
        fades: fadeSteps.map((fade, index) => ({
          silent: fade.silent.length,
          page: fade.sounds.map((sound) => offsetFacts(sound.role, sound.offsets)),
          heard:
            'fades' in heard
              ? (heard.fades[index]?.sounds.map((sound) => offsetFacts(sound.role, sound.readings)) ?? null)
              : null,
        })),
      });
    expect(begun, 'the actual encoded stream received the videos').toBe(true);
    expect(black, 'the encoded video has no black frame after its first video').toBe(0);
    expect(maxA).toBeGreaterThan(0.01);
    expect(maxB).toBeGreaterThan(0.01);
    expect(streamUnderflows, 'the stream page’s sound players are watched').not.toBeNull();
    expect(
      streamUnderflows,
      'the stream’s own sound players never run out of decoded sound while they play',
    ).toEqual([]);
    expect(
      longest,
      'both generated tones overlap continuously through the sound crossfade',
    ).toBeGreaterThanOrEqual(12);
    expect(streamSoundAhead.length, 'the stream page plays its own sound').toBeGreaterThan(0);
    for (const player of streamSoundAhead)
      expect(player, 'each stream sound player keeps a second of sound decoded ahead').toEqual({
        asked: '1',
        latencyHint: 1,
      });
    expect(fadeJumps, `stream sound never jumps during a fade behind picture decoding${note}`).toEqual([]);
    // QA22-FADE-1 (the owner: "Correct by speed"): a stream sound out of step in a fade is brought back by speed:
    // never silent in a jump, never more than ~0.1 s off its clock, and back within 0.05 s 1.5 s into the fade.
    expect(fadeSteps.length, 'every crossfade round had its two sounds’ clocks').toBe(3);
    for (const fade of fadeSteps) {
      expect(fade.silent, `no stream sound is still jumping (silent) at any moment of a fade${note}`).toEqual(
        [],
      );
      // Where the page's sampler saw a sound, the bounds hold; its floor is counted where the sound was heard (below).
      for (const sound of fade.sounds) {
        expect(
          Math.max(...sound.offsets.map((o) => Math.abs(o.ms))),
          `the ${sound.role} sound stays within ${String(FADE_MOST_OFF_MS)} ms of its clock through the fade`,
        ).toBeLessThanOrEqual(FADE_MOST_OFF_MS);
        expect(
          sound.offsets.filter((o) => o.t >= FADE_CLOSED_AFTER_MS && Math.abs(o.ms) > FADE_CLOSED_WITHIN_MS),
          `the ${sound.role} sound is back within ${String(FADE_CLOSED_WITHIN_MS)} ms of its clock ${String(FADE_CLOSED_AFTER_MS)} ms into the fade`,
        ).toEqual([]);
      }
    }
    // QA23-FADE-9 (the owner: "Read it from the recording (Rec.)"): the same strict bounds where each sound was heard,
    // read from the stream's recording by its position sweep, and the floor of 20 readings a sound a fade counted there
    // (where its gain is at least 0.1). The page's 50 ms sampler starved for 0.77-0.81 s at a fade's start on CI's
    // two-core Windows (a22-fadeprep-1125-084705-80663), while the sound itself stayed in step.
    expect(heard, `the stream recording’s position sweeps are read for every fade${note}`).not.toHaveProperty(
      'error',
    );
    const heardList = 'fades' in heard ? heard.fades : [];
    expect(
      heardList.length + pastEnd.length,
      'every crossfade that lies inside the recording is heard there (the rest past its end)',
    ).toBe(fadeSteps.length);
    for (const fade of heardList)
      for (const sound of fade.sounds) {
        expect(
          sound.readings.length,
          `the ${sound.role} sound is heard through the fade (read where its gain is at least 0.1)${note}`,
        ).toBeGreaterThanOrEqual(20);
        expect(
          Math.max(...sound.readings.map((r) => Math.abs(r.ms))),
          `the ${sound.role} sound is heard within ${String(FADE_MOST_OFF_MS)} ms of its clock through the fade${note}`,
        ).toBeLessThanOrEqual(FADE_MOST_OFF_MS);
        expect(
          sound.readings
            .filter((r) => r.t >= FADE_CLOSED_AFTER_MS && Math.abs(r.ms) > FADE_CLOSED_WITHIN_MS)
            .map((r) => ({ t: Math.round(r.t), ms: Math.round(r.ms) })),
          `the ${sound.role} sound is heard back within ${String(FADE_CLOSED_WITHIN_MS)} ms of its clock ${String(FADE_CLOSED_AFTER_MS)} ms into the fade${note}`,
        ).toEqual([]);
      }
    // Lead 2's QF-1: a crossfade's pictures are brought back by speed, not jumps, on the hall, LIVE and the stream's
    // page: none is frozen in a jump at any moment of a fade (CI's Windows, a22-fade-1124-103850-84620: 0.6 to 4.4 s of
    // each 2 s fade on a page; the Mac 13 to 230 ms).
    expect(
      pictureSeekProbes.every((probe) => probe?.installed),
      'native picture seek probes installed',
    ).toBe(true);
    expect(
      pictureSeekProbes.map((probe) => [probe?.errors, probe?.dropped]),
      'complete seek request observations',
    ).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(pictureJumps, 'the hall’s, LIVE’s and the stream page’s pictures are watched').not.toContain(null);
    expect(
      pictureFreezes,
      `no picture on the hall, LIVE or the stream’s page is frozen in a jump at any moment of a fade${note}`,
    ).toEqual([]);
    // S7: the stream's own two sounds cross by the engine's fade, as the hall's audio player's do in the crossfade case
    // (back since applyLevels reads the engine's time once for all its sounds: a22-fade-1124-103850-84601's one sample
    // of ~100 had the outgoing gain 63 ms stale, two reads split on a starved two-core runner, a22-review-fade R2-S3).
    for (const fade of fadeGains) {
      expect(
        fade.gains.length,
        'the stream sound page’s crossfade gains are seen through each fade',
      ).toBeGreaterThanOrEqual(10);
      let previous = -1;
      for (const frame of fade.gains) {
        const incoming = frame.gains[1] ?? -1;
        expect((frame.gains[0] ?? -1) + incoming, 'the two gains sum to one').toBeCloseTo(1, 2);
        expect(incoming, 'the incoming gain only rises').toBeGreaterThanOrEqual(previous - 0.001);
        expect(
          Math.abs(incoming - Math.max(0, Math.min(1, (frame.t - fade.at) / fade.durationMs))),
          `the incoming gain follows the engine’s fade (the sound page writes it every 50 ms)${note}`,
        ).toBeLessThanOrEqual(0.04);
        previous = incoming;
      }
    }
    const streamSoundPid = decoderProcesses.find((p) => p.role === 'stream sound')?.pid;
    expect(streamSoundPid).toBeGreaterThan(0);
    expect(streamSoundPid, 'sound has its own renderer and media thread').not.toBe(
      decoderProcesses.find((p) => p.role === 'stream')?.pid,
    );
    expect(await stream.locator('audio').count(), 'picture renderer owns no sound players').toBe(0);
    expect(soundPid).toBeGreaterThan(0);
    for (const page of audioPictureTracks) {
      expect(page.length, 'the generated video sounds are playing').toBeGreaterThan(0);
      for (const tracks of page) {
        expect(tracks.available, 'sound-only track selection is supported on this system').toBe(true);
        expect(tracks.videos).toBeGreaterThan(0);
        expect(tracks.selected, 'sound players select no pictures to decode').toBe(0);
      }
    }
    expect(
      soundDecodeTraces.map((trace) => trace.nextMarks > 0),
      'the media trace holds the mark LIVE set as it asked Next',
    ).not.toContain(false);
    expect(
      soundPictureDecodes,
      'the sound-only renderer does no picture decoding during the actual overlap',
    ).toBe(0);
  } finally {
    await retainCapture();
    if (running) {
      if (tracing && tracePath) {
        await running.app.evaluate(
          async ({ contentTracing }, path) => contentTracing.stopRecording(path),
          tracePath,
        );
        await info.attach('s5-drawing-trace.json', { path: tracePath, contentType: 'application/json' });
      }
      await retainCueDiagnostics(
        [running.hall, running.win, running.stream, running.audio, ...(soundRecord ? [soundRecord] : [])],
        info,
      );
    }
    receiver?.kill('SIGKILL');
    await running?.app.close();
    if (previousAffinity)
      powershell(`(Get-Process -Id ${String(process.pid)}).ProcessorAffinity=${previousAffinity}`);
  }
});
