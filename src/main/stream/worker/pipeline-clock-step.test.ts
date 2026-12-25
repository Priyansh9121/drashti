import type * as ChildProcesses from 'node:child_process';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ExitFirstChild, exitFirstChild } from '../../testing/processes/exit-first-child';
import { STOP_KILL_MS, StreamPipeline } from './pipeline';

/*
 * The computer's clock set to another time, or the computer asleep, while Drashti streams with no sound from the page
 * for a moment (alpha.31): silence keeps the stream's time then. FFmpeg is a stand-in that counts what it is given;
 * nothing is started and nothing goes anywhere.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const HOUR = 3_600_000;
/** One second of the stream's sound (48,000 frames of two 4-byte samples), and a picture's few bytes on top. */
const SECOND = 48_000 * 2 * 4;

let pipeline: StreamPipeline | null = null;
afterEach(() => {
  pipeline?.stop();
  pipeline = null;
  spawn.mockReset();
  vi.useRealTimers();
});

describe('the clock set to another time while the stream has no sound from its page', () => {
  it.each([1500, 5000, 9000, -9000, HOUR, -HOUR, 24 * HOUR, -24 * HOUR, 3653 * 24 * HOUR, -3653 * 24 * HOUR])(
    'by %d ms: silence goes on at the pace of the sound, neither all of that time at once nor none',
    async (by) => {
      vi.useFakeTimers({
        toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      });
      vi.setSystemTime(new Date(2026, 11, 23, 6, 0, 0));
      let given = 0;
      spawn.mockImplementation(() => {
        const child = exitFirstChild();
        child.stdin.destroy();
        const stdin = new Writable({
          write(chunk: Buffer, _encoding, done) {
            given += chunk.length;
            done();
          },
        });
        Object.assign(child, { stdin });
        process.nextTick(() => {
          child.emit('spawn');
        });
        return child;
      });
      const p = new StreamPipeline({ status: () => undefined, log: () => undefined });
      pipeline = p;
      await p.start({
        ffmpeg: 'placeholder-ffmpeg',
        platform: process.platform,
        preset: { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 },
        encoder: 'libx264',
        caFile: null,
      });
      p.fromProgram({ kind: 'format', width: 16, height: 16, format: 'I420' });
      p.goLive(['rtmp:', '', '127.0.0.1:1935', 'live2'].join('/'), 'made-up-placeholder');
      p.fromProgram({ kind: 'video', data: new Uint8Array(16 * 16 * 1.5).fill(90).buffer });
      const secondsIn = async (seconds: number) => {
        const before = given;
        await vi.advanceTimersByTimeAsync(seconds * 1000);
        return (given - before) / SECOND;
      };
      const usual = await secondsIn(10);
      expect(usual).toBeGreaterThan(9);
      vi.setSystemTime(Date.now() + by);
      const after = await secondsIn(10);
      expect(after, 'the encoder is given this many seconds in the 10 s after').toBeLessThan(usual + 1);
      expect(after, 'the stream stands still').toBeGreaterThan(usual - 1.5);
    },
  );
});

describe('the clock set to another time while Drashti streams and records', () => {
  const steps = [40_000, -40_000, HOUR, -HOUR, 3653 * 24 * HOUR, -3653 * 24 * HOUR];
  it.each([
    ...steps.map((by) => [by, 'long since begun'] as const),
    ...steps.map((by) => [by, 'begun within that second'] as const),
  ])('by %d ms, %s: the time on air and the recording’s are what has gone by', async (by, when) => {
    vi.useFakeTimers({
      toFake: ['Date', 'hrtime', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    vi.setSystemTime(new Date(2026, 11, 23, 6, 0, 0));
    const dir = mkdtempSync(join(tmpdir(), 'drashti-x7-since-'));
    const children: ExitFirstChild[] = [];
    spawn.mockImplementation(() => {
      const child = exitFirstChild();
      children.push(child);
      process.nextTick(() => {
        child.emit('spawn');
      });
      return child;
    });
    const p = new StreamPipeline({
      status: () => undefined,
      log: () => undefined,
      freeBytes: () => 10 * 1024 ** 3,
    });
    pipeline = p;
    try {
      await p.start({
        ffmpeg: 'placeholder-ffmpeg',
        platform: process.platform,
        preset: { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 },
        encoder: 'libx264',
        caFile: null,
      });
      const early = when === 'begun within that second';
      // Between two of the pipeline's own looks, a second apart.
      await vi.advanceTimersByTimeAsync(500);
      if (early) vi.setSystemTime(Date.now() + by);
      p.fromProgram({ kind: 'format', width: 16, height: 16, format: 'I420' });
      p.goLive(['rtmp:', '', '127.0.0.1:1935', 'live2'].join('/'), 'made-up-placeholder');
      p.record(join(dir, 'Placeholder recording.mkv'), 2 * 1024 ** 3);
      for (const child of children) child.stderr.write('total_size=1000\nprogress=continue\n');
      await vi.advanceTimersByTimeAsync(20_000);
      const says = () => {
        const { live, recording } = p.status();
        return [live, recording].map(({ since }) =>
          since === null ? null : Math.round((Date.now() - since) / 1000),
        );
      };
      expect(says()).toEqual([20, 20]);
      if (!early) vi.setSystemTime(Date.now() + by);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(says(), 'seconds on air, and of the recording').toEqual([30, 30]);
    } finally {
      p.stop();
      // Waited for as the worker does: Windows removes no folder while the recording in it is still open.
      await vi.advanceTimersByTimeAsync(STOP_KILL_MS);
      await p.allGone();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });
});
