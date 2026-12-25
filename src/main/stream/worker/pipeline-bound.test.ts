import type * as ChildProcesses from 'node:child_process';
import type * as Fs from 'node:fs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { type ExitFirstChild, exitFirstChild } from '../../testing/processes/exit-first-child';
import { MkvWriter } from './mkv';
import { partFile, STOP_EXIT_MS, STOP_KILL_MS, STOP_TERM_MS, StreamPipeline } from './pipeline';
import { DRAIN_MS, type WorkerStatus } from './protocol';

/*
 * A place that is not on air 30 s after its try started is let go and connects again (S02, n-a27-connecting.md,
 * option B as ruled): through the usual reconnect, its waits and its count, with a reason; an encoder started again
 * keeps the place's clock (B), a try counts as working only after 30 s on air (B1), and a place on air whose encoder
 * starts again says so until its new try is on air (B2). The other places, the recording and a try that cannot start
 * are as they were. Every FFmpeg is a stand-in (testing/processes/exit-first-child.ts) on a made-up clock: nothing is started
 * and nothing goes anywhere. The key and the addresses are put together from words when the test runs.
 */

const spawn = vi.hoisted(() => vi.fn());
// The recording's files, as the pipeline makes them: each one real, in a folder of the test's own. On a slow disk
// (disk.slow), what is written is taken, but a file ended is not finished (nor closed) until the test lets it go
// (disk.held, oldest first); its descriptor is closed then.
const files = vi.hoisted(() => [] as Fs.WriteStream[]);
const disk = vi.hoisted(() => ({ slow: false, held: [] as (() => void)[] }));
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof Fs>();
  const { Writable } = await import('node:stream');
  const createWriteStream = ((...args: Parameters<typeof actual.createWriteStream>) => {
    const fd = (args[1] as { fd?: number } | undefined)?.fd;
    const file = disk.slow
      ? (new Writable({
          write(_chunk, _encoding, done) {
            done();
          },
          final(done) {
            disk.held.push(() => {
              if (fd !== undefined) actual.closeSync(fd);
              done();
            });
          },
        }) as unknown as Fs.WriteStream)
      : actual.createWriteStream(...args);
    files.push(file);
    return file;
  }) as typeof actual.createWriteStream;
  return { ...actual, createWriteStream, default: { ...actual, createWriteStream } };
});
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const KEY = [['made', 'up', 'bound'].join('-'), ['key', 'placeholder'].join('-')].join('-');
const HERE = ['127', '0', '0', '1'].join('.');
const at = (port: number) => ['rtmp:', '', `${HERE}:${String(port)}`, 'live2'].join('/');
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };
/** The ruled bound (S02-2): 30 s from the try's start without being on air. */
const BOUND = 30_000;
const REFUSED = [
  '[tcp @ 0x0] Connection refused',
  '[out#0/flv @ 0x0] Error opening output: Connection refused',
  '',
].join('\n');
const W1 = (name: string) => `No picture reached the connection to ${name}.`;
const W2 = (name: string) => `The connection to ${name} did not open.`;
const W3 = (name: string) => `The encoder started again, so the connection to ${name} is starting again.`;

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
let dir = '';
const made: ExitFirstChild[] = [];
afterEach(async () => {
  pipeline?.stop();
  pipeline = null;
  for (const c of made.splice(0)) {
    c.stdout.destroy();
    c.stderr.destroy();
  }
  spawn.mockReset();
  for (const letGo of disk.held.splice(0)) letGo();
  disk.slow = false;
  vi.useRealTimers();
  // A file ended closes a moment later, and Windows removes no folder while a file in it is still open (ENOTEMPTY,
  // T5 on CI's Windows): the folder goes once every file in it has closed.
  await Promise.all(
    files
      .splice(0)
      .filter((file) => !file.closed)
      .map(
        (file) =>
          new Promise<void>((resolve) => {
            file.once('close', () => {
              resolve();
            });
          }),
      ),
  );
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = '';
});

interface Run {
  p: StreamPipeline;
  logs: string[];
  /** The encoders started, in order. */
  encoders: () => ExitFirstChild[];
  /** The tries started for place n (1: the first), in order. */
  tries: (n?: number) => ExitFirstChild[];
  /** Place n's try i (0: its first). */
  try: (n: number, i: number) => ExitFirstChild;
  /** Bytes each stand-in has been given. */
  given: (child: ExitFirstChild) => number;
  /** Place n's own state, words and name (1: the first). */
  place: (n?: number) => WorkerStatus['destinations'][number];
  live: () => WorkerStatus['live'];
  /** The made-up clock goes on, a turn at a time. */
  wait: (ms: number) => Promise<void>;
  /** The lines that plan a reconnect. */
  retries: () => string[];
}

/**
 * The pipeline going live to `places` places (each its own port), with a picture from the Program at once unless
 * `picture` is false, and recording too if `record`. Started FFmpegs are stand-ins: the connections first (in place
 * order), then the encoder once a picture comes.
 */
async function goLive(
  o: { places?: number; picture?: boolean; record?: boolean; partBytes?: number } = {},
): Promise<Run> {
  vi.useFakeTimers({
    toFake: ['Date', 'hrtime', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.setSystemTime(new Date(2026, 11, 3, 2, 0, 0));
  const started: { child: ExitFirstChild; args: readonly string[] }[] = [];
  const bytes = new Map<ExitFirstChild, number>();
  spawn.mockImplementation((_command: string, args: readonly string[]) => {
    const child = exitFirstChild();
    // What it is given is taken at once, and counted.
    const stdin = new Writable({
      write(chunk: Buffer, _encoding, done) {
        bytes.set(child, (bytes.get(child) ?? 0) + chunk.length);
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
    freeBytes: () => 100 * 1024 ** 3,
    datasync: (_fd, done) => {
      done(null);
    },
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
  if (o.record) {
    dir = mkdtempSync(join(tmpdir(), 'drashti-bound-'));
    p.record(join(dir, 'recording.mkv'), 2 * 1024 ** 3, o.partBytes);
  }
  const ports = Array.from({ length: o.places ?? 1 }, (_, i) => 1935 + i);
  p.goLive(
    at(ports[0] ?? 1935),
    KEY,
    ports.slice(1).map((port) => ({ id: `place ${String(port)}`, url: at(port), key: KEY })),
  );
  if (o.picture !== false) p.fromProgram(picture());
  await turn();
  const isEncoder = (args: readonly string[]) => args.at(-1) === 'pipe:1';
  return {
    p,
    logs,
    encoders: () => started.filter((s) => isEncoder(s.args)).map((s) => s.child),
    tries: (n = 1) => started.filter((s) => s.args.at(-1) === at(ports[n - 1] ?? 0)).map((s) => s.child),
    try: (n, i) => {
      const found = started.filter((s) => s.args.at(-1) === at(ports[n - 1] ?? 0))[i]?.child;
      if (!found) throw new Error(`no try ${String(i)} for place ${String(n)}`);
      return found;
    },
    given: (child) => bytes.get(child) ?? 0,
    place: (n = 1) => {
      const d = p.status().destinations[n - 1];
      if (!d) throw new Error(`no place ${String(n)}`);
      return d;
    },
    live: () => p.status().live,
    wait: async (ms) => {
      await vi.advanceTimersByTimeAsync(ms);
      await turn();
    },
    retries: () => logs.filter((l) => l.includes('Trying again in')),
  };
}

/** The encoder's header, and a cluster that starts no picture: nothing a place can start from. */
async function noPicture(encoder: ExitFirstChild | undefined): Promise<void> {
  encoder?.stdout.write(Buffer.concat([header(), cluster(0, false)]));
  await turn();
}

/** The encoder's header and a keyframe: every place waiting starts from it. */
async function keyframe(encoder: ExitFirstChild | undefined, timestamp = 0): Promise<void> {
  encoder?.stdout.write(Buffer.concat([header(), cluster(timestamp, true)]));
  await turn();
}

/** A try's FFmpeg says it has written something: the place is on air. */
async function onAir(attempt: ExitFirstChild | undefined, size = 100): Promise<void> {
  attempt?.stderr.write(`total_size=${String(size)}\nprogress=continue\n`);
  await turn();
}

/** A try's FFmpeg ends by itself, with these last words, and is read to its close. */
async function ends(attempt: ExitFirstChild | undefined, words = REFUSED): Promise<void> {
  if (!attempt) throw new Error('no try to end');
  const closed = new Promise((r) => attempt.once('close', r));
  attempt.end(1, { stderr: words });
  await closed;
  await turn();
}

describe('a place not on air 30 s after its try started (S02)', () => {
  for (const [what, withPicture] of [
    ['the encoder gives no picture (P4)', true],
    ['the Program has sent no picture, so no encoder has started (P3)', false],
  ] as const)
    it(`is let go at 30 s and connects again through the usual reconnect, saying why, when ${what} (T1)`, async () => {
      const run = await goLive({ picture: withPicture });
      if (withPicture) await noPicture(run.encoders()[0]);
      else expect(run.encoders()).toEqual([]);
      await run.wait(BOUND - 1000);
      expect(run.live().state).toBe('connecting');
      expect(run.live().message).toBe('Connecting to YouTube…');
      expect(run.retries()).toEqual([]);
      await run.wait(1000);
      const first = run.try(1, 0);
      expect(first.stdin.writableEnded).toBe(true);
      expect(run.live().state).toBe('reconnecting');
      expect(run.live().message).toBe(`${W1('YouTube')} Trying again in 1 s (try 1).`);
      expect(run.live().reconnects).toBe(1);
      expect(run.retries()).toEqual([`warn ${W1('YouTube')} Trying again in 1 s`]);
      await run.wait(1000);
      expect(run.tries()).toHaveLength(2);
      expect(run.live().message).toBe('Connecting to YouTube again…');
      // The try let go is stopped a moment later; its exit plans no second reconnect.
      await run.wait(2000);
      expect(first.signalCode).toBe('SIGTERM');
      expect(run.retries()).toHaveLength(1);
      expect(run.logs.join('\n')).not.toContain(KEY);
    });

  it('connects again too when the computer’s clock is set back an hour meanwhile (alpha.31)', async () => {
    const run = await goLive();
    await noPicture(run.encoders()[0]);
    await run.wait(5000);
    vi.setSystemTime(Date.now() - 3_600_000);
    await run.wait(BOUND);
    expect(run.live().message, 'on air again, not an hour later').not.toBe('Connecting to YouTube…');
    expect(run.retries().length).toBeGreaterThan(0);
  });

  it('an encoder that keeps stopping keeps the place’s clock: each new try it brings does not start it again (T2, P8)', async () => {
    const run = await goLive();
    // Every 2 s the encoder stops; a new one starts 1 s later, and each time the place's try starts again with it.
    for (let s = 1; s <= 14; s++) {
      await run.wait(2000);
      run.encoders().at(-1)?.end(1);
      await turn();
    }
    await run.wait(BOUND - 1000 - 28_000);
    expect(run.tries().length).toBeGreaterThanOrEqual(14);
    expect(run.live().state).toBe('connecting');
    expect(run.retries()).toEqual([]);
    await run.wait(1000);
    expect(run.live().state).toBe('reconnecting');
    expect(run.live().message).toBe(`${W1('YouTube')} Trying again in 1 s (try 1).`);
    expect(run.retries()).toHaveLength(1);
  });

  it('tries the bound ends wait longer each time, and are counted: 1, 2, then 4 s (T4)', async () => {
    const run = await goLive();
    await noPicture(run.encoders()[0]);
    await run.wait(BOUND);
    await run.wait(1000 + BOUND);
    await run.wait(2000 + BOUND);
    expect(run.retries()).toEqual(
      [1, 2, 4].map((n) => `warn ${W1('YouTube')} Trying again in ${String(n)} s`),
    );
    expect(run.live().message).toBe(`${W1('YouTube')} Trying again in 4 s (try 3).`);
    expect(run.tries()).toHaveLength(3);
  });

  it('counts a try as working only after 30 s on air, not 30 s after it started (T4, B1)', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    // Two refusals: 1 s, then 2 s.
    await ends(run.tries()[0]);
    await run.wait(1000);
    await ends(run.tries()[1]);
    await run.wait(2000);
    // The third try is on air 25 s after it started, and drops 10 s later: 35 s after it started, 10 s on air.
    const third = run.tries()[2];
    await run.wait(25_000);
    await onAir(third);
    expect(run.live().state).toBe('live');
    await run.wait(10_000);
    await ends(third, '[out#0/flv @ 0x0] Error writing trailer: Broken pipe\n');
    expect(run.retries().at(-1)).toBe('warn The connection to YouTube dropped. Trying again in 4 s');
    expect(run.live().message).toBe('The connection to YouTube dropped. Trying again in 4 s (try 3).');
    // A try on air for more than 30 s counts as working: the waits start again, as before.
    await run.wait(4000);
    const fourth = run.tries()[3];
    await onAir(fourth);
    await run.wait(31_000);
    await ends(fourth, '[out#0/flv @ 0x0] Error writing trailer: Broken pipe\n');
    expect(run.retries().at(-1)).toBe('warn The connection to YouTube dropped. Trying again in 1 s');
  });

  it('lets go only the place that is not on air: the others keep their try and what they are sent, and the recording goes on in one part (T5)', async () => {
    const run = await goLive({ places: 2, record: true });
    const encoder = run.encoders()[0];
    await keyframe(encoder);
    const first = run.try(1, 0);
    const second = run.try(2, 0);
    await onAir(first);
    expect(run.place(1).state).toBe('live');
    for (let s = 1; s <= 30; s++) {
      await run.wait(1000);
      encoder?.stdout.write(cluster(s * 1000, s % 2 === 0));
      first.stderr.write(`total_size=${String(100 + s * 1000)}\nprogress=continue\n`);
      await turn();
    }
    // The second had its keyframe at once and never opened: its try is let go, saying so.
    const name = run.place(2).name;
    expect(second.stdin.writableEnded).toBe(true);
    expect(run.place(2).state).toBe('reconnecting');
    expect(run.place(2).message).toBe(`${W2(name)} Trying again in 1 s (try 1).`);
    // The first: the same try, still on air, still given what the encoder gives.
    const before = run.given(first);
    for (let s = 31; s <= 35; s++) {
      await run.wait(1000);
      encoder?.stdout.write(cluster(s * 1000, s % 2 === 0));
      await turn();
    }
    expect(run.tries(1)).toEqual([first]);
    expect(first.stdin.writableEnded).toBe(false);
    expect(run.place(1).state).toBe('live');
    expect(run.given(first)).toBeGreaterThan(before);
    expect(run.live().state).toBe('live');
    // One encoder, and the recording in one part, still growing.
    expect(run.encoders()).toHaveLength(1);
    const recorded = run.p.status().recording;
    expect(recorded.state).toBe('recording');
    expect(recorded.bytes).toBeGreaterThan(0);
    expect(run.logs.filter((l) => l.includes('The recording goes on in part'))).toEqual([]);
  });

  it('a place on air whose encoder starts again says so until its new try is on air, then is on air again since it first was (T6, B2, P9)', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.tries()[0]);
    const since = run.live().since;
    expect(run.live().state).toBe('live');
    await run.wait(10_000);
    run.encoders()[0]?.end(1);
    await turn();
    expect(run.live().state).toBe('reconnecting');
    expect(run.live().message).toBe(W3('YouTube'));
    expect(run.tries()).toHaveLength(2);
    // The new encoder, a second later, gives a keyframe; the new try is on air.
    await run.wait(1000);
    await keyframe(run.encoders()[1]);
    await onAir(run.tries()[1]);
    expect(run.live().state).toBe('live');
    expect(run.live().message).toBeNull();
    expect(run.live().since).toBe(since);
    expect(run.retries()).toEqual([]);
  });

  it('a place on air whose encoder starts again and gives no picture is let go 30 s after the restart (T6, P9)', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.tries()[0]);
    await run.wait(10_000);
    run.encoders()[0]?.end(1);
    await turn();
    await run.wait(1000);
    await noPicture(run.encoders()[1]);
    await run.wait(BOUND - 2000);
    expect(run.live().state).toBe('reconnecting');
    expect(run.live().message).toBe(W3('YouTube'));
    expect(run.retries()).toEqual([]);
    await run.wait(1000);
    expect(run.try(1, 1).stdin.writableEnded).toBe(true);
    expect(run.live().message).toBe(`${W1('YouTube')} Trying again in 1 s (try 1).`);
  });

  it('never lets go a slow start that is on air in time: a picture at 9 s, a keyframe at 9.5 s, on air at 29 s (T7)', async () => {
    const run = await goLive({ picture: false });
    await run.wait(9000);
    run.p.fromProgram(picture());
    await turn();
    await run.wait(500);
    await keyframe(run.encoders()[0]);
    await run.wait(19_500);
    await onAir(run.tries()[0]);
    await run.wait(16_000);
    expect(run.live().state).toBe('live');
    expect(run.tries()).toHaveLength(1);
    expect(run.retries()).toEqual([]);
  });

  it('the stall watch’s line is in the log before the bound acts (T8)', async () => {
    const run = await goLive();
    await noPicture(run.encoders()[0]);
    await run.wait(BOUND);
    const watched = run.logs.findIndex((l) =>
      l.startsWith(
        'warn Stall watch: place 1 try 1: not on air 15.0 s after its FFmpeg started; stage=keyframe',
      ),
    );
    const bound = run.logs.indexOf(`warn ${W1('YouTube')} Trying again in 1 s`);
    expect(watched).toBeGreaterThanOrEqual(0);
    expect(bound).toBeGreaterThan(watched);
  });

  it('a try let go that says its last words after the next try started does not give the next try its reason (N1, review3)', async () => {
    const run = await goLive();
    const encoder = run.encoders()[0];
    await keyframe(encoder);
    await run.wait(BOUND);
    const first = run.try(1, 0);
    expect(run.live().message).toBe(`${W2('YouTube')} Trying again in 1 s (try 1).`);
    // The next try starts a second later, and has its keyframe.
    await run.wait(1000);
    expect(run.tries()).toHaveLength(2);
    encoder?.stdout.write(cluster(31_000, true));
    await turn();
    // Only then does the try let go end, before it would be stopped, with words of its own; they are still logged.
    const late = '[rtmp @ 0x0] Cannot read RTMP handshake response';
    await ends(first, `${late}\n`);
    expect(run.logs).toContain(`warn [connection] ${late}`);
    expect(run.retries()).toHaveLength(1);
    // The next try never opens, and says nothing: its reason is its own.
    await run.wait(BOUND);
    expect(run.try(1, 1).stdin.writableEnded).toBe(true);
    expect(run.retries().at(-1)).toBe(`warn ${W2('YouTube')} Trying again in 2 s`);
    expect(run.live().message).toBe(`${W2('YouTube')} Trying again in 2 s (try 2).`);
  });
});

/**
 * A stand-in that ignores SIGTERM, as an FFmpeg wedged in a write that never returns, or in the GPU, does (robust27
 * R27-1): FFmpeg's SIGTERM only sets a flag, which it never reads. Only SIGKILL ends it. The signals it is sent, in order.
 */
function deaf(child: ExitFirstChild | undefined): NodeJS.Signals[] {
  if (!child) throw new Error('no stand-in child');
  const signals: NodeJS.Signals[] = [];
  const kill = child.kill.bind(child);
  child.kill = (signal: NodeJS.Signals = 'SIGTERM') => {
    signals.push(signal);
    return signal === 'SIGKILL' ? kill(signal) : true;
  };
  return signals;
}

describe('robust27 R27-1: no FFmpeg that ignores SIGTERM outlives the worker, or its own letting go', () => {
  for (const target of ['connection', 'encoder'] as const)
    it(`kills ${target === 'encoder' ? 'an' : 'a'} ${target} that ignores SIGTERM before the worker exits it at 3.5 s, after a moment to finish`, async () => {
      const run = await goLive();
      const child = target === 'connection' ? run.try(1, 0) : run.encoders()[0];
      const signals = deaf(child);
      run.p.stop();
      expect(child?.stdin.writableEnded).toBe(true);
      // Its input has ended: a moment to finish by itself.
      await run.wait(2000);
      expect(signals).toEqual([]);
      // Asked, and then killed, before worker.ts exits the worker at 3500 ms.
      await run.wait(1499);
      expect(signals).toEqual(['SIGTERM', 'SIGKILL']);
      expect(child?.signalCode).toBe('SIGKILL');
    });

  it('kills a try let go at its 30 s bound that ignores SIGTERM, 3 s after asking it, and only it', async () => {
    const run = await goLive({ picture: false });
    const signals = deaf(run.try(1, 0));
    await run.wait(BOUND);
    expect(run.try(1, 0).stdin.writableEnded).toBe(true);
    await run.wait(3000);
    expect(signals).toEqual(['SIGTERM']);
    await run.wait(3000);
    expect(signals).toEqual(['SIGTERM', 'SIGKILL']);
    expect(run.try(1, 0).signalCode).toBe('SIGKILL');
    await run.wait(10_000);
    expect(signals).toEqual(['SIGTERM', 'SIGKILL']);
  });

  it('kills a try let go when the encoder starts again (asked 3 s on) or when the stream ends (asked at DRAIN_MS: the owner’s 30 s for its last seconds), once it ignores SIGTERM for 3 s', async () => {
    for (const how of ['the encoder starts again', 'the stream ends'] as const) {
      const run = await goLive();
      await keyframe(run.encoders()[0]);
      await onAir(run.try(1, 0));
      const signals = deaf(run.try(1, 0));
      if (how === 'the encoder starts again')
        run.p.fromProgram({ kind: 'format', width: 32, height: 32, format: 'I420' });
      else run.p.endLive();
      await turn();
      expect(run.try(1, 0).stdin.writableEnded, how).toBe(true);
      // End lets a place on air finish sending what it has, up to DRAIN_MS (the owner's ruling of 10 Dec 2026).
      const asked = how === 'the stream ends' ? DRAIN_MS : 3000;
      await run.wait(asked - 1);
      expect(signals, how).toEqual([]);
      await run.wait(1);
      expect(signals, how).toEqual(['SIGTERM']);
      await run.wait(3000);
      expect(signals, how).toEqual(['SIGTERM', 'SIGKILL']);
      pipeline?.stop();
    }
  });

  it('after stop(), says when every child it started has gone and the recording’s file has closed', async () => {
    const run = await goLive({ record: true });
    await keyframe(run.encoders()[0]);
    const signals = deaf(run.try(1, 0));
    let gone = false;
    run.p.stop();
    void run.p.allGone().then(() => {
      gone = true;
    });
    // The encoder finishes by itself; the connection does not, nor obeys its SIGTERM.
    run.encoders()[0]?.end(0);
    await run.wait(2999);
    expect(gone).toBe(false);
    await run.wait(1000);
    expect(signals).toEqual(['SIGTERM', 'SIGKILL']);
    await run.p.allGone();
    expect(gone).toBe(true);
  });

  it('after stop(), says so at once when its children finish by themselves', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    const signals = [deaf(run.encoders()[0]), deaf(run.try(1, 0))];
    let gone = false;
    run.p.stop();
    void run.p.allGone().then(() => {
      gone = true;
    });
    run.encoders()[0]?.end(0);
    run.try(1, 0).end(0);
    await run.wait(10);
    expect(gone).toBe(true);
    expect(signals).toEqual([[], []]);
  });

  it('after stop(), waits for the recording’s file to close, even once every child has gone', async () => {
    const run = await goLive({ record: true });
    await keyframe(run.encoders()[0]);
    const file = files.at(-1);
    if (!file) throw new Error('no recording file');
    let closed = false;
    file.once('close', () => {
      closed = true;
    });
    run.p.stop();
    // Every child goes at once, by itself; the file's close comes from the disk, later.
    run.encoders()[0]?.end(0);
    run.try(1, 0).end(0);
    await run.p.allGone();
    expect(closed).toBe(true);
  });

  it('does not kill a child that obeys its SIGTERM in a moment: it is asked at STOP_TERM_MS, before its own 3 s', async () => {
    const run = await goLive();
    const connection = run.try(1, 0);
    const signals: NodeJS.Signals[] = [];
    const kill = connection.kill.bind(connection);
    // It ends 0.5 s after its SIGTERM, as an FFmpeg sending its last bytes may.
    connection.kill = (signal: NodeJS.Signals = 'SIGTERM') => {
      signals.push(signal);
      if (signal === 'SIGKILL') return kill(signal);
      setTimeout(() => {
        connection.end(0);
      }, 500);
      return true;
    };
    run.p.stop();
    await run.wait(STOP_EXIT_MS);
    expect(signals).toEqual(['SIGTERM']);
    expect(connection.exitCode).toBe(0);
  });

  it('asks by STOP_TERM_MS and kills by STOP_KILL_MS, before worker.ts exits the worker at STOP_EXIT_MS', () => {
    expect(STOP_TERM_MS).toBeLessThan(STOP_KILL_MS);
    expect(STOP_KILL_MS).toBeLessThan(STOP_EXIT_MS);
    expect(STOP_EXIT_MS).toBe(3500);
  });
});

describe('reviewer27’s SHOULD-1 on encwatch2: a recording part ended before stop() is written out before the worker exits', () => {
  for (const how of [
    'held when the encoder starts again',
    'rolled over when full',
    'ended when its next part cannot be made',
  ] as const)
    it(`waits for a part ${how}, its disk slow, though every child has gone`, async () => {
      disk.slow = true;
      const run = await goLive({
        record: true,
        partBytes: how === 'held when the encoder starts again' ? undefined : 1,
      });
      await keyframe(run.encoders()[0]);
      expect(files).toHaveLength(1);
      if (how === 'held when the encoder starts again') {
        run.p.fromProgram({ kind: 'format', width: 32, height: 32, format: 'I420' });
      } else {
        // Every next part's name is taken, so none can be made: the recording ends there.
        if (how === 'ended when its next part cannot be made')
          for (let n = 2; n <= 1001; n++) writeFileSync(partFile(join(dir, 'recording.mkv'), n), '');
        run.encoders()[0]?.stdout.write(cluster(1000, true));
      }
      await turn();
      expect(files).toHaveLength(how === 'rolled over when full' ? 2 : 1);
      const first = files[0];
      expect(first?.writableEnded, how).toBe(true);
      expect(first?.closed, how).toBe(false);
      run.p.stop();
      for (const child of made) child.end(0);
      let gone = false;
      void run.p.allGone().then(() => {
        gone = true;
      });
      await run.wait(1000);
      expect(gone, how).toBe(false);
      // The disk catches up, newest file first: allGone() waits for the last.
      while (disk.held.length > 1) {
        disk.held.pop()?.();
        await run.wait(10);
        expect(gone, how).toBe(false);
      }
      disk.held.pop()?.();
      await run.p.allGone();
      expect(first?.closed, how).toBe(true);
    });

  it('does not wait for a part that closed before stop()', async () => {
    disk.slow = true;
    const run = await goLive({ record: true, partBytes: 1 });
    await keyframe(run.encoders()[0]);
    run.encoders()[0]?.stdout.write(cluster(1000, true));
    await turn();
    expect(files).toHaveLength(2);
    disk.held.shift()?.();
    await turn();
    expect(files[0]?.closed).toBe(true);
    run.p.stop();
    for (const child of made) child.end(0);
    // The part open at stop() is ended there; the disk lets it go as soon as it is asked to.
    await turn();
    expect(disk.held).toHaveLength(1);
    disk.held.shift()?.();
    let gone = false;
    void run.p.allGone().then(() => {
      gone = true;
    });
    await run.wait(10);
    expect(gone).toBe(true);
  });
});

/*
 * S17 (the lead's ruling A): an encoder started again because the Program changed size (another preset) is a
 * planned restart. The stream says `planned` while it reconnects for that alone, so error reports file no incident.
 * The words, the badge and Events out are as they were (B2's sentence, the S1 ruling). Any other restart, a drop, a
 * try that cannot start, or the place's bound is not planned: a planned restart that does not come back is an
 * incident as before.
 */
describe('a restart because the Program changed size is planned, and only that (S17)', () => {
  const resize = async (run: Run) => {
    run.p.fromProgram({ kind: 'format', width: 32, height: 32, format: 'I420' });
    await turn();
  };

  it('a place on air reconnects planned, in today’s words, until its new try is on air', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.try(1, 0));
    expect(run.live().planned).toBeUndefined();
    await resize(run);
    expect(run.encoders()).toHaveLength(2);
    expect(run.live()).toMatchObject({ state: 'reconnecting', message: W3('YouTube'), planned: true });
    // Only the stream as a whole says it: a place's own status is as it was.
    expect(run.place(1)).not.toHaveProperty('planned');
    await keyframe(run.encoders()[1]);
    await onAir(run.try(1, 1));
    expect(run.live()).toMatchObject({ state: 'live', message: null });
    expect(run.live().planned).toBeUndefined();
  });

  it('is not planned once its new try is let go at the place’s bound: the reconnect is one as before', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.try(1, 0));
    await resize(run);
    await run.wait(BOUND - 1000);
    expect(run.live()).toMatchObject({ state: 'reconnecting', planned: true });
    await run.wait(1000);
    expect(run.retries()).toHaveLength(1);
    expect(run.live().state).toBe('reconnecting');
    expect(run.live().planned).toBeUndefined();
  });

  it('is not planned when the encoder stops by itself, on air or while a planned reconnect waits', async () => {
    const run = await goLive();
    await keyframe(run.encoders()[0]);
    await onAir(run.try(1, 0));
    run.encoders()[0]?.end(1);
    await turn();
    expect(run.live()).toMatchObject({ state: 'reconnecting', message: W3('YouTube') });
    expect(run.live().planned).toBeUndefined();
    await run.wait(1000);
    await keyframe(run.encoders()[1]);
    await onAir(run.try(1, 1));
    await resize(run);
    expect(run.live()).toMatchObject({ state: 'reconnecting', planned: true });
    // The encoder that size change started stops by itself before the place is back on air.
    run.encoders()[2]?.end(1);
    await turn();
    expect(run.live().state).toBe('reconnecting');
    expect(run.live().planned).toBeUndefined();
  });

  it('with several places, is planned only while every place that reconnects does so for the size change', async () => {
    const run = await goLive({ places: 2 });
    await keyframe(run.encoders()[0]);
    await onAir(run.try(1, 0));
    await onAir(run.try(2, 0));
    await resize(run);
    expect(run.live()).toMatchObject({ state: 'reconnecting', planned: true });
    // Place 2's new try is refused: a reconnect as before, so the stream's is not only the planned one.
    await ends(run.try(2, 1));
    expect(run.place(2).state).toBe('reconnecting');
    expect(run.live().state).toBe('reconnecting');
    expect(run.live().planned).toBeUndefined();
  });
});
