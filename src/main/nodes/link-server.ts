import { nodeMessage } from '../network/server/feed-message';
import type { NodeVideoCueReport } from '../../shared/nodes/nodes';
import { nodeVideoCueSchema } from '../../shared/nodes/nodes-schema';
import { controllerRequestSchema, type ControllerRequest } from '../../shared/controls/controller-actions';
import { ACCESS_REPORT } from '../../shared/access/access-protocol';
import type { NodeReportAnswer } from '../../shared/help/report';
import { RateGate } from '../app/rate-gate';
import { randomUUID } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import type { Socket } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import { type Duplex, Transform, type TransformCallback } from 'node:stream';
import { type WebSocket, WebSocketServer } from 'ws';
import { EngineMirror } from '../../shared/engine/mirror';
import type { EngineMessage } from '../../shared/engine/protocol';
import { ENGINE_STATE_VERSION } from '../../shared/engine/state';
import { MEDIA_ID_PATTERN } from '../../shared/video-and-sound/media';
import {
  type FromNode,
  type MediaWant,
  NODE_PATHS,
  NODE_PROTOCOL,
  type NodeByeReason,
  type NodeCannotPlayReport,
  type NodeHealth,
  type NodeScreen,
  type PairFinishAnswer,
  type PairStartAnswer,
  type ToNode,
  versionMismatch,
} from '../../shared/nodes/nodes';
import {
  nodeCannotPlaySchema,
  nodeHealthSchema,
  nodeNameFrom,
  pairFinishSchema,
  pairStartSchema,
} from '../../shared/nodes/nodes-schema';
import { isLocalAddress, isLoopback, plainAddress } from '../network/server/addresses';
import { ClockAnswers } from '../network/server/clock-answers';
import { RateLimiter, WrongCodeLimiter } from '../network/server/limits';
import {
  connectionSeats,
  HELLO_WITHIN_MS,
  PairedSeats,
  PAIRED_SEATS_BUSY,
  PAIRED_SEATS_NOTICE,
  socketSeat,
} from '../network/phones/paired-seats';
import { hashToken, newToken } from '../network/server/tokens';
import { confirmation, pakeKey, sameConfirmation, startPake } from './pake';
import type { ClockStyle } from '../../shared/words/format';

/*
 * The node link, Main's side (Session 13): HTTPS and a WebSocket feed on a
 * port of their own (8741), with Main's own certificate. It runs in a
 * utility process (link-worker.ts), as the phones' server does, so the main
 * process only hands it each engine message once.
 *
 * - Pairing: the code Main offers (2 minutes, once) drives the key exchange
 *   in pake.ts, bound to this certificate; ten wrong tries drop the code.
 *   The node gets a token of its own; Main keeps only its hash.
 * - The feed: a node says hello with its token and version; a node on
 *   another version is refused, saying why. It gets the whole state, then
 *   each change, the screens it shows, the media it should have, and asks
 *   for the time; it sends its health and, while the dashboard is open,
 *   small pictures of its screens.
 * - Media: a paired node fetches a file by id, by range (to carry on after a
 *   drop), at a limited rate so copying never slows the show.
 * Only this computer and the local network may connect, and no browser.
 */

export interface LinkOptions {
  port: number;
  /** The ports to listen on instead, in turn, where another program has that one (no node knows it yet). */
  orElse?: readonly number[];
  /** Every interface ('0.0.0.0'), or this computer only in tests. */
  bind: string;
  cert: string;
  key: string;
  fingerprint: string;
  /** Main, and how it writes the time (Sessions 31–36, I18N-8). */
  main: { id: string; name: string; version: string; clock?: ClockStyle };
  /** Where nodes can reach Main (sent to each, so it can find Main again if its number changes). */
  addresses: string[];
  /** This run of Main's engine. */
  session: string;
  /** Media copied at most this fast (bytes a second). */
  bytesPerSecond: number;
  /** Tests: treat this computer as outside the local network. */
  refuseLoopback?: boolean;
}

/** A paired node, as the link knows it: enough to check its token. */
export interface LinkNode {
  id: string;
  name: string;
  tokenHash: string;
}

export interface LinkHost {
  videoCue?(nodeId: string, report: NodeVideoCueReport): void;
  /** A node proved the code: keep it (its token's hash). Its id and name, or null if it could not be kept. */
  paired(node: {
    name: string;
    tokenHash: string;
    address: string;
    version: string;
  }): Promise<{ id: string; name: string } | null>;
  /** The code's wrong tries ran out: it is no longer offered. */
  offerDropped(): void;
  /** A media file to copy to a node: where it is, its hash and size; null when there is none. */
  mediaFile(mediaId: string): Promise<{ path: string; sha256: string; bytes: number; ext: string } | null>;
  online(nodeId: string, address: string, version: string): void;
  offline(nodeId: string): void;
  health(nodeId: string, health: NodeHealth): void;
  controller?(nodeId: string, request: ControllerRequest): void;
  thumb(nodeId: string, screenId: string, jpeg: string): void;
  /** A showing one of a node's screens could not play (Q60-44): Main tells the operator (media/playing/cannot-play.ts). */
  cannotPlay?(nodeId: string, report: NodeCannotPlayReport): void;
  /** A paired node said hello on another version: refused. */
  refused(nodeId: string, version: string): void;
  /** This copy of the engine state fell behind: send a fresh snapshot. */
  resync(): void;
  log(level: 'info' | 'warn', message: string): void;
  busy?(): void;
  /** A paired node's report (x49), for Main to send on: Main's answer, or null with none. */
  report?(nodeId: string, body: Uint8Array): Promise<NodeReportAnswer | null>;
}

export type LinkStartResult = { ok: true; port: number } | { ok: false; message: string };

/** What the link has sent, for the performance check's bandwidth figures. */
export interface LinkStats {
  feedBytes: number;
  feedMessages: number;
  mediaBytes: number;
  since: number;
}

const MAX_BODY = 4 * 1024;
/** A node's report (x49): the most a report's call may be (its files as base64), and a little more. */
const MAX_REPORT = ACCESS_REPORT.textChars + 256 * 1024;
const MAX_FEED_MESSAGE = 512 * 1024;
/**
 * Before its hello a feed has proved nothing: a hello is a token and versions, so a larger frame is refused unparsed
 * (ws has already received it, up to MAX_FEED_MESSAGE) and its socket ended.
 */
const MAX_HELLO_MESSAGE = 4 * 1024;
const MAX_CLIENTS = 120;
const MAX_CLIENTS_PER_ADDRESS = 4;
const MAX_BUFFERED = 8 * 1024 * 1024;
/** A node that answers no ping for two beats is gone: the dashboard says so within about 10 s. */
const HEARTBEAT_MS = 5000;
/** A pairing's two steps must follow within this. */
const PAIRING_STEP_MS = 30_000;
const MAX_PAIRINGS = 20;
/** Unfinished pairing starts one computer may hold at once (a node finishes its start straight away). */
const MAX_PAIRINGS_PER_ADDRESS = 4;
/** Wrong tries before a code is dropped. */
const WRONG_TRIES = 10;
const THUMB_MAX = 400 * 1024;

export { RateGate };

class Throttle extends Transform {
  constructor(
    private readonly gate: RateGate,
    private readonly sent: (n: number) => void,
  ) {
    super();
  }

  override _transform(chunk: Buffer, _encoding: BufferEncoding, done: TransformCallback): void {
    const wait = this.gate.take(chunk.length);
    const pass = () => {
      this.sent(chunk.length);
      done(null, chunk);
    };
    if (wait <= 0) pass();
    else setTimeout(pass, wait);
  }
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

interface Client {
  ws: WebSocket;
  address: string;
  node: LinkNode | null;
  alive: boolean;
  socket: Duplex;
  seat: string;
  controllerWindow?: { at: number; count: number };
}

interface Pairing {
  key: Buffer;
  code: string;
  name: string;
  version: string;
  address: string;
  expiresAt: number;
}

/** A feed frame's size as ws hands it over: one buffer, its fragments, or an ArrayBuffer. */
function frameBytes(data: Buffer | ArrayBuffer | Buffer[]): number {
  return Array.isArray(data) ? data.reduce((sum, part) => sum + part.byteLength, 0) : data.byteLength;
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length'] ?? '0') > MAX_BODY) {
      req.resume();
      reject(new HttpError(413, 'That request is too large.'));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) reject(new HttpError(413, 'That request is too large.'));
      else chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'That is not JSON.'));
      }
    });
    req.on('error', () => {
      reject(new HttpError(400, 'The request was cut short.'));
    });
  });
}

/** "bytes=100-" or "bytes=100-199" against a file's size; null for the whole file, 'bad' when it cannot be met. */
export function byteRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | null | 'bad' {
  if (!header) return null;
  const m = /^bytes=(\d+)-(\d*)$/u.exec(header.trim());
  if (!m?.[1]) return 'bad';
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || start >= size || end < start) return 'bad';
  return { start, end };
}

export class LinkServer {
  private server: Server | null = null;
  private options: LinkOptions | null = null;
  private nodes = new Map<string, LinkNode>();
  private readonly clients = new Set<Client>();
  private readonly mirror = new EngineMirror();
  private readonly clockAnswers = new ClockAnswers();
  private offer: { code: string; expiresAt: number; wrong: number } | null = null;
  private readonly pairings = new Map<string, Pairing>();
  private readonly screens = new Map<string, NodeScreen[]>();
  private readonly wanted = new Map<string, MediaWant[]>();
  private thumbsEveryMs: number | null = null;
  private readonly wrongCodes = new WrongCodeLimiter();
  private readonly perAddress = new RateLimiter(20, 60);
  private readonly feedMessages = new RateLimiter(30, 90);
  private gate = new RateGate(30 * 1024 * 1024);
  private heartbeat: NodeJS.Timeout | null = null;
  private counts: LinkStats = { feedBytes: 0, feedMessages: 0, mediaBytes: 0, since: Date.now() };

  private busyNoted = false;
  private readonly socketNodes = new Map<string, { ids: Set<string>; release(): void }>();
  private readonly sockets = new PairedSeats<string>(connectionSeats(256, 32), () => this.capacityBusy());
  private readonly feeds = new PairedSeats<Duplex>(
    {
      total: MAX_CLIENTS,
      perAddress: MAX_CLIENTS_PER_ADDRESS,
      open: 20,
      openPerAddress: MAX_CLIENTS_PER_ADDRESS,
      replaceWaitingAtAddressLimit: true,
    },
    () => this.capacityBusy(),
  );
  private readonly open = new Map<ServerResponse, string>();

  private capacityBusy(): void {
    if (this.busyNoted) return;
    this.busyNoted = true;
    this.host.busy?.();
    this.host.log('warn', PAIRED_SEATS_NOTICE);
  }

  private protectResponse(req: IncomingMessage, res: ServerResponse, node: LinkNode): void {
    const key = socketSeat(req.socket);
    const known = this.socketNodes.get(key);
    if (known) known.ids.add(node.id);
    else {
      this.socketNodes.set(key, { ids: new Set([node.id]), release: this.sockets.protect(key) });
    }
    this.open.set(res, node.id);
    const done = () => {
      this.open.delete(res);
    };
    res.once('finish', done);
    res.once('close', done);
  }

  constructor(private readonly host: LinkHost) {}

  get listening(): boolean {
    return this.server?.listening ?? false;
  }

  start(options: LinkOptions): Promise<LinkStartResult> {
    this.options = options;
    this.busyNoted = false;
    this.gate = new RateGate(options.bytesPerSecond);
    const server = createServer(
      { key: options.key, cert: options.cert, minVersion: 'TLSv1.3' },
      (req, res) => {
        void this.onRequest(req, res);
      },
    );
    server.headersTimeout = 10_000;
    server.requestTimeout = 0;
    server.keepAliveTimeout = 5000;
    server.on('tlsClientError', () => undefined);
    server.on('connection', (socket: Socket) => {
      const key = socketSeat(socket);
      const address = plainAddress(socket.remoteAddress ?? '');
      const close = () => socket.destroy();
      if (!this.sockets.add(key, isLoopback(address) ? key : address, close)) {
        socket.destroy();
        return;
      }
      // Its own place only: a new connection from the same peer port may hold the key by now (858-B).
      socket.once('close', () => {
        if (this.sockets.remove(key, close)) this.socketNodes.delete(key);
      });
    });
    const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FEED_MESSAGE, clientTracking: false });
    server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      this.onUpgrade(wss, req, socket, head);
    });
    return new Promise((resolve) => {
      const ports = [options.port, ...(options.orElse ?? [])];
      const listen = () => {
        server.once('error', (error: NodeJS.ErrnoException) => {
          // EACCES: Windows keeps some ports for itself.
          if (ports.length > 0 && (error.code === 'EADDRINUSE' || error.code === 'EACCES')) {
            listen();
            return;
          }
          resolve({
            ok: false,
            message:
              error.code === 'EADDRINUSE'
                ? `Port ${options.port} is in use by another program on this computer, so nodes cannot connect. Close that program and start Drashti again, or restart the computer.`
                : `Drashti could not listen for nodes on port ${options.port}, so they cannot connect. Restart the computer.`,
          });
          this.host.log('warn', `The node link did not start (${error.code ?? 'no code'})`);
        });
        server.listen(ports.shift(), options.bind);
      };
      listen();
      server.once('listening', () => {
        this.server = server;
        this.heartbeat = setInterval(() => {
          this.beat();
        }, HEARTBEAT_MS);
        const address = server.address();
        resolve({ ok: true, port: typeof address === 'object' && address ? address.port : options.port });
      });
    });
  }

  stop(reason: NodeByeReason = 'closing'): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    for (const c of this.clients) this.bye(c, reason);
    const server = this.server;
    this.server = null;
    if (!server) return Promise.resolve();
    this.sockets.closeWaiting();
    return new Promise((resolve) => {
      server.close(() => {
        this.sockets.clear();
        this.socketNodes.clear();
        this.feeds.clear();
        resolve();
      });
      server.closeAllConnections();
    });
  }

  // ---- what the main process tells the link ------------------------------------------------

  /** The paired nodes (replacing the list): one no longer there is cut off at once. */
  setNodes(list: readonly LinkNode[]): void {
    this.nodes = new Map(list.map((n) => [n.tokenHash, n]));
    const ids = new Map(list.map((n) => [n.id, n]));
    for (const c of this.clients) {
      if (!c.node) continue;
      const now = ids.get(c.node.id);
      if (!now) this.bye(c, 'revoked');
      else c.node = now;
    }
    for (const [key, known] of this.socketNodes) {
      for (const id of known.ids) if (!ids.has(id)) known.ids.delete(id);
      if (known.ids.size === 0) {
        this.socketNodes.delete(key);
        known.release();
      }
    }
    for (const [res, id] of this.open) if (!ids.has(id)) res.destroy();
  }

  setOffer(offer: { code: string; expiresAt: number } | null): void {
    this.offer = offer ? { ...offer, wrong: 0 } : null;
  }

  setRate(bytesPerSecond: number): void {
    this.gate.setRate(bytesPerSecond);
  }

  engine(message: EngineMessage): void {
    const result = this.mirror.apply(message);
    if (result === 'resync') {
      this.host.resync();
      return;
    }
    if (result !== 'applied' && result !== 'word') return;
    const text = JSON.stringify({ type: 'engine', message } satisfies ToNode);
    for (const c of this.clients) if (c.node) this.sendText(c, text);
    this.clockAnswers.engineSaid(message);
  }

  setScreens(nodeId: string, screens: NodeScreen[]): void {
    this.screens.set(nodeId, screens);
    this.toNode(nodeId, { type: 'screens', screens });
  }

  setWanted(nodeId: string, wanted: MediaWant[]): void {
    this.wanted.set(nodeId, wanted);
    this.toNode(nodeId, { type: 'media', wanted });
  }

  setThumbs(everyMs: number | null): void {
    this.thumbsEveryMs = everyMs;
    for (const c of this.clients) if (c.node) this.send(c, { type: 'thumbs', everyMs });
  }

  toNode(nodeId: string, message: ToNode): void {
    for (const c of this.clients) if (c.node?.id === nodeId) this.send(c, message);
  }

  stats(): LinkStats {
    return { ...this.counts };
  }

  resetStats(): void {
    this.counts = { feedBytes: 0, feedMessages: 0, mediaBytes: 0, since: Date.now() };
  }

  // ---- HTTPS ---------------------------------------------------------------------------------

  private addressAllowed(address: string): boolean {
    if (this.options?.refuseLoopback && isLoopback(address)) return false;
    return isLocalAddress(address);
  }

  private async onRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const address = plainAddress(req.socket.remoteAddress ?? '');
    try {
      if (!this.addressAllowed(address))
        throw new HttpError(403, 'Only computers on this local network can reach Drashti.');
      // Nodes are Drashti itself, never a browser page.
      if (req.headers.origin !== undefined) throw new HttpError(403, 'Browsers are refused here.');
      const node = this.authenticate(req);
      if (node) this.protectResponse(req, res, node);
      else if (this.sockets.openFull(socketSeat(req.socket))) {
        this.capacityBusy();
        throw new HttpError(503, PAIRED_SEATS_BUSY);
      }
      if (!this.perAddress.take(address)) throw new HttpError(429, 'Too many requests: wait a moment.');
      const path = (req.url ?? '').split('?')[0] ?? '';
      if (path === NODE_PATHS.pairStart && req.method === 'POST') {
        this.json(res, 200, await this.pairStart(req, address));
        return;
      }
      if (path === NODE_PATHS.pairFinish && req.method === 'POST') {
        this.json(res, 200, await this.pairFinish(req, address));
        return;
      }
      if (path.startsWith(NODE_PATHS.media) && req.method === 'GET') {
        await this.media(req, res, path.slice(NODE_PATHS.media.length));
        return;
      }
      if (path === NODE_PATHS.report && req.method === 'POST') {
        this.json(res, 200, await this.report(req));
        return;
      }
      throw new HttpError(404, 'There is no such request.');
    } catch (error) {
      const path = (req.url ?? '').split('?')[0] ?? '';
      if (path.startsWith(NODE_PATHS.media)) {
        const id = path.slice(NODE_PATHS.media.length);
        const what = MEDIA_ID_PATTERN.test(id) ? id : 'an item';
        const status = error instanceof HttpError ? error.status : 500;
        this.host.log(
          'info',
          `Media copies: a request for ${what} was answered ${status} (${(error as Error).message})`,
        );
      }
      if (error instanceof HttpError)
        this.json(res, error.status, { ok: false, message: error.message, ...error.extra });
      else {
        this.host.log('warn', `A node request failed: ${(error as Error).message}`);
        this.json(res, 500, {
          ok: false,
          message:
            'Main could not answer that. Try again; if it happens again, choose Help › Report a Problem… on Main (or Save Diagnostics when it can’t be sent).',
        });
      }
    }
  }

  private async pairStart(req: IncomingMessage, address: string): Promise<PairStartAnswer> {
    const options = this.options;
    if (!options) throw new HttpError(503, 'Main is not ready.');
    if (!this.wrongCodes.allowed(address))
      throw new HttpError(429, 'Too many wrong codes. Wait a minute, then ask for a new code on Main.');
    const body = pairStartSchema.safeParse(await readJson(req));
    if (!body.success) throw new HttpError(400, 'That is not a pairing request.');
    if (body.data.protocol !== NODE_PROTOCOL || body.data.version !== options.main.version)
      throw new HttpError(409, versionMismatch(options.main.version, body.data.version), {
        mainVersion: options.main.version,
      });
    const offer = this.offer;
    if (!offer || offer.expiresAt <= Date.now())
      throw new HttpError(
        403,
        'Main is not offering a code for a node now. On Main, open Screens, then Pair a node, and type the code it shows.',
      );
    // A start the table cannot keep is refused before the pairing's arithmetic (security audit NET-4).
    const now = Date.now();
    for (const [id, p] of this.pairings) if (p.expiresAt <= now) this.pairings.delete(id);
    if (
      this.pairings.size >= MAX_PAIRINGS ||
      [...this.pairings.values()].filter((p) => p.address === address).length >= MAX_PAIRINGS_PER_ADDRESS
    )
      throw new HttpError(429, 'Too many pairings at once: wait a moment.');
    const own = startPake(offer.code, options.fingerprint);
    const key = pakeKey(own, body.data.x, {
      fingerprint: options.fingerprint,
      nodeShare: body.data.x,
      mainShare: own.share,
    });
    if (!key) throw new HttpError(400, 'That is not a pairing request.');
    const session = randomUUID();
    this.pairings.set(session, {
      key,
      code: offer.code,
      name: nodeNameFrom(body.data.name),
      version: body.data.version,
      address,
      expiresAt: now + PAIRING_STEP_MS,
    });
    return { ok: true, session, y: own.share, main: options.main };
  }

  private async pairFinish(req: IncomingMessage, address: string): Promise<PairFinishAnswer> {
    const body = pairFinishSchema.safeParse(await readJson(req));
    if (!body.success) throw new HttpError(400, 'That is not a pairing request.');
    const pairing = this.pairings.get(body.data.session);
    this.pairings.delete(body.data.session);
    if (!pairing || pairing.expiresAt <= Date.now() || pairing.address !== address)
      throw new HttpError(403, 'That pairing took too long. Try again.');
    const wrong = new HttpError(403, 'That code is wrong or has expired. Ask for a new code on Main.');
    if (!sameConfirmation(body.data.confirm, confirmation(pairing.key, 'node'))) {
      this.wrongCodes.failed(address);
      const offer = this.offer;
      if (offer?.code === pairing.code && ++offer.wrong >= WRONG_TRIES) {
        this.offer = null;
        this.host.log('warn', 'A node pairing code was dropped after too many wrong tries');
        this.host.offerDropped();
      }
      throw wrong;
    }
    const offer = this.offer;
    if (offer?.code !== pairing.code || offer.expiresAt <= Date.now()) throw wrong;
    this.offer = null;
    const token = newToken();
    const tokenHash = hashToken(token);
    const node = await this.host.paired({
      name: pairing.name,
      tokenHash,
      address,
      version: pairing.version,
    });
    if (!node) throw new HttpError(500, 'Main could not keep this node.');
    this.nodes.set(tokenHash, { id: node.id, name: node.name, tokenHash });
    return { ok: true, confirm: confirmation(pairing.key, 'main'), token, node };
  }

  /**
   * A paired node's report (x49, the owner's Q60-42, 2): read whole, up to a report's own most, and handed to Main,
   * which keeps it and sends it on with its own access. Never on the show's feed.
   */
  private async report(req: IncomingMessage): Promise<NodeReportAnswer> {
    const node = this.authenticate(req);
    if (!node) throw new HttpError(401, 'This node is not paired with Main.');
    if (Number(req.headers['content-length'] ?? '0') > MAX_REPORT)
      throw new HttpError(413, 'That report is too large.');
    const parts: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > MAX_REPORT) throw new HttpError(413, 'That report is too large.');
      parts.push(chunk);
    }
    const answer = this.host.report ? await this.host.report(node.id, Buffer.concat(parts)) : null;
    return (
      answer ?? {
        ok: false,
        message: 'Main could not take the report just now: it waits here and goes by itself later.',
      }
    );
  }

  private authenticate(req: IncomingMessage): LinkNode | null {
    const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/u.exec((req.headers.authorization ?? '').trim());
    return match?.[1] ? (this.nodes.get(hashToken(match[1])) ?? null) : null;
  }

  private async media(req: IncomingMessage, res: ServerResponse, id: string): Promise<void> {
    const node = this.authenticate(req);
    if (!node) throw new HttpError(401, 'This node is not paired with Main.');
    if (!MEDIA_ID_PATTERN.test(id)) throw new HttpError(404, 'There is no such media item.');
    const file = await this.host.mediaFile(id);
    if (!file) throw new HttpError(404, 'There is no such media item.');
    let size: number;
    try {
      size = statSync(file.path).size;
    } catch {
      throw new HttpError(404, 'That file is missing on Main.');
    }
    const range = byteRange(req.headers.range, size);
    if (range === 'bad') {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? size - 1;
    res.writeHead(range ? 206 : 200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': size === 0 ? 0 : end - start + 1,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
      'X-Drashti-Sha256': file.sha256,
      'X-Drashti-Ext': file.ext,
      ...(range ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    });
    if (size === 0) {
      res.end();
      return;
    }
    // A node gone while Main found the file has nothing to be sent, and the file stays shut: the answer's
    // close has passed, so the listener below would never hear it (alpha.27).
    if (res.destroyed) return;
    this.host.log(
      'info',
      `Media copies: sending ${id} to “${node.name}” (${end - start + 1} bytes${start > 0 ? ` from byte ${start}` : ''})`,
    );
    const stream = createReadStream(file.path, { start, end, highWaterMark: 64 * 1024 });
    let sent = 0;
    const throttle = new Throttle(this.gate, (n) => {
      this.counts.mediaBytes += n;
      sent += n;
    });
    stream.on('error', () => res.destroy());
    res.on('close', () => {
      if (!res.writableFinished)
        this.host.log('info', `Media copies: sending ${id} to “${node.name}” broke off after ${sent} bytes`);
      stream.destroy();
      throttle.destroy();
    });
    stream.pipe(throttle).pipe(res);
  }

  private json(res: ServerResponse, status: number, body: unknown): void {
    if (res.headersSent) {
      res.end();
      return;
    }
    const text = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
      'Cache-Control': 'no-store',
      ...(status === 413 ? { Connection: 'close' } : {}),
    });
    res.end(text);
  }

  // ---- the feed ------------------------------------------------------------------------------

  private onUpgrade(wss: WebSocketServer, req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const refuse = (status: number, text: string) => {
      socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () =>
        socket.destroy(),
      );
    };
    socket.on('error', () => socket.destroy());
    const address = plainAddress(req.socket.remoteAddress ?? '');
    if (!this.addressAllowed(address) || req.headers.origin !== undefined) {
      refuse(403, 'Forbidden');
      return;
    }
    if ((req.url ?? '').split('?')[0] !== NODE_PATHS.feed) {
      refuse(404, 'Not Found');
      return;
    }
    const seat = socketSeat(req.socket);
    const close = () => socket.destroy();
    if (!this.feeds.add(socket, isLoopback(address) ? seat : address, close)) {
      refuse(503, 'Service Unavailable');
      return;
    }
    socket.once('close', () => this.feeds.remove(socket, close));
    wss.handleUpgrade(req, socket, head, (ws) => {
      this.onConnection(ws, address, socket, seat);
    });
  }

  private onConnection(ws: WebSocket, address: string, socket: Duplex, seat: string): void {
    const client: Client = { ws, address, socket, seat, node: null, alive: true };
    this.clients.add(client);
    // Closed without a word: "unauthorized" is what makes a node forget its pairing, and this one may only be slow.
    const hello = setTimeout(() => {
      if (!client.node) ws.terminate();
    }, HELLO_WITHIN_MS);
    const key = randomUUID();
    ws.on('message', (data, isBinary) => {
      if (
        isBinary ||
        !this.feedMessages.take(key) ||
        (!client.node && frameBytes(data) > MAX_HELLO_MESSAGE)
      ) {
        ws.terminate();
        return;
      }
      let message: unknown;
      try {
        const bytes = Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.isBuffer(data)
            ? data
            : Buffer.from(data);
        message = JSON.parse(bytes.toString('utf8'));
      } catch {
        ws.terminate();
        return;
      }
      if (!nodeMessage(message)) {
        ws.terminate();
        return;
      }
      this.onFeedMessage(client, message, hello);
    });
    // As the phones' server (server.ts): a run of pings, each answered, would fill this process's memory.
    ws.on('ping', () => {
      if (!this.feedMessages.take(key)) ws.terminate();
    });
    ws.on('pong', () => {
      client.alive = true;
      if (!this.feedMessages.take(key)) ws.terminate();
    });
    ws.on('close', () => {
      clearTimeout(hello);
      this.feedMessages.forget(key);
      this.clients.delete(client);
      const node = client.node;
      client.node = null;
      // Offline, unless it is connected again on another connection already.
      if (node && ![...this.clients].some((c) => c.node?.id === node.id)) this.host.offline(node.id);
    });
    ws.on('error', () => {
      ws.terminate();
    });
  }

  private onFeedMessage(client: Client, message: FromNode, hello: NodeJS.Timeout): void {
    const options = this.options;
    if (!options) return;
    if (!client.node) {
      if (message.type !== 'hello' || typeof message.token !== 'string' || message.token.length > 200) {
        this.bye(client, 'unauthorized');
        return;
      }
      const node = this.nodes.get(hashToken(message.token));
      if (!node) {
        this.bye(client, 'unauthorized');
        return;
      }
      clearTimeout(hello);
      const version = typeof message.version === 'string' ? message.version.slice(0, 40) : '?';
      if (
        version !== options.main.version ||
        message.protocol !== NODE_PROTOCOL ||
        message.engine !== ENGINE_STATE_VERSION
      ) {
        this.host.refused(node.id, version);
        this.host.log('warn', `Nodes: “${node.name}” runs Drashti ${version}; refused`);
        this.bye(client, 'version');
        return;
      }
      // One connection per node: an older one (a reconnect the old side has not noticed) goes.
      for (const other of this.clients)
        if (other !== client && other.node?.id === node.id) {
          other.node = null;
          this.bye(other, 'replaced');
        }
      client.node = node;
      this.sockets.protect(client.seat);
      const http = this.socketNodes.get(client.seat);
      this.socketNodes.delete(client.seat);
      http?.release();
      this.feeds.protect(client.socket);
      this.send(client, {
        type: 'welcome',
        main: { ...options.main, addresses: options.addresses },
        node: { id: node.id, name: node.name },
        session: options.session,
      });
      this.sendSnapshot(client);
      this.send(client, { type: 'screens', screens: this.screens.get(node.id) ?? [] });
      this.send(client, { type: 'media', wanted: this.wanted.get(node.id) ?? [] });
      if (this.thumbsEveryMs !== null) this.send(client, { type: 'thumbs', everyMs: this.thumbsEveryMs });
      this.host.online(node.id, client.address, version);
      return;
    }
    const nodeId = client.node.id;
    switch (message.type) {
      case 'clock':
        if (typeof message.t0 === 'number' && Number.isFinite(message.t0)) {
          const { t0 } = message;
          this.clockAnswers.ask(() => {
            const { clockSet } = this.mirror;
            this.send(client, {
              type: 'clock',
              t0,
              server: this.clockAnswers.now(),
              ...(clockSet && { clockSet }),
            });
          });
        }
        return;
      case 'resync':
        this.sendSnapshot(client);
        return;
      case 'controller-action': {
        const request = controllerRequestSchema.safeParse(message.request);
        if (!request.success) return;
        const now = performance.now();
        if (!client.controllerWindow || now - client.controllerWindow.at >= 1000)
          client.controllerWindow = { at: now, count: 0 };
        client.controllerWindow.count += 1;
        if (client.controllerWindow.count > 20) {
          this.send(client, {
            type: 'controller-answer',
            answer: {
              id: request.data.id,
              status: 'refused',
              rev: Math.max(0, this.mirror.rev),
              message: 'Please wait a moment and check LIVE.',
            },
          });
          return;
        }
        this.host.controller?.(nodeId, request.data);
        return;
      }
      case 'health': {
        const health = nodeHealthSchema.safeParse(message.health);
        if (health.success) this.host.health(nodeId, health.data);
        return;
      }
      case 'thumb':
        if (
          typeof message.screenId === 'string' &&
          message.screenId.length <= 128 &&
          typeof message.jpeg === 'string' &&
          message.jpeg.length <= THUMB_MAX &&
          /^[A-Za-z0-9+/=]*$/u.test(message.jpeg)
        )
          this.host.thumb(nodeId, message.screenId, message.jpeg);
        return;
      case 'video-cue': {
        const report = nodeVideoCueSchema.safeParse(message.report);
        if (report.success) this.host.videoCue?.(nodeId, report.data);
        return;
      }
      case 'cannot-play': {
        const report = nodeCannotPlaySchema.safeParse(message.report);
        if (report.success) this.host.cannotPlay?.(nodeId, report.data);
        return;
      }
      case 'hello':
        return;
    }
  }

  private sendSnapshot(client: Client): void {
    const state = this.mirror.state;
    if (!state || !this.options) return;
    this.send(client, {
      type: 'engine',
      message: {
        kind: 'snapshot',
        version: ENGINE_STATE_VERSION,
        rev: this.mirror.rev,
        state,
        sentAt: this.clockAnswers.now(),
        session: this.mirror.session ?? this.options.session,
        ...(this.mirror.clockSet && { clockSet: this.mirror.clockSet }),
      },
    });
  }

  private send(client: Client, message: ToNode): void {
    this.sendText(client, JSON.stringify(message));
  }

  private sendText(client: Client, text: string): void {
    if (client.ws.readyState !== client.ws.OPEN) return;
    if (client.ws.bufferedAmount > MAX_BUFFERED) {
      this.bye(client, 'too-slow');
      return;
    }
    this.counts.feedBytes += Buffer.byteLength(text);
    this.counts.feedMessages += 1;
    client.ws.send(text);
  }

  private bye(client: Client, reason: NodeByeReason): void {
    try {
      if (client.ws.readyState === client.ws.OPEN) {
        client.ws.send(
          JSON.stringify({
            type: 'bye',
            reason,
            ...(reason === 'version' && this.options ? { mainVersion: this.options.main.version } : {}),
          } satisfies ToNode),
        );
        client.ws.close(4000, reason);
      }
    } catch {
      // Closing anyway.
    }
    setTimeout(() => {
      client.ws.terminate();
    }, 1000).unref();
  }

  private beat(): void {
    for (const c of this.clients) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        c.ws.terminate();
      }
    }
  }
}
