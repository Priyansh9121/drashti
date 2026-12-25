import type * as ChildProcesses from 'node:child_process';
import type * as Fs from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { type ExitFirstChild, exitFirstChild } from '../../testing/processes/exit-first-child';
import { MkvWriter } from './mkv';
import { STOP_TERM_MS, StreamPipeline } from './pipeline';
import { DRAIN_MS } from './protocol';

/*
 * endtail27 (the lead's ruling of 3 Dec 2026, 23:19, on S/proposals/endtail27.md): End stream lets each place on air
 * take what the encoder had already been given before End (the End mark: the sound and pictures given until then),
 * and then lets it go as before. A cluster that starts after the mark never reaches a place; one that starts at or
 * before it is sent whole (the lead's ruling 2, 4 Dec 08:19). With a recording on, the encoder
 * goes on for it. The worker says when the drain is over (hooks.drained, with End's own number). Every FFmpeg is a
 * stand-in (testing/processes/exit-first-child.ts) on a made-up clock: nothing is started and nothing goes anywhere. The key and
 * the addresses are put together from words when the test runs.
 */

const spawn = vi.hoisted(() => vi.fn());
const files = vi.hoisted(() => [] as Fs.WriteStream[]);
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof Fs>();
  const createWriteStream = ((...args: Parameters<typeof actual.createWriteStream>) => {
    const file = actual.createWriteStream(...args);
    files.push(file);
    return file;
  }) as typeof actual.createWriteStream;
  return { ...actual, createWriteStream, default: { ...actual, createWriteStream } };
});
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const KEY = [['made', 'up', 'endtail'].join('-'), ['key', 'placeholder'].join('-')].join('-');
const HERE = ['127', '0', '0', '1'].join('.');
const at = (port: number) => ['rtmp:', '', `${HERE}:${String(port)}`, 'live2'].join('/');
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };

/** A cluster as FFmpeg writes one to a pipe (as mkv.test.ts): its time, and a video block, a keyframe or not. */
function cluster(timestamp: number, keyframe = false): Buffer {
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
  vi.useRealTimers();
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

/** endtail27's End, with its number (the worker's endLive message carries it), whatever endLive takes today. */
const endWith = (p: StreamPipeline, id: number) => {
  (p as unknown as { endLive: (id: number) => void }).endLive(id);
};

interface Run {
  p: StreamPipeline;
  logs: string[];
  /** The numbers of the Ends the pipeline said it has drained, in order. */
  drained: number[];
  encoder: () => ExitFirstChild;
  /** Place n's try i (n 1: the first; i 0: its first). */
  try: (n?: number, i?: number) => ExitFirstChild;
  tries: (n?: number) => ExitFirstChild[];
  /** Bytes each stand-in has been given. */
  given: (child: ExitFirstChild) => number;
  /** The made-up clock goes on, a turn at a time. */
  wait: (ms: number) => Promise<void>;
  /** The Program's sound, `seconds` of it, a second at a time: the encoder is given it (and a picture per 1/30 s). */
  sound: (seconds: number) => Promise<void>;
  /** The encoder writes these clusters (its header first, once). */
  writes: (...clusters: Buffer[]) => Promise<void>;
}

async function goLive(o: { places?: number; record?: boolean } = {}): Promise<Run> {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 11, 4, 2, 0, 0));
  const started: { child: ExitFirstChild; args: readonly string[] }[] = [];
  const bytes = new Map<ExitFirstChild, number>();
  spawn.mockImplementation((_command: string, args: readonly string[]) => {
    const child = exitFirstChild();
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
  const drained: number[] = [];
  const hooks = {
    status: () => undefined,
    log: (level: string, line: string) => {
      logs.push(`${level} ${line}`);
    },
    freeBytes: () => 100 * 1024 ** 3,
    datasync: (_fd: number, done: (error: NodeJS.ErrnoException | null) => void) => {
      done(null);
    },
    drained: (id: number) => {
      drained.push(id);
    },
  };
  // The drained hook is endtail27's: passed as a variable, so a pipeline without it simply has no use for it.
  const p = new StreamPipeline(hooks);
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
    dir = mkdtempSync(join(tmpdir(), 'drashti-endtail-'));
    p.record(join(dir, 'recording.mkv'), 2 * 1024 ** 3);
  }
  const ports = Array.from({ length: o.places ?? 1 }, (_, i) => 1935 + i);
  p.goLive(
    at(ports[0] ?? 1935),
    KEY,
    ports.slice(1).map((port) => ({ id: `place ${String(port)}`, url: at(port), key: KEY })),
  );
  p.fromProgram(picture());
  await turn();
  const isEncoder = (args: readonly string[]) => args.at(-1) === 'pipe:1';
  const tries = (n = 1) => started.filter((s) => s.args.at(-1) === at(ports[n - 1] ?? 0)).map((s) => s.child);
  let headed = false;
  const run: Run = {
    p,
    logs,
    drained,
    encoder: () => {
      const found = started.filter((s) => isEncoder(s.args)).at(-1)?.child;
      if (!found) throw new Error('no encoder');
      return found;
    },
    tries,
    try: (n = 1, i = 0) => {
      const found = tries(n)[i];
      if (!found) throw new Error(`no try ${String(i)} for place ${String(n)}`);
      return found;
    },
    given: (child) => bytes.get(child) ?? 0,
    wait: async (ms) => {
      await vi.advanceTimersByTimeAsync(ms);
      await turn();
    },
    sound: async (seconds) => {
      for (let s = 0; s < seconds; s++)
        p.fromProgram({ kind: 'audio', data: new Float32Array(48_000 * 2).buffer, frames: 48_000 });
      await turn();
    },
    writes: async (...clusters) => {
      run.encoder().stdout.write(Buffer.concat(headed ? clusters : [header(), ...clusters]));
      headed = true;
      await turn();
    },
  };
  return run;
}

/**
 * The owner's ruling of 10 Dec 2026: a place given everything in End's drain sends it and exits by itself. Its stand-in
 * does so now: End is drained only after that.
 */
async function sentAll(place: ExitFirstChild): Promise<void> {
  place.end(0);
  await turn();
}

/** A try's FFmpeg says it has written something: the place is on air. */
async function onAir(attempt: ExitFirstChild): Promise<void> {
  attempt.stderr.write('total_size=100\nprogress=continue\n');
  await turn();
}

/** On air with the encoder 4 s behind: 5 s of sound given (the End mark at 5,000 ms), clusters out to 1,000 ms. */
async function behind(o: { places?: number; record?: boolean } = {}): Promise<Run> {
  const run = await goLive(o);
  await run.writes(cluster(0, true));
  for (let n = 1; n <= (o.places ?? 1); n++) await onAir(run.try(n));
  await run.sound(5);
  await run.writes(cluster(500), cluster(1000));
  return run;
}

describe('End lets each place on air take what was encoded before End (endtail27)', () => {
  it('R1: the encoder’s clusters from before the End mark still reach the place after End, and its input ends only after the last of them', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 1);
    await turn();
    expect(place.stdin.writableEnded, 'still taking what was encoded before End').toBe(false);
    for (const t of [2000, 3000, 4000, 4966]) {
      const before = run.given(place);
      await run.writes(cluster(t));
      expect(run.given(place), `the cluster at ${String(t)} ms reached the place`).toBeGreaterThan(before);
      expect(place.stdin.writableEnded, `after the cluster at ${String(t)} ms`).toBe(false);
    }
    expect(run.drained, 'not drained while clusters from before End may still come').toEqual([]);
    const before = run.given(place);
    await run.writes(cluster(5033));
    expect(run.given(place), 'the first cluster that starts after the End mark is not sent').toBe(before);
    expect(place.stdin.writableEnded, 'its input ends once the encoder has passed the mark').toBe(true);
    // The owner's ruling of 10 Dec 2026: then it sends what it was given, never asked to end 3 s later (FINISH_MS), and
    // End is drained once its FFmpeg has exited; never tried again.
    expect(run.drained, 'still sending what it was given').toEqual([]);
    await run.wait(3000);
    expect(place.signalCode, 'not asked to end while it sends').toBeNull();
    await sentAll(place);
    expect(run.drained).toEqual([1]);
    expect(run.tries()).toHaveLength(1);
    expect(run.logs.join('\n')).not.toContain(KEY);
  });

  it('R2: with a recording on, the encoder goes on for it, and no cluster from after the End mark reaches the place', async () => {
    const run = await behind({ record: true });
    const place = run.try();
    endWith(run.p, 7);
    await turn();
    const before = run.given(place);
    await run.writes(cluster(3000));
    expect(run.given(place), 'the cluster at 3,000 ms (before End) reached the place').toBeGreaterThan(
      before,
    );
    const sent = run.given(place);
    const recorded = run.p.status().recording.bytes;
    await run.writes(cluster(5033), cluster(6000, true), cluster(7000));
    expect(run.given(place), 'nothing that starts after the End mark reached the place').toBe(sent);
    expect(place.stdin.writableEnded).toBe(true);
    expect(run.p.status().recording.bytes, 'the recording goes on').toBeGreaterThan(recorded);
    expect(run.p.status().recording.state).toBe('recording');
    await sentAll(place);
    expect(run.drained).toEqual([7]);
  });
});

describe('End’s mark, made exact (endtail27, the lead’s ruling 2 of 4 Dec 2026, 08:19)', () => {
  it('a cluster straddling the End mark is sent whole; the next one is not', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 2);
    await turn();
    let before = run.given(place);
    await run.writes(cluster(4900));
    expect(
      run.given(place),
      'the cluster at 4,900 ms holds the End mark (5,000 ms): sent whole',
    ).toBeGreaterThan(before);
    expect(place.stdin.writableEnded).toBe(false);
    expect(run.drained).toEqual([]);
    before = run.given(place);
    await run.writes(cluster(5100));
    expect(run.given(place), 'the next one starts after the mark: not sent').toBe(before);
    expect(place.stdin.writableEnded).toBe(true);
    await sentAll(place);
    expect(run.drained).toEqual([2]);
  });

  it('a cluster that starts at the End mark is sent whole; the next one is not', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 3);
    await turn();
    let before = run.given(place);
    await run.writes(cluster(5000));
    expect(run.given(place), 'the cluster at 5,000 ms starts at the mark: sent').toBeGreaterThan(before);
    expect(place.stdin.writableEnded).toBe(false);
    before = run.given(place);
    await run.writes(cluster(5033));
    expect(run.given(place), 'the cluster at 5,033 ms starts after it: not sent').toBe(before);
    expect(place.stdin.writableEnded).toBe(true);
    await sentAll(place);
    expect(run.drained).toEqual([3]);
  });

  it('the mark is on the encoder’s timeline, not on a place’s own: a place that started 2 s in takes 4,500 ms, not 5,500 ms', async () => {
    const run = await goLive();
    const place = run.try();
    // No picture starts the encoder’s first clusters, so the place starts at 2,000 ms: its own times count from there.
    await run.writes(cluster(0), cluster(1000));
    expect(run.given(place), 'nothing yet: the place waits for a picture').toBe(0);
    await run.writes(cluster(2000, true));
    expect(run.given(place)).toBeGreaterThan(0);
    await onAir(place);
    await run.sound(5);
    endWith(run.p, 4);
    await turn();
    let before = run.given(place);
    await run.writes(cluster(4500));
    expect(
      run.given(place),
      '4,500 ms on the encoder’s timeline (2,500 ms on the place’s): sent',
    ).toBeGreaterThan(before);
    before = run.given(place);
    await run.writes(cluster(5500));
    expect(
      run.given(place),
      '5,500 ms on the encoder’s timeline (3,500 ms on the place’s): after the mark, not sent',
    ).toBe(before);
    expect(place.stdin.writableEnded).toBe(true);
    await sentAll(place);
    expect(run.drained).toEqual([4]);
  });

  it('the Program changing size during the drain starts the encoder again: every draining place is let go at once', async () => {
    const run = await behind({ places: 2 });
    endWith(run.p, 5);
    await turn();
    expect(run.try(1).stdin.writableEnded).toBe(false);
    run.p.fromProgram({ kind: 'format', width: 32, height: 32, format: 'I420' });
    await turn();
    expect(run.logs).toContain('info The Program changed size: the encoder starts again');
    expect(
      run.try(1).stdin.writableEnded,
      'a new encoder starts a new timeline: the mark no longer applies',
    ).toBe(true);
    expect(run.try(2).stdin.writableEnded).toBe(true);
    expect(run.drained).toEqual([5]);
    expect(run.tries(1)).toHaveLength(1);
    expect(run.tries(2)).toHaveLength(1);
  });

  it('the encoder stopping during the drain (and starting again) lets every draining place go at once', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 6);
    await turn();
    run.encoder().end(1);
    await turn();
    await turn();
    expect(place.stdin.writableEnded).toBe(true);
    expect(run.drained).toEqual([6]);
    expect(run.tries()).toHaveLength(1);
  });
});

/** A cluster holding one block of `bytes` (a big picture), its sizes on 4 bytes. */
function bigCluster(timestamp: number, bytes: number): Buffer {
  const time = Buffer.from([0xe7, 0x84, 0, 0, 0, 0]);
  time.writeUInt32BE(timestamp, 2);
  const data = Buffer.alloc(bytes, 0xaa);
  data.set([0x81, 0x00, 0x00, 0x00]);
  const blockSize = Buffer.alloc(4);
  blockSize.writeUInt32BE(0x10000000 | data.length, 0);
  const body = Buffer.concat([time, Buffer.from([0xa3]), blockSize, data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(0x10000000 | body.length, 0);
  return Buffer.concat([Buffer.from([0x1f, 0x43, 0xb6, 0x75]), size, body]);
}

describe('End’s drain never holds a place or the worker without end (endtail27 guards)', () => {
  it('DRAIN_MS is 30 s (the owner’s ruling of 10 Dec 2026: End waits up to 30 s for the recording to finish): a place still draining is let go at it, not before', async () => {
    expect(
      DRAIN_MS,
      'the owner’s 30 s; near twice the worst backlog measured at End on CI’s Windows (15,622 ms, run 47205481095)',
    ).toBe(30_000);
    const run = await behind();
    const place = run.try();
    endWith(run.p, 8);
    await run.wait(DRAIN_MS - 1);
    expect(place.stdin.writableEnded, 'still taking what was encoded before End, just inside the bound').toBe(
      false,
    );
    expect(run.drained).toEqual([]);
    await run.wait(1);
    expect(place.stdin.writableEnded, 'let go at the bound').toBe(true);
    expect(run.drained).toEqual([8]);
  });

  it('a drain that reaches the End mark is over at once, far inside DRAIN_MS', async () => {
    const run = await behind();
    const place = run.try();
    const ended = Date.now();
    endWith(run.p, 9);
    await run.wait(500);
    await run.writes(cluster(4966), cluster(5033));
    expect(place.stdin.writableEnded).toBe(true);
    await sentAll(place);
    expect(run.drained).toEqual([9]);
    expect(Date.now() - ended, 'over at the first cluster after the mark, not at the bound').toBeLessThan(
      1000,
    );
  });

  it('a place still draining when the encoder gives nothing more is let go within its bound, asked to end, and never tried again', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 1);
    await run.wait(60_000);
    expect(place.stdin.writableEnded).toBe(true);
    expect(place.signalCode).toBe('SIGTERM');
    expect(run.tries()).toHaveLength(1);
    expect(run.logs).toContain('info The stream ended');
  });

  it('a place whose connection ends while the others drain is not tried again', async () => {
    const run = await behind({ places: 2 });
    const first = run.try(1);
    endWith(run.p, 1);
    await turn();
    first.end(1);
    await run.wait(60_000);
    expect(run.tries(1)).toHaveLength(1);
    expect(run.tries(2)).toHaveLength(1);
    expect(run.try(2).stdin.writableEnded).toBe(true);
  });

  it('the worker stopping (a quit) cuts the drain at once', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 1);
    run.p.stop();
    await turn();
    expect(place.stdin.writableEnded).toBe(true);
  });

  it('going live again cuts the drain at once: the old try is let go, a new one starts', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 1);
    run.p.goLive(at(1935), KEY, []);
    await turn();
    expect(place.stdin.writableEnded).toBe(true);
    expect(run.tries()).toHaveLength(2);
    const given = run.given(place);
    await run.writes(cluster(2000));
    expect(run.given(place), 'nothing more for the old try').toBe(given);
  });

  it('a place too far behind to take more is let go at once, not at the bound', async () => {
    const run = await behind();
    const place = run.try();
    // Its connection takes nothing more: what it is given waits.
    Object.assign(place, { stdin: new Writable({ write: () => undefined }) });
    await run.writes(bigCluster(1500, 9 * 1024 * 1024));
    endWith(run.p, 1);
    await run.writes(cluster(2000));
    expect(place.stdin.writableEnded).toBe(true);
  });

  it('a place whose encoder has already given everything from before End is let go at once', async () => {
    const run = await goLive();
    await run.writes(cluster(0, true));
    await onAir(run.try());
    endWith(run.p, 1);
    await turn();
    expect(run.try().stdin.writableEnded).toBe(true);
  });

  it('a place not yet on air at End is let go at once', async () => {
    const run = await goLive();
    await run.writes(cluster(0, true));
    await run.sound(5);
    endWith(run.p, 1);
    await turn();
    expect(run.try().stdin.writableEnded).toBe(true);
  });
});

/*
 * The owner's ruling of 10 Dec 2026: End stream on a slow computer waits up to 30 s for the recording to finish
 * draining, with a way to stop waiting. On CI (trial6 and trial7, S5, under the full suite's load) the drain was over
 * about 9.4 s after End ("Stream page: the encoder stops") and the receiver's recording lacked its last 11 to 13 s.
 * Until now a place's FFmpeg given all from before End was asked to end FINISH_MS (3 s) later, and End was drained at
 * once, so the worker stopped, whatever the place had not yet sent.
 */
describe('End waits up to 30 s for the places to finish sending (the owner, 10 Dec 2026)', () => {
  it('RED: a place given all from before End sends it until its FFmpeg exits, not asked to end 3 s later; End is drained only then', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 1);
    await run.writes(cluster(4966), cluster(5033));
    expect(place.stdin.writableEnded, 'given everything from before End').toBe(true);
    expect(run.drained, 'still sending: not drained').toEqual([]);
    await run.wait(20_000);
    expect(place.signalCode, 'not asked to end while sending, 20 s on').toBeNull();
    expect(run.drained).toEqual([]);
    await sentAll(place);
    expect(run.drained).toEqual([1]);
    expect(run.tries()).toHaveLength(1);
  });

  it('RED: a place on air at End with the encoder already past the mark sends what it has too: drained once it exits, not at once', async () => {
    const run = await goLive();
    await run.writes(cluster(0, true));
    const place = run.try();
    await onAir(place);
    endWith(run.p, 2);
    await turn();
    expect(place.stdin.writableEnded).toBe(true);
    expect(run.drained, 'still sending what it was given').toEqual([]);
    await run.wait(5000);
    expect(place.signalCode).toBeNull();
    await sentAll(place);
    expect(run.drained).toEqual([2]);
  });

  it('RED: still sending 30 s after End, it is asked to end then, and End is drained: what it has not sent is lost', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 3);
    await run.writes(cluster(5033));
    await run.wait(DRAIN_MS - 1);
    expect(place.signalCode, 'just inside the 30 s').toBeNull();
    expect(run.drained).toEqual([]);
    await run.wait(1);
    expect(place.signalCode, 'asked to end at the bound').toBe('SIGTERM');
    expect(run.drained).toEqual([3]);
  });

  it('RED: Stop waiting cuts it now: a place still sending is asked to end, and End is drained', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 4);
    await run.writes(cluster(5033));
    await run.wait(2000);
    expect(run.drained).toEqual([]);
    (run.p as unknown as { stopWaiting: () => void }).stopWaiting();
    await turn();
    expect(place.signalCode).toBe('SIGTERM');
    expect(run.drained).toEqual([4]);
    expect(run.logs).toContain('info End: the operator stopped waiting for the places to finish sending');
  });

  it('RED: Stop waiting while a place still takes clusters from before End lets it go, and End is drained', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 5);
    await run.writes(cluster(2000));
    (run.p as unknown as { stopWaiting: () => void }).stopWaiting();
    await turn();
    expect(place.stdin.writableEnded).toBe(true);
    expect(run.drained).toEqual([5]);
    const given = run.given(place);
    await run.writes(cluster(3000));
    expect(run.given(place), 'nothing more after Stop waiting').toBe(given);
  });

  it('Stop waiting with nothing ending does nothing', async () => {
    const run = await goLive();
    await run.writes(cluster(0, true));
    await onAir(run.try());
    (run.p as unknown as { stopWaiting?: () => void }).stopWaiting?.();
    await turn();
    expect(run.try().stdin.writableEnded).toBe(false);
    expect(run.drained).toEqual([]);
  });

  it('a quit while a place finishes sending stops it with everything else, as before (asked to end at STOP_TERM_MS, not at once)', async () => {
    const run = await behind();
    const place = run.try();
    endWith(run.p, 6);
    await run.writes(cluster(5033));
    run.p.stop();
    await turn();
    expect(place.signalCode, 'not at once').toBeNull();
    expect(run.drained[0], 'End drained by the quit').toBe(6);
    await run.wait(STOP_TERM_MS);
    expect(place.signalCode).toBe('SIGTERM');
  });
});
