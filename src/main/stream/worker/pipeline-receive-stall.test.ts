import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as ChildProcess from 'node:child_process';
import type * as Fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { AUDIO_TRACK, MkvWriter, VIDEO_TRACK } from './mkv';
import { StreamPipeline } from './pipeline';

/*
 * What a stall of the stream worker's own process puts in the stream (the lead's ruling on the PCM control, 2 Dec
 * 2026): is a 26-44 ms stall of the receiving utility process (56.3 ms the longest wait kept from CI's Mac) heard or
 * seen? The worker takes the picture page's pictures and the sound page's sound from two ports. FFmpeg reads what it
 * is given from a pipe (-f matroska -i pipe:0) at the times written in it, not as it comes: the stream's timeline is
 * the pipeline's own, its sound frames in the order taken, and one picture (the last one taken) for every 1/fps s of
 * sound. Here FFmpeg is a stand-in that takes everything, and each block the pipeline writes for it is kept: that is
 * what the stream is made of.
 *
 * While the worker is not run, what the pages send waits in its two ports. Afterwards it is taken as it came, or one
 * port's whole wait before the other's (the worker does not choose the order two ports are handed over in): all three
 * are tried, at every place the stall can start against the pictures' and the renders' own times.
 *
 * The sound is untouched by such a stall (every render once, in order, no silence: the encoder's silence waits
 * 300 ms), and the pictures are only chosen differently while it lasts: within two frames of the run's median through
 * 60 ms, inside the recording's tolerance, and the same as without it once it has passed. That is the stall's own
 * share, every other spread of a recording's pictures at zero here: from 44 ms it uses a second frame, which leaves
 * 16.7 ms of the tolerance for the rest (mount's R4). Longer stalls were tried on 2 Dec too: from 64 ms, a picture can
 * be three frames (100 ms) from the median (reports/n-avfade27.md). The PCM control's receiver verdict is held at 60 ms
 * by this test (tests/e2e/video-cue/video-cue-audio-queue.spec.ts).
 *
 * The recording is on only so that the encoder starts: its file is opened nowhere and written to nothing. A file the
 * pipeline ends closes only once the event loop turns, which it does not while these thousands of runs go on, and
 * Windows gives a process 8,192 descriptors: with real files, every run from about the 8,190th had no encoder and so
 * no sound (CI's Windows, 3 Dec 2026, run 47000534682).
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

/** The recording's tolerance for its sound against its picture (tests/e2e/stream/stream-lip-sync.spec.ts LIMIT), in ms. */
const LIMIT_MS = (0.05 + 1 / 30) * 1000;
const SIDE = 16;
/** One 'balanced' render of the sound page (10 ms at 48 kHz). */
const RENDER_MS = 10;
const RENDER_FRAMES = 480;
const PICTURE_MS = 1000 / 30;
/**
 * How long after a frame's own time in the stream (its 1/30 s of sound) its picture page captures: the two pages and
 * the encoder each keep their own time, so every one is tried (not 0, so that none is sent with a render).
 */
const PICTURE_PHASES_MS = Array.from({ length: 30 }, (_, i) => 0.5 + i * 1.1);
/**
 * The phases in three groups of ten, a row each (LF, the lead's ruling of 4 Dec 2026): every run of the whole sweep
 * still made, a third of them in each row, so that no row comes near its timeout on a loaded computer.
 */
const PHASE_GROUPS = [0, 10, 20].map((from) => ({
  name: `picture phases ${String(from + 1)}–${String(from + 10)} of 30`,
  phases: PICTURE_PHASES_MS.slice(from, from + 10),
}));
const RUN_MS = 2000;
const STALL_AT = 1000;

type Order = 'as they came' | 'sound first' | 'pictures first';

/** Something a page sent: a picture or a render of sound, at `sentAt` (ms from the start), saying so in its bytes. */
interface Sent {
  kind: 'video' | 'audio';
  sentAt: number;
}

interface Made {
  /** Each sound block in the stream's order: when its render ended (ms from the start), 0 for silence. */
  sound: number[];
  /** Each picture in the stream: how far (ms) it was captured from the sound at its moment (- behind, + ahead). */
  offsets: number[];
  /** What the pipeline warned of (a recording that cannot open, say, starts no encoder). */
  warned: string[];
}

/**
 * RUN_MS of the two pages sending as they capture (a picture every 1/30 s, sound every 10 ms render), the worker taking
 * each as it comes, except that from `stall.at` it is not run for `stall.ms`: what was sent meanwhile is taken at the
 * stall's end, in `stall.order`.
 */
async function stream(
  picturePhase: number,
  stall: { at: number; ms: number; order: Order } | null,
): Promise<Made> {
  const blocks = vi.spyOn(MkvWriter.prototype, 'block');
  const warned: string[] = [];
  const pipeline = new StreamPipeline({
    status: () => undefined,
    log: (level, message) => {
      if (level === 'warn') warned.push(message);
    },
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
  pipeline.record(join(tmpdir(), 'receive-stall', 'show.mkv'), 0);
  pipeline.fromProgram({ kind: 'format', width: SIDE, height: SIDE, format: 'I420' });

  const sent: Sent[] = [];
  for (let k = 0; k * PICTURE_MS <= RUN_MS; k++)
    sent.push({ kind: 'video', sentAt: k * PICTURE_MS + picturePhase });
  for (let t = RENDER_MS; t <= RUN_MS; t += RENDER_MS) sent.push({ kind: 'audio', sentAt: t });
  sent.sort((a, b) => a.sentAt - b.sentAt);
  const stalled = (m: Sent) => stall !== null && m.sentAt >= stall.at && m.sentAt < stall.at + stall.ms;
  const takenAt = (m: Sent) => (stall && stalled(m) ? stall.at + stall.ms : m.sentAt);
  // At the stall's end: what waited (one port's before the other's, unless as it came), then what is sent then.
  const rank = (m: Sent) =>
    !stalled(m)
      ? 2
      : stall?.order === 'as they came' || (stall?.order === 'sound first') === (m.kind === 'audio')
        ? 0
        : 1;
  const taken = [...sent].sort((a, b) => takenAt(a) - takenAt(b) || rank(a) - rank(b) || a.sentAt - b.sentAt);

  const start = Date.now();
  for (const m of taken) {
    vi.advanceTimersByTime(Math.max(0, start + takenAt(m) - Date.now()));
    if (m.kind === 'video') {
      const data = new ArrayBuffer(SIDE * SIDE * 1.5);
      new DataView(data).setFloat64(0, m.sentAt, true);
      pipeline.fromProgram({ kind: 'video', data });
    } else {
      const samples = new Float32Array(RENDER_FRAMES * 2).fill(m.sentAt);
      pipeline.fromProgram({ kind: 'audio', data: samples.buffer, frames: RENDER_FRAMES });
    }
  }
  pipeline.stop();

  const made: Made = { sound: [], offsets: [], warned };
  const renders: { from: number; endedAt: number }[] = [];
  let soundFrames = 0;
  for (const [track, seconds, data] of blocks.mock.calls) {
    if (track === AUDIO_TRACK) {
      const endedAt = data.readFloatLE(0);
      made.sound.push(endedAt);
      renders.push({ from: soundFrames, endedAt });
      soundFrames += data.length / 8;
    } else if (track === VIDEO_TRACK) {
      // The sound at this picture's moment in the stream: its frame, and when that was captured.
      const n = Math.round(seconds * 48_000);
      const render = renders.findLast((r) => r.from <= n);
      if (!render) throw new Error(`a picture at ${String(seconds)} s before any sound`);
      const soundAt = render.endedAt - RENDER_MS + ((n - render.from) / 48_000) * 1000;
      made.offsets.push(data.readDoubleLE(0) - soundAt);
    }
  }
  blocks.mockRestore();
  return made;
}

/** What a run warned of, for a row's message. */
const saying = (made: Made) =>
  made.warned.length > 0 ? `; it warned: ${made.warned.slice(0, 2).join(' | ')}` : '';

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? Number.NaN;
/**
 * How far the picture furthest from the run's median is from it (ms, signed): stream-lip-sync.spec.ts's own measure,
 * each beep within LIMIT of the half's median offset.
 */
const furthest = (xs: number[]) => {
  const middle = median(xs);
  return xs.reduce((a, b) => (Math.abs(b - middle) > Math.abs(a) ? b - middle : a), 0);
};

describe("a stall of the stream worker's own process (the PCM control's 26-44 ms, 56.3 ms the longest kept from CI's Mac)", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    vi.setSystemTime(new Date('2026-12-02T11:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('without one, every render once and in order, no silence, and each picture taken with its own sound', async () => {
    for (const phase of PICTURE_PHASES_MS) {
      const made = await stream(phase, null);
      // From the render after the first picture (the encoder starts with it) to the last, each once and in order.
      const first = Math.ceil((phase + 1e-9) / RENDER_MS) * RENDER_MS;
      expect(made.sound).toEqual(made.sound.map((_, i) => first + i * RENDER_MS));
      expect(made.sound.at(-1), `the sound to the end${saying(made)}`).toBe(RUN_MS);
      expect(made.offsets.length).toBeGreaterThan(55);
      // The newest picture for each 1/30 s of sound: the pictures are within one frame of each other, never more.
      expect(Math.max(...made.offsets) - Math.min(...made.offsets)).toBeLessThanOrEqual(PICTURE_MS + 1e-6);
    }
  });

  it("the stall rows' three groups of picture phases hold every phase once, in order", () => {
    expect(PHASE_GROUPS.flatMap((group) => group.phases)).toEqual(PICTURE_PHASES_MS);
  });

  for (const ms of [26, 44, 52.9, 60])
    for (const order of ['as they came', 'sound first', 'pictures first'] as const)
      for (const group of PHASE_GROUPS)
        it(`${String(ms)} ms, what waited taken ${order} (${group.name}): no gap, silence or drift in the sound, and every picture within the recording's tolerance`, async () => {
          let worstOffset = 0;
          let worstAt = '';
          const over: string[] = [];
          let runs = 0;
          for (const picturePhase of group.phases) {
            const base = await stream(picturePhase, null);
            runs += 1;
            // Never a row passed with nothing in it: the run without a stall has its sound to the end, and its pictures.
            expect(
              base.sound.at(-1),
              `the sound without a stall (pictures +${picturePhase.toFixed(1)} ms${saying(base)})`,
            ).toBe(RUN_MS);
            expect(base.offsets.length).toBeGreaterThan(55);
            // Every place the stall can start against the pictures' and the renders' own times.
            for (let at = STALL_AT; at < STALL_AT + 2 * PICTURE_MS; at++) {
              const made = await stream(picturePhase, { at, ms, order });
              runs += 1;
              const where = `pictures +${picturePhase.toFixed(1)} ms, stall from ${String(at)} ms`;
              expect(made.sound, `every render once, in order, no silence (${where}${saying(made)})`).toEqual(
                base.sound,
              );
              expect(made.offsets.length).toBe(base.offsets.length);
              expect(made.offsets.slice(-10), `no drift once it has passed (${where})`).toEqual(
                base.offsets.slice(-10),
              );
              const w = furthest(made.offsets);
              if (Math.abs(w) > LIMIT_MS) over.push(`${where}: ${w.toFixed(1)}`);
              if (Math.abs(w) > Math.abs(worstOffset)) {
                worstOffset = w;
                worstAt = where;
              }
            }
          }
          console.log(
            `${String(ms)} ms ${order} (${group.name}): furthest ${worstOffset.toFixed(1)} ms (${worstAt}); over ${String(over.length)} of ${String(group.phases.length * 67)}: ${over.slice(0, 6).join('; ')}`,
          );
          // Its ten phases, each without a stall and from each of its 67 starts: a third of the 2,040 runs of the row
          // these three rows were made from.
          expect(runs, 'the runs made').toBe(680);
          expect(
            Math.abs(worstOffset),
            "the picture furthest from the run's median (ms)",
          ).toBeLessThanOrEqual(LIMIT_MS);
        });
});
