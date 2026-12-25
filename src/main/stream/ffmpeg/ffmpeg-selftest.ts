import { spawn } from 'node:child_process';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { encoderCandidates, tryEncoder } from '../worker/encoders';
import { ffmpegEnv } from '../worker/ffmpeg-env';

/*
 * DRASHTI_SELFTEST=ffmpeg: on a built or packaged app, check that Drashti
 * finds its own FFmpeg and can run it: its version, RTMPS, and which H.264
 * encoders work on this computer (a one-second test encode each). Used by
 * scripts/check-ffmpeg.mjs on every CI build, and by hand on the mandir's
 * machines.
 */

export interface FfmpegSelfTestResult {
  passed: boolean;
  path: string | null;
  version: string | null;
  rtmps: boolean;
  encoders: { name: string; label: string; works: boolean }[];
  chosen: string | null;
}

function run(path: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    // The same clean environment as the stream's FFmpeg (Session 31).
    const child = spawn(path, args, { windowsHide: true, env: ffmpegEnv() });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (out += d.toString()));
    child.on('error', () => {
      resolve('');
    });
    // Once it has exited and all it wrote has been read: at its exit alone, a busy computer may have read none of it
    // (a21, after x58), and the check would say no version or no RTMPS.
    child.on('close', () => {
      resolve(out);
    });
  });
}

export async function ffmpegSelfTest(
  path: string | null,
  platform: NodeJS.Platform,
): Promise<FfmpegSelfTestResult> {
  if (!path) return { passed: false, path, version: null, rtmps: false, encoders: [], chosen: null };
  const firstLine = (await run(path, ['-hide_banner', '-version'])).split('\n')[0]?.trim() ?? '';
  const version = firstLine === '' ? null : firstLine;
  const protocols = await run(path, ['-hide_banner', '-protocols']);
  const rtmps = /^\s*rtmps\s*$/mu.test(protocols);
  const encoders = [];
  for (const c of encoderCandidates(platform))
    encoders.push({
      name: c.name,
      label: c.label,
      works: await tryEncoder(path, c.name, STREAM_PRESETS.weak),
    });
  const chosen = encoders.find((e) => e.works)?.label ?? null;
  return { passed: version !== null && rtmps && chosen !== null, path, version, rtmps, encoders, chosen };
}
