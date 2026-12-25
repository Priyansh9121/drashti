import { app, type WebContents } from 'electron';
import { execFileSync } from 'node:child_process';
import { STREAM_PRESETS } from '../../shared/stream/stream';
import { SYSTEM_HELPERS } from '../system/helper-paths';
import { powershellEnv, powershellPath } from '../system/powershell';
import type { StreamService } from './stream-service';

/*
 * For the hand-run performance check (DRASHTI_SELFTEST=performance with
 * DRASHTI_PERF_STREAM=<rtmp address>): stream and record while the slide
 * changes are measured, so streaming can be seen not to slow the hall's
 * screens, and say how much of the computer the whole of Drashti and its
 * FFmpeg used meanwhile. Only ever to an address on this computer, with a
 * made-up key. With DRASHTI_PERF_STREAM_ALSO (Session 28), to a second place
 * on this computer too, as Several platforms does.
 */

const PERF_KEY = 'test-made-up-key-perf-0000';
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * CPU seconds used so far by FFmpeg processes started by this app: `ps` on macOS and Linux, Windows'
 * own process list through PowerShell on Windows (Session 31, so the limiter's cost shows there too).
 */
export function ffmpegCpuSeconds(platform: NodeJS.Platform = process.platform): number | null {
  if (platform === 'win32') return windowsFfmpegCpuSeconds();
  try {
    const rows = execFileSync(SYSTEM_HELPERS.ps, ['-A', '-o', 'ppid=,time=,comm='])
      .toString()
      .trim()
      .split('\n');
    const ours = new Set(app.getAppMetrics().map((m) => m.pid));
    let total = 0;
    for (const row of rows) {
      const [ppid = '', time = '', ...comm] = row.trim().split(/\s+/u);
      if (!ours.has(Number(ppid)) || !comm.join(' ').includes('ffmpeg')) continue;
      const parts = time.split(':').map(Number);
      total += parts.reduce((s, p) => s * 60 + p, 0);
    }
    return total;
  } catch {
    return null;
  }
}

/** Windows: each ffmpeg.exe's parent and CPU time (100 ns units), from Win32_Process. */
function windowsFfmpegCpuSeconds(): number | null {
  try {
    const rows = execFileSync(
      powershellPath(),
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        'Get-CimInstance Win32_Process -Filter "Name=\'ffmpeg.exe\'" | ForEach-Object { "$($_.ParentProcessId) $($_.KernelModeTime + $_.UserModeTime)" }',
      ],
      { env: powershellEnv(), timeout: 15_000, windowsHide: true },
    )
      .toString()
      .trim()
      .split('\n');
    const ours = new Set(app.getAppMetrics().map((m) => m.pid));
    let total = 0;
    for (const row of rows) {
      const [ppid = '', time = ''] = row.trim().split(/\s+/u);
      if (ours.has(Number(ppid))) total += Number(time) / 1e7;
    }
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

const appCpuSeconds = () => app.getAppMetrics().reduce((s, m) => s + (m.cpu.cumulativeCPUUsage ?? 0), 0);

export interface PerfStream {
  /** What it was like while measured. */
  summary(): string;
  stop(): Promise<void>;
}

export async function startPerfStream(
  stream: StreamService,
  operator: WebContents,
  url: string,
  folder: string,
  /** A second place on this computer (Several platforms), or null. */
  also: string | null = null,
  /** DRASHTI_PERF_ZOOM (Session 48): the window for Zoom open while it streams, or null. */
  zoom: { open(): void } | null = null,
): Promise<PerfStream> {
  stream.watchPreview(operator, true);
  zoom?.open();
  for (let i = 0; i < 100; i++) {
    const s = stream.status();
    if (s.inputs.cameras.length > 0 && s.inputs.microphones.length > 0) break;
    await sleep(100);
  }
  const inputs = stream.status().inputs;
  const profile = stream.activeProfile();
  const preset = also ? 'several' : 'good';
  const saved = stream.saveProfile(profile.id, {
    name: 'Performance check',
    url,
    preset,
    ...(also ? { more: [{ url: also }] } : {}),
    camera: inputs.cameras[0] ?? null,
    sound: inputs.microphones[0] ?? null,
    soundDelayMs: 0,
    mixOwnSound: true,
  });
  if (!saved.ok) throw new Error(saved.message);
  const key = stream.setKey(profile.id, PERF_KEY);
  if (!key.ok) throw new Error(key.message);
  if (also) {
    const place = saved.profiles.profiles.find((p) => p.id === profile.id)?.more[0];
    const second = place ? stream.setKey(profile.id, PERF_KEY, place.id) : null;
    if (!second?.ok) throw new Error(second?.message ?? 'The second place was not kept.');
  }
  stream.setRecordingFolder(folder);
  const rec = stream.startRecording();
  const live = stream.goLive();
  if (!rec.ok || !live.ok) throw new Error(`${rec.ok ? '' : rec.message} ${live.ok ? '' : live.message}`);
  for (let i = 0; i < 300 && stream.status().live.state !== 'live'; i++) await sleep(100);
  // Settle, then measure CPU for a while with only the stream and the recording going on (the
  // slide changes and the import come after, and would be counted too).
  await sleep(3000);
  const start = { at: performance.now(), app: appCpuSeconds(), ffmpeg: ffmpegCpuSeconds() };
  await sleep(15_000);
  const end = { at: performance.now(), app: appCpuSeconds(), ffmpeg: ffmpegCpuSeconds() };
  const ms = end.at - start.at;
  const cores = (seconds: number) => `${Math.round((seconds / (ms / 1000)) * 100)}%`;
  const cpu = `CPU over ${Math.round(ms / 1000)} s of streaming and recording alone, as a share of one core: Drashti’s processes ${cores(end.app - start.app)}, FFmpeg ${end.ffmpeg !== null && start.ffmpeg !== null ? cores(end.ffmpeg - start.ffmpeg) : 'not measured here'}`;
  return {
    summary: () => {
      const s = stream.status();
      const places = Math.max(1, s.live.destinations.length);
      return `streaming ${STREAM_PRESETS[preset].label}${places > 1 ? ` to ${String(places)} places` : ''} (${s.encoder ?? 'no encoder'}) and recording through the slide changes${zoom ? ', with the window for Zoom open' : ''}: ${s.live.state}, ${s.live.fps?.toFixed(1) ?? '—'} fps, ${s.live.droppedFrames} frames dropped, ${s.live.reconnects} reconnections; ${cpu}`;
    },
    stop: async () => {
      stream.end();
      void stream.stopRecording();
      stream.watchPreview(operator, false);
      await sleep(1000);
    },
  };
}
