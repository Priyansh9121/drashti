import { createServer } from 'node:http';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import WebSocket, { WebSocketServer } from 'ws';
import type { RawData } from 'ws';
import { RelayRoom } from './room';
import { RELAY_ROOM_LIMITS } from './room';
import type { RelayAdmission, RelayPacket, RelayRoomOptions, RelaySocket } from './room';

export interface ReferenceRelayOptions extends RelayRoomOptions {
  /** Exact Origin allowed on browser upgrades. The listener itself always binds 127.0.0.1. */
  browserOrigin: string;
}

/** Explicit loopback reference only: this class is not a public relay deployment. */
export class ReferenceRelayServer {
  readonly room: RelayRoom;
  private readonly browserOrigin: string;
  private server: Server | null = null;
  private readonly sockets = new Set<WebSocket>();
  private host: RelaySocket | null = null;
  private hostWss: WebSocketServer | null = null;
  private phoneWss: WebSocketServer | null = null;
  private endpointHost = '';

  constructor(options: ReferenceRelayOptions) {
    this.room = new RelayRoom(options);
    try {
      const origin = new URL(options.browserOrigin);
      if (
        origin.origin !== options.browserOrigin ||
        origin.username ||
        origin.password ||
        (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && origin.hostname === '127.0.0.1'))
      )
        throw new Error('Relay configuration refused');
      this.browserOrigin = origin.origin;
    } catch {
      throw new Error('Relay configuration refused');
    }
  }

  async start(): Promise<{ url: string; origin: string }> {
    if (this.server) throw new Error('Relay configuration refused');
    const server = createServer({ maxHeaderSize: 4096, connectionsCheckingInterval: 1_000 }, (_req, res) => {
      res.writeHead(404, { 'Cache-Control': 'no-store', Connection: 'close' });
      res.end();
    });
    this.server = server;
    server.maxConnections = 128;
    server.maxHeadersCount = 16;
    server.headersTimeout = 5_000;
    server.requestTimeout = 5_000;
    server.keepAliveTimeout = 1_000;
    server.on('clientError', (_error, socket) => {
      socket.destroy();
    });
    const common = {
      noServer: true,
      perMessageDeflate: false,
      clientTracking: false,
      handleProtocols: () => 'drashti-relay-v1',
    } as const;
    this.hostWss = new WebSocketServer({ ...common, maxPayload: RELAY_ROOM_LIMITS.hostBytes + 16 });
    this.phoneWss = new WebSocketServer({ ...common, maxPayload: RELAY_ROOM_LIMITS.phoneBytes + 16 });
    server.on('upgrade', (req, socket, head) => {
      const admission = this.admission(req);
      if (!admission || !this.room.canAdmit(admission)) {
        this.reject(socket);
        return;
      }
      const wss = admission.role === 'host' ? this.hostWss : this.phoneWss;
      if (!wss) {
        this.reject(socket);
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        this.attach(ws, admission);
      });
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Relay reference transport unavailable');
      this.endpointHost = `127.0.0.1:${address.port}`;
      return { url: `ws://${this.endpointHost}/relay/v1`, origin: `http://${this.endpointHost}` };
    } catch {
      await this.stop();
      throw new Error('Relay reference transport unavailable');
    }
  }

  /** Local operator adapter only; never exposed over the reference wire. */
  hostSocket(): RelaySocket | null {
    return this.host;
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (!server) return;
    this.server = null;
    this.endpointHost = '';
    if (this.host) this.room.disconnect(this.host);
    this.host = null;
    for (const socket of this.sockets) socket.terminate();
    this.sockets.clear();
    this.hostWss?.close();
    this.phoneWss?.close();
    this.hostWss = null;
    this.phoneWss = null;
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
      server.closeAllConnections();
    });
  }

  private admission(req: IncomingMessage): RelayAdmission | null {
    if (
      req.url !== '/relay/v1' ||
      req.headers.host !== this.endpointHost ||
      req.headers.origin !== this.browserOrigin ||
      req.headers.authorization !== undefined ||
      req.socket.remoteAddress !== '127.0.0.1'
    )
      return null;
    const raw = req.headers['sec-websocket-protocol'];
    if (!raw || raw.length > 256) return null;
    const offered = raw.split(',').map((part) => part.trim());
    if (new Set(offered).size !== offered.length || !offered.includes('drashti-relay-v1')) return null;
    const role = offered.includes('role.host') ? 'host' : offered.includes('role.phone') ? 'phone' : null;
    if (!role || offered.length !== (role === 'host' ? 3 : 4)) return null;
    const ticket = offered.find((part) => part.startsWith('ticket.'))?.replace(/^ticket\./, '');
    const deviceId = offered.find((part) => part.startsWith('device.'))?.replace(/^device\./, '');
    if (!ticket || (role === 'phone' ? !deviceId : deviceId !== undefined)) return null;
    const expected = new Set([
      'drashti-relay-v1',
      `role.${role}`,
      `ticket.${ticket}`,
      ...(deviceId ? [`device.${deviceId}`] : []),
    ]);
    if (offered.some((part) => !expected.has(part))) return null;
    return deviceId ? { role, ticket, deviceId } : { role, ticket };
  }

  private attach(ws: WebSocket, admission: RelayAdmission): void {
    const adapter: RelaySocket = {
      get bufferedAmount() {
        return ws.bufferedAmount;
      },
      send: (packet) => {
        if (ws.readyState !== WebSocket.OPEN) throw new Error('Relay peer unavailable');
        ws.send(Buffer.concat([Buffer.from(packet.deviceId, 'base64url'), Buffer.from(packet.sealed)]));
      },
      close: (code, reason) => {
        ws.close(code, reason);
      },
    };
    if (!this.room.admit(admission, adapter)) {
      // A ticket can expire between preflight and this final admission. No unauthenticated upgraded socket
      // may wait outside our owned set for a peer close handshake or the WebSocket grace timeout.
      ws.on('error', () => {
        /* Expected refusal has no application error channel or credential log. */
      });
      ws.terminate();
      return;
    }
    if (admission.role === 'host') this.host = adapter;
    this.sockets.add(ws);
    ws.on('message', (raw: RawData, binary: boolean) => {
      if (!binary || !Buffer.isBuffer(raw) || raw.byteLength <= 16) {
        this.room.disconnect(adapter);
        ws.close(1008, 'Relay policy refused');
        return;
      }
      const packet: RelayPacket = {
        deviceId: raw.subarray(0, 16).toString('base64url'),
        sealed: raw.subarray(16),
      };
      this.room.forward(adapter, packet);
    });
    ws.on('close', () => {
      this.sockets.delete(ws);
      this.room.disconnect(adapter);
      if (this.host === adapter) this.host = null;
    });
    ws.on('error', () => {
      this.room.disconnect(adapter);
      ws.terminate();
    });
  }

  private reject(socket: Duplex): void {
    socket.end(
      'HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\nCache-Control: no-store\r\n\r\n',
    );
  }
}
