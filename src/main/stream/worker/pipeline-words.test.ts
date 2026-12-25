import type * as ChildProcesses from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { type ExitFirstChild, exitFirstChild } from '../../testing/processes/exit-first-child';
import { StreamPipeline, connectionMessage } from './pipeline';
import type { WorkerLive } from './protocol';

/*
 * Why a connection stopped, said from what its FFmpeg said last (a22-exitreaders, after x58), when its exit is told
 * before those last words are read, as a busy computer may: each FFmpeg here is a stand-in that ends that way
 * (testing/processes/exit-first-child.ts). And the waits that keep a live stream safe: one reconnect only, none once the stream
 * is ended or stopped, and one for a program that never started (its 'error' and 'close', and no 'exit', as Node tells
 * a spawn that fails). Nothing is started and nothing goes anywhere; a made-up key.
 */

const spawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof ChildProcesses>();
  return { ...actual, spawn, default: { ...actual, spawn } };
});

const KEY = 'test-made-up-key-pipeline-words-0000';
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };
/** What FFmpeg says when the server's certificate cannot be checked (OpenSSL's words), then why it stopped. */
const CERTIFICATE = [
  '[tls @ 0x0] error:0A000086:SSL routines::certificate verify failed',
  '[out#0/flv @ 0x0] Error opening output rtmps://127.0.0.1:1935/live2: Input/output error',
  '',
].join('\n');
const REFUSED = [
  '[tcp @ 0x0] Connection to tcp://127.0.0.1:1935 failed: Connection refused',
  '[out#0/flv @ 0x0] Error opening output rtmp://127.0.0.1:1935/live2: Connection refused',
  '',
].join('\n');
/** The pipeline's log line for each reconnect it plans. */
const TRYING_AGAIN = 'Trying again in';

let pipeline: StreamPipeline | null = null;
const pushers: ExitFirstChild[] = [];
afterEach(() => {
  pipeline?.stop();
  pipeline = null;
  for (const p of pushers.splice(0)) {
    p.stdout.destroy();
    p.stderr.destroy();
  }
  spawn.mockReset();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const turn = () => new Promise((r) => setImmediate(r));

async function until(what: string, check: () => boolean, ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(20);
  }
}

interface Live {
  pipeline: StreamPipeline;
  live: () => WorkerLive | null;
  logs: string[];
}

/** A pipeline gone live to `url` whose every FFmpeg is a stand-in, and what it says of the place. */
async function goLive(url: string): Promise<Live> {
  spawn.mockImplementation(() => {
    const child = exitFirstChild();
    pushers.push(child);
    return child;
  });
  const seen: { live: WorkerLive | null } = { live: null };
  const logs: string[] = [];
  const p = new StreamPipeline({
    status: (s) => {
      seen.live = s.live;
    },
    log: (_level, line) => {
      logs.push(line);
    },
  });
  pipeline = p;
  // Its encoder named, so none is tried; with no pictures yet, none is started: the one FFmpeg is the connection's.
  await p.start({
    ffmpeg: 'placeholder-ffmpeg',
    platform: process.platform,
    preset,
    encoder: 'libx264',
    caFile: null,
  });
  p.goLive(url, KEY);
  expect(pushers).toHaveLength(1);
  return { pipeline: p, live: () => seen.live, logs };
}

const closed = (child: ExitFirstChild) => new Promise((r) => child.once('close', r));

/*
 * S04 (n-a27-connecting §8.4): FFmpeg on Windows has no strerror_r, so it names a network error by number from its own
 * table ("Error number -138 occurred"), where a Mac says "Operation timed out". These are FFmpeg 9.0.2's own lines (its
 * source, and the pinned Windows build's strings; GnuTLS's on Windows), on a made-up address.
 */
describe('why a connection stopped, when FFmpeg on Windows says it by number (S04)', () => {
  const here = ['127', '0', '0', '1'].join('.');
  const at = '0000022e507a5d80';
  /** A connect that failed, as FFmpeg says it: tcp, then rtmp, then the command line. */
  const dialled = (said: string) => [
    `[tcp @ ${at}] Connection to tcp://${here}:1935?tcp_nodelay=0 failed: ${said}`,
    `[rtmp @ ${at}] Cannot open connection tcp://${here}:1935?tcp_nodelay=0`,
    `[out#0/flv @ ${at}] Error opening output rtmp://${here}:1935/live2: ${said}`,
  ];
  /** A connection that failed while sending. */
  const sending = (said: string) => [
    `[out#0/flv @ ${at}] Error submitting a packet to the muxer: ${said}`,
    `[out#0/flv @ ${at}] Error muxing a packet`,
    `[out#0/flv @ ${at}] Error writing trailer: ${said}`,
  ];
  /** T3 on Windows: a server that takes the connection and never answers, let go by FFmpeg's -rw_timeout. */
  const quiet = {
    rtmp: [
      `[rtmp @ ${at}] Cannot read RTMP handshake response`,
      `[out#0/flv @ ${at}] Error opening output rtmp://${here}:1935/live2: Error number -138 occurred`,
    ],
    rtmps: [
      `[tls @ ${at}] Error in the pull function.`,
      `[tls @ ${at}] IO error: Error number -138 occurred`,
      `[rtmps @ ${at}] Cannot open connection tls://${here}:1935`,
      `[out#0/flv @ ${at}] Error opening output rtmps://${here}:1935/live2: Error number -138 occurred`,
    ],
  };

  for (const scheme of ['rtmp', 'rtmps'] as const)
    it(`a place on ${scheme} whose server never answered says it timed out, as T3 does on a Mac, not that a secure connection failed`, async () => {
      const { live } = await goLive(`${scheme}://${here}:1935/live2`);
      const pusher = pushers[0];
      if (!pusher) throw new Error('no connection');
      const all = closed(pusher);
      pusher.end(1, { stderr: [...quiet[scheme], ''].join('\n') });
      await all;
      await turn();
      expect(live()?.state).toBe('reconnecting');
      expect(live()?.message).toBe('The connection to YouTube timed out. Trying again in 1 s (try 1).');
    });

  it.each([
    [
      'a connect nobody answered, given up by FFmpeg (ETIMEDOUT)',
      dialled('Error number -138 occurred'),
      'timed out',
    ],
    ['a connect Windows itself gave up (WSAETIMEDOUT)', dialled('Error number -10060 occurred'), 'timed out'],
    [
      'a connect refused (WSAECONNREFUSED, as the connect tells it)',
      dialled('Error number -10061 occurred'),
      'refused',
    ],
    ['a refusal as FFmpeg names it (ECONNREFUSED)', dialled('Error number -107 occurred'), 'refused'],
    ['a connection reset while sending (WSAECONNRESET)', sending('Error number -10054 occurred'), 'dropped'],
    [
      'a connection aborted while sending (WSAECONNABORTED)',
      sending('Error number -10053 occurred'),
      'dropped',
    ],
    [
      'a connection reset while sending over rtmps (GnuTLS)',
      [
        `[tls @ ${at}] Error in the push function.`,
        `[tls @ ${at}] IO error: Error number -10054 occurred`,
        ...sending('Error number -10054 occurred'),
      ],
      'dropped',
    ],
  ] as const)('%s', (_what, lines, said) => {
    expect(connectionMessage(lines)).toBe(
      {
        'timed out': 'The connection to YouTube timed out.',
        refused: 'YouTube refused the connection.',
        dropped: 'The connection to YouTube dropped.',
      }[said],
    );
  });

  it('says the same as before from the words a Mac and Linux give, and leaves a number it does not know as it was', () => {
    expect(
      connectionMessage([
        `[rtmp @ 0x0] Cannot read RTMP handshake response`,
        `[out#0/flv @ 0x0] Error opening output rtmp://${here}:1935/live2: Operation timed out`,
      ]),
    ).toBe('The connection to YouTube timed out.');
    expect(connectionMessage(dialled('Connection timed out'))).toBe('The connection to YouTube timed out.');
    expect(connectionMessage(dialled('Connection refused'))).toBe('YouTube refused the connection.');
    expect(connectionMessage(sending('Connection reset by peer'))).toBe('The connection to YouTube dropped.');
    // WSAEHOSTUNREACH is not one of them, and a longer number is not -138.
    expect(connectionMessage(dialled('Error number -10065 occurred'))).toBe(
      'The connection to YouTube stopped.',
    );
    expect(connectionMessage(dialled('Error number -1380 occurred'))).toBe(
      'The connection to YouTube stopped.',
    );
  });
});

describe('why a connection stopped, when its FFmpeg’s exit is told before its last words are read', () => {
  it('says the server’s certificate could not be checked, from what FFmpeg said last, as soon as all is read', async () => {
    const { live } = await goLive('rtmps://127.0.0.1:1935/live2');
    const pusher = pushers[0];
    if (!pusher) throw new Error('no connection');
    const all = closed(pusher);
    pusher.end(1, { stderr: CERTIFICATE });
    // At its 'close' (not the 2 s cap): reconnecting the moment all it said has been read.
    await all;
    await turn();
    expect(live()?.state).toBe('reconnecting');
    expect(live()?.message ?? '').toMatch(/^The stream server’s certificate could not be checked/u);
  });

  it('says so even when something still holds its output open: at most 2 s after its exit, with what it said', async () => {
    const { live } = await goLive('rtmp://127.0.0.1:1935/live2');
    pushers[0]?.end(1, { stderr: REFUSED }, true);
    await until('reconnecting', () => live()?.state === 'reconnecting');
    expect(live()?.message ?? '').toMatch(/^YouTube refused the connection\./u);
  });

  it('reconnects once only: the held output ending after the 2 s reconnect plans no second one', async () => {
    const { live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
    const pusher = pushers[0];
    if (!pusher) throw new Error('no connection');
    pusher.end(1, { stderr: REFUSED }, true);
    await until('reconnecting', () => live()?.state === 'reconnecting');
    const all = closed(pusher);
    pusher.letGo();
    await all;
    // The retry comes 1 s after the reconnect: one new FFmpeg, and no other.
    await until('the retry', () => spawn.mock.calls.length >= 2);
    await sleep(1500);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(live()?.reconnects).toBe(1);
    expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toHaveLength(1);
  });

  it.each(['endLive', 'stop'] as const)(
    'plans no reconnect when the stream is ended (%s) while it waits for FFmpeg’s last words',
    async (how) => {
      const { pipeline: p, live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
      pushers[0]?.end(1, { stderr: REFUSED }, true);
      if (how === 'endLive') p.endLive();
      else p.stop();
      // Past the 2 s cap, and the 1 s retry it would have planned.
      await sleep(3500);
      expect(spawn).toHaveBeenCalledTimes(1);
      expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toEqual([]);
      expect(live()?.state).toBe('off');
    },
  );

  describe('a connection whose child cannot start', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const fakeClock = () => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    };

    const failedStart = async (child: ExitFirstChild) => {
      const all = closed(child);
      child.failToStart();
      await all;
      await turn();
    };

    it('reconnects after an initial error and close without exit, with the original one-second backoff', async () => {
      fakeClock();
      const { live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
      const child = pushers[0];
      if (!child) throw new Error('no connection');
      await failedStart(child);
      expect(live()?.state).toBe('reconnecting');
      expect(live()?.reconnects).toBe(1);
      expect(live()?.retryAt).toBe(Date.now() + 1000);
      await vi.advanceTimersByTimeAsync(999);
      expect(spawn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(spawn).toHaveBeenCalledTimes(2);
      pushers[1]?.stderr.write('total_size=100\nprogress=continue\n');
      expect(live()?.state).toBe('live');
      expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toHaveLength(1);
      expect(logs.join('\n')).not.toContain(KEY);
    });

    it('handles an initial spawn with absent stdio before its error and close, without throwing or starting an encoder', async () => {
      fakeClock();
      const child = exitFirstChild();
      const streams = { stdin: child.stdin, stdout: child.stdout, stderr: child.stderr };
      Object.assign(child, { stdin: null, stdout: null, stderr: null });
      spawn.mockReturnValue(child);
      const seen: { live: WorkerLive | null } = { live: null };
      const logs: string[] = [];
      const p = new StreamPipeline({
        status: (s) => {
          seen.live = s.live;
        },
        log: (_level, line) => {
          logs.push(line);
        },
      });
      try {
        await p.start({
          ffmpeg: 'placeholder-ffmpeg',
          platform: process.platform,
          preset,
          encoder: 'libx264',
          caFile: null,
        });
        expect(() => p.goLive('rtmp://127.0.0.1:1935/live2', KEY)).not.toThrow();
        await failedStart(child);
        expect(seen.live?.state).toBe('reconnecting');
        expect(seen.live?.reconnects).toBe(1);
        expect(seen.live?.retryAt).toBe(Date.now() + 1000);
        expect(logs.filter((l) => l.startsWith('Encoding started'))).toEqual([]);
      } finally {
        Object.assign(child, streams);
        p.stop();
        streams.stdin.destroy();
        streams.stdout.destroy();
        streams.stderr.destroy();
      }
    });

    it.each(['endLive', 'stop', 'replace'] as const)(
      'handles same-turn %s before a null-stdio child reports its asynchronous spawn failure',
      async (how) => {
        fakeClock();
        const child = exitFirstChild();
        const streams = { stdin: child.stdin, stdout: child.stdout, stderr: child.stderr };
        Object.assign(child, { stdin: null, stdout: null, stderr: null });
        const replacement = exitFirstChild();
        pushers.push(replacement);
        spawn.mockReturnValueOnce(child).mockReturnValue(replacement);
        const seen: { live: WorkerLive | null } = { live: null };
        const logs: string[] = [];
        const p = new StreamPipeline({
          status: (s) => {
            seen.live = s.live;
          },
          log: (_level, line) => {
            logs.push(line);
          },
        });
        try {
          await p.start({
            ffmpeg: 'placeholder-ffmpeg',
            platform: process.platform,
            preset,
            encoder: 'libx264',
            caFile: null,
          });
          p.goLive('rtmp://127.0.0.1:1935/live2', KEY);
          expect(() => {
            if (how === 'replace') p.goLive('rtmp://127.0.0.1:1936/live2', KEY);
            else p[how]();
          }).not.toThrow();
          await failedStart(child);
          await vi.advanceTimersByTimeAsync(3500);
          expect(spawn).toHaveBeenCalledTimes(how === 'replace' ? 2 : 1);
          expect(seen.live?.state).toBe(how === 'replace' ? 'connecting' : 'off');
          expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toEqual([]);
          expect(logs.filter((l) => l.startsWith('Encoding started'))).toEqual([]);
          // Keep the missing stdio through the actual shutdown as well, not only its assertions.
          expect(() => p.stop()).not.toThrow();
        } finally {
          p.stop();
          Object.assign(child, streams);
          streams.stdin.destroy();
          streams.stdout.destroy();
          streams.stderr.destroy();
        }
      },
    );

    it('retries a failed retry child once with the original next backoff, without starting an encoder', async () => {
      fakeClock();
      const { live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
      const first = pushers[0];
      if (!first) throw new Error('no connection');
      const all = closed(first);
      first.end(1, { stderr: REFUSED });
      await all;
      await turn();
      await vi.advanceTimersByTimeAsync(1000);
      const second = pushers[1];
      if (!second) throw new Error('no retry');
      await failedStart(second);
      expect(live()?.state).toBe('reconnecting');
      expect(live()?.reconnects).toBe(2);
      expect(live()?.retryAt).toBe(Date.now() + 2000);
      await vi.advanceTimersByTimeAsync(1999);
      expect(spawn).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(spawn).toHaveBeenCalledTimes(3);
      expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toHaveLength(2);
      expect(logs.filter((l) => l.startsWith('Encoding started'))).toEqual([]);
    });

    it('plans only one reconnect when error is followed by exit and close, and keeps its last words redacted', async () => {
      fakeClock();
      const { live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
      const child = pushers[0];
      if (!child) throw new Error('no connection');
      const all = closed(child);
      child.emit('error', new Error(`placeholder failure ${KEY}`));
      child.end(1, { stderr: REFUSED });
      await all;
      await turn();
      expect(live()?.message ?? '').toMatch(/^YouTube refused the connection\./u);
      expect(live()?.reconnects).toBe(1);
      await vi.advanceTimersByTimeAsync(3500);
      expect(spawn).toHaveBeenCalledTimes(2);
      expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toHaveLength(1);
      expect(logs.join('\n')).not.toContain(KEY);
    });

    it.each(['endLive', 'stop'] as const)(
      'plans no retry after %s while the failed child output is still held',
      async (how) => {
        fakeClock();
        const { pipeline: p, live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
        const child = pushers[0];
        if (!child) throw new Error('no connection');
        child.emit('error', new Error('placeholder failure'));
        p[how]();
        await vi.advanceTimersByTimeAsync(3500);
        expect(spawn).toHaveBeenCalledTimes(1);
        expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toEqual([]);
        expect(live()?.state).toBe('off');
      },
    );

    it('ignores a failed child replaced by a new request, without disturbing its replacement', async () => {
      fakeClock();
      const { pipeline: p, live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
      const child = pushers[0];
      if (!child) throw new Error('no connection');
      p.goLive('rtmp://127.0.0.1:1936/live2', KEY);
      await failedStart(child);
      await vi.advanceTimersByTimeAsync(3500);
      expect(spawn).toHaveBeenCalledTimes(2);
      expect(live()?.state).toBe('connecting');
      expect(live()?.reconnects).toBe(0);
      expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toEqual([]);
    });

    // Node throws from spawn itself, rather than telling 'error', for some failures to start (EPERM, EINVAL, an
    // argument it refuses): the same reconnect as a child that could not start (stream report section 7, proposal 5).
    const throwsOnSpawn = () => {
      throw Object.assign(new Error(`spawn placeholder-program EPERM ${KEY}`), { code: 'EPERM' });
    };

    it('reconnects when spawn itself throws on going live, with the original one-second backoff, never throwing', async () => {
      fakeClock();
      spawn.mockImplementation(() => {
        const child = exitFirstChild();
        pushers.push(child);
        return child;
      });
      spawn.mockImplementationOnce(throwsOnSpawn);
      const seen: { live: WorkerLive | null } = { live: null };
      const logs: string[] = [];
      const p = new StreamPipeline({
        status: (s) => {
          seen.live = s.live;
        },
        log: (_level, line) => {
          logs.push(line);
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
      expect(() => {
        p.goLive('rtmp://127.0.0.1:1935/live2', KEY);
      }).not.toThrow();
      expect(seen.live?.state).toBe('reconnecting');
      expect(seen.live?.reconnects).toBe(1);
      expect(seen.live?.retryAt).toBe(Date.now() + 1000);
      expect(logs.some((l) => l.includes('could not start'))).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(spawn).toHaveBeenCalledTimes(2);
      pushers[0]?.stderr.write('total_size=100\nprogress=continue\n');
      expect(seen.live?.state).toBe('live');
      expect(logs.filter((l) => l.startsWith('Encoding started'))).toEqual([]);
      expect(logs.join('\n')).not.toContain(KEY);
    });

    it('plans the next try with the next backoff when a retry’s spawn throws, never throwing from its timer', async () => {
      fakeClock();
      const { live, logs } = await goLive('rtmp://127.0.0.1:1935/live2');
      const first = pushers[0];
      if (!first) throw new Error('no connection');
      const all = closed(first);
      first.end(1, { stderr: REFUSED });
      await all;
      await turn();
      spawn.mockImplementationOnce(throwsOnSpawn);
      await vi.advanceTimersByTimeAsync(1000);
      expect(spawn).toHaveBeenCalledTimes(2);
      expect(live()?.state).toBe('reconnecting');
      expect(live()?.reconnects).toBe(2);
      expect(live()?.retryAt).toBe(Date.now() + 2000);
      await vi.advanceTimersByTimeAsync(2000);
      expect(spawn).toHaveBeenCalledTimes(3);
      expect(logs.filter((l) => l.includes(TRYING_AGAIN))).toHaveLength(2);
      expect(logs.join('\n')).not.toContain(KEY);
    });
  });
});

/*
 * S05: the stream key's rule reads a 401 or a 403 only as a number standing on its own. FFmpeg starts each line with
 * its context's address ("[tcp @ 000001f2a4015d80]" on Windows, "[tcp @ 0x7fa401c0e600]" on a Mac), and that hex can
 * hold 401 or 403, so a failure no rule names was told as a key the server did not accept. Lines in FFmpeg 9.0.2's
 * shapes (its source), on a made-up address.
 */
describe('when a place says its stream key was not accepted (S05)', () => {
  const here = ['127', '0', '0', '1'].join('.');
  /** A connect that failed for a reason no rule names, said by FFmpeg contexts at `at`. */
  const unnamed = (at: string, said: string) => [
    `[tcp @ ${at}] Connection to tcp://${here}:1935?tcp_nodelay=0 failed: ${said}`,
    `[rtmp @ ${at}] Cannot open connection tcp://${here}:1935?tcp_nodelay=0`,
    `[out#0/flv @ ${at}] Error opening output rtmp://${here}:1935/live2: ${said}`,
  ];

  it.each([
    ['Windows, 401', '000001f2a4015d80', 'Error number -10065 occurred'],
    ['Windows, 403', '0000022e50403d80', 'Error number -10065 occurred'],
    ['a Mac, 401', '0x7fa401c0e600', 'No route to host'],
    ['a Mac, 403', '0x6000034030c0', 'No route to host'],
  ] as const)(
    'does not take a 401 or 403 inside FFmpeg’s context address for the key (%s)',
    (_where, at, said) => {
      expect(connectionMessage(unnamed(at, said))).toBe('The connection to YouTube stopped.');
    },
  );

  it('still says the key was not accepted when FFmpeg says 401 or 403', () => {
    const at = '0000022e507a5d80';
    const opening = `[out#0/flv @ ${at}] Error opening output rtmp://${here}:1935/live2:`;
    for (const lines of [
      // FFmpeg's own words for an HTTP 401 and 403 (libavutil/error.c).
      [`${opening} Server returned 401 Unauthorized (authorization failed)`],
      [`${opening} Server returned 403 Forbidden (access denied)`],
      // A server that wants a login refuses the connect with "code=403 need auth" (rtmpproto.c reads it), and FFmpeg
      // says what the server said.
      [
        `[rtmp @ ${at}] No credentials set`,
        `[rtmp @ ${at}] Server error: [ AccessManager.Reject ] : [ code=403 need auth; authmod=adobe ] : `,
        `${opening} Unknown error occurred`,
      ],
    ])
      expect(connectionMessage(lines)).toBe('YouTube did not accept the stream key.');
  });
});
