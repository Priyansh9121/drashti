import type * as ChildProcesses from 'node:child_process';
import { createHash, type Hash } from 'node:crypto';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream';
import { type ExitFirstChild, exitFirstChild } from '../../testing/exit-first-child';
import { MkvWriter } from './mkv';
import { StreamPipeline } from './pipeline';
import { type HostSample, StallWatch } from './stall-watch';

/*
 * The stall watch inside the pipeline (./stall-watch.ts): the stream does exactly the same with it, without it, and
 * with one that throws at every word (the same FFmpegs started with the same arguments, the same bytes given to
 * each, the same statuses and the same log, but for the watch's own lines); and a stall's line names its stage
 * from what the pipeline told it. Every FFmpeg is a stand-in (testing/exit-first-child.ts) on a made-up clock:
 * nothing is started and nothing goes anywhere. The key is put together from words when the test runs, with a "+"
 * between two of them, so its address form (encodeURIComponent) is another string that must not be said.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const KEY = [['made', 'up', 'stall', 'watch'].join('-'), ['key', 'placeholder'].join('-')].join('+');
/** What must never be in the log: the key, in both forms. */
const KEYS = [KEY, encodeURIComponent(KEY)];
const FIRST = 'rtmp://127.0.0.1:1935/live2';
const SECOND = 'rtmps://127.0.0.1:1936/live2';
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };
const REFUSED = [
  '[tcp @ 0x0] Connection to tcp://127.0.0.1:1935 failed: Connection refused',
  '[out#0/flv @ 0x0] Error opening output rtmp://127.0.0.1:1935/live2: Connection refused',
  '',
].join('\n');
const calm: HostSample = { load1: 1, cores: 8, freeMemoryPct: 50 };
const isWatch = (line: string) => / Stall watch[ :(]/u.test(line);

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
const closed = (child: ExitFirstChild) => new Promise((r) => child.once('close', r));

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

interface Seen {
  pipeline: StreamPipeline;
  children: ExitFirstChild[];
  /** Each FFmpeg's command and arguments, in the order started. */
  spawns: string[];
  /** All each FFmpeg was given, as a hash, in the same order. */
  given: () => string[];
  statuses: string[];
  logs: string[];
  /** Started FFmpeg n, the encoder or a connection. */
  child(n: number): ExitFirstChild;
}

/**
 * A pipeline gone live to two places, its every FFmpeg a stand-in whose input is taken at once and counted. Each
 * starts as Node tells it ('spawn', a moment later), but for one `startsNot` picks: that one cannot start (no such
 * program, as cause A was): 'error' and 'close', and neither 'spawn' nor 'exit'.
 */
async function goLive(
  stallWatch?: StallWatch | null,
  startsNot: (args: readonly string[]) => boolean = () => false,
): Promise<Seen> {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 11, 2, 21, 0, 0));
  const children: ExitFirstChild[] = [];
  const spawns: string[] = [];
  const hashes: Hash[] = [];
  spawn.mockImplementation((command: string, args: readonly string[]) => {
    const child = exitFirstChild();
    const hash = createHash('sha256');
    hashes.push(hash);
    // What it is given is taken at once, so nothing waits on this computer's turns and every run sees the same.
    const stdin = new Writable({
      write(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done();
      },
    });
    child.stdin.destroy();
    Object.assign(child, { stdin });
    spawns.push(JSON.stringify([command, args]));
    children.push(child);
    made.push(child);
    if (startsNot(args)) child.failToStart();
    else
      process.nextTick(() => {
        child.emit('spawn');
      });
    return child;
  });
  const statuses: string[] = [];
  const logs: string[] = [];
  const p = new StreamPipeline({
    status: (s) => {
      statuses.push(JSON.stringify(s));
    },
    log: (level, line) => {
      logs.push(`${level} ${line}`);
    },
    ...(stallWatch === undefined ? {} : { stallWatch }),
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
  p.goLive(FIRST, KEY, [{ id: 'second', url: SECOND, key: KEY }]);
  // A picture starts the encoder: the third FFmpeg.
  p.fromProgram({ kind: 'video', data: new Uint8Array(16 * 16 * 1.5).fill(90).buffer });
  const child = (n: number) => {
    const c = children[n];
    if (!c) throw new Error(`no FFmpeg ${String(n)}`);
    return c;
  };
  expect(spawns).toHaveLength(3);
  expect(spawns[2]).toContain('pipe:1');
  return {
    pipeline: p,
    children,
    spawns,
    given: () => hashes.map((h) => h.copy().digest('hex')),
    statuses,
    logs,
    child,
  };
}

/**
 * The same show each time: the encoder gives a keyframe every 2 s for 8 s, then nothing; the first place goes on air
 * and its FFmpeg then sends nothing more; the second has its keyframe and never opens. At 20 s the first is refused
 * and the second is stopped. The second's first retry cannot start (its 'error', with no 'exit'); every other retry
 * waits for a keyframe that never comes, until the stream ends at 60 s.
 */
async function show(stallWatch?: StallWatch | null): Promise<Seen> {
  let toSecond = 0;
  const seen = await goLive(stallWatch, (args) => {
    if (args.at(-1) !== SECOND) return false;
    toSecond += 1;
    return toSecond === 2;
  });
  const [first, second, encoder] = [seen.child(0), seen.child(1), seen.child(2)];
  encoder.stdout.write(Buffer.concat([header(), cluster(0, true)]));
  await turn();
  first.stderr.write('total_size=100\nprogress=continue\n');
  for (let s = 1; s <= 4; s++) {
    await vi.advanceTimersByTimeAsync(2000);
    encoder.stdout.write(Buffer.concat([cluster(s * 2000 - 1000, false), cluster(s * 2000, true)]));
    encoder.stderr.write(`frame=${String(s * 60)}\nfps=30\nspeed=1x\nprogress=continue\n`);
    await turn();
  }
  await vi.advanceTimersByTimeAsync(12_000);
  const firstClosed = closed(first);
  first.end(1, { stderr: REFUSED });
  await firstClosed;
  await turn();
  const secondClosed = closed(second);
  second.kill('SIGKILL');
  await secondClosed;
  await turn();
  for (let s = 0; s < 40; s++) {
    await vi.advanceTimersByTimeAsync(1000);
    await turn();
  }
  seen.pipeline.endLive();
  seen.pipeline.stop();
  await vi.advanceTimersByTimeAsync(4000);
  await turn();
  return seen;
}

/** A watch whose every word throws. */
const throwing = new Proxy(new StallWatch({ say: () => undefined }), {
  get(target, name, receiver) {
    const value: unknown = Reflect.get(target, name, receiver);
    return typeof value === 'function'
      ? () => {
          throw new Error('placeholder failure in the stall watch');
        }
      : value;
  },
});

describe('the stall watch in the pipeline', () => {
  it('changes nothing the stream does: with it, without it, or with one that throws, the same FFmpegs, bytes, statuses and log', async () => {
    const runs: { spawns: string[]; given: string[]; statuses: string[]; logs: string[]; watch: string[] }[] =
      [];
    for (const watch of [undefined, null, throwing]) {
      const seen = await show(watch);
      runs.push({
        spawns: seen.spawns,
        given: seen.given(),
        statuses: seen.statuses,
        logs: seen.logs.filter((l) => !isWatch(l)),
        watch: seen.logs.filter(isWatch),
      });
      vi.useRealTimers();
      spawn.mockReset();
    }
    const [own, none, thrown] = runs;
    if (!own || !none || !thrown) throw new Error('a run is missing');
    // The show did what it says: the encoder, two first tries and their retries, one of which could not start; both
    // places reconnecting.
    expect(own.spawns.length).toBeGreaterThanOrEqual(6);
    expect(own.logs.some((l) => l.includes('Trying again in'))).toBe(true);
    expect(own.logs.some((l) => l.includes('could not start'))).toBe(true);
    for (const other of [none, thrown]) {
      expect(other.spawns).toEqual(own.spawns);
      expect(other.given).toEqual(own.given);
      expect(other.statuses).toEqual(own.statuses);
      expect(other.logs).toEqual(own.logs);
      expect(other.watch).toEqual([]);
    }
    // The pipeline's own watch said its lines in the stream's log, and none holds the key.
    for (const kind of [
      'not on air 15.0 s after its FFmpeg started',
      'on air, but nothing more sent',
      'the encoder gave no cluster',
      'after going on air',
      'never on air',
    ])
      expect(
        own.watch.some((l) => l.includes(kind)),
        `a line that says "${kind}"`,
      ).toBe(true);
    for (const key of KEYS) expect([...own.logs, ...own.watch].join('\n')).not.toContain(key);
  });

  it('names each stall’s stage from what the pipeline told it: B while a retry waits for a keyframe that never comes, net while one with its keyframe never opens', async () => {
    const lines: string[] = [];
    const watch = new StallWatch({
      say: (_level, line) => {
        lines.push(line);
      },
      keys: () => [KEY],
      host: () => calm,
    });
    await show(watch);
    // The second place had its keyframe at once, and its FFmpeg never opened the place: the encoder was quiet from 8 s,
    // so it had nothing more to read before dialling.
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^Stall watch: place 2 try 1: not on air 15\.0 s after its FFmpeg started; stage=dial looks=B \| try spawned=0ms keyframe=0ms first-progress=- progress=0 /u,
      ),
    );
    // Each place's retry that started: no keyframe from an encoder quiet since 8 s. The second's try 2 could not
    // start, at once: nothing to say of it.
    for (const [place, attempt] of [
      [1, 2],
      [2, 3],
    ] as const)
      expect(lines).toContainEqual(
        expect.stringMatching(
          new RegExp(
            `^Stall watch: place ${String(place)} try ${String(attempt)}: not on air 15\\.0 s after its FFmpeg started; stage=keyframe looks=B `,
            'u',
          ),
        ),
      );
    expect(lines.filter((l) => l.includes('place 2 try 2'))).toEqual([]);
    // The first went on air, then sent nothing more; refused at 20 s, it says how long it had been on.
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^Stall watch: place 1 try 1 ended \(exit1\) 20\.0 s after going on air; nothing more sent for 20000ms; looks=B /u,
      ),
    );
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^Stall watch: place 2 try 1 ended \(sigkill\) 20\.0 s after its FFmpeg started, never on air; stage=dial looks=B /u,
      ),
    );
    for (const key of KEYS) expect(lines.join('\n')).not.toContain(key);
  });

  it('names a place that has its keyframe from a working encoder, and never opens, as net', async () => {
    const lines: string[] = [];
    const watch = new StallWatch({
      say: (_level, line) => {
        lines.push(line);
      },
      host: () => calm,
    });
    const seen = await goLive(watch);
    const [first, encoder] = [seen.child(0), seen.child(2)];
    encoder.stdout.write(Buffer.concat([header(), cluster(0, true)]));
    await turn();
    first.stderr.write('total_size=100\nprogress=continue\n');
    for (let s = 1; s <= 8; s++) {
      await vi.advanceTimersByTimeAsync(2000);
      encoder.stdout.write(cluster(s * 2000, true));
      encoder.stderr.write(`frame=${String(s * 60)}\nfps=30\nspeed=1x\nprogress=continue\n`);
      first.stderr.write(`total_size=${String(100 + s * 1000)}\nprogress=continue\n`);
      await turn();
    }
    expect(lines).toEqual([
      expect.stringMatching(
        /^Stall watch: place 2 try 1: not on air 15\.0 s after its FFmpeg started; stage=dial looks=net \| try spawned=0ms keyframe=0ms /u,
      ),
    ]);
  });
});
