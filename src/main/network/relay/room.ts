import { createHash, timingSafeEqual } from 'node:crypto';

/** An opaque relay packet: routing is public; its sealed bytes contain all application data. */
export interface RelayPacket {
  deviceId: string;
  sealed: Uint8Array;
}

export interface RelaySocket {
  readonly bufferedAmount: number;
  send: (packet: RelayPacket) => void;
  close: (code: number, reason: string) => void;
}

export interface RelayAdmission {
  role: string;
  ticket: string;
  deviceId?: string;
}

export interface RelayTicket {
  deviceId: string;
  ticketHash: string;
  expiresAt: number;
  pairing?: boolean;
}

export interface RelayRoomOptions {
  roomId: string;
  /** Provisioned out of band. An unclaimed public room can never choose its own host. */
  hostTicketHash: string;
  now?: () => number;
}

export const RELAY_ROOM_LIMITS = {
  phones: 100,
  pairing: 3,
  phoneBytes: 64 * 1024,
  hostBytes: 1024 * 1024,
  bufferedBytes: 1024 * 1024,
  rate: 20,
  burst: 60,
} as const;

/** Admission secrets are consumed only for this hash and never retained by the room. */
export function hashRelayTicket(ticket: string): string {
  if (!canonicalBase64(ticket, 32)) throw new Error('Relay credential refused');
  return createHash('sha256').update(ticket).digest('hex');
}

function canonicalBase64(value: string, bytes: number): boolean {
  return (
    /^[A-Za-z0-9_-]+$/.test(value) &&
    value.length <= 43 &&
    Buffer.from(value, 'base64url').byteLength === bytes &&
    Buffer.from(value, 'base64url').toString('base64url') === value
  );
}

function validHash(value: string): boolean {
  return /^[0-9a-f]{64}$/.test(value);
}

function sameHash(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

interface Peer {
  socket: RelaySocket;
  ticketHash: string;
  pairing: boolean;
  tokens: number;
  at: number;
}

/**
 * Memory-only bounded opaque room. Only its current host socket may replace ticket hashes; no wire frame can
 * provision authority. Every mutation is synchronous, including admission, revocation and forwarding.
 */
export class RelayRoom {
  private readonly hostTicketHash: string;
  private readonly now: () => number;
  private host: RelaySocket | null = null;
  private tickets = new Map<string, RelayTicket>();
  private readonly peers = new Map<string, Peer>();
  private readonly bySocket = new Map<RelaySocket, string>();

  constructor(options: RelayRoomOptions) {
    if (!canonicalBase64(options.roomId, 16) || !validHash(options.hostTicketHash)) {
      throw new Error('Relay configuration refused');
    }
    this.hostTicketHash = options.hostTicketHash;
    this.now = options.now ?? Date.now;
  }

  canAdmit(admission: RelayAdmission): boolean {
    this.expire();
    if (!canonicalBase64(admission.ticket, 32)) return false;
    const hash = hashRelayTicket(admission.ticket);
    if (admission.role === 'host') {
      return admission.deviceId === undefined && this.host === null && sameHash(hash, this.hostTicketHash);
    }
    if (
      admission.role !== 'phone' ||
      !this.host ||
      !admission.deviceId ||
      !canonicalBase64(admission.deviceId, 16) ||
      this.peers.size >= RELAY_ROOM_LIMITS.phones ||
      this.peers.has(admission.deviceId)
    )
      return false;
    const entry = this.tickets.get(admission.deviceId);
    return (
      entry !== undefined &&
      entry.expiresAt > this.now() &&
      sameHash(hash, entry.ticketHash) &&
      (!entry.pairing || this.pairingCount() < RELAY_ROOM_LIMITS.pairing)
    );
  }

  admit(admission: RelayAdmission, socket: RelaySocket): boolean {
    if (this.host === socket || this.bySocket.has(socket) || !this.canAdmit(admission)) return false;
    if (admission.role === 'host') {
      this.host = socket;
      return true;
    }
    const deviceId = admission.deviceId;
    const entry = deviceId ? this.tickets.get(deviceId) : undefined;
    if (!deviceId || !entry) return false;
    this.peers.set(deviceId, {
      socket,
      ticketHash: entry.ticketHash,
      pairing: entry.pairing === true,
      tokens: RELAY_ROOM_LIMITS.burst,
      at: this.now(),
    });
    this.bySocket.set(socket, deviceId);
    return true;
  }

  setTickets(host: RelaySocket, tickets: readonly RelayTicket[]): boolean {
    if (this.host !== host || tickets.length > RELAY_ROOM_LIMITS.phones) return false;
    const next = new Map<string, RelayTicket>();
    const hashes = new Set<string>();
    const now = this.now();
    for (const entry of tickets) {
      if (
        !canonicalBase64(entry.deviceId, 16) ||
        !validHash(entry.ticketHash) ||
        entry.ticketHash === this.hostTicketHash ||
        !Number.isSafeInteger(entry.expiresAt) ||
        entry.expiresAt <= now ||
        entry.expiresAt > now + 30 * 24 * 60 * 60 * 1000 ||
        (entry.pairing !== undefined && typeof entry.pairing !== 'boolean') ||
        (entry.pairing === true && entry.expiresAt > now + 120_000) ||
        next.has(entry.deviceId) ||
        hashes.has(entry.ticketHash)
      )
        return false;
      next.set(entry.deviceId, {
        deviceId: entry.deviceId,
        ticketHash: entry.ticketHash,
        expiresAt: entry.expiresAt,
        pairing: entry.pairing === true,
      });
      hashes.add(entry.ticketHash);
    }
    this.tickets = next;
    for (const [deviceId, peer] of this.peers) {
      const current = next.get(deviceId);
      if (current?.ticketHash !== peer.ticketHash || current.pairing !== peer.pairing) {
        this.refuse(peer.socket);
      }
    }
    return true;
  }

  forward(source: RelaySocket, packet: RelayPacket): boolean {
    this.expire();
    if (
      !this.host ||
      !canonicalBase64(packet.deviceId, 16) ||
      !(packet.sealed instanceof Uint8Array) ||
      packet.sealed.byteLength === 0
    )
      return this.refuse(source);
    const isHost = this.host === source;
    const ownId = this.bySocket.get(source);
    const own = ownId ? this.peers.get(ownId) : undefined;
    if (!isHost && (!own || ownId !== packet.deviceId)) return this.refuse(source);
    if (packet.sealed.byteLength > (isHost ? RELAY_ROOM_LIMITS.hostBytes : RELAY_ROOM_LIMITS.phoneBytes)) {
      return this.refuse(source);
    }
    if (own) {
      const now = Math.max(own.at, this.now());
      own.tokens = Math.min(
        RELAY_ROOM_LIMITS.burst,
        own.tokens + ((now - own.at) * RELAY_ROOM_LIMITS.rate) / 1000,
      );
      own.at = now;
      if (own.tokens < 1) return this.refuse(source);
      own.tokens -= 1;
    }
    const target = isHost ? this.peers.get(packet.deviceId)?.socket : this.host;
    if (!target) return false;
    if (
      !Number.isFinite(target.bufferedAmount) ||
      target.bufferedAmount < 0 ||
      target.bufferedAmount + packet.sealed.byteLength + 16 > RELAY_ROOM_LIMITS.bufferedBytes
    )
      return this.refuse(target);
    try {
      target.send(packet);
      return true;
    } catch {
      return this.refuse(target);
    }
  }

  disconnect(source: RelaySocket): void {
    if (this.host === source) {
      this.host = null;
      this.tickets.clear();
      const sockets = [...this.peers.values()].map((peer) => peer.socket);
      this.peers.clear();
      this.bySocket.clear();
      for (const socket of sockets) socket.close(1001, 'Relay host unavailable');
      return;
    }
    const deviceId = this.bySocket.get(source);
    if (deviceId) {
      this.bySocket.delete(source);
      this.peers.delete(deviceId);
    }
  }

  snapshot(): { host: boolean; phones: number; pairing: number; tickets: number } {
    this.expire();
    return {
      host: this.host !== null,
      phones: this.peers.size,
      pairing: this.pairingCount(),
      tickets: this.tickets.size,
    };
  }

  private pairingCount(): number {
    let count = 0;
    for (const peer of this.peers.values()) if (peer.pairing) count += 1;
    return count;
  }

  private expire(): void {
    const now = this.now();
    for (const [deviceId, ticket] of this.tickets) {
      if (ticket.expiresAt <= now) {
        this.tickets.delete(deviceId);
        const socket = this.peers.get(deviceId)?.socket;
        if (socket) this.refuse(socket);
      }
    }
  }

  private refuse(socket: RelaySocket): false {
    // Revocation/expiry removes membership before closing. A later frame from that same socket cannot close it
    // a second time, and disconnected sockets require no retained tombstone or growing rejection set.
    if (this.host !== socket && !this.bySocket.has(socket)) return false;
    this.disconnect(socket);
    socket.close(1008, 'Relay policy refused');
    return false;
  }
}
