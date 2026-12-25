import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { connect, createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createTlsServer, type Server as TlsServer } from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { makeAuthority } from '../testing/made-up-ca';
import { StreamPipeline } from './pipeline';
import type { WorkerStatus } from './protocol';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { killAndWait } from '../../testing/processes/killed-children';

/*
 * Going live over RTMPS (Session 23), with the bundled FFmpeg, against a
 * stand-in on this computer: a TLS server on 127.0.0.1 whose certificate a
 * made-up authority signed, passing what it receives on to FFmpeg listening
 * for plain RTMP. Nothing goes to the internet. FFmpeg checks the server's
 * certificate (it always does: Drashti never turns that off), so it is
 * refused until it is given the authority's file, as it is given the
 * system's own authorities on a Mac.
 */

const vendor = (target: string) =>
  join(process.cwd(), 'vendor', 'ffmpeg', target, target.startsWith('win32') ? 'ffmpeg.exe' : 'ffmpeg');
/** This computer's own FFmpeg (it also stands in for YouTube). */
// The bundled FFmpeg, and on CI's Ubuntu its pinned Linux build (Session 58 CI-1, X15's CI-2).
const ffmpeg = testFfmpeg({ linux: true });
/**
 * Every bundled FFmpeg this computer can run: its own, and on an Apple-silicon Mac the Intel Mac's
 * under Rosetta when it is there (CI fetches both Mac builds).
 */
const builds = [
  { label: `${process.platform}-${process.arch}`, path: ffmpeg },
  ...(process.platform === 'darwin' &&
  process.arch === 'arm64' &&
  spawnSync('arch', ['-x86_64', '/usr/bin/true']).status === 0
    ? [{ label: 'darwin-x64 (under Rosetta)', path: vendor('darwin-x64') }]
    : []),
].filter((b) => existsSync(b.path));
const KEY = 'test-made-up-key-rtmps-0000';
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };

let dir = '';
const children: ChildProcess[] = [];
const servers: TlsServer[] = [];
afterEach(async () => {
  // Each FFmpeg killed and gone before its folder goes, as in pipeline.test.ts (testing/processes/killed-children.ts: at most
  // 10 s): Windows lets a file go only once the process that had it open has exited. The folder is this test's, taken
  // before the wait, so a late hook never removes the next test's. The retries cover StreamPipeline.stop()'s own
  // encoder (recording.mkv), which is not in `children` and is killed only 3 s after its input ends. The hook's own
  // limit (30 s) is above the wait's cap, so the wait can finish.
  const d = dir;
  const gone = killAndWait(children.splice(0));
  for (const s of servers.splice(0)) s.close();
  await gone;
  if (d) rmSync(d, { recursive: true, force: true, maxRetries: 50, retryDelay: 200 });
}, 30_000);

/** How freePorts tries: STAND_IN_PORTS for the stand-ins, and the rows below their own, to pin each answer. */
interface PortTries {
  /** The range, both ends included. */
  from: number;
  to: number;
  /** A whole number from 0 to below n. */
  pick: (n: number) => number;
  /** Listen on this port and keep it: the server, or the error that refused it. */
  hold: (port: number) => Promise<Server | NodeJS.ErrnoException>;
}

/**
 * The stand-ins' ports: from 20000 to 32767, below the ranges a system gives ports from by itself (Linux 32768–60999,
 * macOS and Windows 49152–65535), so a port let go here cannot be given to anything else before its stand-in listens on
 * it: not to the TLS front, and not to another test file's server or connection.
 */
const STAND_IN_PORTS: PortTries = {
  from: 20_000,
  to: 32_767,
  pick: (n) => Math.floor(Math.random() * n),
  hold: (port) =>
    new Promise((resolve) => {
      const server = createServer();
      server.once('error', (error: NodeJS.ErrnoException) => {
        resolve(error);
      });
      server.listen(port, '127.0.0.1', () => {
        resolve(server);
      });
    }),
};

/** Refusals that pass a port over: something holds it, or the system keeps it back (Windows' excluded ranges). */
const PASSED_OVER = ['EADDRINUSE', 'EACCES'];

/**
 * Ports for the stand-ins, none the same: each is held until all are chosen, so one chosen twice is refused and passed
 * over, then all are let go together. Any other refusal ends it at once, and 100 tries end it with the last ports passed
 * over and why. The ports were once chosen by listen(0), before the front listened. A port let go can be given again at
 * once, so the front itself was given its stand-in's port: the stand-in could not listen, and the front passed what it
 * decrypted back to itself. FFmpeg's RTMP handshake reached the TLS front as it was, on every try (CI's Ubuntu, run
 * 47015113854: six WRONG_VERSION_NUMBER refusals, the stand-in at 0 bytes).
 */
async function freePorts(count: number, tries: PortTries = STAND_IN_PORTS): Promise<number[]> {
  const held: Server[] = [];
  const passedOver: string[] = [];
  try {
    for (let n = 0; held.length < count; n++) {
      if (n === 100) {
        throw new Error(
          `No ${String(count)} free ports from ${String(tries.from)} to ${String(tries.to)} in 100 tries; the last passed over: ${passedOver.slice(-3).join('; ')}`,
        );
      }
      const port = tries.from + tries.pick(tries.to - tries.from + 1);
      const got = await tries.hold(port);
      if (got instanceof Error) {
        if (!PASSED_OVER.includes(got.code ?? '')) throw got;
        passedOver.push(`${String(port)}: ${got.message}`);
      } else {
        held.push(got);
      }
    }
    return held.map(portOf);
  } finally {
    await Promise.all(
      held.map(
        (server) =>
          new Promise<void>((resolve) => {
            server.close(() => {
              resolve();
            });
          }),
      ),
    );
  }
}

function portOf(server: Server | TlsServer): number {
  const a = server.address();
  return typeof a === 'object' && a ? a.port : 0;
}

/** What a stand-in has received, as the test sees it: each flush FFmpeg makes through its pipe, as it comes. */
interface StandIn {
  child: ChildProcess;
  /** The bytes it has handed on so far. */
  bytes: () => number;
  /** For a wait that times out: how many flushes and bytes, and when the first and the last came. */
  said: () => string;
}

/**
 * FFmpeg waiting for one plain RTMP stream on this port, handing what it receives on as FLV through its stdout, each
 * packet flushed as it comes (-flush_packets 1): every flush reaches the test as it happens, with its time. Not a
 * regular file's size: FFmpeg writes a file 262,144 bytes at a time, so at the bitrate a Mac's VideoToolbox gives this
 * picture (about 155 kbps) a file stayed empty for its first 13 s or so (n-stream2 §4; measured in n-streamdiag), and a
 * size polled says nothing of when what it holds came.
 */
function standIn(port: number, since: number): StandIn {
  const child = spawn(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-listen',
      '1',
      '-i',
      `rtmp://127.0.0.1:${String(port)}/live2/${KEY}`,
      '-c',
      'copy',
      '-flush_packets',
      '1',
      '-f',
      'flv',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  children.push(child);
  // Its last words, and when it ended: a stand-in that could not listen (its port taken) says so, rather than a wait
  // that times out saying only that nothing came.
  let words = '';
  let ended = 'still running';
  child.stderr.on('data', (chunk: Buffer) => {
    words = (words + chunk.toString()).slice(-300);
  });
  let bytes = 0;
  let flushes = 0;
  let firstAt: number | null = null;
  let lastAt: number | null = null;
  child.stdout.on('data', (chunk: Buffer) => {
    bytes += chunk.length;
    flushes++;
    firstAt ??= Date.now();
    lastAt = Date.now();
  });
  const at = (t: number | null) => (t === null ? '-' : `+${String(t - since)}ms`);
  child.on('exit', (code, signal) => {
    ended = `ended (${String(code ?? signal)}) at ${at(Date.now())}${words ? `, saying: ${words.trim()}` : ''}`;
  });
  return {
    child,
    bytes: () => bytes,
    said: () =>
      `${String(flushes)} flushes, ${String(bytes)} bytes, the first at ${at(firstAt)}, the last at ${at(lastAt)}; ${ended}`,
  };
}

/**
 * The stand-in's TLS front: what it decrypts goes on to the plain RTMP listener at the port it is given (passTo), which
 * is chosen once the front is listening (freePorts), and is never its own.
 */
function tlsFront(
  certPem: string,
  keyPem: string,
): Promise<{
  port: number;
  passTo: (rtmpPort: number) => void;
  handshakes: () => number;
  refusals: string[];
}> {
  let handshakes = 0;
  let rtmpPort = 0;
  const refusals: string[] = [];
  const server = createTlsServer({ cert: certPem, key: keyPem }, (socket) => {
    handshakes++;
    const back = connect(rtmpPort, '127.0.0.1');
    socket.pipe(back).pipe(socket);
    socket.on('error', () => back.destroy());
    back.on('error', () => socket.destroy());
  });
  server.on('tlsClientError', (error) => {
    refusals.push(error.message);
  });
  servers.push(server);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = portOf(server);
      resolve({
        port,
        passTo: (to) => {
          if (to === port)
            throw new Error(`The TLS front would pass what it decrypts to itself (port ${String(port)})`);
          rtmpPort = to;
        },
        handshakes: () => handshakes,
        refusals,
      });
    });
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(what: string, check: () => boolean, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(100);
  }
}

/** Frames (a grey that changes) and sound, 1/30 s at a time, until stopped. */
function feed(p: StreamPipeline): () => void {
  p.fromProgram({ kind: 'format', width: preset.width, height: preset.height, format: 'I420' });
  let n = 0;
  const timer = setInterval(() => {
    const frame = new Uint8Array((preset.width * preset.height * 3) / 2).fill((n * 7) % 255);
    p.fromProgram({ kind: 'video', data: frame.buffer });
    const audio = new Float32Array(1600 * 2).map(
      (_, i) => 0.2 * Math.sin((2 * Math.PI * 440 * (n * 1600 + (i >> 1))) / 48_000),
    );
    p.fromProgram({ kind: 'audio', data: audio.buffer, frames: 1600 });
    n++;
  }, 1000 / 30);
  return () => {
    clearInterval(timer);
  };
}

/** Go live to the stand-in with this authority file given to FFmpeg (or none), and see what happens. */
async function goLive(build: string, caFile: string | null, want: 'live' | 'refused') {
  const authority = makeAuthority();
  const front = await tlsFront(authority.certPem, authority.keyPem);
  const [rtmpPort = 0] = await freePorts(1);
  front.passTo(rtmpPort);
  const startedAt = Date.now();
  const stand = standIn(rtmpPort, startedAt);
  const logs: string[] = [];
  const seen: { status: WorkerStatus | null } = { status: null };
  const p = new StreamPipeline({
    status: (s) => {
      seen.status = s;
    },
    log: (_level, line) => {
      logs.push(line);
    },
  });
  if (caFile === 'authority') {
    caFile = join(dir, 'made-up-authority.pem');
    writeFileSync(caFile, authority.caPem);
  }
  await p.start({ ffmpeg: build, platform: process.platform, preset, encoder: null, caFile });
  const stop = feed(p);
  const received = stand.bytes;
  const evidence = (error: unknown) => {
    throw new Error(
      `${String(error)}\n${logs.join('\n')}\nTLS handshakes: ${String(front.handshakes())}; refusals: ${front.refusals.join('; ')}\nThe stand-in: ${stand.said()}`,
      { cause: error },
    );
  };
  try {
    p.goLive(`rtmps://127.0.0.1:${front.port}/live2`, KEY);
    await until(
      want === 'live' ? 'on air' : 'the connection refused',
      () => seen.status?.live.state === (want === 'live' ? 'live' : 'reconnecting'),
      40_000,
    ).catch(evidence);
    // Seen receiving while on air, not only once the stream has ended (when the stand-in writes out what it held
    // back): the test's own wait (10 s), before the end.
    if (want === 'live')
      await until('the stand-in receiving the stream while on air', () => received() > 1000, 10_000).catch(
        evidence,
      );
    if (want === 'live') await sleep(2000);
    return {
      live: seen.status?.live ?? null,
      handshakes: front.handshakes(),
      refusals: [...front.refusals],
      logs,
      received,
    };
  } finally {
    p.endLive();
    stop();
    p.stop();
  }
}

// Without FFmpeg (CI's Ubuntu checks) there is no build to try: say so, rather than have no suite at all.
if (builds.length === 0 && !ffmpegHere(ffmpeg))
  it.skip('going live over RTMPS needs the bundled FFmpeg (node scripts/fetch-ffmpeg.mjs)', () => undefined);

describe.each(builds)('going live over RTMPS with FFmpeg $label', ({ path }) => {
  it('refuses a server whose authority it was not given, and says why in plain words', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-rtmps-'));
    const r = await goLive(path, null, 'refused');
    // OpenSSL (the Mac's FFmpeg) and GnuTLS (Windows') each say it their way.
    expect(r.logs.join('\n')).toMatch(/certificate verify failed|Peer certificate failed verification/u);
    expect(r.live?.message ?? '').toMatch(/^The stream server’s certificate could not be checked/u);
    await sleep(1000);
    expect(r.received()).toBe(0);
    expect(r.logs.join('\n')).not.toContain(KEY);
  }, 120_000);

  it('goes live once given that authority’s file', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-rtmps-'));
    const r = await goLive(path, 'authority', 'live');
    expect(r.handshakes).toBeGreaterThanOrEqual(1);
    expect(r.refusals).toEqual([]);
    await until('the stand-in receiving the stream', () => r.received() > 1000, 10_000);
    expect(r.logs.join('\n')).not.toContain(KEY);
  }, 120_000);
});

describe.skipIf(!ffmpegHere(ffmpeg))('several places at once (Session 28)', () => {
  // Waits 40+30+30+40+10 s and sleeps 2+1 s: 153 s at worst; 180 s leaves 27 s to set up (encoder pick) and end.
  it('one encode goes to a plain RTMP place and an RTMPS one; the first dropping leaves the other, the encoder and the recording going, and it comes back by itself', async () => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-several-'));
    const authority = makeAuthority();
    const caFile = join(dir, 'made-up-authority.pem');
    writeFileSync(caFile, authority.caPem);
    // The front listens first, and both stand-ins' ports are chosen then, held together (freePorts).
    const front = await tlsFront(authority.certPem, authority.keyPem);
    const [plainPort = 0, behindPort = 0] = await freePorts(2);
    front.passTo(behindPort);
    // When each word was said and each stand-in's flush came, shown only if a later wait times out: whether a retry's
    // FFmpeg could not start, never had a picture to send, or was never let in by the place come back (a25 stream
    // timeout), and what each place had received by then.
    const startedAt = Date.now();
    const places = new Map<string, StandIn>();
    const place = (name: string, port: number) => {
      const stand = standIn(port, startedAt);
      places.set(name, stand);
      return stand;
    };
    const first = place('the first', plainPort);
    const secure = place('the other (RTMPS)', behindPort);
    const logs: string[] = [];
    const seen: { status: WorkerStatus | null } = { status: null };
    const timed: string[] = [];
    const p = new StreamPipeline({
      status: (s) => {
        seen.status = s;
      },
      log: (_level, line) => {
        logs.push(line);
        timed.push(`+${String(Date.now() - startedAt)}ms ${line}`);
      },
    });
    await p.start({ ffmpeg, platform: process.platform, preset, encoder: null, caFile });
    const stop = feed(p);
    const states = () => seen.status?.destinations.map((d) => d.state).join(' ') ?? '';
    const told = (error: unknown) => {
      const stands = [...places].map(([name, stand]) => `${name}: ${stand.said()}`);
      throw new Error(`${String(error)} (${states()})\n${timed.join('\n')}\n${stands.join('\n')}`, {
        cause: error,
      });
    };
    try {
      p.record(join(dir, 'recording.mkv'), 1024 ** 2);
      p.goLive(`rtmp://127.0.0.1:${String(plainPort)}/live2`, KEY, [
        { id: 'second', url: `rtmps://127.0.0.1:${String(front.port)}/live2`, key: KEY },
      ]);
      await until('both on air', () => states() === 'live live', 40_000).catch((error: unknown) => {
        throw new Error(`${String(error)}\n${logs.join('\n')}`);
      });
      expect(seen.status?.destinations.map((d) => [d.id, d.name])).toEqual([
        ['', 'the stream server'],
        ['second', 'the stream server'],
      ]);
      expect(seen.status?.live).toMatchObject({ state: 'live', health: 'good' });
      // The plain place drops: it reconnects; the stream is on air still, on the other. Its FFmpeg is gone before the
      // test goes on (at most 10 s), so its file and port are free.
      await killAndWait([first.child]);
      await until('the first reconnecting', () => states().startsWith('reconnecting')).catch(told);
      expect(seen.status?.live.state).toBe('live');
      expect(seen.status?.live.health).toBe('struggling');
      expect(seen.status?.live.message ?? '').toMatch(/^The connection to the stream server/u);
      // The other place is seen receiving after the drop: a flush that came after it (standIn()).
      const before = secure.bytes();
      await until('the other place still receiving', () => secure.bytes() > before, 30_000).catch(told);
      // It comes back by itself.
      const again = place('the first come back', plainPort);
      await until('both on air again', () => states() === 'live live', 40_000).catch(told);
      // The place come back is seen receiving while on air, within the stand-in's own 10 s (goLive).
      await until('the place come back receiving', () => again.bytes() > 1000, 10_000).catch(told);
      await sleep(2000);
    } finally {
      p.endLive();
      p.stopRecording();
      stop();
      p.stop();
    }
    await sleep(1000);
    expect(places.get('the first come back')?.bytes() ?? 0).toBeGreaterThan(1000);
    // One encoder throughout, and one recording.
    expect(logs.filter((l) => l.startsWith('Encoding started'))).toHaveLength(1);
    expect(statSync(join(dir, 'recording.mkv')).size).toBeGreaterThan(1000);
    expect(logs.join('\n')).not.toContain(KEY);
  }, 180_000);
});

describe('the stand-ins’ ports (freePorts)', () => {
  /** Refused as a held port is, or as Windows refuses one it keeps back. */
  const refused = (port: number, code: string) =>
    Object.assign(new Error(`listen ${code}: 127.0.0.1:${String(port)}`), { code });
  /** Picks these ports, in turn. */
  const picking = (ports: number[]) => {
    let i = 0;
    return () => (ports[i++] ?? 0) - STAND_IN_PORTS.from;
  };
  /** The real hold, each port it was asked for noted. */
  const noting =
    (asked: number[], hold = STAND_IN_PORTS.hold) =>
    (port: number) => {
      asked.push(port);
      return hold(port);
    };

  it('come from 20000 to 32767, below every range a system gives a port from by itself, both ends included', async () => {
    const chosen = (await Promise.all(Array.from({ length: 25 }, () => freePorts(2)))).flat();
    expect(Math.min(...chosen)).toBeGreaterThanOrEqual(20_000);
    expect(Math.max(...chosen)).toBeLessThan(32_768);
    const asked: number[] = [];
    const refusing = noting(asked, (port) => Promise.resolve(refused(port, 'EADDRINUSE')));
    await expect(freePorts(1, { ...STAND_IN_PORTS, pick: () => 0, hold: refusing })).rejects.toThrow(
      /100 tries/,
    );
    await expect(freePorts(1, { ...STAND_IN_PORTS, pick: (n) => n - 1, hold: refusing })).rejects.toThrow(
      /100 tries/,
    );
    expect(new Set(asked)).toEqual(new Set([20_000, 32_767]));
  });

  it('none the same, each held until all are chosen, then all let go', async () => {
    const [a = 0, b = 0, c = 0] = (await freePorts(3)).sort((x, y) => x - y);
    const kept: Server[] = [];
    const allHeld: boolean[] = [];
    const hold = async (port: number) => {
      allHeld.push(kept.every((server) => server.listening));
      const got = await STAND_IN_PORTS.hold(port);
      if (!(got instanceof Error)) kept.push(got);
      return got;
    };
    const ports = await freePorts(3, { ...STAND_IN_PORTS, pick: picking([a, a, b, a, c]), hold });
    expect(ports).toEqual([a, b, c]);
    expect(allHeld).toEqual([true, true, true, true, true]);
    expect(kept.filter((server) => server.listening)).toEqual([]);
  });

  it('a port something already holds is passed over', async () => {
    const [a = 0, b = 0] = await freePorts(2);
    const holder = await STAND_IN_PORTS.hold(a);
    expect(holder).not.toBeInstanceOf(Error);
    const asked: number[] = [];
    const ports = await freePorts(1, { ...STAND_IN_PORTS, pick: picking([a, b]), hold: noting(asked) });
    if (!(holder instanceof Error)) holder.close();
    expect(asked).toEqual([a, b]);
    expect(ports).toEqual([b]);
  });

  it('a port Windows keeps back (EACCES) is passed over', async () => {
    const [a = 0, b = 0] = await freePorts(2);
    const hold = (port: number) =>
      port === a ? Promise.resolve(refused(port, 'EACCES')) : STAND_IN_PORTS.hold(port);
    expect(await freePorts(1, { ...STAND_IN_PORTS, pick: picking([a, b]), hold })).toEqual([b]);
  });

  it('100 tries refused end it, naming the last three and why, with every port it held let go', async () => {
    const [a = 0] = await freePorts(1);
    const asked: number[] = [];
    const kept: Server[] = [];
    const hold = async (port: number) => {
      asked.push(port);
      if (asked.length > 1) return refused(port, 'EADDRINUSE');
      const got = await STAND_IN_PORTS.hold(port);
      if (!(got instanceof Error)) kept.push(got);
      return got;
    };
    const pick = picking([a, ...Array.from({ length: 200 }, (_, i) => 20_000 + (i % 7))]);
    await expect(freePorts(2, { ...STAND_IN_PORTS, pick, hold })).rejects.toThrow(
      'No 2 free ports from 20000 to 32767 in 100 tries; the last passed over: 20005: listen EADDRINUSE: 127.0.0.1:20005; 20006: listen EADDRINUSE: 127.0.0.1:20006; 20000: listen EADDRINUSE: 127.0.0.1:20000',
    );
    expect(asked).toHaveLength(100);
    expect(kept.map((server) => server.listening)).toEqual([false]);
  });

  it('any other refusal ends it at once, with every port it held let go', async () => {
    const [a = 0, b = 0] = await freePorts(2);
    const kept: Server[] = [];
    const asked: number[] = [];
    const hold = async (port: number) => {
      asked.push(port);
      if (port === b) return refused(port, 'EMFILE');
      const got = await STAND_IN_PORTS.hold(port);
      if (!(got instanceof Error)) kept.push(got);
      return got;
    };
    await expect(freePorts(2, { ...STAND_IN_PORTS, pick: picking([a, b, b]), hold })).rejects.toThrow(
      `listen EMFILE: 127.0.0.1:${String(b)}`,
    );
    expect(asked).toEqual([a, b]);
    expect(kept.map((server) => server.listening)).toEqual([false]);
  });
});
