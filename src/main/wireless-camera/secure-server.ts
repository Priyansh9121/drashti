import { createReadStream, realpathSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import { isAbsolute, join, relative } from 'node:path';
import type { Duplex } from 'node:stream';
import { TLSSocket } from 'node:tls';
import type { Socket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { CAMERA_SESSION_PROTOCOL, CAMERA_SIGNAL_MAX_BYTES } from '../../shared/wireless-camera';
import { isLocalAddress, plainAddress } from '../network/addresses';
import { RateLimiter } from '../network/limits';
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
  address: string;
  lease: CameraPhoneLease | null;
  alive: boolean;
  hello: ReturnType<typeof setTimeout> | null;
}
const HELLO_MS = 5000;
const HEARTBEAT_MS = 20_000;
const MAX_BUFFERED = 256 * 1024;
const MAX_CLIENTS = 16;
const MAX_PER_ADDRESS = 4;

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
  private readonly sockets = new Set<Socket>();
  private readonly perAddress = new Map<string, number>();
  private readonly requests = new RateLimiter(20, 60);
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
    server.maxConnections = 64;
    server.on('tlsClientError', () => undefined);
    server.on('connection', (socket: Socket) => {
      this.sockets.add(socket);
      socket.once('close', () => this.sockets.delete(socket));
      if (!isLocalAddress(socket.remoteAddress ?? '')) socket.destroy();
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
        this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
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
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
    this.perAddress.clear();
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
    const address = plainAddress(request.socket.remoteAddress ?? '');
    if (
      !this.allowed(request) ||
      request.headers.origin !== this.origin.origin ||
      request.url !== '/camera-signal' ||
      request.method !== 'GET' ||
      request.headers['sec-websocket-protocol'] !== CAMERA_SESSION_PROTOCOL ||
      this.clients.size >= MAX_CLIENTS ||
      (this.perAddress.get(address) ?? 0) >= MAX_PER_ADDRESS ||
      !this.requests.take(address)
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      const client: Client = { socket: ws, address, lease: null, alive: true, hello: null };
      this.clients.add(client);
      this.perAddress.set(address, (this.perAddress.get(address) ?? 0) + 1);
      client.hello = setTimeout(() => this.close(client), HELLO_MS);
      client.hello.unref();
      ws.on('pong', () => {
        client.alive = true;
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
            )
              return false;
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
        if (client.hello) clearTimeout(client.hello);
        client.hello = null;
      });
    });
  }

  private release(client: Client): void {
    if (!this.clients.delete(client)) return;
    if (client.hello) clearTimeout(client.hello);
    client.hello = null;
    const remaining = (this.perAddress.get(client.address) ?? 1) - 1;
    if (remaining > 0) this.perAddress.set(client.address, remaining);
    else this.perAddress.delete(client.address);
    const lease = client.lease;
    client.lease = null;
    lease?.closed();
  }

  private close(client: Client): void {
    this.release(client);
    // A policy close stops the phone's camera; an unexpected network loss may reconnect with its existing lease.
    client.socket.close(1008);
  }

  private beat(): void {
    for (const client of this.clients) {
      if (!client.alive || client.socket.bufferedAmount > MAX_BUFFERED) {
        this.close(client);
        client.socket.terminate();
      } else {
        client.alive = false;
        client.socket.ping();
      }
    }
  }
}
