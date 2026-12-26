import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { connect as tlsConnect } from 'node:tls';
import WebSocket from 'ws';
import { ShowEngine } from '../../../src/main/engine/show/show-engine';
import { makeSource, textSlide } from '../../../src/main/engine/show/testing';
import { NetworkServer } from '../../../src/main/network/server/server';
import { hashToken } from '../../../src/main/network/server/tokens';
import { LinkClient } from '../../../src/main/node-mode/link-client';
import { makeIdentity } from '../../../src/main/nodes/certificate';
import { LinkServer, type LinkHost } from '../../../src/main/nodes/link-server';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import { EngineMirror } from '../../../src/shared/engine/mirror';
import type { EngineMessage } from '../../../src/shared/engine/protocol';
import { PHONE_LOWER_THIRD_MOTIONS } from '../../../src/shared/phones/network';
import type { DeviceAuth, DeviceRequest } from '../../../src/shared/phones/network-api';

/*
 * The mandir's network without a window (alpha.31's hard tests): the phones' server, the node link and the show engine
 * as they are, in this process, on this computer's loopback only, for more phones and screens than one computer can
 * open. The keys are made up; nothing of a library is here.
 */

export { pause };

/** One show for them all, of 400 placeholder slides. */
export const DECK = 'deck';

export const made = (what: string, i: number | string) =>
  `test-made-up-${what}-${String(i).padStart(2, '0')}-00000000000000000`;

// ---- each phone's own address, as in a mandir ------------------------------------------------------------

const addresses = new Map<number, string>();
const socket = Socket.prototype as unknown as {
  _getpeername: () => { address?: string; port?: number };
};
const peerName = socket._getpeername;
socket._getpeername = function (this: Socket) {
  const peer = peerName.call(this as never);
  const address = addresses.get(peer.port ?? -1);
  return address === undefined ? peer : { ...peer, address };
};
let lastPort = 20_000 + (process.pid % 5000);
/** A port here which Drashti's servers in this process take for one at this address. */
export function portAt(address: string): number {
  lastPort = lastPort >= 48_000 ? 20_000 : lastPort + 1;
  addresses.set(lastPort, address);
  return lastPort;
}

// ---- the servers ------------------------------------------------------------------------------------------

export interface Hall {
  engine: ShowEngine;
  phones: NetworkServer;
  phonesPort: number;
  nodes: LinkServer;
  nodesPort: number;
  /** The Main the nodes are paired with. */
  main: ConstructorParameters<typeof LinkClient>[0];
  /** What reached the main process from phones, and from nodes. */
  asked: DeviceRequest[];
  told: string[];
  /** Beside the pages Drashti serves, for paths that climb out. */
  secret: string;
  close(): Promise<void>;
}

export async function hall(devices: DeviceAuth[], nodeKeys: string[]): Promise<Hall> {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-hard-net-'));
  const secret = 'CANARY-the-library';
  mkdirSync(join(dir, 'web', 'assets'), { recursive: true });
  for (const page of ['pair', 'remote', 'stage-display', 'chat'])
    writeFileSync(join(dir, 'web', `${page}.html`), `<!doctype html><title>${page}</title>`);
  writeFileSync(join(dir, 'web', 'assets', 'a.js'), 'export {};');
  for (const file of ['drashti.sqlite', 'web/secret.txt', 'web/assets/x.map'])
    writeFileSync(join(dir, file), secret);

  const source = makeSource();
  source.set(
    DECK,
    Array.from({ length: 400 }, (_, i) => textSlide(`s${i}`, `Placeholder ${i}`)),
  );
  const servers: { engine(message: EngineMessage): void }[] = [];
  const engine = new ShowEngine(source, {
    broadcast: (message) => {
      for (const s of servers) s.engine(message);
    },
  });
  engine.dispatch({ type: 'goLive', presentationId: DECK, slideIndex: 0 });

  const asked: DeviceRequest[] = [];
  const phones: NetworkServer = new NetworkServer({
    request: (r) => {
      asked.push(r);
      if (r.op !== 'command') return Promise.resolve({ status: 200, body: { ok: true } });
      const done = engine.dispatch(r.args as EngineCommand);
      return Promise.resolve({ status: done.ok ? 200 : 409, body: { ...done } });
    },
    pair: () => Promise.resolve({ ok: false, status: 403, message: 'No.' }),
    mediaSource: () => Promise.resolve(null),
    connected: () => undefined,
    seen: () => undefined,
    resync: () => phones.engine(engine.snapshot()),
    log: () => undefined,
  });
  const listening = await phones.start({
    port: 0,
    bind: '127.0.0.1',
    webDir: join(dir, 'web'),
    ffmpeg: null,
    previewDir: join(dir, 'previews'),
    localName: null,
  });
  if (!listening.ok) throw new Error(listening.message);
  phones.setDevices(devices);
  phones.setLetIn(true);

  const told: string[] = [];
  const says = (what: string) => () => void told.push(what);
  const host: Record<string, unknown> = {
    paired: () => Promise.resolve(null),
    mediaFile: () => Promise.resolve(null),
    resync: () => nodes.engine(engine.snapshot()),
    log: () => undefined,
  };
  const nodes: LinkServer = new LinkServer(
    // Whatever else a node can tell Main is kept by its name.
    new Proxy(host, {
      get: (known, name: string) => known[name] ?? says(name),
    }) as unknown as LinkHost,
  );
  const id = makeIdentity('Placeholder Main');
  const link = await nodes.start({
    port: 0,
    bind: '127.0.0.1',
    cert: id.certPem,
    key: id.keyPem,
    fingerprint: id.fingerprint,
    main: { id: 'm', name: 'Placeholder Main', version: 'v' },
    addresses: ['127.0.0.1'],
    session: engine.session,
    bytesPerSecond: 50_000_000,
  });
  if (!link.ok) throw new Error(link.message);
  nodes.setNodes(nodeKeys.map((key, i) => ({ id: `n${i}`, name: `Node ${i}`, tokenHash: hashToken(key) })));
  servers.push(phones, nodes);
  for (const s of servers) s.engine(engine.snapshot());
  return {
    engine,
    phones,
    phonesPort: listening.port,
    nodes,
    nodesPort: link.port,
    main: {
      id: 'm',
      name: 'Placeholder Main',
      certPem: id.certPem,
      fingerprint: id.fingerprint,
      addresses: ['127.0.0.1'],
      port: link.port,
    },
    asked,
    told,
    secret,
    close: async () => {
      await phones.stop();
      await nodes.stop();
    },
  };
}

/** A server's own limits lifted, so that what is behind them is attacked too. */
export function unlimited(server: object): void {
  for (const limit of Object.values(server) as unknown[])
    if (typeof (limit as { take?: unknown } | null)?.take === 'function')
      (limit as { take: () => boolean }).take = () => true;
}

// ---- a phone and a screen, as their own code behaves --------------------------------------------------------

/** One copy of the show: what it has, and whether it ever went back. */
export class Copy {
  readonly mirror = new EngineMirror();
  wentBack = 0;
  /** False when it needs the whole show again. */
  take(message: EngineMessage): boolean {
    const before = this.mirror.rev;
    const result = this.mirror.apply(message);
    if (this.mirror.rev < before) this.wentBack += 1;
    return result !== 'resync';
  }
  same(engine: ShowEngine): boolean {
    return (
      this.mirror.rev === engine.rev && JSON.stringify(this.mirror.state) === JSON.stringify(engine.current)
    );
  }
}

/** web/feed.ts's waits after a drop, its clock message, and its silences (kept the same by hand). */
const WAITS_MS = [1000, 2000, 4000, 8000];
const CLOCK_EVERY_MS = 5000;
const WELCOME_WITHIN_MS = 15_000;
const SILENT_MS = 12_000;

/** A phone's page, as web/feed.ts and web/taps.ts have it, without a browser. */
export class ModelPhone {
  readonly copy = new Copy();
  opened = 0;
  readonly byes: string[] = [];
  private ws: WebSocket | null = null;
  private attempt = 0;
  private stopped = false;
  private silence: NodeJS.Timeout | null = null;
  private clock: NodeJS.Timeout | null = null;
  private retry: NodeJS.Timeout | null = null;

  constructor(
    private readonly port: number,
    private readonly key: string,
  ) {
    this.open();
  }

  private hearWithin(ms: number): void {
    if (this.silence) clearTimeout(this.silence);
    this.silence = setTimeout(() => {
      const ws = this.ws;
      this.ws = null;
      ws?.terminate();
      this.lost();
    }, ms);
  }

  private lost(): void {
    if (this.clock) clearInterval(this.clock);
    if (this.silence) clearTimeout(this.silence);
    if (this.retry) clearTimeout(this.retry);
    if (this.stopped) return;
    const wait = WAITS_MS[Math.min(this.attempt, WAITS_MS.length - 1)] ?? 8000;
    this.attempt += 1;
    this.retry = setTimeout(() => {
      this.open();
    }, wait);
  }

  private open(): void {
    this.opened += 1;
    const ws = new WebSocket(`ws://127.0.0.1:${this.port}/api/v1/feed`);
    this.ws = ws;
    const say = (message: object) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
    };
    this.hearWithin(WELCOME_WITHIN_MS);
    ws.on('error', () => undefined);
    ws.on('open', () => {
      say({ type: 'hello', token: this.key, lowerThirdMotions: PHONE_LOWER_THIRD_MOTIONS });
    });
    ws.on('message', (data) => {
      if (this.ws !== ws) return;
      this.hearWithin(SILENT_MS);
      const m = JSON.parse((data as Buffer).toString('utf8')) as {
        type: string;
        reason?: string;
        message: EngineMessage;
      };
      if (m.type === 'bye') this.byes.push(m.reason ?? '');
      if (m.type === 'engine' && !this.copy.take(m.message)) say({ type: 'resync' });
      if (m.type !== 'welcome') return;
      this.attempt = 0;
      const ask = () => {
        say({ type: 'clock', t0: Date.now() });
      };
      ask();
      this.clock = setInterval(ask, CLOCK_EVERY_MS);
    });
    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.lost();
    });
  }

  /** A press, with what this phone has seen; `changed`: Drashti did it. */
  press(path: string): Promise<{ status: number; changed: boolean }> {
    const body = JSON.stringify({ rev: this.copy.mirror.rev, session: this.copy.mirror.session });
    return new Promise((resolve) => {
      const none = () => {
        resolve({ status: 0, changed: false });
      };
      const req = request(
        {
          host: '127.0.0.1',
          port: this.port,
          path,
          method: 'POST',
          agent: false,
          headers: {
            Authorization: `Bearer ${this.key}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
        },
        (res) => {
          let text = '';
          res.on('data', (part: Buffer) => (text += part.toString('utf8')));
          res.on('error', none);
          res.on('end', () => {
            resolve({ status: res.statusCode ?? 0, changed: text.includes('"changed":true') });
          });
        },
      );
      req.on('error', none);
      req.end(body);
    });
  }

  stop(): void {
    this.stopped = true;
    const ws = this.ws;
    this.ws = null;
    this.lost();
    ws?.terminate();
  }
}

/** A second computer's link to Main: the app's own (link-client.ts), and its copy of the show. */
export class ModelScreen {
  readonly copy = new Copy();
  forgotten = false;
  drops = 0;
  private readonly client: LinkClient;

  constructor(main: Hall['main'], port: number, key: string) {
    this.client = new LinkClient({ ...main, port }, key, 'v', {
      state: (state) => {
        if (state === 'offline') this.drops += 1;
      },
      welcome: () => undefined,
      message: (m) => {
        if (m.type === 'engine' && !this.copy.take(m.message)) this.client.send({ type: 'resync' });
      },
      clock: () => undefined,
      removed: () => {
        this.forgotten = true;
      },
    });
    this.client.start();
  }

  stop(): void {
    this.client.stop();
  }
}

// ---- bytes as an attacker sends them ------------------------------------------------------------------------

export interface Said {
  text: string;
  closed: boolean;
}

/** One connection: `first` sent, `then` once anything has come back, and all that came until it closed or time was up. */
export function talk(
  port: number,
  first: string | Buffer,
  options: {
    ms?: number;
    secure?: boolean;
    then?: Buffer[];
    localPort?: number;
    until?: AbortSignal;
    /** Once: its first hello is answered, or it is over. */
    settled?: () => void;
  } = {},
): Promise<Said> {
  const { ms = 1500, secure = false, then = [], localPort } = options;
  return new Promise((resolve) => {
    const to = { port, host: '127.0.0.1', ...(localPort === undefined ? {} : { localPort }) };
    const s = secure ? tlsConnect({ ...to, rejectUnauthorized: false }) : connect(to);
    const got: Buffer[] = [];
    let closed = false;
    const end = () => {
      clearTimeout(late);
      s.destroy();
      options.settled?.();
      resolve({ text: Buffer.concat(got).toString('latin1'), closed });
    };
    const late = setTimeout(() => {
      end();
    }, ms);
    options.until?.addEventListener('abort', end, { once: true });
    const over = () => {
      closed = true;
      end();
    };
    s.on('error', over);
    s.on('close', over);
    s.on('data', (part: Buffer) => {
      got.push(part);
      if (got.length === 1) for (const more of then) s.write(more);
      else options.settled?.();
    });
    s.once(secure ? 'secureConnect' : 'connect', () => s.write(first));
  });
}

export const statusOf = (answer: Said) => Number(/^HTTP\/1\.1 (\d+)/u.exec(answer.text)?.[1] ?? 0);

export function http(method: string, path: string, port: number, headers: string[] = [], body = ''): string {
  return [
    `${method} ${path} HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    'Connection: close',
    ...headers,
    ...(body ? ['Content-Type: application/json', `Content-Length: ${Buffer.byteLength(body)}`] : []),
    '',
    body,
  ].join('\r\n');
}

export function upgrade(path: string, port: number, headers: string[] = []): string {
  return [
    `GET ${path} HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    'Upgrade: websocket',
    'Connection: Upgrade',
    'Sec-WebSocket-Key: cGxhY2Vob2xkZXIta2V5IQ==',
    'Sec-WebSocket-Version: 13',
    ...headers,
    '',
    '',
  ].join('\r\n');
}

/** A WebSocket frame, whole or broken: `claim` a length it does not have, `rsv` bits nobody agreed on. */
export function frame(
  opcode: number,
  body: Buffer | string,
  odd: { fin?: boolean; mask?: boolean; claim?: number; rsv?: number } = {},
): Buffer {
  const bytes = Buffer.from(body);
  const length = odd.claim ?? bytes.length;
  const masked = odd.mask === false ? 0 : 0x80;
  const mask = Buffer.from([0x37, 0xfa, 0x21, 0x3d]);
  if (masked) for (const [i, b] of bytes.entries()) bytes[i] = b ^ (mask[i % 4] ?? 0);
  const head = Buffer.alloc(length < 126 ? 2 : length < 65_536 ? 4 : 10);
  head[0] = (odd.fin === false ? 0 : 0x80) | (odd.rsv ?? 0) | opcode;
  head[1] = masked | (length < 126 ? length : length < 65_536 ? 126 : 127);
  if (head.length === 4) head.writeUInt16BE(length, 2);
  if (head.length === 10) head.writeBigUInt64BE(BigInt(length), 2);
  return Buffer.concat([head, ...(masked ? [mask] : []), bytes]);
}

export async function inTurns<T>(all: readonly T[], atOnce: number, run: (one: T) => Promise<void>) {
  for (let i = 0; i < all.length; i += atOnce) await Promise.all(all.slice(i, i + atOnce).map(run));
}
