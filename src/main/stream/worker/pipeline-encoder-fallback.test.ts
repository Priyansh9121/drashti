import type * as ChildProcesses from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, type WriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { finished } from 'node:stream/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { MkvWriter, VIDEO_TRACK } from './mkv';
import { StreamPipeline } from './pipeline';

/*
 * bh-review (16 Dec, the lead's ruling: show-breaking, the same in alpha.28): a hardware encoder that starts failing at
 * every start in the middle of a show (NVENC's sessions taken by another app, a driver reset, VideoToolbox after the
 * computer slept) was started again every second for as long as Drashti ran: nothing on the stream, the recording held
 * with REC still lit, and the service gave the same encoder's name to every later start. Now an encoder that stops
 * three times in a minute before giving a picture is left for the next that works here, x264 in software at the end,
 * and its name in the status is the new one's. An encoder that gives pictures before it stops is started again as
 * before; so is x264 itself, the last there is.
 */

const processes = vi.hoisted(() => ({ spawn: vi.fn() }));
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof ChildProcesses>()),
  spawn: processes.spawn,
}));

class Child extends EventEmitter {
  stdin = new PassThrough();
  stdout = new PassThrough();
  stderr = new PassThrough();
  pid = undefined;
  kill = vi.fn(() => true);
}

/** The encoder an FFmpeg is asked for, and whether it is tryEncoder's test encode (a test picture, thrown away). */
const encoderOf = (args: readonly string[]) => args[args.indexOf('-c:v') + 1] ?? '';
const isTry = (args: readonly string[]) => args.some((a) => a.startsWith('testsrc2='));

const format = { width: 16, height: 16, format: 'I420' as const };
const frame = new Uint8Array((16 * 16 * 3) / 2).fill(96);
/** An encoder's first output: its header and one cluster that starts a picture (as hunt-x71-encoder-status's). */
function firstOutput(): Buffer {
  const writer = new MkvWriter({ ...format, fps: 30 }, { sampleRate: 48000, channels: 2 });
  const cluster = Buffer.concat(writer.block(VIDEO_TRACK, 0, Buffer.from(frame)));
  cluster.fill(0, 4, 12);
  cluster[4] = 1;
  cluster.writeUIntBE(cluster.length - 12, 6, 6);
  return Buffer.concat([writer.header(), cluster]);
}

interface Run {
  /** Each encoder started, by name, in order. */
  started: string[];
  /** Each test encode, by encoder name, in order. */
  tried: string[];
  pipeline: StreamPipeline;
  children: Child[];
  end(): Promise<void>;
}

/**
 * A pipeline recording, on `platform`, starting with `encoder` (one the service remembered); `encode` says what each
 * encoder started does, `works` which encoders a test encode finds working.
 */
async function run(
  platform: NodeJS.Platform,
  encoder: string,
  encode: (name: string, child: Child, nth: number) => void,
  works: (name: string) => boolean,
): Promise<Run> {
  const started: string[] = [];
  const tried: string[] = [];
  const children: Child[] = [];
  processes.spawn.mockImplementation((_ffmpeg: string, args: readonly string[]) => {
    const child = new Child();
    children.push(child);
    const name = encoderOf(args);
    if (isTry(args)) {
      tried.push(name);
      queueMicrotask(() => child.emit('exit', works(name) ? 0 : 1));
    } else {
      started.push(name);
      encode(name, child, started.length);
    }
    return child;
  });
  const dir = mkdtempSync(join(tmpdir(), 'drashti-encoder-fallback-'));
  const files: WriteStream[] = [];
  const pipeline = new StreamPipeline({
    status: () => undefined,
    log: () => undefined,
    freeBytes: () => 10 * 1024 ** 3,
  });
  const keepFile = () => {
    const file = (pipeline as unknown as { recordFile: WriteStream | null }).recordFile;
    if (file && !files.includes(file)) files.push(file);
  };
  await pipeline.start({
    ffmpeg: 'generated-encoder',
    platform,
    preset: { ...STREAM_PRESETS.weak, width: 16, height: 16 },
    encoder,
    caFile: null,
  });
  pipeline.fromProgram({ kind: 'format', ...format });
  pipeline.fromProgram({ kind: 'video', data: frame.buffer });
  pipeline.record(join(dir, 'Placeholder recording.mkv'), 2 * 1024 ** 3);
  keepFile();
  return {
    started,
    tried,
    pipeline,
    children,
    async end() {
      keepFile();
      pipeline.stop();
      vi.clearAllTimers();
      vi.useRealTimers();
      for (const file of files) await finished(file);
      for (const child of children) {
        child.stdin.destroy();
        child.stdout.destroy();
        child.stderr.destroy();
      }
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

/** Stops 200 ms after it starts, having given nothing. */
const stopsAtOnce = (_name: string, child: Child) => {
  setTimeout(() => child.emit('exit', 1), 200);
};

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  processes.spawn.mockReset();
});

describe('an encoder that keeps stopping before it gives a picture (bh-review)', () => {
  it('a hardware one is left after 3 in a minute for the next that works, x264 at the end, and named in the status', async () => {
    vi.useFakeTimers();
    // Windows: NVENC fails at every start; Quick Sync and AMF are not on this computer; x264 works.
    const r = await run(
      'win32',
      'h264_nvenc',
      (name, child) => {
        if (name === 'h264_nvenc') stopsAtOnce(name, child);
      },
      (name) => name === 'libx264',
    );
    try {
      await vi.advanceTimersByTimeAsync(60_000);
      console.log(
        `P_EVIDENCE_V1 encoder-fallback started=${r.started.join(',')} tried=${r.tried.join(',')} status=${String(r.pipeline.status().encoder?.name)} error=${String(r.pipeline.status().error)}`,
      );
      expect(r.started.filter((n) => n === 'h264_nvenc')).toHaveLength(3);
      expect(r.tried, 'the next that works, never NVENC again').toEqual(['h264_qsv', 'h264_amf', 'libx264']);
      expect(r.started).toEqual(['h264_nvenc', 'h264_nvenc', 'h264_nvenc', 'libx264']);
      // The status names x264 (the panel's "Encoder:" line; the service's next start asks for it).
      expect(r.pipeline.status().encoder?.name).toBe('libx264');
      expect(r.pipeline.encoderInUse).toBe('libx264');
      expect(r.pipeline.status().error, 'the operator is told what happened').toContain('x264 (software)');
      // x264's first picture clears it, as any encoder's does after a stop.
      r.pipeline.fromProgram({ kind: 'video', data: frame.buffer });
      r.children.at(-1)?.stdout.write(firstOutput());
      expect(r.pipeline.status().error).toBeNull();
      expect(r.pipeline.status().encoder?.name).toBe('libx264');
    } finally {
      await r.end();
    }
  });

  it('a Mac: VideoToolbox that keeps stopping is left for x264', async () => {
    vi.useFakeTimers();
    // VideoToolbox fails at every start; x264 works.
    const r = await run(
      'darwin',
      'h264_videotoolbox',
      (name, child) => {
        if (name === 'h264_videotoolbox') stopsAtOnce(name, child);
      },
      () => true,
    );
    try {
      await vi.advanceTimersByTimeAsync(60_000);
      expect(r.started).toEqual(['h264_videotoolbox', 'h264_videotoolbox', 'h264_videotoolbox', 'libx264']);
      expect(r.tried).toEqual(['libx264']);
      expect(r.pipeline.status().encoder?.name).toBe('libx264');
    } finally {
      await r.end();
    }
  });

  it('an encoder that gives pictures before it stops is started again as before, never tested or left', async () => {
    vi.useFakeTimers();
    const r = await run(
      'win32',
      'h264_nvenc',
      (_name, child) => {
        // Its first picture, then it stops a second later (a crash after working).
        setTimeout(() => {
          child.stdout.write(firstOutput());
        }, 100);
        setTimeout(() => child.emit('exit', 1), 1000);
      },
      () => true,
    );
    try {
      await vi.advanceTimersByTimeAsync(20_000);
      expect(r.started.length).toBeGreaterThan(5);
      expect(new Set(r.started)).toEqual(new Set(['h264_nvenc']));
      expect(r.tried).toEqual([]);
      expect(r.pipeline.status().encoder?.name).toBe('h264_nvenc');
    } finally {
      await r.end();
    }
  });

  it('two quick stops, then one that works: the count starts again, and two more never leave it', async () => {
    vi.useFakeTimers();
    const r = await run(
      'win32',
      'h264_nvenc',
      (name, child, nth) => {
        if (nth === 3) {
          setTimeout(() => {
            child.stdout.write(firstOutput());
          }, 100);
          setTimeout(() => child.emit('exit', 1), 1000);
        } else if (nth < 6) stopsAtOnce(name, child);
      },
      () => true,
    );
    try {
      await vi.advanceTimersByTimeAsync(30_000);
      expect(r.started).toEqual(Array.from({ length: 6 }, () => 'h264_nvenc'));
      expect(r.tried).toEqual([]);
    } finally {
      await r.end();
    }
  });

  it('x264 itself, the last there is, is started again as before when it keeps stopping', async () => {
    vi.useFakeTimers();
    const r = await run('darwin', 'libx264', stopsAtOnce, () => true);
    try {
      await vi.advanceTimersByTimeAsync(10_000);
      expect(r.started.length).toBeGreaterThan(5);
      expect(new Set(r.started)).toEqual(new Set(['libx264']));
      expect(r.tried).toEqual([]);
      expect(r.pipeline.status().error).toContain('encoder');
    } finally {
      await r.end();
    }
  });

  it('one that cannot start waits its second though pictures keep coming, never 30 programs started in it', async () => {
    vi.useFakeTimers();
    // A virus scanner holding FFmpeg, say: each start is told to have failed at once.
    const r = await run(
      'win32',
      'libx264',
      (_name, child) => {
        queueMicrotask(() => child.emit('error', new Error('Placeholder: refused.')));
      },
      () => true,
    );
    try {
      for (let ms = 0; ms < 3000; ms += 25) {
        r.pipeline.fromProgram({ kind: 'video', data: frame.buffer });
        await vi.advanceTimersByTimeAsync(25);
      }
      expect(r.started.length).toBeGreaterThanOrEqual(3);
      expect(r.started.length).toBeLessThanOrEqual(5);
    } finally {
      await r.end();
    }
  });
});
