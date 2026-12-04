import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type * as ChildProcess from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS, STREAM_SOUND_QUIET_MS } from '../../../shared/stream';
import { AUDIO_TRACK, MkvWriter } from './mkv';
import { StreamPipeline } from './pipeline';

/*
 * The stream's sound kept at the time it was captured (S5 on CI's two-core Windows, AMD EPYC 7763: runs 46944121516
 * and 46946206155, 3 Dec 2026; and 46954731113 on a 9V74). In S5's recordings the stream's sound, and its pictures,
 * which follow its sound, jumped 229-497 ms ahead in one step, while the sound page's own players stayed within 7 ms
 * of their clocks. The time was lost before the encoder, in one of two ways:
 *
 * H1. A stall that holds up both the sound page's capture and the stream worker's own process, longer than the
 * capture holds. The capture keeps the newest 300 ms of its 10 ms chunks for a worker that is held up, and drops the
 * oldest beyond that (program/encoder-audio.ts, PCM_QUEUE_CHUNKS). The worker writes silence once no sound has come for
 * 300 ms, but a tick that comes late after its own process was not run writes nothing (./silence-fill.ts), so that
 * sound waiting in its port is taken first. When both were held up, only the newest 300 ms is waiting: the time of the
 * chunks the capture dropped was never written, as sound or as silence. A stall of the sound page alone (the worker's
 * timer on time) did the opposite: the quiet was written as silence, and the newest 300 ms put after it, late.
 *
 * H2. The sound page's renders not run for less than 300 ms (D, the hold taken out, still jumped 206-238 ms ahead):
 * no quiet long enough for silence, and that time was never written either.
 *
 * Each chunk carries its capture time (AudioData.timestamp: Chromium's clock when it was rendered, plus where it sits
 * in its 10 ms chunk, webaudio_media_stream_source.cc; there is no count of samples, so a render not run leaves a gap in
 * the stamps). The worker keeps how far the stream's sound has got in that time: a gap is written as silence first,
 * and time already covered (by the quiet's silence) is cut. Stamps wander by up to a render's period, and drift slowly
 * against the output's own clock, so only a difference over 30 ms is set right, and then right to the stamps; within
 * it, the worker follows the stamps slowly (over 10 s). A stamp an hour back, or further ahead than the time since the
 * last sound, is a new capture clock: the worker follows it at once.
 *
 * Its known cost (accepted for alpha.27, 3 Dec 07:19): stamps that bunch after a gap with no sound lost (an
 * AudioWorklet's catch-up, captions on) or one push stamped late are heard as a short silence, then a skip of as much,
 * and the stream is aligned after. Holding a gap's fill until the stamps are back at their pace is a follow-up.
 *
 * Here the pages send as they capture: sound in 10 ms renders, each of whose samples holds the time it was captured
 * at, and pictures every 1/30 s. FFmpeg is a stand-in that takes everything; each block written is kept, so where each
 * sample sits in the stream shows to a 48 kHz frame.
 */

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
const SAMPLE_RATE = 48_000;
/** One frame of the stream's sound (ms): as exactly as its sound can be placed. */
const FRAME_MS = 1000 / SAMPLE_RATE;
/** One render of the stream's sound (10 ms at 48 kHz), as the sound page's capture hands it on. */
const RENDER_MS = 10;
const RENDER_FRAMES = 480;
/** How many renders the sound page's capture keeps for a worker that is held up (encoder-audio.ts). */
const QUEUE_RENDERS = Math.ceil(STREAM_SOUND_QUIET_MS / RENDER_MS);
const PICTURE_MS = 1000 / 30;
const RUN_MS = 3000;
const STALL_AT = 1000;
/** The stream worker's silence timer asks every 50 ms (pipeline.ts). */
const TICK_MS = 50;
/** Where the capture's own clock stands at the run's start (µs): any time, never the worker's. */
const CAPTURE_US = 7_200_000_000;
/** Each sample sent holds this plus the time it was captured at (ms from the run's start). Silence is 0. */
const MARK_MS = 1000;
/** How far the stamps may be from the stream's sound before it is set right (ms). */
const TOLERANCE_MS = 30;

/** `frames` samples of sound captured from `sound` ms, stamped `at` ms. */
const audio = (sound: number, at: number, frames = RENDER_FRAMES) => {
  const samples = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    samples[i * 2] = MARK_MS + sound + i * FRAME_MS;
    samples[i * 2 + 1] = MARK_MS + sound + i * FRAME_MS;
  }
  return { kind: 'audio' as const, data: samples.buffer, frames, at: CAPTURE_US + at * 1000 };
};
const picture = () => ({ kind: 'video' as const, data: new ArrayBuffer(SIDE * SIDE * 1.5) });

interface Written {
  /** Each block of the sound sent, as written, in the stream's order: when its first sample was captured (ms from
   * the run's start), where it starts in the stream (ms of the stream's own time), and its length (frames). */
  renders: { soundAt: number; streamMs: number; frames: number }[];
  /** Each run of silence written: where it starts in the stream, and how long it is (ms). */
  silences: { streamMs: number; ms: number }[];
  /** All the sound written, silence included (ms of the stream's own time). */
  writtenMs: number;
}

/** Keeps what the pipeline writes of its sound (taken as it goes, so a long run keeps no blocks). */
function written() {
  const blocks = vi.spyOn(MkvWriter.prototype, 'block');
  const made: Written = { renders: [], silences: [], writtenMs: 0 };
  let frames = 0;
  let silent = false;
  const take = (): Written => {
    for (const [track, , data] of blocks.mock.calls) {
      if (track !== AUDIO_TRACK) continue;
      const n = data.length / 8;
      const streamMs = (frames / SAMPLE_RATE) * 1000;
      const first = data.readFloatLE(0);
      if (first !== 0) made.renders.push({ soundAt: first - MARK_MS, streamMs, frames: n });
      else if (silent) {
        const last = made.silences.at(-1);
        if (last) last.ms += (n / SAMPLE_RATE) * 1000;
      } else made.silences.push({ streamMs, ms: (n / SAMPLE_RATE) * 1000 });
      silent = first === 0;
      frames += n;
    }
    blocks.mockClear();
    made.writtenMs = (frames / SAMPLE_RATE) * 1000;
    return made;
  };
  return {
    take,
    done: () => {
      const all = take();
      blocks.mockRestore();
      return all;
    },
  };
}

async function started(): Promise<StreamPipeline> {
  const pipeline = new StreamPipeline({
    status: () => undefined,
    log: () => undefined,
    freeBytes: () => 1e12,
    datasync: (_fd, done) => {
      done(null);
    },
    stallWatch: null,
  });
  await pipeline.start({
    ffmpeg: 'ffmpeg',
    platform: 'linux',
    preset: STREAM_PRESETS.weak,
    encoder: 'libx264',
    caFile: null,
  });
  pipeline.record(join(mkdtempSync(join(tmpdir(), 'capture-stall-')), 'show.mkv'), 0);
  pipeline.fromProgram({ kind: 'format', width: SIDE, height: SIDE, format: 'I420' });
  return pipeline;
}

/** How far each render sits from its own time in the stream, against the first one written (ms; + early). */
const drifts = (made: Written) => {
  const first = made.renders[0];
  if (!first) throw new Error('no sound written');
  return made.renders.map((r) => r.soundAt - first.soundAt - (r.streamMs - first.streamMs));
};
const furthest = (made: Written) => drifts(made).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
const silenceMs = (made: Written) => made.silences.reduce((sum, s) => sum + s.ms, 0);
const cut = (made: Written, frames = RENDER_FRAMES) => made.renders.filter((r) => r.frames < frames).length;
/** The sound sent but never written, as heard: each step forward in the sound from one block written to the next (ms). */
const skippedMs = (made: Written) =>
  made.renders.reduce((sum, r, i) => {
    const before = made.renders[i - 1];
    return before ? sum + Math.max(0, r.soundAt - (before.soundAt + before.frames * FRAME_MS)) : sum;
  }, 0);

interface Sent {
  kind: 'video' | 'audio';
  sentAt: number;
}

/** H1: the sound page's capture not run for `stallMs` from STALL_AT, and the worker either not run too, or on time. */
async function stream(
  stallMs: number,
  worker: 'stalled too' | 'on time',
): Promise<Written & { dropped: number }> {
  const made = written();
  const pipeline = await started();

  const sent: Sent[] = [];
  for (let k = 0; k * PICTURE_MS <= RUN_MS; k++) sent.push({ kind: 'video', sentAt: k * PICTURE_MS + 0.5 });
  for (let t = RENDER_MS; t <= RUN_MS; t += RENDER_MS) sent.push({ kind: 'audio', sentAt: t });
  sent.sort((a, b) => a.sentAt - b.sentAt);
  const end = STALL_AT + stallMs;
  const inStall = (m: Sent) => m.sentAt >= STALL_AT && m.sentAt < end;
  // The capture keeps the newest QUEUE_RENDERS of the renders made in the stall.
  const heldRenders = sent.filter((m) => m.kind === 'audio' && inStall(m));
  const dropped = new Set(heldRenders.slice(0, Math.max(0, heldRenders.length - QUEUE_RENDERS)));

  const take = (m: Sent) => {
    // A render is sent as it ends, stamped with when its first sample was captured.
    pipeline.fromProgram(m.kind === 'video' ? picture() : audio(m.sentAt - RENDER_MS, m.sentAt - RENDER_MS));
  };
  const until = (m: Sent) => {
    vi.advanceTimersByTime(Math.max(0, start + m.sentAt - Date.now()));
    take(m);
  };
  const start = Date.now();
  for (const m of sent.filter((x) => x.sentAt < STALL_AT)) until(m);
  vi.advanceTimersByTime(Math.max(0, start + STALL_AT - Date.now()));
  let caughtUp = end;
  if (worker === 'stalled too') {
    // Not run for the stall: the clock moves on and the worker's timers keep their places, so none comes meanwhile.
    vi.setSystemTime(start + end);
    // Its first tick comes late (within TICK_MS of the stall's end), then what waited is taken, in the order it came.
    vi.advanceTimersByTime(TICK_MS);
    caughtUp = Date.now() - start;
    for (const m of sent.filter(
      (x) => (inStall(x) || x.sentAt >= end) && x.sentAt <= caughtUp && !dropped.has(x),
    ))
      take(m);
  } else {
    // The worker and the picture page run on; the sound page's newest renders come at the stall's end.
    for (const m of sent.filter((x) => inStall(x) && x.kind === 'video')) until(m);
    vi.advanceTimersByTime(Math.max(0, start + end - Date.now()));
    for (const m of heldRenders.filter((x) => !dropped.has(x))) take(m);
  }
  for (const m of sent.filter((x) => x.sentAt > caughtUp || (x.sentAt >= end && worker === 'on time')))
    until(m);
  pipeline.stop();
  return { ...made.done(), dropped: dropped.size };
}

interface Chunk {
  /** When its first sample was captured (ms from the run's start). */
  sound: number;
  /** Its stamp (ms on the capture's clock). */
  at: number;
  /** When it reaches the worker (ms from the run's start). */
  arrive: number;
}

/** Sound only, as `chunks` say (one picture first, which the encoder repeats). */
async function feed(chunks: Chunk[], frames = RENDER_FRAMES): Promise<Written> {
  const made = written();
  const pipeline = await started();
  const start = Date.now();
  pipeline.fromProgram(picture());
  chunks.forEach((c, n) => {
    vi.advanceTimersByTime(Math.max(0, start + c.arrive - Date.now()));
    pipeline.fromProgram(audio(c.sound, c.at, frames));
    if (n % 500 === 0) made.take();
  });
  pipeline.stop();
  return made.done();
}

/** 10 ms renders through `runMs`, each sent as it ends, stamped by `at`. */
const renders = (
  at: (sound: number) => number,
  arrive = (sound: number) => sound + RENDER_MS,
  runMs = RUN_MS,
): Chunk[] =>
  Array.from({ length: runMs / RENDER_MS }, (_, n) => n * RENDER_MS).map((sound) => ({
    sound,
    at: at(sound),
    arrive: arrive(sound),
  }));

describe("the stream's sound stays at the time it was captured", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-03T09:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('within what the capture holds (250 ms, the worker stalled too), every render is taken at its own time', async () => {
    const made = await stream(250, 'stalled too');
    expect(made.dropped).toBe(0);
    expect(made.renders.map((r) => r.soundAt)).toEqual(made.renders.map((_, i) => RENDER_MS * i));
    expect(Math.max(...drifts(made).map(Math.abs))).toBeLessThanOrEqual(1e-6);
    expect(silenceMs(made)).toBe(0);
  });

  // H1: the stall that explains each step S5's recordings showed on the 7763 (300 ms held, the rest dropped), with the
  // worker stalled too (S5: that much ahead), or on time (it wrote silence first: late).
  for (const [lostMs, worker] of [
    [229, 'stalled too'],
    [305, 'stalled too'],
    [455, 'stalled too'],
    [497, 'stalled too'],
    [229, 'on time'],
    [497, 'on time'],
  ] as const)
    it(`a capture stall of ${String(300 + lostMs)} ms, the worker ${worker}: the dropped renders' time is in the stream, exactly`, async () => {
      const made = await stream(300 + lostMs, worker);
      // The harness: the capture dropped the renders older than its newest 300 ms, and only those.
      expect(made.dropped).toBe(Math.floor(lostMs / RENDER_MS) + (lostMs % RENDER_MS === 0 ? 0 : 1));
      expect(made.renders.at(-1)?.soundAt).toBe(RUN_MS - RENDER_MS);
      // The sound written (with any silence) covers the time from its first render to its last, to a frame.
      const covered = RUN_MS - (made.renders[0]?.soundAt ?? Number.NaN);
      expect(
        Math.abs(made.writtenMs - covered),
        'the stream sound written against the time it covers (ms)',
      ).toBeLessThanOrEqual(FRAME_MS);
      // Each render that reached the stream sits at its own time: not early by the time the capture dropped.
      expect(
        Math.abs(furthest(made)),
        'the render furthest from its own time in the stream (ms)',
      ).toBeLessThanOrEqual(FRAME_MS);
    });

  it("H2: the sound page's renders not run for 228 ms (D on the 9V74): that time is written as silence, exactly", async () => {
    const SKIP_MS = 228;
    // Renders not run: neither their sound nor their time comes. The next holds the sound, and the stamp, of 228 ms on.
    const made = await feed(
      renders((sound) => sound).map((c) =>
        c.sound < STALL_AT ? c : { sound: c.sound + SKIP_MS, at: c.at + SKIP_MS, arrive: c.arrive + SKIP_MS },
      ),
    );
    expect(made.silences).toHaveLength(1);
    expect(
      Math.abs(silenceMs(made) - SKIP_MS),
      'the silence written against the time not run (ms)',
    ).toBeLessThanOrEqual(FRAME_MS);
    expect(
      Math.abs(furthest(made)),
      'the render furthest from its own time in the stream (ms)',
    ).toBeLessThanOrEqual(FRAME_MS);
  });

  it("jitter of up to ±25 ms between renders' stamps, for 30 s, writes no silence and cuts nothing", async () => {
    // Each stamped late by 0-25 ms, from a fixed sequence: the first 25 late, then a run 25 late and a run on time.
    const JITTER_RUN_MS = 30_000;
    const late = (n: number) => {
      if (n === 0 || (n >= 100 && n < 150)) return 25;
      if (n >= 200 && n < 250) return 0;
      return (n * 7919) % 26;
    };
    const made = await feed(
      renders(
        (sound) => sound + late(sound / RENDER_MS),
        (sound) => sound + RENDER_MS + 25,
        JITTER_RUN_MS,
      ),
    );
    expect(silenceMs(made), 'silence written for jitter alone (ms)').toBe(0);
    expect(cut(made), 'renders written shorter than taken').toBe(0);
    expect(made.renders).toHaveLength(JITTER_RUN_MS / RENDER_MS);
  });

  for (const ppm of [100, -100])
    it(`stamps drifting ${String(ppm)} ppm from the sound for 10 minutes: no jump, and a gap after it filled to 2 ms`, async () => {
      // 100 ms chunks (as many samples, fewer messages); then the renders not run for 150 ms.
      const CHUNK_MS = 100;
      const LONG_MS = 10 * 60_000;
      const SKIP_MS = 150;
      const chunks: Chunk[] = [];
      for (let n = 0; n * CHUNK_MS < LONG_MS + 1000; n++) {
        const sound = n * CHUNK_MS + (n * CHUNK_MS < LONG_MS ? 0 : SKIP_MS);
        chunks.push({ sound, at: sound * (1 + ppm / 1e6), arrive: sound + CHUNK_MS });
      }
      const frames = (CHUNK_MS / 1000) * SAMPLE_RATE;
      const made = await feed(chunks, frames);
      expect(cut(made, frames), 'chunks written shorter than taken').toBe(0);
      expect(made.renders).toHaveLength(chunks.length);
      // One silence, at the gap: none for the drift.
      expect(made.silences.map((s) => Math.round(s.streamMs / 1000))).toEqual([LONG_MS / 1000]);
      expect(
        Math.abs(silenceMs(made) - SKIP_MS),
        'the time not run, as filled after 10 minutes of drift (ms off)',
      ).toBeLessThanOrEqual(2);
    });

  it('a capture clock an hour back (a new sound page): followed at once, nothing cut, no silence', async () => {
    const made = await feed(renders((sound) => (sound < STALL_AT ? sound : sound - 3_600_000)));
    expect(cut(made), 'renders written shorter than taken').toBe(0);
    expect(made.renders).toHaveLength(RUN_MS / RENDER_MS);
    expect(silenceMs(made), 'silence written (ms)').toBe(0);
  });

  it('a capture clock 10 s ahead with the sound coming on time: followed at once, no silence', async () => {
    const made = await feed(renders((sound) => (sound < STALL_AT ? sound : sound + 10_000)));
    expect(silenceMs(made), 'silence written (ms)').toBe(0);
    expect(cut(made), 'renders written shorter than taken').toBe(0);
    expect(made.renders).toHaveLength(RUN_MS / RENDER_MS);
  });

  it('renders 228 ms late, then caught up in a burst losing nothing: the stream ends at its own time', async () => {
    // From STALL_AT, 23 renders (230 ms of sound) are stamped within 20 ms of each other, 228 ms late; the rest 20 late.
    const BURST = 23;
    const stamp = (sound: number) => {
      const k = (sound - STALL_AT) / RENDER_MS;
      if (k < 0) return sound;
      return k < BURST ? STALL_AT + 228 + (k * 20) / (BURST - 1) : sound + 20;
    };
    const made = await feed(renders(stamp, (sound) => stamp(sound) + RENDER_MS));
    const covered = RUN_MS - (made.renders[0]?.soundAt ?? Number.NaN);
    expect(
      Math.abs(drifts(made).at(-1) ?? Number.NaN),
      'the last render against its own time after the catch-up (ms; neither ahead nor behind)',
    ).toBeLessThanOrEqual(TOLERANCE_MS);
    expect(
      Math.abs(made.writtenMs - covered),
      'the stream sound written against the time it covers (ms)',
    ).toBeLessThanOrEqual(TOLERANCE_MS);
  });

  it('one render stamped 60 ms late with no sound lost, then on time: the stream ends aligned', async () => {
    // (f), the lead's 07:19 row: an isolated spike. The render from STALL_AT is pushed, and stamped, 60 ms late; the
    // ones after it are stamped on time (they reach the worker just after it). No sound is lost.
    const SPIKE_MS = 60;
    const spiked = (sound: number) => (sound === STALL_AT ? SPIKE_MS : 0);
    const made = await feed(
      renders(
        (sound) => sound + spiked(sound),
        (sound) => sound + RENDER_MS + spiked(sound),
      ),
    );
    const covered = RUN_MS - (made.renders[0]?.soundAt ?? Number.NaN);
    expect(
      Math.abs(drifts(made).at(-1) ?? Number.NaN),
      'the last render against its own time after the spike (ms; neither ahead nor behind)',
    ).toBeLessThanOrEqual(TOLERANCE_MS);
    expect(
      Math.abs(made.writtenMs - covered),
      'the stream sound written against the time it covers (ms)',
    ).toBeLessThanOrEqual(TOLERANCE_MS);
    // What is heard, recorded (the known cost above): the spike's time as silence, then as much of the sound skipped.
    expect(
      { silenceMs: Math.round(silenceMs(made)), skippedMs: Math.round(skippedMs(made)) },
      'what is heard around the spike (ms)',
    ).toEqual({ silenceMs: SPIKE_MS, skippedMs: SPIKE_MS });
  });
});
