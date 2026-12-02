import { describe, expect, it } from 'vitest';
import { hashRelayTicket, RelayRoom, RELAY_ROOM_LIMITS } from './room';
import type { RelayPacket, RelaySocket, RelayTicket } from './room';

const id = (n: number): string => Buffer.alloc(16, n).toString('base64url');
const ticket = (n: number): string => Buffer.alloc(32, n).toString('base64url');
const HOST = ticket(1);

class Socket implements RelaySocket {
  bufferedAmount = 0;
  packets: RelayPacket[] = [];
  closes: { code: number; reason: string }[] = [];

  send(packet: RelayPacket): void {
    this.packets.push({ deviceId: packet.deviceId, sealed: new Uint8Array(packet.sealed) });
  }

  close(code: number, reason: string): void {
    this.closes.push({ code, reason });
  }
}

function setup(): { room: RelayRoom; host: Socket; phone: Socket; advance: (ms: number) => void } {
  let now = 10_000;
  const room = new RelayRoom({ roomId: id(1), hostTicketHash: hashRelayTicket(HOST), now: () => now });
  const host = new Socket();
  const phone = new Socket();
  return {
    room,
    host,
    phone,
    advance: (ms) => {
      now += ms;
    },
  };
}

function admission(n = 2): { role: 'phone'; deviceId: string; ticket: string } {
  return { role: 'phone', deviceId: id(n), ticket: ticket(n) };
}

function entry(n = 2, pairing = false): RelayTicket {
  return { deviceId: id(n), ticketHash: hashRelayTicket(ticket(n)), expiresAt: 130_000, pairing };
}

function connected(): ReturnType<typeof setup> {
  const state = setup();
  expect(state.room.admit({ role: 'host', ticket: HOST }, state.host)).toBe(true);
  expect(state.room.setTickets(state.host, [entry()])).toBe(true);
  expect(state.room.admit(admission(), state.phone)).toBe(true);
  return state;
}

describe('encrypted relay room authority and bounds', () => {
  it('requires the preprovisioned host hash and refuses a second host', () => {
    const { room, host } = setup();
    expect(room.admit({ role: 'host', ticket: ticket(9) }, new Socket())).toBe(false);
    expect(room.admit({ role: 'host', ticket: HOST }, host)).toBe(true);
    expect(room.admit({ role: 'host', ticket: HOST }, new Socket())).toBe(false);
    expect(room.snapshot().host).toBe(true);
  });

  it('admits only current host-issued, matching device tickets while the host is online', () => {
    const { room, host, phone } = setup();
    expect(room.admit(admission(), phone)).toBe(false);
    expect(room.setTickets(host, [entry()])).toBe(false);
    expect(room.admit({ role: 'host', ticket: HOST }, host)).toBe(true);
    expect(room.setTickets(new Socket(), [entry()])).toBe(false);
    expect(room.setTickets(host, [entry()])).toBe(true);
    expect(room.admit({ ...admission(), ticket: ticket(3) }, phone)).toBe(false);
    expect(room.admit({ ...admission(), deviceId: id(3) }, phone)).toBe(false);
    expect(room.admit(admission(), phone)).toBe(true);
    expect(room.admit(admission(), new Socket())).toBe(false);
  });

  it('forwards exact opaque bytes in both directions without accepting a spoofed device route', () => {
    const { room, host, phone } = connected();
    const sealed = new Uint8Array([91, 12, 4, 8]);
    expect(room.forward(phone, { deviceId: id(2), sealed })).toBe(true);
    expect(host.packets).toEqual([{ deviceId: id(2), sealed }]);
    expect(room.forward(host, { deviceId: id(2), sealed })).toBe(true);
    expect(phone.packets).toEqual([{ deviceId: id(2), sealed }]);
    expect(room.forward(phone, { deviceId: id(3), sealed })).toBe(false);
    expect(phone.closes).toEqual([{ code: 1008, reason: 'Relay policy refused' }]);
    expect(host.packets).toHaveLength(1);
  });

  it('revokes an active ticket immediately and refuses the old credential', () => {
    const { room, host, phone } = connected();
    expect(room.setTickets(host, [])).toBe(true);
    expect(phone.closes).toEqual([{ code: 1008, reason: 'Relay policy refused' }]);
    expect(room.snapshot().phones).toBe(0);
    expect(room.canAdmit(admission())).toBe(false);
  });

  it('expires tickets before forwarding and refuses expired admission', () => {
    const { room, host, phone, advance } = connected();
    advance(120_000);
    expect(room.forward(phone, { deviceId: id(2), sealed: new Uint8Array([1]) })).toBe(false);
    expect(host.packets).toHaveLength(0);
    expect(phone.closes).toHaveLength(1);
    expect(room.canAdmit(admission())).toBe(false);
  });

  it('closes every phone and discards ticket hashes when the host disconnects', () => {
    const { room, host, phone } = connected();
    room.disconnect(host);
    expect(phone.closes).toEqual([{ code: 1001, reason: 'Relay host unavailable' }]);
    expect(room.snapshot()).toEqual({ host: false, phones: 0, pairing: 0, tickets: 0 });
    expect(room.admit(admission(), new Socket())).toBe(false);
  });

  it('caps phone and pairing socket counts and refuses oversized ticket registration atomically', () => {
    const { room, host } = setup();
    expect(room.admit({ role: 'host', ticket: HOST }, host)).toBe(true);
    const tickets = Array.from({ length: 100 }, (_, i) => entry(i + 2));
    expect(room.setTickets(host, tickets)).toBe(true);
    expect(room.setTickets(host, [...tickets, entry(102)])).toBe(false);
    expect(room.snapshot().tickets).toBe(100);
    for (let n = 2; n < 102; n += 1) expect(room.admit(admission(n), new Socket())).toBe(true);
    expect(room.snapshot().phones).toBe(100);
    expect(room.canAdmit(admission(102))).toBe(false);
    const other = setup();
    expect(other.room.admit({ role: 'host', ticket: HOST }, other.host)).toBe(true);
    expect(
      other.room.setTickets(other.host, [entry(2, true), entry(3, true), entry(4, true), entry(5, true)]),
    ).toBe(true);
    for (const n of [2, 3, 4]) expect(other.room.admit(admission(n), new Socket())).toBe(true);
    expect(other.room.admit(admission(5), new Socket())).toBe(false);
    expect(other.room.snapshot().pairing).toBe(3);
  });

  it('closes oversize phone frames before forwarding and caps pending recipient bytes', () => {
    const { room, host, phone } = connected();
    expect(
      room.forward(phone, { deviceId: id(2), sealed: new Uint8Array(RELAY_ROOM_LIMITS.phoneBytes + 1) }),
    ).toBe(false);
    expect(host.packets).toHaveLength(0);
    expect(phone.closes).toHaveLength(1);
    const slow = connected();
    slow.phone.bufferedAmount = RELAY_ROOM_LIMITS.bufferedBytes;
    expect(slow.room.forward(slow.host, { deviceId: id(2), sealed: new Uint8Array([1]) })).toBe(false);
    expect(slow.phone.packets).toHaveLength(0);
    expect(slow.phone.closes).toHaveLength(1);
  });

  it('bounds bursts with a monotonic clock and refills only at the documented rate', () => {
    const { room, host, phone, advance } = connected();
    const packet = { deviceId: id(2), sealed: new Uint8Array([1]) };
    for (let n = 0; n < 60; n += 1) expect(room.forward(phone, packet)).toBe(true);
    advance(50);
    expect(room.forward(phone, packet)).toBe(true);
    expect(room.forward(phone, packet)).toBe(false);
    expect(host.packets).toHaveLength(61);
    expect(phone.closes).toHaveLength(1);
  });

  it('has numeric-only introspection without credentials or stored payloads', () => {
    const { room, phone } = connected();
    const sealed = new TextEncoder().encode('placeholder sealed bytes');
    expect(room.forward(phone, { deviceId: id(2), sealed })).toBe(true);
    expect(room.snapshot()).toEqual({ host: true, phones: 1, pairing: 0, tickets: 1 });
    expect(JSON.stringify(room.snapshot())).not.toContain(HOST);
    expect(JSON.stringify(room.snapshot())).not.toContain('placeholder');
  });

  it('rejects malformed, duplicate, overlong and host-secret phone registrations atomically', () => {
    const { room, host, phone } = connected();
    for (const next of [
      [{ ...entry(), deviceId: 'placeholder' }],
      [{ ...entry(), ticketHash: 'placeholder' }],
      [{ ...entry(), expiresAt: Number.POSITIVE_INFINITY }],
      [{ ...entry(), expiresAt: 10_000 + 30 * 24 * 60 * 60 * 1000 + 1 }],
      [{ ...entry(), pairing: true, expiresAt: 130_001 }],
      [{ ...entry(), ticketHash: hashRelayTicket(HOST) }],
      [entry(), entry()],
      [entry(), { ...entry(3), ticketHash: entry().ticketHash }],
    ]) {
      expect(room.setTickets(host, next)).toBe(false);
      expect(room.snapshot()).toEqual({ host: true, phones: 1, pairing: 0, tickets: 1 });
    }
    expect(phone.closes).toHaveLength(0);
    expect(() => hashRelayTicket('placeholder')).toThrow('Relay credential refused');
    expect(room.canAdmit({ role: 'host', ticket: HOST, deviceId: id(2) })).toBe(false);
  });

  it('refuses oversized host frames and permanently drops unknown or disconnected senders', () => {
    const { room, host, phone } = connected();
    expect(
      room.forward(host, { deviceId: id(2), sealed: new Uint8Array(RELAY_ROOM_LIMITS.hostBytes + 1) }),
    ).toBe(false);
    expect(host.closes).toEqual([{ code: 1008, reason: 'Relay policy refused' }]);
    expect(phone.closes).toEqual([{ code: 1001, reason: 'Relay host unavailable' }]);
    expect(phone.packets).toHaveLength(0);
    const other = connected();
    other.room.disconnect(other.phone);
    expect(other.room.forward(other.phone, { deviceId: id(2), sealed: new Uint8Array([1]) })).toBe(false);
    expect(other.host.packets).toHaveLength(0);
  });
});
