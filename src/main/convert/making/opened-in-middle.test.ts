import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { PLAIN_VIDEO_EDIT } from '../../../shared/video-and-sound/video-edit';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { clipExportArgs } from '../clips/clip-export-plan';
import type { CopyOptions } from '../plan/convert-service';
import { editPlan } from '../edit/edit-plan';
import { parseFfmpegInfo } from '../plan/plan';
import { audioTrimArgs, queueTrimCopy, type TrimCopyInput } from '../trim/trim-copy';

/*
 * A part of a film that was itself cut elsewhere without encoding, as download and cutting tools do: it hides a second of
 * sound before its start, and FFmpeg left out as much again wherever a part began (x5, 24 Dec 2026: up to a second).
 */

/** Where the film was cut from a longer one (s), and that one's sound: 200 Hz, and 100 Hz more each second. */
const CUT_AT_S = 5.3;
const CLIMBS = 'aevalsrc=0.5*sin(2*PI*(200*t+50*t*t)):s=44100:d=16';
const ffmpeg = testFfmpeg({ linux: true });
let dir = '';
let film = '';
const ff = (args: string[]) => {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostdin', '-y', ...args], {
    env: ffmpegEnv(),
    timeout: 60_000,
    maxBuffer: 1 << 26,
  });
  expect(r.status, r.stderr.toString().slice(-800)).toBe(0);
  return r;
};

beforeAll(() => {
  expect(ffmpegHere(ffmpeg), 'The existing pinned FFmpeg is required.').toBe(true);
  dir = mkdtempSync(join(tmpdir(), 'drashti-opened-'));
  const long = join(dir, 'long.mp4');
  film = join(dir, 'film.mp4');
  ff([
    ...['-f', 'lavfi', '-i', 'color=s=64x36:r=30:d=16', '-f', 'lavfi', '-i', CLIMBS],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '60', '-c:a', 'aac', long],
  ]);
  ff(['-ss', String(CUT_AT_S), '-i', long, '-t', '9', '-c', 'copy', film]);
});
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** The film's own moment (s) of what is heard at each of these moments of `file`: the tone climbs 100 Hz a second. */
function heardAt(file: string, moments: readonly number[]): number[] {
  const pcm = ff([
    ...['-loglevel', 'error', '-i', file, '-map', '0:a:0', '-af', 'aresample=48000:async=1:first_pts=0'],
    ...['-ac', '1', '-f', 's16le', 'pipe:1'],
  ]).stdout;
  return moments.map((at) => {
    const from = Math.round(at * 48_000) * 2;
    let rises = 0;
    for (let k = from; k < from + 24_000 && k + 3 < pcm.length; k += 2)
      if (pcm.readInt16LE(k) < 0 && pcm.readInt16LE(k + 2) >= 0) rises++;
    return (rises * 4 - 200) / 100 - 0.125 - CUT_AT_S;
  });
}

it('a part begins with its sound: Trim, a sound’s Trim, Export clip (one part, two parts) and Edit video', () => {
  const info = parseFfmpegInfo(
    spawnSync(ffmpeg, ['-hide_banner', '-i', film], { env: ffmpegEnv() }).stderr.toString(),
  );
  const part = { startMs: 3000, endMs: 5000 };
  const input: TrimCopyInput = { path: film, name: 'Placeholder.mp4', info, ...part };
  let trim: CopyOptions | null = null;
  void queueTrimCopy(
    {
      saveCopy: (_path, _dest, _info, copy) => {
        trim = copy;
        return { id: 'placeholder', done: new Promise(() => undefined) };
      },
    },
    input,
    '/work',
  );
  const clip = { source: film, shape: 'source', info } as const;
  // Each made file, and where in the film what is heard in it at each of these moments must be.
  const made: Record<string, { args: (dest: string) => string[]; heard: Record<number, number> }> = {
    'trim.mp4': {
      args: (dest) => trim?.args(dest) ?? [],
      heard: { 0: 3, 1.5: 4.5 },
    },
    'sound.m4a': { args: (dest) => audioTrimArgs(input, dest, 'placeholder'), heard: { 0: 3, 1.5: 4.5 } },
    'clip.mp4': { args: (dest) => clipExportArgs({ ...clip, ...part }, dest), heard: { 0: 3, 1.5: 4.5 } },
    'clips.mp4': {
      args: (dest) =>
        clipExportArgs(
          { ...clip, startMs: 1000, endMs: 5000, parts: [{ startMs: 1000, endMs: 2000 }, part] },
          dest,
        ),
      heard: { 0: 1, 0.7: 1.7, 1: 3, 2.5: 4.5 },
    },
    'edit.mp4': {
      args: (dest) =>
        editPlan({ file: film, recipe: PLAIN_VIDEO_EDIT, info, identity: 'placeholder', range: part }).args(
          dest,
        ),
      heard: { 0: 3, 1.5: 4.5 },
    },
  };
  const wrong = Object.entries(made).flatMap(([name, { args, heard }]) => {
    const dest = join(dir, name);
    ff(args(dest));
    const wanted = Object.entries(heard);
    return heardAt(
      dest,
      wanted.map(([at]) => Number(at)),
    ).flatMap((there, n) => {
      const [at = '', want = 0] = wanted[n] ?? [];
      return Math.abs(there - want) < 0.08
        ? []
        : [`${name} at ${at} s: the sound of ${there.toFixed(2)} s, not of ${String(want)} s`];
    });
  });
  expect(wrong).toEqual([]);
});
