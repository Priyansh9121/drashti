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
import { audioPage, backgroundTiming, dispatch, type Timing } from './time-bar-helpers';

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
 * - `screen+live`: one screen in a window on a pretend display, and LIVE beside it (both play it, as at a sabha).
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
): Promise<Played> {
  return page.evaluate(
    async ({ selector, fps, ms, inputs, timing }) => {
      const v = document.querySelector<HTMLVideoElement>(selector);
      if (!v) return { found: false };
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
      const onSeek = () => {
        seeks++;
        seekAt = performance.now();
        if (seekLog.length < 40)
          seekLog.push({
            atMs: Math.round(seekAt - t0),
            fromS: r3(shown),
            toS: r3(v.currentTime),
            tookMs: -1,
          });
      };
      const onSeeked = () => {
        const last = seekLog.at(-1);
        if (last && last.tookMs < 0) last.tookMs = Math.round(performance.now() - seekAt);
      };
      const onWait = () => {
        waits++;
        waitAt = performance.now();
        if (waitLog.length < 40)
          waitLog.push({ atMs: Math.round(waitAt - t0), atS: r3(v.currentTime), forMs: -1 });
      };
      const onPlaying = () => {
        const last = waitLog.at(-1);
        if (waitAt >= 0 && last && last.forMs < 0) last.forMs = Math.round(performance.now() - waitAt);
        waitAt = -1;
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
        requestAnimationFrame((t) => {
          keyed.push({ delayMs: Math.round(delayMs), toFrameMs: Math.round(t - at) });
        });
      };
      const durations: number[] = [];
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (entry.name === 'keydown') durations.push(Math.round(entry.duration));
      });
      if (inputs) {
        window.addEventListener('keydown', onKey, true);
        observer.observe({
          type: 'event',
          durationThreshold: 16,
          buffered: false,
        } as PerformanceObserverInit);
      }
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
          drawn.push(t);
          const off = offsetNow();
          if (off !== null) offsets.push(off);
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
      observer.disconnect();
      const q1 = v.getVideoPlaybackQuality();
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
    { selector, fps, ms, inputs, timing },
  );
}

interface Heard {
  found: boolean;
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
function measureSound(page: Page, selector: string, ms: number, timing: Timing): Promise<Heard> {
  return page.evaluate(
    async ({ selector, ms, timing }) => {
      const a = document.querySelector<HTMLMediaElement>(selector);
      if (!a) return { found: false };
      const t0 = performance.now();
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
      const onSeek = () => {
        seeks++;
        seekAt = performance.now();
        if (seekLog.length < 40)
          seekLog.push({
            atMs: Math.round(seekAt - t0),
            fromS: r3(last),
            toS: r3(a.currentTime),
            tookMs: -1,
          });
      };
      const onSeeked = () => {
        const s = seekLog.at(-1);
        if (s && s.tookMs < 0) s.tookMs = Math.round(performance.now() - seekAt);
      };
      const onWait = () => {
        waits++;
      };
      a.addEventListener('seeking', onSeek);
      a.addEventListener('seeked', onSeeked);
      a.addEventListener('waiting', onWait);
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
      const away = offsets.map((o) => Math.abs(o)).sort((x, y) => x - y);
      const signed = [...offsets].sort((x, y) => x - y);
      const at = (list: number[], q: number) =>
        list[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0;
      const share = (over: number) =>
        away.length > 0 ? Math.round((away.filter((o) => o > over).length / away.length) * 1000) / 10 : 0;
      return {
        found: true,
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
    { selector, ms, timing },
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

/**
 * The probe (lead's ask, 2026-12-02: seek cost apart from decode throughput): the same file played by a plain muted,
 * looping `<video>` of the test's own, in the same window and the same box as the app's player had, with nothing
 * keeping it in step, so no seek in its window (a 12 s clip, measured 2.5–10.5 s in, never wraps round). What this
 * computer decodes and shows of the file unasked. Test-only: added after the app's player has gone, removed after.
 */
const PROBE = 'video[data-video4k-probe]';

/** The app's player's file and box, to play the probe from. */
function probeSource(
  page: Page,
  selector: string,
): Promise<{ src: string; left: number; top: number; width: number; height: number } | null> {
  return page.evaluate((s) => {
    const v = document.querySelector<HTMLVideoElement>(s);
    const src = v ? v.currentSrc || v.getAttribute('src') : null;
    if (!v || !src) return null;
    const box = v.getBoundingClientRect();
    return { src, left: box.left, top: box.top, width: box.width, height: box.height };
  }, selector);
}

async function startProbe(
  page: Page,
  from: { src: string; left: number; top: number; width: number; height: number },
): Promise<boolean> {
  await page.evaluate((f) => {
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.dataset['video4kProbe'] = '';
    Object.assign(v.style, {
      position: 'fixed',
      left: `${String(f.left)}px`,
      top: `${String(f.top)}px`,
      width: `${String(f.width)}px`,
      height: `${String(f.height)}px`,
      objectFit: 'fill',
      zIndex: '2147483647',
      pointerEvents: 'none',
    });
    v.src = f.src;
    document.body.append(v);
    void v.play().catch(() => undefined);
  }, from);
  return playing(page, PROBE);
}

function stopProbe(page: Page): Promise<void> {
  return page.evaluate((s) => {
    for (const v of document.querySelectorAll<HTMLVideoElement>(s)) {
      v.pause();
      v.removeAttribute('src');
      v.load();
      v.remove();
    }
  }, PROBE);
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

    const run = async (config: 'live-only' | 'screen+live', screen: Page | null) => {
      const watched = screen ? await watchMedia(screen) : null;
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
        const cpu0 = await cpuNow(app);
        const t0 = Date.now();
        const [live, onScreen, heard] = await Promise.all([
          measure(win, LIVE_VIDEO(id), clip.fps, MEASURE_MS, true, timing),
          screen
            ? measure(screen, SCREEN_VIDEO(id), clip.fps, MEASURE_MS, false, timing)
            : Promise.resolve(null),
          measureSound(hearing, `audio[data-media-id="${id}"]`, MEASURE_MS, timing),
          presses(win, MEASURE_MS),
        ]);
        const cpu1 = await cpuNow(app);
        const wall = Date.now() - t0;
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
        const liveFrom = await probeSource(win, LIVE_VIDEO(id));
        const screenFrom = screen ? await probeSource(screen, SCREEN_VIDEO(id)) : null;
        expect((await dispatch(win, { type: 'clearLayer', layer: 'background' })).ok).toBe(true);
        await expect(win.locator(LIVE_VIDEO(id))).toHaveCount(0, { timeout: 15_000 });
        if (screen) await expect(screen.locator(SCREEN_VIDEO(id))).toHaveCount(0, { timeout: 15_000 });
        // The probe: the same file in the same windows and boxes, with no sync loop (PROBE).
        if (liveFrom) {
          const probed = new Set([...operator.seen.players.keys(), ...(watched?.seen.players.keys() ?? [])]);
          const [livePlaying, screenPlaying] = await Promise.all([
            startProbe(win, liveFrom),
            screen && screenFrom ? startProbe(screen, screenFrom) : Promise.resolve(null),
          ]);
          await letTimePass(win, SETTLE_MS, 'the probe plays this long before its measured window');
          const free = { startedAt: Date.now(), loop: true };
          const [probeLive, probeScreen] = await Promise.all([
            measure(win, PROBE, clip.fps, MEASURE_MS, false, free),
            screen && screenFrom
              ? measure(screen, PROBE, clip.fps, MEASURE_MS, false, free)
              : Promise.resolve(null),
          ]);
          // Its offsets are from nothing the app keeps (no engine clock): left out.
          const bare = (p: Played | null) => (p ? { ...p, sync: undefined } : null);
          console.log(
            `VIDEO4K ${JSON.stringify({
              kind: 'probe',
              config,
              key: clip.key,
              livePlays: livePlaying,
              screenPlays: screenPlaying,
              live: bare(probeLive),
              screen: bare(probeScreen),
              liveDecoders: decodersSince(operator.seen, probed),
              screenDecoders: watched ? decodersSince(watched.seen, probed) : null,
            })}`,
          );
          await Promise.all([stopProbe(win), screen ? stopProbe(screen) : Promise.resolve()]);
        }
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
    await operator.session.detach();
  } finally {
    await app.close();
  }
});
