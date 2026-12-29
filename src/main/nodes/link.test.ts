import type { RateLimiter } from '../network/server/limits';
import { createHash } from 'node:crypto';
import { createReadStream, mkdtempSync, type ReadStream, rmSync, writeFileSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { createServer, request, type Server } from 'node:https';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { ENGINE_STATE_VERSION, initialEngineState } from '../../shared/engine/state';
import type { NodeHealth, ToNode } from '../../shared/nodes/nodes';
import { NODE_PATHS, NODE_PROTOCOL, versionMismatch } from '../../shared/nodes/nodes';
import {
  LinkClient,
  openMediaFromMain,
  pairWithMain,
  pinnedTls,
  postReportToMain,
  type PinnedMain,
} from '../node-mode/link-client';
import { makeIdentity } from './certificate';
import { hashToken } from '../network/server/tokens';
import { byteRange, type LinkHost, LinkServer } from './link-server';

// The files Main opens for a node, seen by the test (a node gone before its file is sent); otherwise as
// they are.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) };
});

/*
 * The node link end to end on this computer: Main's server and a node's
 * client, with made-up codes, names and files. Pairing proves the code over
 * the certificate; a wrong code, another version and a fake Main are
 * refused; the feed brings the show; removing a node cuts it off; media come
 * by range and are checked by hash.
 */

const VERSION = '1.0.0-test';
const main = makeIdentity('Placeholder Main');
let server: LinkServer | null = null;
let dir = '';

afterEach(async () => {
  vi.useRealTimers();
  await server?.stop();
  server = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = '';
});

interface Fake extends LinkHost {
  kept: { name: string; tokenHash: string }[];
  events: string[];
  healths: NodeHealth[];
  /** The nodes' reports Main was handed (x49). */
  reports: { nodeId: string; body: Buffer }[];
}

async function start(identity = main, port = 0) {
  dir = mkdtempSync(join(tmpdir(), 'drashti-link-'));
  const file = join(dir, 'placeholder.bin');
  const bytes = Buffer.alloc(300_000, 7);
  writeFileSync(file, bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const host: Fake = {
    kept: [],
    events: [],
    healths: [],
    paired: (node) => {
      host.kept.push(node);
      return Promise.resolve({ id: `node-${host.kept.length}`, name: node.name });
    },
    offerDropped: () => {
      host.events.push('dropped');
    },
    mediaFile: (id) =>
      Promise.resolve(
        id === 'placeholder-media' ? { path: file, sha256, bytes: bytes.length, ext: 'bin' } : null,
      ),
    online: (id) => {
      host.events.push(`online ${id}`);
    },
    offline: (id) => {
      host.events.push(`offline ${id}`);
    },
    health: (_id, h) => {
      host.healths.push(h);
    },
    thumb: () => undefined,
    refused: (id, version) => {
      host.events.push(`refused ${id} ${version}`);
    },
    resync: () => undefined,
    log: () => undefined,
    reports: [],
    report: (nodeId, body) => {
      host.reports.push({ nodeId, body: Buffer.from(body) });
      return Promise.resolve({ ok: true, reference: 'R-0000-0001' });
    },
  };
  server = new LinkServer(host);
  const started = await server.start({
    port,
    bind: '127.0.0.1',
    cert: identity.certPem,
    key: identity.keyPem,
    fingerprint: identity.fingerprint,
    main: { id: 'main-1', name: 'Placeholder Main', version: VERSION },
    addresses: ['127.0.0.1'],
    session: 'run-1',
    bytesPerSecond: 50 * 1024 * 1024,
  });
  if (!started.ok) throw new Error(started.message);
  server.engine({
    kind: 'snapshot',
    version: ENGINE_STATE_VERSION,
    rev: 5,
    state: initialEngineState(),
    sentAt: Date.now(),
    session: 'run-1',
  });
  return { host, port: started.port, server, sha256, size: bytes.length };
}

const pair = (port: number, code: string, version = VERSION) =>
  pairWithMain({ address: `127.0.0.1:${port}`, defaultPort: 8741, code, name: 'Placeholder Node', version });

describe('the node link', () => {
  it('pairs with the right code, and refuses a wrong one, an expired one and another version', async () => {
    const { port, host, server: s } = await start();
    // No code offered.
    const none = await pair(port, '123456');
    expect(none.ok ? '' : none.message).toContain('not offering');
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    expect(await pair(port, '000000')).toEqual({
      ok: false,
      message: 'That code is wrong or has expired. Ask for a new code on Main.',
    });
    expect(await pair(port, '482913', '0.9.0')).toEqual({
      ok: false,
      message: versionMismatch(VERSION, '0.9.0'),
      mainVersion: VERSION,
    });
    const ok = await pair(port, '482 913');
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.main.fingerprint).toBe(main.fingerprint);
    expect(ok.node).toEqual({ id: 'node-1', name: 'Placeholder Node' });
    expect(host.kept[0]?.tokenHash).toBe(createHash('sha256').update(ok.token).digest('hex'));
    // The code works once.
    expect((await pair(port, '482913')).ok).toBe(false);
  });

  it.each([
    ['never ends', true],
    ['breaks off', false],
  ])(
    'at an address whose answer %s, pairing says so at once and keeps none of it (alpha.33)',
    async (_how, endless) => {
      let sent = 0;
      const other = createServer({ key: main.keyPem, cert: main.certPem }, (_req, res) => {
        const piece = Buffer.alloc(256 * 1024, ' ');
        res.on('error', () => undefined);
        const more = () => {
          if (res.destroyed || sent >= 64 * 1024 * 1024) return;
          sent += piece.length;
          if (res.write(piece)) setImmediate(more);
          else res.once('drain', more);
        };
        if (endless) more();
        else {
          res.writeHead(200, { 'Content-Length': 1000 });
          res.write('{"ok":true', () => setTimeout(() => res.destroy(), 50));
        }
      });
      await new Promise<void>((resolve) => {
        other.listen(0, '127.0.0.1', resolve);
      });
      const address = other.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      try {
        const said = await Promise.race([
          pair(port, '482913'),
          new Promise((resolve) => {
            setTimeout(() => resolve('still pairing'), 4000);
          }),
        ]);
        expect(said).toEqual({
          ok: false,
          // On a Mac the broken answer is a reset connection, and named so.
          message: expect.stringMatching(
            new RegExp(
              `^Main could not be reached at 127\\.0\\.0\\.1:${String(port)}(?: \\(ECONNRESET\\))?\\.$`,
              'u',
            ),
          ) as string,
        });
        // What the sockets hold on their way, and no more.
        expect(sent).toBeLessThan(16 * 1024 * 1024);
      } finally {
        other.closeAllConnections();
        other.close();
      }
    },
  );

  it('refuses an address after five wrong codes in a minute, the right code too', async () => {
    const { port, host, server: s } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    // Five wrong a minute from one address are allowed; the limiter then refuses before the code is read.
    for (let i = 0; i < 5; i++) expect((await pair(port, `00000${i}`)).ok).toBe(false);
    const limited = await pair(port, '482913');
    expect(limited.ok ? '' : limited.message).toContain('Too many');
    expect(host.kept).toHaveLength(0);
  });

  it('follows the feed with the pinned certificate; a fake Main is refused; a removed node is cut off', async () => {
    const { port, host, server: s } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const paired = await pair(port, '482913');
    if (!paired.ok) throw new Error(paired.message);
    s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
    s.setScreens(paired.node.id, []);
    const got: ToNode[] = [];
    const states: string[] = [];
    let removed = false;
    const client = new LinkClient(paired.main, paired.token, VERSION, {
      state: (state, why) => {
        states.push(`${state}${why ? `: ${why}` : ''}`);
      },
      welcome: () => undefined,
      message: (m) => got.push(m),
      clock: () => undefined,
      removed: () => {
        removed = true;
      },
    });
    client.start();
    await expect.poll(() => got.some((m) => m.type === 'engine')).toBe(true);
    expect(got.find((m) => m.type === 'engine')).toMatchObject({
      message: { kind: 'snapshot', rev: 5, session: 'run-1' },
    });
    expect(got.some((m) => m.type === 'screens')).toBe(true);
    expect(host.events).toContain(`online ${paired.node.id}`);
    // Health reaches Main, checked.
    client.sendHealth({
      version: VERSION,
      host: 'Placeholder Node',
      displays: [],
      outputs: [],
      media: {
        wanted: 0,
        ready: 0,
        bytesWanted: 0,
        bytesReady: 0,
        copying: null,
        missingNow: 0,
        problem: null,
      },
      clock: null,
      rev: 5,
    });
    await expect.poll(() => host.healths.length).toBe(1);
    // Removed on Main: cut off at once, and told so.
    s.setNodes([]);
    await expect.poll(() => removed).toBe(true);
    expect(states.at(-1)).toMatch(/^unpaired/u);
    client.stop();

    // Another computer at Main's address with another certificate (same name): refused before a word.
    await s.stop();
    const fake = makeIdentity('Placeholder Main');
    const { server: impostor, host: fakeHost } = await start(fake, port);
    impostor.setNodes([{ id: paired.node.id, name: 'x', tokenHash: host.kept[0]?.tokenHash ?? '' }]);
    const refused: string[] = [];
    const again = new LinkClient(paired.main, paired.token, VERSION, {
      state: (state, why) => {
        refused.push(`${state}: ${why ?? ''}`);
      },
      welcome: () => undefined,
      message: () => undefined,
      clock: () => undefined,
      removed: () => undefined,
    });
    again.start();
    await expect.poll(() => refused.some((r) => r.startsWith('refused'))).toBe(true);
    expect(refused.find((r) => r.startsWith('refused'))).toContain('is not the Main this node paired with');
    expect(fakeHost.events.filter((e) => e.startsWith('online'))).toEqual([]);
    again.stop();
  });

  it('hears every message after one it could not take, and says so (alpha.31)', async () => {
    const { port, host, server: s } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const paired = await pair(port, '482913');
    if (!paired.ok) throw new Error(paired.message);
    s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
    const heard: string[] = [];
    const failed: unknown[] = [];
    const full = new Error('Placeholder: no room left to write');
    const client = new LinkClient(paired.main, paired.token, VERSION, {
      state: () => undefined,
      // As a node whose drive is full, told another address of Main's; then as one whose screens could not be set.
      welcome: () => {
        throw full;
      },
      message: (m) => {
        heard.push(m.type);
        if (m.type === 'screens') throw full;
      },
      clock: () => undefined,
      removed: () => undefined,
      failed: (error) => failed.push(error),
    });
    client.start();
    try {
      await expect.poll(() => heard, { timeout: 5000 }).toEqual(['engine', 'screens', 'media']);
      expect(failed).toEqual([full, full]);
    } finally {
      client.stop();
    }
  });

  it('follows a clock set to another time on either computer with the next change of the show (alpha.31)', async () => {
    const { port, host, server: s } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const paired = await pair(port, '482913');
    if (!paired.ok) throw new Error(paired.message);
    s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
    const HOUR = 3_600_000;
    let set = 0;
    let offset = null as number | null;
    let answers = 0;
    const states: string[] = [];
    const heard: ToNode[] = [];
    const client = new LinkClient(
      paired.main,
      paired.token,
      VERSION,
      {
        state: (state) => states.push(state),
        welcome: () => undefined,
        message: (message) => heard.push(message),
        clock: (c) => {
          offset = c.offsetMs;
          answers++;
        },
        removed: () => undefined,
      },
      () => Date.now() + set,
    );
    client.start();
    // The six questions of its start: every one of them says the two clocks agree.
    await expect.poll(() => answers, { timeout: 5000 }).toBeGreaterThanOrEqual(6);
    expect(Math.abs(offset ?? NaN)).toBeLessThan(500);
    let rev = 5;
    for (const by of [-HOUR, HOUR, 24 * HOUR]) {
      set += by;
      // Main's next change of the show: its time is not what this computer makes of it.
      s.engine({
        kind: 'patch',
        version: ENGINE_STATE_VERSION,
        baseRev: rev,
        rev: ++rev,
        ops: [{ path: ['blackout'], value: rev % 2 === 0 }],
        sentAt: Date.now(),
      });
      await expect
        .poll(() => Math.abs((offset ?? NaN) + set) < 500, {
          timeout: 2000,
          message: `the node still takes Main's clock as it was before a step of ${String(by)} ms`,
        })
        .toBe(true);
    }
    // Main's own clock set, as it says: the node goes by the show's time, which that never moves (shared/engine/moments.ts).
    s.engine({
      kind: 'patch',
      version: ENGINE_STATE_VERSION,
      baseRev: rev,
      rev: rev + 1,
      ops: [],
      sentAt: Date.now(),
      clockSet: 5 * HOUR,
    });
    await expect.poll(() => Math.abs((offset ?? NaN) + set + 5 * HOUR) < 500, { timeout: 2000 }).toBe(true);
    // Its word of the time alone, at no new revision, is sent on too.
    s.engine({
      kind: 'patch',
      version: ENGINE_STATE_VERSION,
      baseRev: rev + 1,
      rev: rev + 1,
      ops: [],
      sentAt: 1,
    });
    await expect.poll(() => heard.at(-1)).toMatchObject({ type: 'engine', message: { sentAt: 1 } });
    expect(states.at(-1), 'a clock set is no dead link').toBe('online');
    client.stop();
  });

  // On Windows Main looks at its two clocks once a minute instead (network/server/clock-answers.ts): both ways are walked.
  it.each(['darwin', 'win32'] as const)(
    'two clocks of Main’s that drifted apart over quiet hours are no clock set: a node that comes then is told the right time (alpha.31, %s)',
    async (system) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const platform = vi.spyOn(process, 'platform', 'get').mockReturnValue(system);
      const { port, host, server: s } = await start();
      platform.mockRestore();
      s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
      const paired = await pair(port, '482913');
      if (!paired.ok) throw new Error(paired.message);
      s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
      const real = Date.now.bind(Date);
      let drift = 0;
      const now = vi.spyOn(Date, 'now').mockImplementation(() => real() + drift);
      for (let minute = 0; minute < 720; minute += 1) {
        drift += 1200 / 720;
        vi.advanceTimersByTime(60_000);
      }
      vi.useRealTimers();
      const offsets: number[] = [];
      const client = new LinkClient(paired.main, paired.token, VERSION, {
        state: () => undefined,
        welcome: () => undefined,
        message: () => undefined,
        clock: (c) => offsets.push(c.offsetMs),
        removed: () => undefined,
      });
      try {
        client.start();
        await expect.poll(() => offsets.length, { timeout: 5000 }).toBeGreaterThanOrEqual(6);
        expect(Math.abs(offsets.at(-1) ?? NaN)).toBeLessThan(100);
      } finally {
        client.stop();
        now.mockRestore();
      }
    },
  );

  it('says plainly when the two computers disagree about the date, and keeps trying', async () => {
    // Main made its certificate on a day still to come by this computer's clock (its clock was
    // wrong, or this one is): not valid yet here. And one made so long ago that it has run out.
    const future = makeIdentity('Placeholder Main', new Date(Date.now() + 10 * 24 * 3600 * 1000));
    const past = makeIdentity('Placeholder Main', new Date(Date.now() - 31 * 365 * 24 * 3600 * 1000));
    for (const [identity, words] of [
      [future, 'Main’s certificate is not valid yet'],
      [past, 'Main’s certificate has run out'],
    ] as const) {
      const { port, server: s } = await start(identity);
      s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
      const paired = await pair(port, '482913');
      expect(paired.ok).toBe(false);
      expect(paired.ok ? '' : paired.message).toContain(words);
      expect(paired.ok ? '' : paired.message).toContain('Check the date and time on both computers.');
      // A node paired before the clock went wrong: refused on the feed, saying why, and trying again by itself.
      s.setNodes([
        { id: 'n1', name: 'Placeholder Node', tokenHash: hashToken('test-made-up-node-token-000000000000') },
      ]);
      const states: string[] = [];
      const client = new LinkClient(
        {
          id: 'main-1',
          name: 'Placeholder Main',
          certPem: identity.certPem,
          fingerprint: identity.fingerprint,
          addresses: ['127.0.0.1'],
          port,
        },
        'test-made-up-node-token-000000000000',
        VERSION,
        {
          state: (state, why) => {
            states.push(`${state}: ${why ?? ''}`);
          },
          welcome: () => undefined,
          message: () => undefined,
          clock: () => undefined,
          removed: () => undefined,
        },
      );
      client.start();
      await expect
        .poll(() => states.filter((x) => x.startsWith('refused')).length, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(2);
      const refusal = states.find((x) => x.startsWith('refused')) ?? '';
      expect(refusal).toContain(words);
      expect(refusal).toContain('Check the date and time on both computers. Trying again…');
      client.stop();
      await s.stop();
      server = null;
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      dir = '';
    }
  });

  it('refuses a node on another version, on the feed too, and says so on both sides', async () => {
    const { port, host, server: s } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const paired = await pair(port, '482913');
    if (!paired.ok) throw new Error(paired.message);
    s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
    const states: string[] = [];
    const client = new LinkClient(paired.main, paired.token, '9.9.9', {
      state: (state, why) => {
        states.push(`${state}: ${why ?? ''}`);
      },
      welcome: () => undefined,
      message: () => undefined,
      clock: () => undefined,
      removed: () => undefined,
    });
    client.start();
    await expect.poll(() => states.some((x) => x.startsWith('refused'))).toBe(true);
    expect(states.find((x) => x.startsWith('refused'))).toContain(versionMismatch(VERSION, '9.9.9'));
    expect(host.events).toContain(`refused ${paired.node.id} 9.9.9`);
    client.stop();
  });

  it('serves media to a paired node only, by range, with its hash', async () => {
    const { port, host, server: s, sha256, size } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const paired = await pair(port, '482913');
    if (!paired.ok) throw new Error(paired.message);
    s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
    const pinned: PinnedMain = paired.main;
    const read = async (from: number, token = paired.token, id = 'placeholder-media') => {
      const res = await openMediaFromMain(pinned, '127.0.0.1', token, id, from);
      const chunks: Buffer[] = [];
      for await (const c of res) chunks.push(c as Buffer);
      return { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) };
    };
    const whole = await read(0);
    expect(whole.status).toBe(200);
    expect(whole.headers['x-drashti-sha256']).toBe(sha256);
    expect(whole.headers['x-drashti-ext']).toBe('bin');
    expect(whole.body.length).toBe(size);
    const rest = await read(100_000);
    expect(rest.status).toBe(206);
    expect(rest.body.length).toBe(size - 100_000);
    expect((await read(0, 'test-made-up-wrong-token-000000000000')).status).toBe(401);
    expect((await read(0, paired.token, 'no-such-media')).status).toBe(404);
    expect(byteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(byteRange('bytes=100-', 100)).toBe('bad');
    expect(byteRange(undefined, 100)).toBeNull();
  });

  it('hands a paired node’s report to Main whole, from that node only (x49, the owner’s Q60-42: a node’s report goes through its Main)', async () => {
    const { port, host, server: s } = await start();
    s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
    const paired = await pair(port, '482913');
    if (!paired.ok) throw new Error(paired.message);
    s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
    // Megabytes, and words past ASCII across the upload's parts.
    const body = Buffer.from(
      JSON.stringify({ v: 1, words: 'પ્લેસહોલ્ડર '.repeat(200), data: 'A'.repeat(3 * 1024 * 1024) }),
      'utf8',
    );
    expect(await postReportToMain(paired.main, '127.0.0.1', paired.token, body)).toEqual({
      ok: true,
      reference: 'R-0000-0001',
    });
    expect(host.reports).toHaveLength(1);
    expect(host.reports[0]?.nodeId).toBe(paired.node.id);
    expect(host.reports[0]?.body.equals(body)).toBe(true);
    // Any other: refused, nothing handed on.
    expect(
      await postReportToMain(paired.main, '127.0.0.1', 'test-made-up-wrong-token-000000000000', body),
    ).toMatchObject({
      ok: false,
    });
    const tooLarge = Buffer.alloc(11 * 1024 * 1024, 65);
    expect(await postReportToMain(paired.main, '127.0.0.1', paired.token, tooLarge)).toMatchObject({
      ok: false,
    });
    expect(host.reports).toHaveLength(1);
  });
});

// Main may take a moment to find a media file (its library). A node gone by then has nothing to be sent, and
// the file must not be opened: the answer's close has passed before Main could listen for it (alpha.27
// pipeclose; n4's stream sweep, hardening's NIT-2).
it('opens no media file for a node that went away while Main found it', async () => {
  const { port, host, server: s } = await start();
  const file = join(dir, 'placeholder.bin');
  s.setOffer({ code: '482913', expiresAt: Date.now() + 60_000 });
  const paired = await pair(port, '482913');
  if (!paired.ok) throw new Error(paired.message);
  s.setNodes([{ id: paired.node.id, name: paired.node.name, tokenHash: host.kept[0]?.tokenHash ?? '' }]);
  const find = host.mediaFile.bind(host);
  const wait: { asked?: () => void; done?: () => void } = {};
  const asked = new Promise<void>((resolve) => {
    wait.asked = resolve;
  });
  host.mediaFile = (id) => {
    wait.asked?.();
    return new Promise((resolve) => {
      wait.done = () => {
        resolve(find(id));
      };
    });
  };
  const listener = Reflect.get(s, 'server') as Server;
  const accepted = new Promise<Socket>((resolve) => listener.once('connection', resolve));
  const req = request({
    host: '127.0.0.1',
    port,
    path: `${NODE_PATHS.media}placeholder-media`,
    method: 'GET',
    headers: { Authorization: `Bearer ${paired.token}` },
    agent: false,
    ...pinnedTls(paired.main, '127.0.0.1'),
  });
  req.on('error', () => undefined);
  req.end();
  const socket = await accepted;
  const gone = new Promise<void>((resolve) => socket.once('close', () => resolve()));
  await asked;
  // The node goes away while Main finds the file, and Main sees it go.
  req.destroy();
  await gone;
  wait.done?.();
  // Main's answer to a file found runs before anything later in this turn.
  await new Promise((resolve) => setImmediate(resolve));
  try {
    expect(vi.mocked(createReadStream).mock.calls.filter(([path]) => path === file)).toEqual([]);
  } finally {
    // Opened anyway (before the fix): closed here, so the folder can go.
    const reads = vi.mocked(createReadStream).mock;
    for (const [i, [path]] of reads.calls.entries()) {
      if (path === file) (reads.results[i]?.value as ReadStream | undefined)?.destroy();
    }
  }
});

it('keeps a place for a paired node while new node feeds await pairing', async () => {
  const { port, server: link } = await start();
  const token = 'test-made-up-seat-node-token-0000000000';
  link.setNodes([{ id: 'seat-node', name: 'Placeholder node', tokenHash: hashToken(token) }]);
  const opened: WebSocket[] = [];
  const open = () =>
    new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(`wss://127.0.0.1:${String(port)}/node/v1/feed`, { rejectUnauthorized: false });
      opened.push(ws);
      ws.once('open', () => resolve(ws));
      ws.on('error', reject);
    });
  try {
    for (let i = 0; i < 120; i++) await open();
    const node = await open();
    const welcome = new Promise<ToNode>((resolve) =>
      node.once('message', (data: Buffer) => resolve(JSON.parse(data.toString('utf8')) as ToNode)),
    );
    node.send(
      JSON.stringify({
        type: 'hello',
        token,
        version: VERSION,
        protocol: NODE_PROTOCOL,
        engine: ENGINE_STATE_VERSION,
      }),
    );
    expect(await welcome).toMatchObject({ type: 'welcome', node: { id: 'seat-node' } });
  } finally {
    for (const ws of opened) ws.terminate();
  }
});

it.each([false, true])(
  'SECNET-01: node feed rejects malformed JSON without throwing (paired=%s)',
  async (paired) => {
    const { port, server: s } = await start();
    const token = 'test-made-up-validation-node-token';
    s.setNodes([{ id: 'validation-node', name: 'Placeholder node', tokenHash: hashToken(token) }]);
    const opened: WebSocket[] = [];
    const open = () =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`wss://127.0.0.1:${port}/node/v1/feed`, { rejectUnauthorized: false });
        opened.push(ws);
        ws.once('open', () => resolve(ws));
        ws.on('error', reject);
      });
    try {
      for (const frame of [
        'null',
        '[]',
        '1',
        'true',
        '"scalar"',
        '{}',
        '{"type":"unknown"}',
        '{"type":"health","health":null}',
        '{"type":"thumb","jpeg":3}',
      ]) {
        const bad = await open();
        const clients = Reflect.get(s, 'clients') as Set<{ ws: WebSocket }>;
        const sender = [...clients].at(-1);
        if (!sender) throw new Error('No test node sender');
        if (paired) {
          sender.ws.emit(
            'message',
            Buffer.from(
              JSON.stringify({
                type: 'hello',
                token,
                version: VERSION,
                protocol: NODE_PROTOCOL,
                engine: ENGINE_STATE_VERSION,
              }),
            ),
            false,
          );
        }
        expect(() => sender.ws.emit('message', Buffer.from(frame), false), frame).not.toThrow();
        await expect.poll(() => bad.readyState).toBe(WebSocket.CLOSED);
        const limiter = Reflect.get(s, 'feedMessages') as RateLimiter;
        expect((Reflect.get(limiter, 'buckets') as Map<string, unknown>).size).toBe(0);
      }
      const good = await open();
      const message = new Promise<ToNode>((resolve) =>
        good.once('message', (data: Buffer) => resolve(JSON.parse(data.toString('utf8')) as ToNode)),
      );
      good.send(
        JSON.stringify({
          type: 'hello',
          token,
          version: VERSION,
          protocol: NODE_PROTOCOL,
          engine: ENGINE_STATE_VERSION,
        }),
      );
      expect(await message).toMatchObject({ type: 'welcome' });
    } finally {
      for (const ws of opened) ws.terminate();
    }
  },
);

describe('a closed connection or feed gives its place back (pairsafe27 858-B: each place given back by its own close)', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

  it('the open places for connections all used and closed: the next has its place, and Main is not busy', async () => {
    const { port, host } = await start();
    let busy = 0;
    host.busy = () => {
      busy++;
    };
    // Each connection from this computer is a place of its own; 64 are open to connections not yet paired
    // (connectionSeats(256, 32)).
    const connectTo = () =>
      new Promise<Socket>((resolve, reject) => {
        const socket = connect(port, '127.0.0.1', () => {
          resolve(socket);
        });
        socket.once('error', reject);
      });
    const first = await Promise.all(Array.from({ length: 64 }, connectTo));
    await settle();
    for (const socket of first) socket.destroy();
    await settle();
    const next = connect(port, '127.0.0.1');
    next.on('error', () => undefined);
    try {
      await settle();
      expect(busy, 'no place is still held by a closed connection').toBe(0);
      expect(next.destroyed).toBe(false);
    } finally {
      next.destroy();
    }
  });

  it('the open places for feeds all used and closed: the next feed has its place, and Main is not busy', async () => {
    const { port, host } = await start();
    let busy = 0;
    host.busy = () => {
      busy++;
    };
    const open = () =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`wss://127.0.0.1:${String(port)}/node/v1/feed`, {
          rejectUnauthorized: false,
        });
        ws.once('open', () => {
          resolve(ws);
        });
        ws.on('error', reject);
      });
    // 20 feeds may wait to pair at once.
    const first = await Promise.all(Array.from({ length: 20 }, open));
    for (const ws of first) ws.terminate();
    await settle();
    const next = await open();
    try {
      await settle();
      expect(busy, 'no place is still held by a closed feed').toBe(0);
      expect(next.readyState).toBe(WebSocket.OPEN);
    } finally {
      next.terminate();
    }
  });
});
