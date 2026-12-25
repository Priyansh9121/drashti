import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as ChildProcess from 'node:child_process';
import type * as Fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { AUDIO_TRACK, MkvWriter } from './mkv';
import { StreamPipeline } from './pipeline';

/*
 * P1 (alpha.27 rc3, full native run 48108904638, Windows part 3, S5's first attempt): from 1789 ms into a crossfade the
 * stream's recording heard its sound 87-92 ms early, and so it stayed. The sound page had made its sound whole (its
 * audio thread rendered every 12 ms at most) and its players were in step; the capture's worker was not run from
 * 14847 to 15120 ms, already behind, and the capture's queue (300 ms) dropped six 10 ms frames meanwhile: the next
 * frame's time is 71.3 ms after the one before. The encoder had had sound 273 ms before, under the 300 ms after which
 * it writes silence, so nothing took the dropped frames' place and every sound after them came 61 ms early. The
 * frames that came say so by their capture times: that is what keeps the stream's time.
 *
 * As pipeline-receive-stall.test.ts: FFmpeg is a stand-in that takes everything, and each block the pipeline writes for
 * it is kept (that is what the stream is made of); the recording is on only so that the encoder starts.
 */

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof Fs>();
  const { Writable } = await import('node:stream');
  const openSync = (() => -1) as typeof actual.openSync;
  const createWriteStream = (() =>
    new Writable({
      write: (_chunk: unknown, _encoding: unknown, done: () => void) => {
        done();
      },
    })) as unknown as typeof actual.createWriteStream;
  return { ...actual, openSync, createWriteStream, default: { ...actual, openSync, createWriteStream } };
});

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcess>();
  const { EventEmitter } = await import('node:events');
  const { PassThrough, Writable } = await import('node:stream');
  return {
    ...actual,
    spawn: () =>
      Object.assign(new EventEmitter(), {
        pid: undefined,
        stdin: new Writable({
          write: (_chunk: unknown, _encoding: unknown, done: () => void) => {
            done();
          },
        }),
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        kill: () => true,
      }),
  };
});

const SIDE = 16;
/** One 10 ms frame of the capture (48 kHz). */
const FRAME_MS = 10;
const FRAME_SAMPLES = 480;

/** A frame of sound the capture took at `capturedAt` (ms on its clock), which the encoder is given at `takenAt`. */
interface Frame {
  capturedAt: number;
  takenAt: number;
}

/** Each block of the stream's sound: where it starts in the stream (ms), and the capture time it carries (0: silence). */
interface Block {
  at: number;
  captured: number;
}

/**
 * The encoder given `frames` in order, each at its own time, each frame's samples holding its capture time; `stamped`:
 * whether each comes with its capture time (µs) as the sound page's worker sends it.
 */
async function stream(frames: Frame[], stamped = true): Promise<Block[]> {
  const blocks = vi.spyOn(MkvWriter.prototype, 'block');
  const pipeline = new StreamPipeline({
    status: () => undefined,
    log: () => undefined,
    freeBytes: () => 1e12,
    datasync: (_fd, done) => {
      done(null);
    },
  });
  await pipeline.start({
    ffmpeg: 'ffmpeg',
    platform: 'linux',
    preset: STREAM_PRESETS.weak,
    encoder: 'libx264',
    caFile: null,
  });
  pipeline.record(join(tmpdir(), 'capture-gap', 'show.mkv'), 0);
  pipeline.fromProgram({ kind: 'format', width: SIDE, height: SIDE, format: 'I420' });
  pipeline.fromProgram({ kind: 'video', data: new ArrayBuffer(SIDE * SIDE * 1.5) });
  const start = Date.now();
  for (const frame of frames) {
    vi.advanceTimersByTime(Math.max(0, start + frame.takenAt - Date.now()));
    const samples = new Float32Array(FRAME_SAMPLES * 2).fill(frame.capturedAt);
    pipeline.fromProgram({
      kind: 'audio',
      data: samples.buffer,
      frames: FRAME_SAMPLES,
      ...(stamped ? { timestamp: frame.capturedAt * 1000 } : {}),
    });
  }
  pipeline.stop();
  const made: Block[] = [];
  for (const [track, seconds, data] of blocks.mock.calls)
    if (track === AUDIO_TRACK) made.push({ at: seconds * 1000, captured: data.readFloatLE(0) });
  blocks.mockRestore();
  return made;
}

/** Each sound block (not silence) against the first: how far (ms) it sits in the stream from its capture time. */
function offsets(blocks: Block[]): number[] {
  const sound = blocks.filter((b) => b.captured !== 0);
  const first = sound[0];
  if (!first) return [];
  return sound.map((b) => Math.round((b.at - first.at - (b.captured - first.captured)) * 10) / 10);
}

/** How much silence (ms) the stream holds between its first sound and its last. */
function silenceWithin(blocks: Block[]): number {
  const firstSound = blocks.findIndex((b) => b.captured !== 0);
  const lastSound = blocks.findLastIndex((b) => b.captured !== 0);
  let ms = 0;
  for (let i = firstSound + 1; i < lastSound; i++) {
    const block = blocks[i],
      next = blocks[i + 1];
    if (block && next && block.captured === 0) ms += next.at - block.at;
  }
  return Math.round(ms * 10) / 10;
}

/** Frames captured every 10 ms over [from, to) (capture ms), each taken by the encoder `late` ms after its capture. */
function inStep(from: number, to: number, late = 5): Frame[] {
  const frames: Frame[] = [];
  for (let t = from; t < to; t += FRAME_MS) frames.push({ capturedAt: t, takenAt: t + late });
  return frames;
}

describe('the stream keeps the capture’s time when the capture’s queue dropped sound (P1)', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    vi.setSystemTime(new Date('2026-12-09T08:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('six frames the capture dropped while its worker was held 273 ms take their own time in the stream, as silence (rc3 Windows part 3, S5 attempt 1)', async () => {
    // As CI's own rows: in step to 1000; the worker held 273 ms, already ~120 ms behind; then the frame it had
    // read (1000) and the queue's newest 300 ms (1070-1370) come at once; 1010-1060 were dropped.
    const frames: Frame[] = [
      ...inStep(10, 1000, 120),
      { capturedAt: 1000, takenAt: 1393 },
      ...inStep(1070, 1380, 0).map((f) => ({ ...f, takenAt: 1393 })),
      ...inStep(1380, 2500, 15),
    ];
    // The encoder had sound 273 ms before (under its 300 ms): it writes no silence by itself.
    const made = await stream(frames);
    const off = offsets(made);
    expect(
      off.filter((o) => Math.abs(o) > 1),
      'every sound in the stream at its own capture time',
    ).toEqual([]);
    expect(silenceWithin(made), 'the dropped 60 ms as silence').toBeCloseTo(60, 0);
  });

  it('without the capture’s times, as before: the sound after the dropped frames comes 60 ms early (what CI’s recording heard)', async () => {
    const frames: Frame[] = [
      ...inStep(10, 1000, 120),
      { capturedAt: 1000, takenAt: 1393 },
      ...inStep(1070, 1380, 0).map((f) => ({ ...f, takenAt: 1393 })),
      ...inStep(1380, 2500, 15),
    ];
    const off = offsets(await stream(frames, false));
    expect(Math.min(...off)).toBeCloseTo(-60, 0);
  });

  it('writes no silence while the capture’s times run in step, with CI’s own jitter (19 ms then 2 ms between frames)', async () => {
    // The capture's times on CI's Windows: frames come in pairs a render apart, each up to ~10 ms after its place.
    const jitter = [0, 9.3, 1.4, 0.7, 10, 2.1, 0.4, 9.6, 1.9, 0.2, 9.1, 2.0];
    const frames = inStep(10, 3000, 8).map((f, i) => ({
      ...f,
      capturedAt: f.capturedAt + (jitter[i % jitter.length] ?? 0),
    }));
    const made = await stream(frames);
    expect(silenceWithin(made)).toBe(0);
  });

  it('writes no silence for frames the capture hands over in bursts with one time each', async () => {
    // A capture whose frames come eight at a time, all with the first one's time: the time is behind in a burst and in
    // step at the next.
    const frames = inStep(10, 3000, 8).map((f) => ({
      ...f,
      capturedAt: Math.floor((f.capturedAt - 10) / 80) * 80 + 10,
    }));
    const made = await stream(frames);
    expect(silenceWithin(made)).toBe(0);
  });

  it('a stall the encoder filled with its own silence is filled once: the sound after it as without the capture’s times', async () => {
    // The worker held 800 ms while the encoder ran: it writes the quiet as silence (pipeline.ts fillSilence), and the
    // queue's newest 300 ms come after that silence, as they always have (the stream then runs up to 300 ms longer).
    const frames: Frame[] = [
      ...inStep(10, 1000, 5),
      { capturedAt: 1000, takenAt: 1805 },
      ...inStep(1500, 1800, 0).map((f) => ({ ...f, takenAt: 1805 })),
      ...inStep(1800, 2800, 10),
    ];
    const stamped = await stream(frames);
    const plain = await stream(frames, false);
    expect(silenceWithin(plain), 'the encoder’s own silence').toBeGreaterThan(0);
    expect(stamped).toEqual(plain);
  });
});
