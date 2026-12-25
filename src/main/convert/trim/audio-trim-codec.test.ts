import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ConvertService } from '../plan/convert-service';
import { parseFfmpegInfo, type MediaInfo } from '../plan/plan';
import { audioTrimEstimatedBytes, queueTrimCopy } from './trim-copy';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';

const ffmpeg = testFfmpeg({ linux: true });
const audio: MediaInfo = { container: 'wav', durationMs: 2000, video: null, audio: { codec: 'pcm_s16le' } };

function plan(source: string, info = audio) {
  const saveCopy = vi.fn<ConvertService['saveCopy']>(() => ({
    id: 'copy',
    done: Promise.resolve({ ok: true, copy: null }),
  }));
  queueTrimCopy(
    { saveCopy },
    { kind: 'audio', path: source, name: 'Placeholder tone.WAV', info, startMs: 311, endMs: 1447 },
    '/work',
  );
  const call = saveCopy.mock.calls[0];
  if (!call) throw new Error('No audio copy was queued');
  return { destination: call[1], copy: call[3] };
}

describe('the actual audio Trim encoder plan', () => {
  it('makes a distinct M4A with audio-only decoding and existing playback, priority and space guards', () => {
    const source = join(tmpdir(), 'original.wav');
    const { destination, copy } = plan(source);
    expect(basename(destination)).toBe('Placeholder tone trimmed.m4a');
    expect(copy).toMatchObject({
      mediaKind: 'audio',
      temporaryExtension: 'm4a',
      lengthMs: 1136,
      waitForPlaying: true,
      strictPriority: true,
      estimatedBytes: audioTrimEstimatedBytes(1136),
    });
    expect(copy).not.toHaveProperty('waitForShow');
    const args = copy.args(join(tmpdir(), 'owned.m4a'));
    expect(args.slice(args.indexOf('-ss'), args.indexOf('-ss') + 6)).toEqual([
      '-ss',
      '0.311',
      '-i',
      source,
      '-t',
      '1.136',
    ]);
    expect(args).toEqual(
      expect.arrayContaining([
        '-protocol_whitelist',
        'file',
        '-map',
        '0:a:0',
        '-vn',
        'aac',
        '192k',
        '+faststart+use_metadata_tags',
      ]),
    );
    for (const forbidden of ['-vf', '-fps_mode:v', '-enc_time_base:v', '0:v:0', '0:V:0', 'libx264', 'copy'])
      expect(args).not.toContain(forbidden);
    expect(
      copy.validate?.({ ...audio, video: null, audio: { codec: 'aac' }, durationMs: 1136 }),
    ).toBeUndefined();
    expect(() => copy.validate?.({ durationMs: 1136, video: null, audio: null })).toThrow();
  });

  it('ignores attached artwork when selecting the actual audio stream', () => {
    const { copy } = plan(join(tmpdir(), 'with-cover.mp3'), {
      ...audio,
      video: { codec: 'mjpeg', pixFmt: 'yuvj420p', width: 64, height: 64, still: true },
      audio: { codec: 'mp3' },
    });
    const args = copy.args(join(tmpdir(), 'owned.m4a'));
    expect(args.filter((arg) => arg.startsWith('0:'))).toEqual(['0:a:0']);
    expect(args).not.toContain('-vf');
  });

  it.each([48000, 44100])(
    'cuts a generated %iHz source through the actual helper, preserving source and decoded length',
    (rate) => {
      expect(ffmpegHere(ffmpeg), 'The pinned bundled FFmpeg must be available.').toBe(true);
      const directory = mkdtempSync(join(tmpdir(), 'drashti-audio-trim-codec-'));
      const run = (args: string[]) => {
        const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
          env: ffmpegEnv(),
          windowsHide: true,
        });
        expect(result.status, result.stderr.toString()).toBe(0);
        return result.stdout;
      };
      try {
        const source = join(directory, 'original.wav');
        run([
          '-f',
          'lavfi',
          '-i',
          `aevalsrc=0.3*sin(2*PI*997*t)|0.25*sin(2*PI*1489*t):s=${String(rate)}:d=2`,
          '-c:a',
          'pcm_s16le',
          source,
        ]);
        const sourceBytes = readFileSync(source),
          sourceSha = createHash('sha256').update(sourceBytes).digest('hex');
        const { destination, copy } = plan(source);
        run(copy.args(destination));
        const probe = spawnSync(ffmpeg, ['-hide_banner', '-i', destination], {
          env: ffmpegEnv(),
          windowsHide: true,
        });
        const info = parseFfmpegInfo(probe.stderr.toString());
        expect(info.video).toBeNull();
        expect(info.audio?.codec).toBe('aac');
        expect(Math.abs((info.durationMs ?? 0) - 1136)).toBeLessThanOrEqual(10);
        const decoded = run([
          '-i',
          destination,
          '-map',
          '0:a:0',
          '-f',
          'f32le',
          '-c:a',
          'pcm_f32le',
          'pipe:1',
        ]);
        expect(decoded.length / (4 * 2)).toBe(Math.round((1136 * rate) / 1000));
        const another = join(directory, 'another.m4a');
        run(plan(source).copy.args(another));
        expect(readFileSync(another)).not.toEqual(readFileSync(destination));
        expect(readFileSync(source)).toEqual(sourceBytes);
        expect(createHash('sha256').update(readFileSync(source)).digest('hex')).toBe(sourceSha);
      } finally {
        rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      }
    },
  );
});
