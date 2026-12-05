import type { CDPSession, ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, statSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  setUpScreen,
} from './helpers';
import { testFfmpeg } from './stream-helpers';
import { audioPage, backgroundTiming, dispatch, snapshot, type Timing } from './time-bar-helpers';
import { cueReady } from './video-cue-helpers';
import type { CauseTraceController } from './video4k-cause-trace';
import { prepareCauseTrace } from './video4k-cause-trace';

/*
 * Owner item 6 (successor scope, video4k): a downloaded 4K or larger-than-1080p video lags in Drashti. This spec
 * measures it, the same way before and after a change, and decides nothing about the product by itself: each
 * measurement is one line on the test's output, `VIDEO4K {json}`, read from the CI job's log.
 *
 * The clips are made here by the bundled FFmpeg (nothing is committed): a moving test pattern with temporal noise and
 * a tone, 12 s, keyframes every 5 s, at bit rates like YouTube's downloads (VP9 and AV1 above 1080p, as yt-dlp picks
 * them for Drashti: src/main/links/youtube.ts) and a camera's or a phone's (H.264, HEVC). Each is imported through the
 * library, put up as the background (looping), and measured for MEASURE_MS:
 * - `live-only`: no screen set up, so the operator window's LIVE preview is the only place it plays;
 * - `screen+live`: one screen in a window on a pretend display, and LIVE beside it (both play it, as at a sabha; from
 *   s60-video4k2 LIVE's copy of a 2160p clip is held still there, `held`, and the screen decodes it alone);
 * - `cue+go` (B1): with that screen up, the H.264 and HEVC 2160p clips put up with Cue then Go. This row is a check,
 *   not a measurement: LIVE's copy is held still once its start at Go was shown, as one put up directly.
 * In every page that plays it: the decoder Chromium chose (CDP Media: kVideoDecoderName, kIsPlatformVideoDecoder),
 * the frames presented against the frame rate (requestVideoFrameCallback), getVideoPlaybackQuality's decoded and
 * dropped frames, the longest wait for a new frame and the time frozen, how far the media time moved against the clock,
 * the seeks and stalls (`seeking`, `waiting`), and the page's own frames. Per process: CPU seconds over the window
 * (app.getAppMetrics). In the operator window: Tab presses' time to the next frame (input to paint) while it plays.
 *
 * DRASHTI_TEST_GPU_COMPOSITING=enabled: Drashti treats the computer as one with a graphics chip, as the owner's are, so
 * no automatic 1080p lighter copy replaces the original (src/main/convert/proxy-service.ts, only on a computer whose
 * Chromium draws or decodes in software, or with two cores). CI's Windows still decodes and draws in software, and its
 * Mac is a virtual machine: the figures are CI's machines', not a mandir's, and are reported as such.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');
/**
 * A measurement of about ten minutes, not a check of the product: it runs when named (CI's quick check passes the specs
 * it was asked for in SPECS, .github/workflows/ci.yml) or with DRASHTI_E2E_VIDEO4K=1, never in the whole suite's parts.
 */
const named =
  (process.env['SPECS'] ?? '').includes('video4k-playback') || process.env['DRASHTI_E2E_VIDEO4K'] === '1';
test.skip(!named, 'A measurement: name it (a quick check) or set DRASHTI_E2E_VIDEO4K=1');

/** How long each case is measured (after it has played for SETTLE_MS). */
const MEASURE_MS = 8000;
const SETTLE_MS = 2500;
const SECONDS = 12;
// CI's existing exact named-spec env is the explicit opt-in on this never-merged scratch.
const DIAGNOSTIC =
  process.env['CI'] === 'true' &&
  (process.env['SPECS'] ?? '')
    .split(/\s+/u)
    .some((spec) => /^tests\/e2e\/video4k-playback\.spec\.ts(?::\d+)?$/u.test(spec));

type DiagnosticRow = (string | number | boolean | null)[];
interface DiagnosticContext {
  id: string;
  epoch: number;
  role: 'operator' | 'output' | 'sound';
}
interface DiagnosticLoafEntry extends PerformanceEntry {
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  firstUIEventTimestamp?: number;
  scripts?: {
    duration?: number;
    forcedStyleAndLayoutDuration?: number;
    invokerType?: string;
  }[];
}
interface DiagnosticLoafRow {
  start: number;
  end: number;
  duration: number;
  blockingDuration: number | null;
  renderStart: number | null;
  styleAndLayoutStart: number | null;
  firstUIEventTimestamp: number | null;
  observedAt: number;
  scripts: {
    known: boolean;
    total: number;
    retained: number;
    omitted: number;
    invalidAttributes: number;
    partial: boolean;
    durationMs: number | null;
    forcedStyleAndLayoutMs: number | null;
    invokerCounts: number[];
  };
}
interface DiagnosticTrace {
  version: number;
  collectorAt: number;
  clockUnexpected: number;
  context: DiagnosticContext;
  origin: number;
  armedAt: number;
  stoppedAt?: number;
  pageStartAt?: number | null;
  completion?: string;
  found: boolean;
  visibility: string;
  eventSupported: boolean;
  longTask: string;
  loaf: {
    state: 'unobserved' | 'unsupported' | 'observing' | 'error';
    absence: 'unknown';
    censoredAt: number | null;
    received: number;
    drained: number;
    late: number;
    errors: number;
    dropped: number;
    rows: DiagnosticLoafRow[];
  };
  gaps: DiagnosticRow[];
  deliveryGaps: DiagnosticRow[];
  delivery: {
    samples: number;
    over50: number;
    maxGapMs: number;
    preBlockTotalMs: number;
    preBlockMaxMs: number;
  };
  video: DiagnosticRow[];
  edges: DiagnosticRow[];
  events: DiagnosticRow[];
  states: {
    at: number;
    triggerAt: number;
    totalVideos: number;
    unpausedReady: number;
    players: DiagnosticRow[];
  }[];
  dropped: Record<'gaps' | 'video' | 'events' | 'states' | 'players' | 'deliveryGaps', number>;
  work: { totalMs: number; maxMs: number; finishMs: number; serializationMs: number };
}
interface DiagnosticCollector {
  media(name: string, event: Event, from: number): void;
  key(stamp: number, arrived: number, frame: number | null, frameEntry?: number): void;
  entries(entries: PerformanceEntry[]): void;
  frame(t: number, entry: number, afterBlock: number): void;
  stop(
    t: number,
    start: number | null,
    drawn: number[],
    calls: { now: number; presented: number; media: number }[],
    fps: number,
    ms: number,
  ): DiagnosticTrace;
}
type DiagnosticGlobal = typeof globalThis & {
  hevc5Diagnostic: (
    context: DiagnosticContext,
    media: HTMLMediaElement | null,
    armed: number,
  ) => DiagnosticCollector;
};

interface Clip {
  key: string;
  width: number;
  height: number;
  fps: number;
  /** As MediaCapabilities and canPlayType take it. */
  type: string;
  /** The encoder's arguments: the first this FFmpeg has. */
  video: string[][];
  /** Made only where Chromium plays it as it is (HEVC: Drashti converts it at import on a computer that cannot). */
  where?: NodeJS.Platform[];
}

const noise = (w: number, h: number, fps: number) =>
  `testsrc2=s=${String(w)}x${String(h)}:r=${String(fps)},noise=alls=10:allf=t+u,format=yuv420p`;

const vp9 = (kbps: number, tiles: number, fps: number) => [
  ...['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1'],
  ...['-tile-columns', String(tiles), '-b:v', `${String(kbps)}k`, '-g', String(fps * 5)],
];

const CLIPS: Clip[] = [
  {
    key: 'h264-1080p30',
    width: 1920,
    height: 1080,
    fps: 30,
    type: 'video/mp4; codecs="avc1.640028"',
    video: [['-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-b:v', '8M', '-g', '150']],
  },
  {
    key: 'h264-2160p30',
    width: 3840,
    height: 2160,
    fps: 30,
    type: 'video/mp4; codecs="avc1.640033"',
    video: [
      [
        ...['-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-level', '5.1'],
        ...['-b:v', '40M', '-maxrate', '50M', '-bufsize', '80M', '-g', '150'],
      ],
    ],
  },
  {
    key: 'vp9-1440p30',
    width: 2560,
    height: 1440,
    fps: 30,
    type: 'video/mp4; codecs="vp09.00.50.08"',
    video: [vp9(9000, 2, 30)],
  },
  {
    key: 'vp9-2160p30',
    width: 3840,
    height: 2160,
    fps: 30,
    type: 'video/mp4; codecs="vp09.00.51.08"',
    video: [vp9(18000, 3, 30)],
  },
  {
    key: 'vp9-2160p60',
    width: 3840,
    height: 2160,
    fps: 60,
    type: 'video/mp4; codecs="vp09.00.52.08"',
    video: [vp9(28000, 3, 60)],
  },
  {
    key: 'av1-2160p30',
    width: 3840,
    height: 2160,
    fps: 30,
    type: 'video/mp4; codecs="av01.0.12M.08"',
    video: [
      ['-c:v', 'libsvtav1', '-preset', '10', '-b:v', '12M', '-g', '150'],
      [
        '-c:v',
        'libaom-av1',
        '-usage',
        'realtime',
        // 9 at most in the Windows build CI's FFmpeg has (10 was refused: "Result too large", run 46806499425).
        '-cpu-used',
        '8',
        '-row-mt',
        '1',
        '-b:v',
        '12M',
        '-g',
        '150',
      ],
    ],
  },
  {
    key: 'hevc-2160p30',
    width: 3840,
    height: 2160,
    fps: 30,
    type: 'video/mp4; codecs="hvc1.1.6.L153.B0"',
    video: [
      [
        ...['-c:v', 'libx265', '-preset', 'ultrafast', '-b:v', '30M', '-tag:v', 'hvc1'],
        ...['-x265-params', 'log-level=error:keyint=150'],
      ],
    ],
    where: ['darwin'],
  },
];

/** Make a clip with the first encoder this FFmpeg has; FFmpeg's last words when none could. */
function make(dir: string, clip: Clip): { file: string; ms: number; bytes: number } | { error: string } {
  const file = join(dir, `Placeholder video4k ${clip.key}.mp4`);
  if (clip.where && !clip.where.includes(process.platform))
    return { error: `not made on ${process.platform}` };
  let error = '';
  for (const video of clip.video) {
    const started = Date.now();
    const r = spawnSync(
      ffmpeg ?? '',
      [
        ...['-hide_banner', '-loglevel', 'error', '-nostdin', '-y'],
        ...['-f', 'lavfi', '-i', noise(clip.width, clip.height, clip.fps)],
        ...['-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000'],
        ...['-t', String(SECONDS), ...video],
        ...['-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', file],
      ],
      { timeout: 600_000 },
    );
    if (r.status === 0) return { file, ms: Date.now() - started, bytes: statSync(file).size };
    error = r.stderr.toString().slice(-300) || `exit ${String(r.status)}`;
  }
  return { error };
}

/** Every Media player property the page's CDP reported, by player, and the decoder lines it logged. */
interface MediaWatch {
  players: Map<string, Record<string, string>>;
  messages: { player: string; text: string }[];
}

async function watchMedia(page: Page): Promise<{ session: CDPSession; seen: MediaWatch }> {
  const session = await page.context().newCDPSession(page);
  const seen: MediaWatch = { players: new Map(), messages: [] };
  session.on('Media.playerPropertiesChanged', (e) => {
    const p = seen.players.get(e.playerId) ?? {};
    for (const { name, value } of e.properties) p[name] = value;
    seen.players.set(e.playerId, p);
  });
  session.on('Media.playerMessagesLogged', (e) => {
    for (const m of e.messages)
      if (/decoder|decoding|hardware|accelerat/iu.test(m.message) && seen.messages.length < 400)
        seen.messages.push({ player: e.playerId, text: m.message.slice(0, 300) });
  });
  await session.send('Media.enable');
  return { session, seen };
}

/** The decoders of the players created since `before` (player ids), with their video track. */
function decodersSince(seen: MediaWatch, before: Set<string>) {
  return [...seen.players.entries()]
    .filter(([id, p]) => !before.has(id) && p['kVideoDecoderName'] !== undefined)
    .map(([id, p]) => ({
      decoder: p['kVideoDecoderName'] ?? '',
      platform: p['kIsPlatformVideoDecoder'] ?? '',
      tracks: (p['kVideoTracks'] ?? '').slice(0, 400),
      messages: seen.messages.filter((m) => m.player === id).map((m) => m.text),
    }));
}

interface CpuRow {
  pid: number;
  type: string;
  urls: string;
  seconds: number | null;
  percent: number;
}

/** Each process's CPU so far (cumulative seconds where Electron gives them) and what it holds. */
const cpuNow = (app: ElectronApplication): Promise<CpuRow[]> =>
  app.evaluate(({ app: a, webContents }) => {
    const owners = new Map<number, string[]>();
    for (const w of webContents.getAllWebContents()) {
      const pid = w.getOSProcessId();
      const url = w
        .getURL()
        .replace(/^.*\//u, '')
        .replace(/[?#].*$/u, '');
      owners.set(pid, [...(owners.get(pid) ?? []), url]);
    }
    return a.getAppMetrics().map((m) => ({
      pid: m.pid,
      type: m.type,
      urls: (owners.get(m.pid) ?? [m.serviceName ?? m.name ?? '']).join('+'),
      seconds: m.cpu.cumulativeCPUUsage ?? null,
      percent: Math.round(m.cpu.percentCPUUsage * 10) / 10,
    }));
  });

/** Cores each process used over the window: CPU seconds over wall seconds (or Electron's percent since the last read). */
function cpuOver(before: CpuRow[], after: CpuRow[], wallMs: number) {
  return after
    .map((a) => {
      const b = before.find((x) => x.pid === a.pid);
      const was = b?.seconds ?? null;
      const cores =
        a.seconds !== null && was !== null ? (a.seconds - was) / (wallMs / 1000) : a.percent / 100;
      return { type: a.type, urls: a.urls, cores: Math.round(cores * 100) / 100 };
    })
    .filter((r) => r.cores >= 0.02)
    .sort((x, y) => y.cores - x.cores);
}

interface Played {
  found: boolean;
  diag?: DiagnosticTrace;
  visibility?: string;
  elapsedMs?: number;
  callbacks?: number;
  presented?: number;
  expected?: number;
  presentedPct?: number;
  decoded?: number;
  dropped?: number;
  longestGapMs?: number;
  frozenMs?: number;
  stalls?: number;
  mediaRate?: number;
  seeks?: number;
  waits?: number;
  size?: string;
  /**
   * Held still (s60-video4k2): the operator window's copy of a picture of 3840 × 2160 or more while a screen of this
   * computer shows it (render/still-copy.ts): it decodes nothing, so its frames say nothing of the decoder.
   */
  held?: boolean;
  pageFrames?: number;
  pageLongestMs?: number;
  pageOver50?: number;
  inputs?: { delayMs: number; toFrameMs: number }[];
  eventDurations?: number[];
  /** Each seek: when (ms into the window), from the frame on screen to where (s), and how long it took to land. */
  seekLog?: { atMs: number; fromS: number; toS: number; tookMs: number }[];
  /** Each wait for data: when, where (s), and how long until it played again. */
  waitLog?: { atMs: number; atS: number; forMs: number }[];
  /**
   * How far the frame on screen was from where the engine's clock says (ms, + ahead), sampled at each of the page's
   * frames (freezes included): |offset| median, 95th percentile and worst, the signed median, and the share of samples
   * further out than 100 ms and than 250 ms (a picture's jump point, shared/media.ts PICTURE_LIMITS).
   */
  sync?: {
    samples: number;
    medianMs: number;
    p95Ms: number;
    maxMs: number;
    signedMedianMs: number;
    over100Pct: number;
    over250Pct: number;
  };
}

/**
 * Measure the background video `selector` for `ms` in the page: its frames and the page's, how far the frame on screen
 * is from the engine's clock (`timing`, worked out as every screen does: shared/media.ts playbackPosition, as
 * time-bar-helpers.ts offsetOf), and (with `inputs`) the time from each keydown to the page's next frame and the Event
 * Timing durations.
 */
function measure(
  page: Page,
  selector: string,
  fps: number,
  ms: number,
  inputs: boolean,
  timing: Timing,
  diagnosticContext: DiagnosticContext | null,
): Promise<Played> {
  return page.evaluate(
    async ({ selector, fps, ms, inputs, timing, diagnosticContext }) => {
      const v = document.querySelector<HTMLVideoElement>(selector);
      if (!v) {
        const diag = diagnosticContext
          ? (globalThis as DiagnosticGlobal).hevc5Diagnostic(diagnosticContext, null, performance.now())
          : undefined;
        return {
          found: false,
          ...(diag ? { diag: diag.stop(performance.now(), null, [], [], fps, ms) } : {}),
        };
      }
      const q0 = v.getVideoPlaybackQuality();
      const t0 = performance.now();
      const r3 = (s: number) => Math.round(s * 1000) / 1000;
      // The frame on screen (its media time), so a seek says where it jumped from.
      let shown = v.currentTime;
      let seeks = 0;
      let waits = 0;
      const seekLog: { atMs: number; fromS: number; toS: number; tookMs: number }[] = [];
      const waitLog: { atMs: number; atS: number; forMs: number }[] = [];
      let seekAt = 0;
      let waitAt = -1;
      let diagnostic: DiagnosticCollector | undefined;
      const onSeek = (event: Event) => {
        seeks++;
        seekAt = performance.now();
        if (seekLog.length < 40)
          seekLog.push({
            atMs: Math.round(seekAt - t0),
            fromS: r3(shown),
            toS: r3(v.currentTime),
            tookMs: -1,
          });
        diagnostic?.media('seeking', event, shown);
      };
      const onSeeked = (event: Event) => {
        const last = seekLog.at(-1);
        if (last && last.tookMs < 0) last.tookMs = Math.round(performance.now() - seekAt);
        diagnostic?.media('seeked', event, shown);
      };
      const onWait = (event: Event) => {
        waits++;
        waitAt = performance.now();
        if (waitLog.length < 40)
          waitLog.push({ atMs: Math.round(waitAt - t0), atS: r3(v.currentTime), forMs: -1 });
        diagnostic?.media('waiting', event, shown);
      };
      const onPlaying = (event: Event) => {
        const last = waitLog.at(-1);
        if (waitAt >= 0 && last && last.forMs < 0) last.forMs = Math.round(performance.now() - waitAt);
        waitAt = -1;
        diagnostic?.media('playing', event, shown);
      };
      v.addEventListener('seeking', onSeek);
      v.addEventListener('seeked', onSeeked);
      v.addEventListener('waiting', onWait);
      v.addEventListener('playing', onPlaying);
      const calls: { now: number; presented: number; media: number }[] = [];
      let on = true;
      const frame: VideoFrameRequestCallback = (now, meta) => {
        if (!on) return;
        calls.push({ now, presented: meta.presentedFrames, media: meta.mediaTime });
        shown = meta.mediaTime;
        v.requestVideoFrameCallback(frame);
      };
      v.requestVideoFrameCallback(frame);
      const keyed: { delayMs: number; toFrameMs: number }[] = [];
      const onKey = (e: KeyboardEvent) => {
        const at = e.timeStamp;
        const delayMs = performance.now() - at;
        diagnostic?.key(at, at + delayMs, null);
        requestAnimationFrame((t) => {
          const frameEntry = diagnostic ? performance.now() : 0;
          keyed.push({ delayMs: Math.round(delayMs), toFrameMs: Math.round(t - at) });
          diagnostic?.key(at, at + delayMs, t, frameEntry);
        });
      };
      const durations: number[] = [];
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (entry.name === 'keydown') durations.push(Math.round(entry.duration));
        diagnostic?.entries(list.getEntries());
      });
      if (inputs) {
        window.addEventListener('keydown', onKey, true);
        observer.observe({
          type: 'event',
          durationThreshold: 16,
          buffered: false,
        } as PerformanceObserverInit);
      }
      if (diagnosticContext)
        diagnostic = (globalThis as DiagnosticGlobal).hevc5Diagnostic(diagnosticContext, v, t0);
      // Where the frame on screen is against where the engine's clock says it should be now (s, + ahead).
      const offsets: number[] = [];
      const offsetNow = (): number | null => {
        if (!Number.isFinite(v.duration)) return null;
        const from0 = Math.min(v.duration, (timing.clip?.startMs ?? 0) / 1000);
        const to0 = Math.min(v.duration, (timing.clip?.endMs ?? v.duration * 1000) / 1000);
        const len = to0 - from0;
        const from = timing.seek ? Math.min(to0, Math.max(from0, timing.seek.toMs / 1000)) : from0;
        const elapsed = (Date.now() - (timing.seek ? timing.seek.at : timing.startedAt)) / 1000;
        const want =
          timing.loop && len > 0 ? from0 + ((from - from0 + elapsed) % len) : Math.min(from + elapsed, to0);
        const off = shown - want;
        return timing.loop && len > 0 ? ((((off + len / 2) % len) + len) % len) - len / 2 : off;
      };
      const drawn: number[] = [];
      const start = performance.now();
      await new Promise<void>((resolve) => {
        // The window ends at `ms` by the page's frames, or by a timer where the page draws none (hidden).
        const guard = setTimeout(() => resolve(), ms + 1000);
        const tick = (t: number) => {
          const entry = diagnostic ? performance.now() : 0;
          drawn.push(t);
          const off = offsetNow();
          if (off !== null) offsets.push(off);
          const afterBlock = diagnostic ? performance.now() : 0;
          diagnostic?.frame(t, entry, afterBlock);
          if (t - start >= ms) {
            clearTimeout(guard);
            resolve();
          } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      on = false;
      const elapsedMs = performance.now() - start;
      v.removeEventListener('seeking', onSeek);
      v.removeEventListener('seeked', onSeeked);
      v.removeEventListener('waiting', onWait);
      v.removeEventListener('playing', onPlaying);
      window.removeEventListener('keydown', onKey, true);
      const pending = diagnostic ? observer.takeRecords() : [];
      observer.disconnect();
      const q1 = v.getVideoPlaybackQuality();
      diagnostic?.entries(pending);
      const diag = diagnostic?.stop(start + elapsedMs, start, drawn, calls, fps, ms);
      const period = 1000 / fps;
      let longest = 0;
      let frozen = 0;
      let stalls = 0;
      let advance = 0;
      for (let i = 1; i < calls.length; i++) {
        const a = calls[i - 1];
        const b = calls[i];
        if (!a || !b) continue;
        const gap = b.now - a.now;
        longest = Math.max(longest, gap);
        if (gap > period * 2.5) {
          stalls++;
          frozen += gap - period;
        }
        const d = b.media - a.media;
        // A loop's turn (or a seek back) is not counted as time played.
        if (d > 0 && d < 1) advance += d;
      }
      const first = calls[0];
      const last = calls.at(-1);
      const span = first && last ? last.now - first.now : 0;
      const presented = first && last ? last.presented - first.presented : 0;
      const expected = (span / 1000) * fps;
      const pageGaps = drawn.slice(1).map((t, i) => t - (drawn[i] ?? t));
      const away = offsets.map((o) => Math.abs(o)).sort((a, b) => a - b);
      const signed = [...offsets].sort((a, b) => a - b);
      const at = (list: number[], q: number) =>
        list[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0;
      const share = (over: number) =>
        away.length > 0 ? Math.round((away.filter((o) => o > over).length / away.length) * 1000) / 10 : 0;
      return {
        found: true,
        ...(diag ? { diag } : {}),
        visibility: document.visibilityState,
        elapsedMs: Math.round(elapsedMs),
        callbacks: calls.length,
        presented,
        expected: Math.round(expected),
        presentedPct: expected > 0 ? Math.round((presented / expected) * 1000) / 10 : 0,
        decoded: q1.totalVideoFrames - q0.totalVideoFrames,
        dropped: q1.droppedVideoFrames - q0.droppedVideoFrames,
        longestGapMs: Math.round(longest),
        frozenMs: Math.round(frozen),
        stalls,
        mediaRate: span > 0 ? Math.round((advance / (span / 1000)) * 1000) / 1000 : 0,
        seeks,
        waits,
        size: `${String(v.videoWidth)}x${String(v.videoHeight)}`,
        held: v.dataset['heldStill'] === 'true',
        pageFrames: drawn.length,
        pageLongestMs: Math.round(Math.max(0, ...pageGaps)),
        pageOver50: pageGaps.filter((g) => g > 50).length,
        inputs: keyed,
        eventDurations: durations,
        seekLog,
        waitLog,
        sync: {
          samples: away.length,
          medianMs: Math.round(at(away, 0.5) * 1000),
          p95Ms: Math.round(at(away, 0.95) * 1000),
          maxMs: Math.round((away.at(-1) ?? 0) * 1000),
          signedMedianMs: Math.round(at(signed, 0.5) * 1000),
          over100Pct: share(0.1),
          over250Pct: share(0.25),
        },
      };
    },
    { selector, fps, ms, inputs, timing, diagnosticContext },
  );
}

interface Heard {
  found: boolean;
  diag?: DiagnosticTrace;
  tag?: string;
  /** How many of its pictures' tracks are selected (none: it decodes no picture); null where it has no such list. */
  videoTracksSelected?: number | null;
  seeks?: number;
  seekLog?: { atMs: number; fromS: number; toS: number; tookMs: number }[];
  waits?: number;
  sync?: Played['sync'];
}

/**
 * The sound window's player of the same file over the same window (audio/main.ts: audible, its pictures' tracks not
 * selected, render/audio-only-tracks.ts): its seeks and their landing times, and how far it is from the engine's clock,
 * sampled every 50 ms. A downloaded video has sound: whether that copy seeks as its 4K pictures do.
 */
function measureSound(
  page: Page,
  selector: string,
  ms: number,
  timing: Timing,
  diagnosticContext: DiagnosticContext | null,
): Promise<Heard> {
  return page.evaluate(
    async ({ selector, ms, timing, diagnosticContext }) => {
      const a = document.querySelector<HTMLMediaElement>(selector);
      if (!a) {
        const diag = diagnosticContext
          ? (globalThis as DiagnosticGlobal).hevc5Diagnostic(diagnosticContext, null, performance.now())
          : undefined;
        return { found: false, ...(diag ? { diag: diag.stop(performance.now(), null, [], [], 0, ms) } : {}) };
      }
      const t0 = performance.now();
      let diagnostic: DiagnosticCollector | undefined;
      const r3 = (x: number) => Math.round(x * 1000) / 1000;
      const tracks = (
        a as HTMLMediaElement & { videoTracks?: { length: number; [i: number]: { selected: boolean } } }
      ).videoTracks;
      let videoTracksSelected: number | null = null;
      if (tracks) {
        videoTracksSelected = Array.from(tracks).filter((track) => track.selected).length;
      }
      let last = a.currentTime;
      let seeks = 0;
      let waits = 0;
      let seekAt = 0;
      const seekLog: { atMs: number; fromS: number; toS: number; tookMs: number }[] = [];
      const onSeek = (event: Event) => {
        seeks++;
        seekAt = performance.now();
        if (seekLog.length < 40)
          seekLog.push({
            atMs: Math.round(seekAt - t0),
            fromS: r3(last),
            toS: r3(a.currentTime),
            tookMs: -1,
          });
        diagnostic?.media('seeking', event, last);
      };
      const onSeeked = (event: Event) => {
        const s = seekLog.at(-1);
        if (s && s.tookMs < 0) s.tookMs = Math.round(performance.now() - seekAt);
        diagnostic?.media('seeked', event, last);
      };
      const onWait = (event: Event) => {
        waits++;
        diagnostic?.media('waiting', event, last);
      };
      const onPlaying = (event: Event) => diagnostic?.media('playing', event, last);
      a.addEventListener('seeking', onSeek);
      a.addEventListener('seeked', onSeeked);
      a.addEventListener('waiting', onWait);
      if (diagnosticContext) {
        diagnostic = (globalThis as DiagnosticGlobal).hevc5Diagnostic(diagnosticContext, a, t0);
        a.addEventListener('playing', onPlaying);
      }
      const offsets: number[] = [];
      const offsetNow = (): number | null => {
        if (!Number.isFinite(a.duration) || a.paused) return null;
        const from0 = Math.min(a.duration, (timing.clip?.startMs ?? 0) / 1000);
        const to0 = Math.min(a.duration, (timing.clip?.endMs ?? a.duration * 1000) / 1000);
        const len = to0 - from0;
        const from = timing.seek ? Math.min(to0, Math.max(from0, timing.seek.toMs / 1000)) : from0;
        const elapsed = (Date.now() - (timing.seek ? timing.seek.at : timing.startedAt)) / 1000;
        const want =
          timing.loop && len > 0 ? from0 + ((from - from0 + elapsed) % len) : Math.min(from + elapsed, to0);
        const off = a.currentTime - want;
        return timing.loop && len > 0 ? ((((off + len / 2) % len) + len) % len) - len / 2 : off;
      };
      await new Promise<void>((resolve) => {
        const sample = setInterval(() => {
          if (!a.seeking) last = a.currentTime;
          const off = offsetNow();
          if (off !== null) offsets.push(off);
        }, 50);
        setTimeout(() => {
          clearInterval(sample);
          resolve();
        }, ms);
      });
      a.removeEventListener('seeking', onSeek);
      a.removeEventListener('seeked', onSeeked);
      a.removeEventListener('waiting', onWait);
      if (diagnostic) a.removeEventListener('playing', onPlaying);
      const diag = diagnostic?.stop(performance.now(), null, [], [], 0, ms);
      const away = offsets.map((o) => Math.abs(o)).sort((x, y) => x - y);
      const signed = [...offsets].sort((x, y) => x - y);
      const at = (list: number[], q: number) =>
        list[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0;
      const share = (over: number) =>
        away.length > 0 ? Math.round((away.filter((o) => o > over).length / away.length) * 1000) / 10 : 0;
      return {
        found: true,
        ...(diag ? { diag } : {}),
        tag: a.tagName.toLowerCase(),
        videoTracksSelected,
        seeks,
        seekLog,
        waits,
        sync: {
          samples: away.length,
          medianMs: Math.round(at(away, 0.5) * 1000),
          p95Ms: Math.round(at(away, 0.95) * 1000),
          maxMs: Math.round((away.at(-1) ?? 0) * 1000),
          signedMedianMs: Math.round(at(signed, 0.5) * 1000),
          over100Pct: share(0.1),
          over250Pct: share(0.25),
        },
      };
    },
    { selector, ms, timing, diagnosticContext },
  );
}

/** Tab presses in the operator window while it measures: one every 700 ms. */
async function presses(win: Page, ms: number): Promise<void> {
  const until = Date.now() + ms - 500;
  while (Date.now() < until) {
    await win.keyboard.press('Tab');
    await letTimePass(win, 700, 'the pace of the measured Tab presses');
  }
}

const LIVE_VIDEO = (id: string) =>
  `[data-testid="live-preview"] [data-layer="background"] video[data-media-id="${id}"]`;
const SCREEN_VIDEO = (id: string) => `[data-layer="background"] video[data-media-id="${id}"]`;

/** The video playing, presented, in this page (its first frame shown). */
async function playing(page: Page, selector: string): Promise<boolean> {
  try {
    await expect
      .poll(
        () =>
          page.evaluate((s) => {
            const v = document.querySelector<HTMLVideoElement>(s);
            return !!v && v.readyState >= 2 && !v.paused && v.currentTime > 0.2;
          }, selector),
        { timeout: 30_000 },
      )
      .toBe(true);
    return true;
  } catch {
    return false;
  }
}

test('4K and larger-than-1080p video: decoders, frames and the operator window, per codec (measurement)', async () => {
  test.setTimeout(1_500_000);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-video4k-'));
  const made = CLIPS.map((clip) => ({ clip, result: make(dir, clip) }));
  for (const { clip, result } of made)
    console.log(
      `VIDEO4K ${JSON.stringify({ kind: 'clip', key: clip.key, ...('error' in result ? result : { ms: result.ms, mb: Math.round(result.bytes / 1e5) / 10 }) })}`,
    );
  const { app } = await launchApp({
    DRASHTI_WINDOWED_OUTPUTS: '1',
    DRASHTI_EXTRA_DISPLAYS: '1',
    DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
  });
  let causeTrace: CauseTraceController | undefined;
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const machine = await app.evaluate(async ({ app: a }) => {
      const info = (await a.getGPUInfo('complete')) as {
        gpuDevice?: { vendorId?: number; deviceId?: number; active?: boolean }[];
        auxAttributes?: Record<string, unknown>;
        videoDecoding?: unknown;
      };
      const aux = info.auxAttributes ?? {};
      return {
        platform: process.platform,
        arch: process.arch,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        features: a.getGPUFeatureStatus(),
        gpu: (info.gpuDevice ?? []).map(
          (d) => `${String(d.vendorId)}:${String(d.deviceId)}${d.active ? '*' : ''}`,
        ),
        renderer: typeof aux['glRenderer'] === 'string' ? aux['glRenderer'] : '',
        decodeProfiles: JSON.stringify(
          aux['videoDecodeAcceleratorSupportedProfile'] ?? info.videoDecoding ?? null,
        ).slice(0, 2000),
      };
    });
    console.log(`VIDEO4K ${JSON.stringify({ kind: 'machine', cores: cpus().length, ...machine })}`);
    const files = made.flatMap(({ result }) => ('file' in result ? [result.file] : []));
    const ids = await importAndGetIds(win, files);
    const clips = made.flatMap(({ clip, result }) => {
      if (!('file' in result)) return [];
      const id = ids[files.indexOf(result.file)] ?? '';
      return id ? [{ clip, id }] : [];
    });
    expect(clips.length).toBeGreaterThan(0);
    // The import's own work on them (its details, its stills) ends before the first case is measured.
    await letTimePass(win, 5000, 'the import’s work on the clips settles before measuring');
    // What this Chromium says of each kind, before it plays any.
    for (const clip of CLIPS) {
      const said = await win.evaluate(
        async (c) => {
          const can = document.createElement('video').canPlayType(c.type);
          try {
            const info = await navigator.mediaCapabilities.decodingInfo({
              type: 'file',
              video: {
                contentType: c.type,
                width: c.width,
                height: c.height,
                bitrate: 20_000_000,
                framerate: c.fps,
              },
            });
            return {
              can,
              supported: info.supported,
              smooth: info.smooth,
              powerEfficient: info.powerEfficient,
            };
          } catch (error) {
            return { can, error: String(error) };
          }
        },
        { type: clip.type, width: clip.width, height: clip.height, fps: clip.fps },
      );
      console.log(`VIDEO4K ${JSON.stringify({ kind: 'capabilities', key: clip.key, ...said })}`);
    }
    const operator = await watchMedia(win);
    const hearing = await audioPage(app);
    if (DIAGNOSTIC) causeTrace = await prepareCauseTrace(app, win, hearing, dir);

    const run = async (config: 'live-only' | 'screen+live', screen: Page | null) => {
      const watched = screen ? await watchMedia(screen) : null;
      // One-time setup outside all case windows; measured callbacks make no page RPCs.
      if (DIAGNOSTIC)
        await Promise.all(
          [win, hearing, ...(screen ? [screen] : [])].map((page) => page.evaluate(installDiagnostic)),
        );
      for (const { clip, id } of clips) {
        const before = new Set([...operator.seen.players.keys(), ...(watched?.seen.players.keys() ?? [])]);
        const up = await dispatch(win, {
          type: 'setBackground',
          background: { kind: 'media', mediaId: id, media: 'video', fit: 'fill', loop: true },
        });
        const row: Record<string, unknown> = { kind: 'case', config, key: clip.key };
        if (!up.ok) {
          console.log(`VIDEO4K ${JSON.stringify({ ...row, refused: up.message })}`);
          continue;
        }
        const livePlays = await playing(win, LIVE_VIDEO(id));
        const screenPlays = screen ? await playing(screen, SCREEN_VIDEO(id)) : null;
        await letTimePass(win, SETTLE_MS, 'it plays this long before the measured window');
        const timing = await backgroundTiming(win);
        await causeTrace?.begin(
          config,
          clip.key,
          `${test.info().repeatEachIndex}:${test.info().retry}:${config}:${clip.key}`,
          screen,
        );
        const cpu0 = await cpuNow(app);
        const t0 = Date.now();
        const context = (role: DiagnosticContext['role']): DiagnosticContext | null =>
          DIAGNOSTIC
            ? {
                id: `${test.info().repeatEachIndex}:${test.info().retry}:${config}:${clip.key}`,
                epoch: t0,
                role,
              }
            : null;
        const [live, onScreen, heard] = await Promise.all([
          measure(win, LIVE_VIDEO(id), clip.fps, MEASURE_MS, true, timing, context('operator')),
          screen
            ? measure(screen, SCREEN_VIDEO(id), clip.fps, MEASURE_MS, false, timing, context('output'))
            : Promise.resolve(null),
          measureSound(hearing, `audio[data-media-id="${id}"]`, MEASURE_MS, timing, context('sound')),
          presses(win, MEASURE_MS),
        ]);
        const cpu1 = await cpuNow(app);
        const wall = Date.now() - t0;
        const traces = [live.diag, onScreen?.diag, heard.diag];
        delete live.diag;
        if (onScreen) delete onScreen.diag;
        delete heard.diag;
        console.log(
          `VIDEO4K ${JSON.stringify({
            ...row,
            livePlays,
            screenPlays,
            live,
            screen: onScreen,
            sound: heard,
            cpu: cpuOver(cpu0, cpu1, wall),
            liveDecoders: decodersSince(operator.seen, before),
            screenDecoders: watched ? decodersSince(watched.seen, before) : null,
          })}`,
        );
        if (DIAGNOSTIC) flushDiagnostics(traces);
        await causeTrace?.end(
          `${test.info().repeatEachIndex}:${test.info().retry}:${config}:${clip.key}`,
          screen ? traces : [traces[0], traces[2]],
        );
        expect((await dispatch(win, { type: 'clearLayer', layer: 'background' })).ok).toBe(true);
        await expect(win.locator(LIVE_VIDEO(id))).toHaveCount(0, { timeout: 15_000 });
      }
      await watched?.session.detach();
    };

    await run('live-only', null);
    await setUpScreen(win, 'Main Hall', 1);
    await expect.poll(() => outputPages(app).length).toBe(1);
    const [screen] = outputPages(app);
    if (!screen) throw new Error('no screen');
    await outputReady(screen);
    await run('screen+live', screen);
    // B1: a cued picture is LIVE's own until its start at Go was shown on the page (still-copy.ts cueStillPending);
    // then it is held as one put up directly, and the screen alone decodes it. Before, a cued 4K decoded in LIVE
    // beside the screen for its whole length.
    const cued = clips.filter(({ clip }) => clip.key === 'h264-2160p30' || clip.key === 'hevc-2160p30');
    for (const { clip, id } of cued) {
      expect((await dispatch(win, { type: 'cueVideo', mediaId: id })).ok).toBe(true);
      await cueReady(win);
      const cue = (await snapshot(win)).videoCue;
      if (!cue) throw new Error('No video cue');
      expect((await dispatch(win, { type: 'goVideoCue', cueId: cue.id })).ok).toBe(true);
      const screenPlays = await playing(screen, SCREEN_VIDEO(id));
      // LIVE's cued picture itself, by its cue.
      const live = win.locator(`${LIVE_VIDEO(id)}[data-cue-id="${cue.id}"]`);
      let held = true;
      try {
        await expect(live).toHaveAttribute('data-held-still', 'true', { timeout: 10_000 });
      } catch {
        held = false;
      }
      console.log(
        `VIDEO4K ${JSON.stringify({ kind: 'case', config: 'cue+go', key: clip.key, screenPlays, held })}`,
      );
      expect(screenPlays, `${clip.key}: the screen plays it`).toBe(true);
      expect(held, `${clip.key}: LIVE holds it still once its start at Go was shown`).toBe(true);
      expect((await dispatch(win, { type: 'clearLayer', layer: 'background' })).ok).toBe(true);
      await expect(win.locator(LIVE_VIDEO(id))).toHaveCount(0, { timeout: 15_000 });
    }
    await causeTrace?.report();
    await operator.session.detach();
  } finally {
    await causeTrace?.cleanup();
    await causeTrace?.report();
    await app.close();
  }
});

/** Self-contained for Playwright serialization; it does not patch media/browser prototypes. */
function installDiagnostic(): void {
  (globalThis as DiagnosticGlobal).hevc5Diagnostic = (context, media, armed) => {
    const origin = performance.timeOrigin;
    const at = (t: number) => origin - context.epoch + t;
    const trace: DiagnosticTrace = {
      version: 3,
      context,
      origin,
      armedAt: at(armed),
      collectorAt: at(performance.now()),
      clockUnexpected: 0,
      found: !!media,
      visibility: document.visibilityState,
      eventSupported: PerformanceObserver.supportedEntryTypes.includes('event'),
      longTask: 'unobserved',
      loaf: {
        state: 'unobserved',
        absence: 'unknown',
        censoredAt: null,
        received: 0,
        drained: 0,
        late: 0,
        errors: 0,
        dropped: 0,
        rows: [],
      },
      gaps: [],
      deliveryGaps: [],
      delivery: { samples: 0, over50: 0, maxGapMs: 0, preBlockTotalMs: 0, preBlockMaxMs: 0 },
      video: [],
      edges: [],
      events: [],
      states: [],
      dropped: { gaps: 0, video: 0, events: 0, states: 0, players: 0, deliveryGaps: 0 },
      work: { totalMs: 0, maxMs: 0, finishMs: 0, serializationMs: 0 },
    };
    let active = true;
    let previous: number | null = null;
    let previousEntry: number | null = null;
    let previousAfterBlock = 0;
    let frameIndex = 0;
    const checkStamp = (stamp: number, observed: number) => {
      if (!Number.isFinite(stamp) || stamp < 0 || stamp > observed + 1) trace.clockUnexpected++;
    };
    const ids = new WeakMap<HTMLMediaElement, number>();
    let nextId = 0;
    const work = (read: () => void) => {
      const began = performance.now();
      read();
      const took = performance.now() - began;
      trace.work.totalMs += took;
      trace.work.maxMs = Math.max(trace.work.maxMs, took);
    };
    const push = (kind: 'gaps' | 'video' | 'events' | 'deliveryGaps', row: DiagnosticRow) => {
      if (trace[kind].length < (kind === 'events' ? 512 : 256)) trace[kind].push(row);
      else trace.dropped[kind]++;
    };
    const state = (t: number): number | null => {
      if (trace.states.length >= 258) {
        trace.dropped.states++;
        return null;
      }
      const chosen: HTMLMediaElement[] = media ? [media] : [];
      const videos = media ? document.querySelectorAll<HTMLVideoElement>('video') : [];
      let represented = 0;
      for (const v of videos) {
        if (v === media) represented++;
        else if (chosen.length < 8) {
          chosen.push(v);
          represented++;
        }
      }
      trace.dropped.players += videos.length - represented;
      const players = chosen.map((v): DiagnosticRow => {
        let id = ids.get(v);
        if (id === undefined) {
          id = nextId++;
          ids.set(v, id);
        }
        return [
          id,
          v === media,
          v.tagName,
          v.paused,
          v.dataset['heldStill'] === 'true',
          v.seeking,
          v.ended,
          v.readyState,
          v.currentTime,
          v instanceof HTMLVideoElement ? v.videoWidth : 0,
          v instanceof HTMLVideoElement ? v.videoHeight : 0,
        ];
      });
      trace.states.push({
        at: at(performance.now()),
        triggerAt: at(t),
        totalVideos: videos.length,
        unpausedReady: chosen.filter(
          (v) => v.tagName === 'VIDEO' && !v.paused && !v.ended && v.readyState >= 2,
        ).length,
        players,
      });
      return trace.states.length - 1;
    };
    const entries = (items: PerformanceEntry[]) => {
      if (!active) return;
      work(() => {
        const now = performance.now();
        const observed = at(now);
        for (const entry of items) {
          checkStamp(entry.startTime, now);
          if (entry.entryType === 'longtask')
            push('events', [
              'longtask',
              at(entry.startTime),
              entry.duration,
              at(entry.startTime + entry.duration),
              observed,
            ]);
          else if (entry.entryType === 'event' && entry.name === 'keydown') {
            const e = entry as PerformanceEventTiming;
            push('events', [
              'eventTiming',
              at(e.startTime),
              e.duration,
              e.processingStart > 0 ? at(e.processingStart) : null,
              e.processingEnd > 0 ? at(e.processingEnd) : null,
              e.interactionId,
              observed,
            ]);
          }
        }
      });
    };
    let longTask: PerformanceObserver | null = null;
    if (media && PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      try {
        longTask = new PerformanceObserver((list) => entries(list.getEntries()));
        longTask.observe({ type: 'longtask', buffered: false });
        trace.longTask = 'observing';
      } catch {
        trace.longTask = 'error';
        longTask?.disconnect();
        longTask = null;
      }
    } else if (media) trace.longTask = 'unsupported';
    let loafActive = true;
    let loafObserver: PerformanceObserver | null = null;
    // Fixed bucket order; never retain an invoker, source location, or object reference.
    const loafInvokerTypes = [
      'user-callback',
      'event-listener',
      'resolve-promise',
      'reject-promise',
      'classic-script',
      'module-script',
    ];
    const loafEntries = (items: PerformanceEntry[], drained = false) => {
      if (!loafActive) {
        trace.loaf.late += items.length;
        return;
      }
      trace.loaf.received += items.length;
      if (drained) trace.loaf.drained += items.length;
      if (!items.length) return;
      if (trace.loaf.rows.length >= 128) {
        trace.loaf.dropped += items.length;
        return;
      }
      const observed = performance.now();
      for (let i = 0; i < items.length; i++) {
        if (trace.loaf.rows.length >= 128) {
          trace.loaf.dropped += items.length - i;
          break;
        }
        try {
          const e: DiagnosticLoafEntry | undefined = items[i];
          if (
            e?.entryType !== 'long-animation-frame' ||
            !Number.isFinite(e.startTime) ||
            e.startTime < 0 ||
            !Number.isFinite(e.duration) ||
            e.duration < 0 ||
            !Number.isFinite(e.startTime + e.duration)
          ) {
            trace.loaf.errors++;
            trace.loaf.dropped++;
            continue;
          }
          if (
            e.startTime > observed + 1 ||
            Math.abs(e.startTime + e.duration - e.startTime - e.duration) > 0.000001
          ) {
            trace.loaf.errors++;
            trace.loaf.dropped++;
            continue;
          }
          const optional = (value: number | undefined, timestamp: boolean): number | null => {
            if (value === undefined) return null;
            if (!Number.isFinite(value) || value < 0) {
              trace.loaf.errors++;
              return null;
            }
            return timestamp ? (value === 0 ? null : at(value)) : value;
          };
          const knownScripts = Array.isArray(e.scripts);
          const scripts = knownScripts ? (e.scripts ?? []) : [];
          const retained = Math.min(scripts.length, 16);
          let invalidAttributes = knownScripts ? 0 : 1;
          let durationMs: number | null = 0;
          let forcedStyleAndLayoutMs: number | null = 0;
          const invokerCounts = [0, 0, 0, 0, 0, 0, 0];
          const scriptNumber = (value: number | undefined): number => {
            if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
            invalidAttributes++;
            return 0;
          };
          for (let j = 0; j < retained; j++) {
            const script = scripts[j];
            const duration = scriptNumber(script?.duration);
            const forced = scriptNumber(script?.forcedStyleAndLayoutDuration);
            if (durationMs !== null) {
              if (Number.isFinite(durationMs + duration)) durationMs += duration;
              else {
                durationMs = null;
                invalidAttributes++;
              }
            }
            if (forcedStyleAndLayoutMs !== null) {
              if (Number.isFinite(forcedStyleAndLayoutMs + forced)) forcedStyleAndLayoutMs += forced;
              else {
                forcedStyleAndLayoutMs = null;
                invalidAttributes++;
              }
            }
            const found = loafInvokerTypes.indexOf(script?.invokerType ?? '');
            const bucket = found >= 0 ? found : 6;
            invokerCounts[bucket] = (invokerCounts[bucket] ?? 0) + 1;
          }
          trace.loaf.errors += invalidAttributes;
          const start = at(e.startTime);
          const end = at(e.startTime + e.duration);
          const blockingDuration = optional(e.blockingDuration, false);
          const renderStart = optional(e.renderStart, true);
          const styleAndLayoutStart = optional(e.styleAndLayoutStart, true);
          if (blockingDuration !== null && blockingDuration > e.duration) trace.loaf.errors++;
          if (renderStart !== null && (renderStart < start || renderStart > end)) trace.loaf.errors++;
          if (
            styleAndLayoutStart !== null &&
            (styleAndLayoutStart < (renderStart ?? start) || styleAndLayoutStart > end)
          )
            trace.loaf.errors++;
          trace.loaf.rows.push({
            start,
            end,
            duration: e.duration,
            blockingDuration,
            renderStart,
            styleAndLayoutStart,
            firstUIEventTimestamp: optional(e.firstUIEventTimestamp, true),
            observedAt: at(observed),
            scripts: {
              known: knownScripts,
              total: scripts.length,
              retained,
              omitted: scripts.length - retained,
              invalidAttributes,
              partial: scripts.length > retained || invalidAttributes > 0,
              durationMs,
              forcedStyleAndLayoutMs,
              invokerCounts,
            },
          });
        } catch {
          trace.loaf.errors++;
          trace.loaf.dropped++;
        }
      }
    };
    if (media instanceof HTMLVideoElement) {
      try {
        if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
          loafObserver = new PerformanceObserver((list) => {
            try {
              loafEntries(list.getEntries());
            } catch {
              trace.loaf.errors++;
              trace.loaf.state = 'error';
            }
          });
          loafObserver.observe({ type: 'long-animation-frame', buffered: false });
          trace.loaf.state = 'observing';
        } else trace.loaf.state = 'unsupported';
      } catch {
        trace.loaf.state = 'error';
        trace.loaf.errors++;
        try {
          loafObserver?.disconnect();
        } catch {
          trace.loaf.errors++;
        }
        loafObserver = null;
      }
    }
    const onVisibility = () => {
      if (active) work(() => push('events', ['visibility', at(performance.now()), document.visibilityState]));
    };
    if (media) document.addEventListener('visibilitychange', onVisibility);
    work(() => {
      state(armed);
    });
    return {
      media(name, event, from) {
        if (active)
          work(() => {
            const now = performance.now();
            checkStamp(event.timeStamp, now);
            push('events', [
              name,
              event.timeStamp,
              at(event.timeStamp),
              at(now),
              from,
              media?.currentTime ?? null,
            ]);
          });
      },
      key(stamp, arrived, frame, frameEntry) {
        if (active)
          work(() => {
            checkStamp(stamp, arrived);
            push('events', [
              frame === null ? 'keydown' : 'keyFrame',
              stamp,
              at(stamp),
              at(arrived),
              frame === null ? null : at(frame),
              typeof frameEntry === 'number' ? at(frameEntry) : null,
            ]);
          });
      },
      entries,
      frame(t, entry, afterBlock) {
        if (!active) return;
        if (previous !== null && t - previous > 50) {
          const from = previous;
          if (trace.gaps.length < 256)
            work(() => {
              const observed = performance.now();
              push('gaps', [
                at(from),
                at(t),
                t - from,
                at(observed),
                state(observed),
                frameIndex - 1,
                frameIndex,
              ]);
            });
          else trace.dropped.gaps++;
        }
        // Separate callback-entry cadence from the browser-supplied frame timestamp.
        const blockMs = afterBlock - entry;
        if (!Number.isFinite(entry) || !Number.isFinite(afterBlock) || blockMs < 0) trace.clockUnexpected++;
        trace.delivery.samples++;
        trace.delivery.preBlockTotalMs += blockMs;
        trace.delivery.preBlockMaxMs = Math.max(trace.delivery.preBlockMaxMs, blockMs);
        if (previousEntry !== null) {
          const gap = entry - previousEntry;
          if (gap < 0) trace.clockUnexpected++;
          trace.delivery.maxGapMs = Math.max(trace.delivery.maxGapMs, gap);
          if (gap > 50) {
            trace.delivery.over50++;
            if (previous === null) trace.clockUnexpected++;
            push('deliveryGaps', [
              at(previousEntry),
              at(entry),
              gap,
              at(previousAfterBlock),
              at(afterBlock),
              previous === null ? null : at(previous),
              at(t),
              frameIndex - 1,
              frameIndex,
            ]);
          }
        }
        previousEntry = entry;
        previousAfterBlock = afterBlock;
        previous = t;
        frameIndex++;
      },
      stop(t, start, drawn, calls, fps, ms) {
        const began = performance.now();
        entries(longTask?.takeRecords() ?? []);
        longTask?.disconnect();
        trace.loaf.censoredAt = at(t);
        try {
          if (loafObserver) loafEntries(loafObserver.takeRecords(), true);
        } catch {
          trace.loaf.errors++;
          trace.loaf.state = 'error';
        }
        loafActive = false;
        try {
          loafObserver?.disconnect();
        } catch {
          trace.loaf.errors++;
          trace.loaf.state = 'error';
        }
        if (media) document.removeEventListener('visibilitychange', onVisibility);
        active = false;
        work(() => {
          state(t);
        });
        trace.stoppedAt = at(t);
        trace.pageStartAt = start === null ? null : at(start);
        trace.completion = !media
          ? 'missing'
          : start === null
            ? 'audio-timer'
            : (drawn.at(-1) ?? -Infinity) - start >= ms
              ? 'rAF'
              : 'guard';
        if (start !== null) {
          const first = drawn[0],
            last = drawn.at(-1);
          trace.edges.push([
            first === undefined ? 'noFrames' : first < start ? 'firstBeforeStart' : 'leading',
            at(start),
            at(first ?? t),
            (first ?? t) - start,
          ]);
          if (last !== undefined) trace.edges.push(['rightCensored', at(last), at(t), t - last]);
        }
        for (let i = 1; i < calls.length; i++) {
          const a = calls[i - 1],
            b = calls[i];
          if (a && b && b.now - a.now > (1000 / fps) * 2.5)
            push('video', [at(a.now), at(b.now), b.now - a.now, a.media, b.media, b.presented - a.presented]);
        }
        trace.work.finishMs = performance.now() - began;
        return trace;
      },
    };
  };
}

/** Printing and byte-budget pruning happen after every page and CPU window ends. */
function flushDiagnostics(traces: (DiagnosticTrace | undefined)[]): void {
  const lines: string[] = [];
  for (const trace of traces) {
    if (!trace) continue;
    const began = performance.now();
    let json = JSON.stringify(trace);
    // Leave ample room below 128 KiB/page for timing metadata and generated chunk headers.
    while (Buffer.byteLength(json) > 110 * 1024) {
      // Remove new frame summaries before the older diagnostic arrays.
      if (trace.loaf.rows.length) {
        trace.loaf.rows.pop();
        trace.loaf.dropped++;
        json = JSON.stringify(trace);
        continue;
      }
      const kind = (['events', 'video', 'states', 'gaps', 'deliveryGaps'] as const).find(
        (key) => trace[key].length > 0,
      );
      if (!kind) {
        json = JSON.stringify({ context: trace.context, outputError: 'metadata-budget' });
        break;
      }
      trace[kind].pop();
      trace.dropped[kind]++;
      json = JSON.stringify(trace);
    }
    if (!json.includes('"outputError"')) {
      trace.work.serializationMs = performance.now() - began;
      json = JSON.stringify(trace);
    }
    const count = Math.ceil(json.length / 6000);
    for (let i = 0; i < count; i++)
      lines.push(
        `VIDEO4K_TRACE ${trace.context.id} ${trace.context.role} ${String(i + 1)}/${String(count)} ${json.slice(i * 6000, (i + 1) * 6000)}`,
      );
  }
  if (lines.length) console.log(lines.join('\n'));
}
