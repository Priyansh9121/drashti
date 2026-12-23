import { createReadStream, realpathSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import { isAbsolute, join, relative } from 'node:path';
import type { Duplex } from 'node:stream';
import { TLSSocket } from 'node:tls';
import type { Socket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import {
  CAMERA_HERE_MS,
  CAMERA_SESSION_PROTOCOL,
  CAMERA_SIGNAL_MAX_BYTES,
  type CameraServerMessage,
} from '../../shared/wireless-camera';
import { isLocalAddress, isLoopback, plainAddress } from '../network/addresses';
import { RateLimiter } from '../network/limits';
import { connectionSeats, PairedSeats, socketSeat } from '../network/paired-seats';
import { listWebFiles, type WebFile } from '../network/web-files';
import type { CameraSignalingHub, CameraInvitation, CameraPhoneLease } from './signaling-hub';

export interface CameraSecureServerOptions {
  /** The exact HTTPS origin whose certificate the phones already trust; never an HTTP fallback. */
  origin: string;
  /** Omitted in the app: Node selects the available IP family, with dual-stack where supported. Tests may bind loopback. */
  bind?: string;
  port: number;
  webDir: string;
  /** Supplied by Main's reviewed certificate configuration. This adapter never installs or creates trust. */
  tls: { cert: string; key: string };
}
interface Client {
  socket: WebSocket;
  /** Its connection's place, and its feed's (PairedSeats). */
  seat: string;
  wire: Duplex;
  lease: CameraPhoneLease | null;
  alive: boolean;
  hello: ReturnType<typeof setTimeout> | null;
}
/** A hello over a slow or broken Wi-Fi takes seconds; until it comes, a phone holds only a waiting place. */
const HELLO_MS = 15_000;
const MAX_BUFFERED = 256 * 1024;
/** Phones let in (CAMERA_INPUTS_MAX of them) keep their places; the oldest of those still waiting makes way. */
const CLIENTS = {
  total: 24,
  perAddress: 4,
  open: 12,
  openPerAddress: 4,
  replaceWaitingAtAddressLimit: true,
};

/**
 * A dedicated trusted-HTTPS camera page and camera-only WebSocket route. It intentionally exposes none of the
 * ordinary phone API, library, media or engine feed. Media travels directly over WebRTC; this port carries bounded
 * signaling only. Its TLS configuration is mandatory and the browser still has to trust that exact origin.
 */
export class CameraSecureServer {
  private readonly origin: URL;
  private server: Server | null = null;
  private wss: WebSocketServer | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private readonly clients = new Set<Client>();
  private readonly sockets = new PairedSeats<string>(connectionSeats(256, 32), () => undefined);
  private readonly feeds = new PairedSeats<Duplex>(CLIENTS, () => undefined);
  private readonly requests = new RateLimiter(20, 60);
  /** Each ping is answered: without end, the answers would fill the memory of a computer that is running a show. */
  private readonly pings = new RateLimiter(2, 20);
  private files = new Map<string, WebFile>();

  constructor(
    private readonly options: CameraSecureServerOptions,
    readonly hub: CameraSignalingHub,
  ) {
    this.origin = new URL(options.origin);
    if (
      this.origin.protocol !== 'https:' ||
      this.origin.origin !== options.origin ||
      this.origin.username ||
      this.origin.password ||
      !Number.isInteger(options.port) ||
      options.port < 0 ||
      options.port > 65535 ||
      Number(this.origin.port || 443) !== options.port ||
      !options.tls.cert ||
      !options.tls.key
    )
      throw new Error('Wireless cameras need a trusted secure camera address.');
  }

  get publicOrigin(): string {
    return this.origin.origin;
  }

  /** Private return value for the Pro operator only: the admission secret stays after #, never in a request path. */
  invitationUrl(invitation: CameraInvitation): string {
    const url = new URL('/camera', this.origin);
    url.hash = new URLSearchParams({ invite: invitation.secret }).toString();
    return url.href;
  }

  start(): Promise<void> {
    if (this.server) return Promise.reject(new Error('The secure camera connection is already open.'));
    try {
      this.files = this.webFiles();
    } catch {
      return Promise.reject(new Error('The camera page is missing from Drashti.'));
    }
    if (!this.files.has('/camera'))
      return Promise.reject(new Error('The camera page is missing from Drashti.'));
    let server: Server;
    try {
      server = createServer({ ...this.options.tls, minVersion: 'TLSv1.2' }, (request, response) =>
        this.request(request, response),
      );
    } catch {
      return Promise.reject(new Error('The secure camera connection could not be opened.'));
    }
    this.server = server;
    server.headersTimeout = 10_000;
    server.requestTimeout = 15_000;
    server.keepAliveTimeout = 5000;
    server.on('tlsClientError', () => undefined);
    server.on('connection', (socket: Socket) => {
      const seat = socketSeat(socket);
      const address = plainAddress(socket.remoteAddress ?? '');
      const close = () => socket.destroy();
      if (!isLocalAddress(address) || !this.sockets.add(seat, isLoopback(address) ? seat : address, close)) {
        socket.destroy();
        return;
      }
      socket.once('close', () => this.sockets.remove(seat, close));
    });
    const wss = new WebSocketServer({
      noServer: true,
      maxPayload: CAMERA_SIGNAL_MAX_BYTES,
      perMessageDeflate: false,
      clientTracking: false,
      handleProtocols: (protocols) =>
        protocols.has(CAMERA_SESSION_PROTOCOL) ? CAMERA_SESSION_PROTOCOL : false,
    });
    this.wss = wss;
    server.on('upgrade', (request, socket, head) => this.upgrade(wss, request, socket, head));
    return new Promise((resolve, reject) => {
      server.once('error', () => {
        if (this.server === server) this.server = null;
        wss.close();
        reject(new Error('The secure camera connection could not be opened.'));
      });
      server.listen(this.options.port, this.options.bind, () => {
        if (this.server !== server) {
          server.close();
          reject(new Error('The secure camera connection stopped while it was opening.'));
          return;
        }
        const address = server.address();
        if (this.options.port === 0 && address && typeof address === 'object')
          this.origin.port = String(address.port);
        this.heartbeat = setInterval(() => this.beat(), CAMERA_HERE_MS);
        this.heartbeat.unref();
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.hub.stop();
    for (const client of [...this.clients]) this.close(client);
    this.wss?.close();
    this.wss = null;
    const server = this.server;
    this.server = null;
    if (!server) return;
    const stopped = new Promise<void>((resolve) => server.close(() => resolve()));
    this.sockets.clear();
    await stopped;
  }

  private webFiles(): Map<string, WebFile> {
    const root = realpathSync(this.options.webDir);
    const files = new Map<string, WebFile>();
    for (const [path, file] of listWebFiles(root)) {
      if (!path.startsWith('/assets/')) continue;
      const within = relative(root, realpathSync(file.file));
      if (!within.startsWith('..') && !isAbsolute(within)) files.set(path, file);
    }
    try {
      const file = realpathSync(join(root, 'camera.html'));
      const within = relative(root, file);
      const stat = statSync(file);
      if (!within.startsWith('..') && !isAbsolute(within) && stat.isFile())
        files.set('/camera', { file, type: 'text/html; charset=utf-8', bytes: stat.size, immutable: false });
    } catch {
      // A missing camera entry never falls back to an unrelated operator or phone page.
    }
    return files;
  }

  private allowed(request: IncomingMessage): boolean {
    return (
      request.socket instanceof TLSSocket &&
      isLocalAddress(request.socket.remoteAddress ?? '') &&
      request.headers.host?.toLowerCase() === this.origin.host &&
      (request.headers.origin === undefined || request.headers.origin === this.origin.origin)
    );
  }

  private request(request: IncomingMessage, response: ServerResponse): void {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader(
      'Permissions-Policy',
      'camera=(self), microphone=(), display-capture=(), geolocation=()',
    );
    response.setHeader('Cache-Control', 'no-store');
    const origin = new URL(this.origin);
    origin.protocol = 'wss:';
    response.setHeader(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self' ${origin.origin}; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    );
    if (!this.allowed(request)) {
      response.writeHead(403).end();
      return;
    }
    const address = plainAddress(request.socket.remoteAddress ?? '');
    if (!this.requests.take(address)) {
      response.writeHead(429).end();
      return;
    }
    if (
      (request.method !== 'GET' && request.method !== 'HEAD') ||
      request.headers['transfer-encoding'] !== undefined ||
      (request.headers['content-length'] !== undefined && request.headers['content-length'] !== '0')
    ) {
      response.setHeader('Connection', 'close');
      response.writeHead(405).end();
      return;
    }
    const file = this.files.get(request.url ?? '');
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response.setHeader('Content-Type', file.type);
    response.setHeader('Content-Length', file.bytes);
    if (file.immutable) response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    if (request.method === 'HEAD') {
      response.writeHead(200).end();
      return;
    }
    const stream = createReadStream(file.file);
    stream.once('error', () => {
      if (response.headersSent) response.destroy();
      else {
        response.removeHeader('Content-Length');
        response.writeHead(404).end();
      }
    });
    response.once('close', () => stream.destroy());
    stream.pipe(response);
  }

  private upgrade(wss: WebSocketServer, request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const refuse = (status: string) => {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () =>
        socket.destroy(),
      );
    };
    socket.on('error', () => socket.destroy());
    const address = plainAddress(request.socket.remoteAddress ?? '');
    if (
      !this.allowed(request) ||
      request.headers.origin !== this.origin.origin ||
      request.url !== '/camera-signal' ||
      request.method !== 'GET' ||
      request.headers['sec-websocket-protocol'] !== CAMERA_SESSION_PROTOCOL ||
      !this.requests.take(address)
    ) {
      refuse('403 Forbidden');
      return;
    }
    // The place first: a refused connection must never become a WebSocket, whose first frame nobody would hear.
    const seat = socketSeat(request.socket);
    const giveUp = () => socket.destroy();
    if (!this.feeds.add(socket, isLoopback(address) ? seat : address, giveUp)) {
      refuse('503 Service Unavailable');
      return;
    }
    socket.once('close', () => this.feeds.remove(socket, giveUp));
    wss.handleUpgrade(request, socket, head, (ws) => {
      const client: Client = { socket: ws, seat, wire: socket, lease: null, alive: true, hello: null };
      const lose = () => this.lose(client);
      this.clients.add(client);
      client.hello = setTimeout(lose, HELLO_MS);
      client.hello.unref();
      const counted = () => {
        if (!this.pings.take(seat)) lose();
      };
      ws.on('ping', counted);
      ws.on('pong', () => {
        client.alive = true;
        counted();
      });
      ws.on('error', () => this.close(client));
      ws.on('close', () => this.release(client));
      ws.on('message', (raw, binary) => {
        if (!this.clients.has(client)) return;
        if (binary) {
          this.close(client);
          return;
        }
        const data = Array.isArray(raw) ? Buffer.concat(raw) : Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
        const wire = data.toString('utf8');
        if (client.lease) {
          if (!client.lease.receive(wire)) this.close(client);
          return;
        }
        const lease = this.hub.admit(wire, {
          send: (message) => {
            const text = JSON.stringify(message);
            if (
              ws.readyState !== WebSocket.OPEN ||
              ws.bufferedAmount + Buffer.byteLength(text) > MAX_BUFFERED
            ) {
              lose();
              return false;
            }
            ws.send(text);
            return true;
          },
          close: () => this.close(client),
        });
        if (!lease) {
          this.close(client);
          return;
        }
        client.lease = lease;
        this.sockets.protect(seat);
        this.feeds.protect(client.wire);
        if (client.hello) clearTimeout(client.hello);
        client.hello = null;
      });
    });
  }

  private release(client: Client): void {
    if (!this.clients.delete(client)) return;
    if (client.hello) clearTimeout(client.hello);
    client.hello = null;
    this.pings.forget(client.seat);
    const lease = client.lease;
    client.lease = null;
    lease?.closed();
  }

  /** A policy close: the phone's page stops its camera and forgets its pairing. */
  private close(client: Client): void {
    this.release(client);
    client.socket.close(1008);
  }

  /** The Wi-Fi's fault, not the phone's: nothing is said, so its page comes back by itself with its pairing. */
  private lose(client: Client): void {
    // Ended first: what letting it go says to the phone (a policy close, once it was let in) no longer reaches it.
    client.socket.terminate();
    this.release(client);
  }

  private beat(): void {
    for (const client of this.clients) {
      if (!client.alive || client.socket.bufferedAmount > MAX_BUFFERED) this.lose(client);
      else {
        client.alive = false;
        client.socket.ping();
        // A page never sees a ping: this is how it knows that the Wi-Fi still brings it Drashti's words.
        if (client.lease) client.socket.send(JSON.stringify({ type: 'here' } satisfies CameraServerMessage));
      }
    }
  }
}
