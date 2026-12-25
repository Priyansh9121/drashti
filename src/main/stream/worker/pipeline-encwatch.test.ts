import type * as ChildProcesses from 'node:child_process';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { type ExitFirstChild, exitFirstChild } from '../../testing/processes/exit-first-child';
import { CAP_MS, EncoderWatch, monotonic, STUCK_MS } from './encoder-watch';
import { MkvWriter } from './mkv';
import { PLACE_BOUND_MS, StreamPipeline } from './pipeline';
import type { WorkerStatus } from './protocol';

/*
 * The encoder watchdog (alpha.27 encwatch, ./encoder-watch.ts). An encoder that still runs but gives nothing for
 * STUCK_MS while it is given pictures is started again, once, and the places keep their clocks (S02 B2, P8). It does
 * not act on an encoder that is slow but whose frame count still rises, one given no pictures (the worker held up),
 * one waking from sleep, or one stopped or started again on purpose. It starts the encoder again at most twice in any
 * 2 minutes, and the Stall watch's line is in the log before it does. Every FFmpeg is a stand-in
 * (testing/processes/exit-first-child.ts) on made-up clocks: nothing is started and nothing goes anywhere. The key and the
 * addresses are put together from words when the test runs.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const KEY = [['made', 'up', 'encwatch'].join('-'), ['key', 'placeholder'].join('-')].join('-');
const HERE = ['127', '0', '0', '1'].join('.');
const at = (port: number) => ['rtmp:', '', `${HERE}:${String(port)}`, 'live2'].join('/');
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };
const W3 = (name: string) => `The encoder started again, so the connection to ${name} is starting again.`;
/** The watchdog's line for an encoder that gave nothing for `ms`. */
const restartAfter = (ms: number) =>
  `warn The encoder gave nothing for ${String(ms / 1000)} s while it was given pictures: starting it again`;
const RESTART = restartAfter(STUCK_MS);
const CAPPED = `warn The encoder gave nothing for ${String(STUCK_MS / 1000)} s while it was given pictures, but it was started again 2 times in the last 2 minutes: it is left as it is`;

/** A cluster as FFmpeg writes one to a pipe (as mkv.test.ts): its time, and a video block, a keyframe or not. */
function cluster(timestamp: number, keyframe: boolean): Buffer {
  const parts: Buffer[] = [Buffer.from([0xe7, 0x84]), Buffer.alloc(4)];
  parts[1]?.writeUInt32BE(timestamp, 0);
  const data = Buffer.from([0x81, 0x00, 0x00, keyframe ? 0x80 : 0x00, 0xaa, 0xbb]);
  parts.push(Buffer.from([0xa3, 0x80 | data.length]), data);
  const body = Buffer.concat(parts);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(0x10000000 | body.length, 0);
  return Buffer.concat([Buffer.from([0x1f, 0x43, 0xb6, 0x75]), size, body]);
}

const header = () =>
  new MkvWriter(
    { width: 16, height: 16, format: 'I420', fps: 30 },
    { sampleRate: 48000, channels: 2 },
  ).header();

const turn = () => new Promise((r) => setImmediate(r));
const picture = () => ({ kind: 'video' as const, data: new Uint8Array(16 * 16 * 1.5).fill(90).buffer });

let pipeline: StreamPipeline | null = null;
const made: ExitFirstChild[] = [];
afterEach(() => {
  pipeline?.stop();
  pipeline = null;
  for (const c of made.splice(0)) {
    c.stdout.destroy();
    c.stderr.destroy();
  }
  spawn.mockReset();
  vi.useRealTimers();
});

interface Run {
  p: StreamPipeline;
  logs: string[];
  /** The encoders started, in order. */
  encoders: () => ExitFirstChild[];
  /** Place n's try i (0: its first). */
  try: (n: number, i: number) => ExitFirstChild;
  /** Place n's own state, words and name (1: the first). */
  place: (n?: number) => WorkerStatus['destinations'][number];
  /** The made-up clocks go on, a turn at a time. */
  wait: (ms: number) => Promise<void>;
  /** The worker is held up this long (given no CPU): both clocks move on, and nothing runs meanwhile. */
  heldUp: (ms: number) => void;
  /** The lines that plan a place's reconnect (S02). */
  retries: () => string[];
  /** The watchdog's lines: an encoder started again, and one left as it is. */
  restarts: () => string[];
  capped: () => string[];
}

/**
 * The pipeline going live to `places` places (each its own port), with the encoder watchdog on a made-up monotonic
 * clock, and a picture from the Program at once. Started FFmpegs are stand-ins: the connections first (in place
 * order), then the encoder.
 */
async function goLive(o: { places?: number } = {}): Promise<Run> {
  vi.useFakeTimers({
    toFake: ['Date', 'performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.setSystemTime(new Date(2026, 11, 3, 6, 0, 0));
  let held = 0;
  const started: { child: ExitFirstChild; args: readonly string[] }[] = [];
  spawn.mockImplementation((_command: string, args: readonly string[]) => {
    const child = exitFirstChild();
    // What it is given is taken at once.
    const stdin = new Writable({
      write(_chunk: Buffer, _encoding, done) {
        done();
      },
    });
    child.stdin.destroy();
    Object.assign(child, { stdin });
    started.push({ child, args });
    made.push(child);
    process.nextTick(() => {
      child.emit('spawn');
    });
    return child;
  });
  const logs: string[] = [];
  const p = new StreamPipeline({
    status: () => undefined,
    log: (level, line) => {
      logs.push(`${level} ${line}`);
    },
    encoderWatch: { now: () => performance.now() + held },
  });
  pipeline = p;
  await p.start({
    ffmpeg: 'placeholder-ffmpeg',
    platform: process.platform,
    preset,
    encoder: 'libx264',
    caFile: null,
  });
  p.fromProgram({ kind: 'format', width: 16, height: 16, format: 'I420' });
  const ports = Array.from({ length: o.places ?? 1 }, (_, i) => 1935 + i);
  p.goLive(
    at(ports[0] ?? 1935),
    KEY,
    ports.slice(1).map((port) => ({ id: `place ${String(port)}`, url: at(port), key: KEY })),
  );
  p.fromProgram(picture());
  await turn();
  const isEncoder = (args: readonly string[]) => args.at(-1) === 'pipe:1';
  return {
    p,
    logs,
    encoders: () => started.filter((s) => isEncoder(s.args)).map((s) => s.child),
    try: (n, i) => {
      const found = started.filter((s) => s.args.at(-1) === at(ports[n - 1] ?? 0))[i]?.child;
      if (!found) throw new Error(`no try ${String(i)} for place ${String(n)}`);
      return found;
    },
    place: (n = 1) => {
      const d = p.status().destinations[n - 1];
      if (!d) throw new Error(`no place ${String(n)}`);
      return d;
    },
    wait: async (ms) => {
      await vi.advanceTimersByTimeAsync(ms);
      await turn();
    },
    heldUp: (ms) => {
      held += ms;
      vi.setSystemTime(Date.now() + ms);
    },
    retries: () => logs.filter((l) => l.includes('Trying again in')),
    restarts: () => logs.filter((l) => l.includes('starting it again')),
    capped: () => logs.filter((l) => l.includes('it is left as it is')),
  };
}

/** The encoder's header and a keyframe (its first cluster arms the watchdog); every place waiting starts from it. */
async function keyframe(encoder: ExitFirstChild | undefined, timestamp = 0): Promise<void> {
  encoder?.stdout.write(Buffer.concat([header(), cluster(timestamp, true)]));
  await turn();
}

/** One more cluster from an encoder that has given its header. */
async function more(encoder: ExitFirstChild | undefined, timestamp: number): Promise<void> {
  encoder?.stdout.write(cluster(timestamp, false));
  await turn();
}

/** The encoder's once-a-second progress, with its frame count. */
async function progress(encoder: ExitFirstChild | undefined, frame: number): Promise<void> {
  encoder?.stderr.write(`frame=${String(frame)}\nfps=1.0\nprogress=continue\n`);
  await turn();
}

/** A try's FFmpeg says it has written something: the place is on air. */
async function onAir(attempt: ExitFirstChild | undefined, size = 100): Promise<void> {
  attempt?.stderr.write(`total_size=${String(size)}\nprogress=continue\n`);
  await turn();
}

describe('the encoder watchdog (alpha.27 encwatch)', () => {
  it('starts an encoder that gives nothing while it is given pictures again, once, and the places keep their clocks (B2, P8)', async () => {
    const run = await goLive({ places: 2 });
    const first = run.encoders()[0];
    await keyframe(first);
    await onAir(run.try(1, 0));
    expect(run.place(1).state).toBe('live');
    const second = run.place(2).name;
    // From here it gives nothing. Its once-a-second progress still comes, with its frame count unchanged.
    for (let s = 1; s < STUCK_MS / 1000; s++) {
      await run.wait(1000);
      await progress(first, 12);
    }
    expect(run.encoders()).toHaveLength(1);
    expect(run.restarts()).toEqual([]);
    await run.wait(1000);
    // At 15 s it is started again, saying why, as a change of size starts it.
    expect(run.restarts()).toEqual([RESTART]);
    expect(run.encoders()).toHaveLength(2);
    expect(first?.signalCode).toBe('SIGTERM');
    // No new words where the operator looks: no error, and a place says only B2's (avfade27's pre-read, 8).
    expect(run.p.status().error).toBeNull();
    expect(JSON.stringify(run.p.status())).not.toContain('gave nothing');
    // Place 1 was on air: it says so until its new try is on air (B2).
    expect(run.place(1).state).toBe('reconnecting');
    expect(run.place(1).message).toBe(W3(run.place(1).name));
    // An encoder that gives nothing is a failure, not a planned restart (S17): error reports count it.
    expect(run.p.status().live).toMatchObject({ state: 'reconnecting' });
    expect(run.p.status().live.planned).toBeUndefined();
    // Place 2 was not on air. It keeps its clock (P8): its bound comes 30 s after its try started, not after the
    // restart.
    await run.wait(PLACE_BOUND_MS - STUCK_MS - 1000);
    expect(run.retries()).toEqual([]);
    await run.wait(1000);
    expect(run.retries()).toHaveLength(1);
    expect(run.retries()[0]).toContain(second);
    // The new encoder takes 25 s to give its first picture, as a slow computer may: that is S02's, not the watchdog's.
    await run.wait(10_000);
    expect(run.encoders()).toHaveLength(2);
    expect(run.restarts()).toHaveLength(1);
    // Its first picture at last, then slow: no cluster for 20 s, but its own frame count, counted from 0, rises every
    // 5 s. The first encoder's count (12) is not its own (avfade27's pre-read, 3).
    const next = run.encoders()[1];
    await keyframe(next);
    for (let s = 1; s <= 20; s++) {
      await run.wait(1000);
      await progress(next, Math.floor(s / 5));
    }
    expect(run.encoders()).toHaveLength(2);
    expect(run.restarts()).toHaveLength(1);
  });

  it('leaves an encoder that is slow but whose frame count still rises', async () => {
    const run = await goLive();
    const encoder = run.encoders()[0];
    await keyframe(encoder);
    await onAir(run.try(1, 0));
    // A minute and a half on a busy computer: its clusters come 20 s apart, and its frame count rises every 5 s.
    for (let s = 1; s <= 90; s++) {
      await run.wait(1000);
      await progress(encoder, 30 + Math.floor(s / 5));
      if (s % 20 === 0) await more(encoder, s * 1000);
    }
    expect(run.encoders()).toHaveLength(1);
    expect(run.restarts()).toEqual([]);
    expect(run.place(1).state).toBe('live');
  });

  it('counts only time it is given pictures: the worker held up gives it none, and the wait starts again after', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.try(1, 0));
    await run.wait(5000);
    // The worker is held up for 20 s (given no CPU): the encoder is given nothing meanwhile.
    run.heldUp(20_000);
    // Given pictures again (the first silence comes a moment after it goes on), and nothing from the encoder: it is
    // started again 15 s after that, not at once.
    await run.wait(STUCK_MS);
    expect(run.encoders()).toHaveLength(1);
    expect(run.restarts()).toEqual([]);
    await run.wait(1000);
    expect(run.restarts()).toEqual([RESTART]);
    expect(run.encoders()).toHaveLength(2);
  });

  it('starts the wait again when the computer wakes', async () => {
    const run = await goLive();
    const encoder = run.encoders()[0];
    await keyframe(encoder);
    await onAir(run.try(1, 0));
    await run.wait(10_000);
    // The computer sleeps for a minute: nothing runs. On a Mac the monotonic clock stands still meanwhile, and the
    // wall clock moves on. It wakes, and the main process says so.
    vi.setSystemTime(Date.now() + 60_000);
    run.p.resumed();
    // The encoder, waking too, gives its next cluster 12 s later, and then steadily.
    await run.wait(12_000);
    expect(run.encoders()).toHaveLength(1);
    expect(run.restarts()).toEqual([]);
    for (let s = 1; s <= 20; s++) {
      await more(encoder, (22 + s) * 1000);
      await run.wait(1000);
    }
    expect(run.encoders()).toHaveLength(1);
    expect(run.restarts()).toEqual([]);
  });

  it('starts it again at most twice in any 2 minutes: past that it says so once and leaves it, and S02 acts as before', async () => {
    const run = await goLive();
    // Each encoder gives one picture, then nothing.
    await keyframe(run.encoders()[0]);
    await run.wait(STUCK_MS);
    expect(run.encoders()).toHaveLength(2);
    await keyframe(run.encoders()[1], STUCK_MS);
    await run.wait(STUCK_MS);
    expect(run.encoders()).toHaveLength(3);
    expect(run.restarts()).toEqual([RESTART, RESTART]);
    await keyframe(run.encoders()[2], 2 * STUCK_MS);
    await run.wait(STUCK_MS);
    // A third within 2 minutes of the first: not started again, and one line says so.
    expect(run.encoders()).toHaveLength(3);
    expect(run.capped()).toEqual([CAPPED]);
    const retries = run.retries().length;
    // Still nothing from it: no restart and no other line while the first is within 2 minutes. The place's bound
    // goes on letting its try go, as before (S02).
    await run.wait(CAP_MS - 2 * STUCK_MS);
    expect(run.encoders()).toHaveLength(3);
    expect(run.capped()).toEqual([CAPPED]);
    expect(run.retries().length).toBeGreaterThan(retries);
    // Once the first is more than 2 minutes back, it may be started again: never 3 in any 2 minutes. Its line says how
    // long the third encoder gave nothing: since its picture at 30 s.
    await run.wait(1000);
    expect(run.encoders()).toHaveLength(4);
    expect(run.restarts()).toEqual([RESTART, RESTART, restartAfter(STUCK_MS + CAP_MS + 1000 - 2 * STUCK_MS)]);
  });

  it('never acts while the stream and the recording are off, on an encoder started again on purpose, or while the worker stops', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.try(1, 0));
    await run.wait(5000);
    // The operator ends the stream: neither on air nor recording (quietIfIdle). The encoder still runs and is given
    // pictures, and gives nothing.
    run.p.endLive();
    await run.wait(60_000);
    expect(run.encoders()).toHaveLength(1);
    expect(run.restarts()).toEqual([]);
    // On air again with the encoder still giving nothing: its wait starts at the Go, not before it (pre-read, 4).
    run.p.goLive(at(1935), KEY, []);
    await run.wait(STUCK_MS - 1000);
    expect(run.encoders()).toHaveLength(1);
    expect(run.restarts()).toEqual([]);
    // The Program changes size: the encoder is started again on purpose. Its first picture takes 25 s: S02's, not the
    // watchdog's.
    run.p.fromProgram({ kind: 'format', width: 32, height: 32, format: 'I420' });
    await turn();
    expect(run.encoders()).toHaveLength(2);
    await run.wait(25_000);
    expect(run.encoders()).toHaveLength(2);
    // It gives its picture, then nothing for 14 s, and the worker stops.
    await keyframe(run.encoders()[1]);
    await run.wait(STUCK_MS - 1000);
    run.p.stop();
    await run.wait(60_000);
    expect(run.encoders()).toHaveLength(2);
    expect(run.restarts()).toEqual([]);
  });
});

describe('the encoder watchdog in the log and on the worker’s own clock', () => {
  it('logs the Stall watch’s line for the encoder before it starts the encoder again (lead)', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.try(1, 0));
    await run.wait(STUCK_MS);
    const stall = run.logs.findIndex((l) => l.startsWith('warn Stall watch: the encoder gave no cluster'));
    const restart = run.logs.indexOf(RESTART);
    expect(stall).toBeGreaterThanOrEqual(0);
    expect(restart).toBeGreaterThan(stall);
  });

  it('runs on the real monotonic clock the worker gives it, which a performance.now taken from its object would not (pre-read, 1)', () => {
    const lines: string[] = [];
    const watch = new EncoderWatch({ now: monotonic, say: (line) => lines.push(line) });
    watch.started();
    watch.cluster();
    watch.fed();
    watch.progress(1);
    watch.resumed();
    expect(watch.tick(true)).toBe(false);
    expect(lines).toEqual([]);
    expect(Number.isFinite(monotonic())).toBe(true);
  });
});

/**
 * An encoder wedged in the GPU (reviewer27’s SHOULD-1, encwatch2): FFmpeg’s SIGTERM handler only sets a flag, which an
 * encoder stuck in VideoToolbox never reads, so it ends only when killed (SIGKILL). The signals it is sent, in order.
 */
function wedged(encoder: ExitFirstChild | undefined): NodeJS.Signals[] {
  if (!encoder) throw new Error('no encoder');
  const sent: NodeJS.Signals[] = [];
  const kill = encoder.kill.bind(encoder);
  encoder.kill = (signal: NodeJS.Signals = 'SIGTERM') => {
    sent.push(signal);
    if (signal === 'SIGKILL') kill(signal);
    return true;
  };
  return sent;
}

/** An encoder that ends when asked, as the stand-in does: the signals it is sent, in order. */
function heard(encoder: ExitFirstChild | undefined): NodeJS.Signals[] {
  if (!encoder) throw new Error('no encoder');
  const sent: NodeJS.Signals[] = [];
  const kill = encoder.kill.bind(encoder);
  encoder.kill = (signal: NodeJS.Signals = 'SIGTERM') => {
    sent.push(signal);
    return kill(signal);
  };
  return sent;
}

describe('an encoder started again that does not end when asked (reviewer27’s SHOULD-1, encwatch2)', () => {
  /** An encoder that gave its picture, on air, and then nothing: the watchdog starts it again at STUCK_MS. */
  async function stuckThenRestarted(signals: (e: ExitFirstChild | undefined) => NodeJS.Signals[]) {
    const run = await goLive();
    const first = run.encoders()[0];
    const sent = signals(first);
    await keyframe(first);
    await onAir(run.try(1, 0));
    await run.wait(STUCK_MS);
    expect(run.restarts()).toEqual([RESTART]);
    expect(run.encoders()).toHaveLength(2);
    expect(sent).toEqual(['SIGTERM']);
    return { run, first, sent };
  }

  it('is killed 3 s after it was asked to end, once, and the new encoder is left alone', async () => {
    const { run, first, sent } = await stuckThenRestarted(wedged);
    // Asked, and still running.
    expect(first?.signalCode).toBeNull();
    await run.wait(2000);
    expect(sent).toEqual(['SIGTERM']);
    expect(first?.signalCode).toBeNull();
    // 3 s after it was asked: killed.
    await run.wait(1000);
    expect(sent).toEqual(['SIGTERM', 'SIGKILL']);
    expect(first?.signalCode).toBe('SIGKILL');
    // Once only; the encoder that took its place is not touched, and nothing more is said.
    await run.wait(30_000);
    expect(sent).toEqual(['SIGTERM', 'SIGKILL']);
    expect(run.encoders()[1]?.signalCode).toBeNull();
    expect(run.restarts()).toEqual([RESTART]);
  });

  it('is not killed when it ended as asked', async () => {
    const { run, first, sent } = await stuckThenRestarted(heard);
    expect(first?.signalCode).toBe('SIGTERM');
    await run.wait(10_000);
    expect(sent).toEqual(['SIGTERM']);
  });

  it('is killed at once when the worker stops within those 3 s (Drashti quitting may not wait for them)', async () => {
    const { run, first, sent } = await stuckThenRestarted(wedged);
    await run.wait(1000);
    const next = heard(run.encoders()[1]);
    run.p.stop();
    await turn();
    expect(sent).toEqual(['SIGTERM', 'SIGKILL']);
    expect(first?.signalCode).toBe('SIGKILL');
    // The encoder in use is given a moment to finish (robust27 R27-1: asked at STOP_TERM_MS).
    expect(next).toEqual([]);
    await run.wait(3000);
    expect(next).toEqual(['SIGTERM']);
    expect(sent).toEqual(['SIGTERM', 'SIGKILL']);
  });
});
