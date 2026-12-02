import { derivePairKey, generateIdentity, randomId } from '../../../shared/relay/crypto';
import { base64url, unbase64url } from '../../../shared/relay/protocol';
import { RelaySession } from '../../../shared/relay/session';
import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { hashRelayTicket } from './room';
import { ReferenceRelayServer } from './reference-server';

const id = (n: number): string => Buffer.alloc(16, n).toString('base64url');
const ticket = (n: number): string => Buffer.alloc(32, n).toString('base64url');
const ORIGIN = 'https://relay.example';
const sockets: WebSocket[] = [];
let relay: ReferenceRelayServer | null = null;

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.terminate();
  await relay?.stop();
  relay = null;
});

function protocols(role: 'host' | 'phone', n = 2): string[] {
  return [
    'drashti-relay-v1',
    `role.${role}`,
    `ticket.${ticket(role === 'host' ? 1 : n)}`,
    ...(role === 'phone' ? [`device.${id(n)}`] : []),
  ];
}

async function open(url: string, role: 'host' | 'phone', n = 2): Promise<WebSocket> {
  const socket = new WebSocket(url, protocols(role, n), { origin: ORIGIN });
  sockets.push(socket);
  await once(socket, 'open');
  return socket;
}

async function rejected(url: string, offered: string[], origin = ORIGIN): Promise<number> {
  const socket = new WebSocket(url, offered, { origin });
  sockets.push(socket);
  socket.on('error', () => {
    /* Expected refusal has no application error channel or credential log. */
  });
  const result = new Promise<number>((resolve, reject) => {
    socket.once('unexpected-response', (_request, response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    socket.once('open', () => {
      reject(new Error('Unauthorized upgrade succeeded'));
    });
  });
  return result;
}

describe('loopback reference relay using actual WebSocket transport', () => {
  it('binds only loopback and forwards real opaque frames after host-issued admission', async () => {
    relay = new ReferenceRelayServer({
      roomId: id(1),
      hostTicketHash: hashRelayTicket(ticket(1)),
      browserOrigin: ORIGIN,
    });
    const { url, origin } = await relay.start();
    expect(new URL(url).hostname).toBe('127.0.0.1');
    expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const host = await open(url, 'host');
    expect(relay.room.snapshot().host).toBe(true);
    // The test operator issues a hash only. Admission cannot be registered by an untrusted wire frame.
    const hostSocket = relay.hostSocket();
    expect(hostSocket).not.toBeNull();
    if (!hostSocket) throw new Error('Reference host did not attach');
    expect(
      relay.room.setTickets(hostSocket, [
        { deviceId: id(2), ticketHash: hashRelayTicket(ticket(2)), expiresAt: Date.now() + 120_000 },
      ]),
    ).toBe(true);
    const phone = await open(url, 'phone');
    const packet = Buffer.concat([Buffer.from(id(2), 'base64url'), Buffer.from([12, 90, 31, 4])]);
    const toHost = once(host, 'message');
    phone.send(packet);
    expect((await toHost)[0]).toEqual(packet);
    const toPhone = once(phone, 'message');
    host.send(packet);
    expect((await toPhone)[0]).toEqual(packet);
    const closed = once(phone, 'close');
    host.close();
    expect((await closed)[0]).toBe(1001);
    expect(relay.room.snapshot().tickets).toBe(0);
  });

  it('refuses wrong Origin, credential, query, path, and leaked URL credential before upgrade', async () => {
    relay = new ReferenceRelayServer({
      roomId: id(1),
      hostTicketHash: hashRelayTicket(ticket(1)),
      browserOrigin: ORIGIN,
    });
    const { url } = await relay.start();
    expect(await rejected(url, protocols('host'), 'https://other.example')).toBe(401);
    expect(await rejected(url, ['drashti-relay-v1', 'role.host', `ticket.${ticket(9)}`])).toBe(401);
    expect(await rejected(`${url}?ticket=placeholder`, protocols('host'))).toBe(401);
    expect(await rejected(url.replace('/relay/v1', '/other'), protocols('host'))).toBe(401);
    expect(await rejected(url, ['drashti-relay-v1', 'role.host'])).toBe(401);
    expect(await rejected(url, [...protocols('host'), 'role.phone'])).toBe(401);
    expect(await rejected(url, protocols('phone'))).toBe(401);
    expect(await rejected(url.replace('ws://', 'ws://placeholder:placeholder@'), protocols('host'))).toBe(
      401,
    );
    expect(relay.room.snapshot()).toEqual({ host: false, phones: 0, pairing: 0, tickets: 0 });
  });

  it('refuses insecure public browser origin and malformed preprovisioned authority', () => {
    expect(
      () =>
        new ReferenceRelayServer({
          roomId: id(1),
          hostTicketHash: hashRelayTicket(ticket(1)),
          browserOrigin: 'http://relay.example',
        }),
    ).toThrow('Relay configuration refused');
    expect(
      () => new ReferenceRelayServer({ roomId: id(1), hostTicketHash: 'placeholder', browserOrigin: ORIGIN }),
    ).toThrow('Relay configuration refused');
  });
  it('terminates an upgraded socket immediately if final admission is refused', async () => {
    relay = new ReferenceRelayServer({
      roomId: id(1),
      hostTicketHash: hashRelayTicket(ticket(1)),
      browserOrigin: ORIGIN,
    });
    const { url } = await relay.start();
    // Deterministically simulate expiry between the successful preflight and final post-upgrade admission.
    // The WebSocket/HTTP exchange remains real; no transport or network event is mocked.
    const finalAdmission = vi.spyOn(relay.room, 'admit').mockReturnValueOnce(false);
    try {
      const socket = new WebSocket(url, protocols('host'), { origin: ORIGIN });
      sockets.push(socket);
      const closed = once(socket, 'close');
      socket.on('error', () => {
        /* Expected refusal has no application error channel or credential log. */
      });
      expect((await closed)[0]).toBe(1006);
      expect(finalAdmission).toHaveBeenCalledOnce();
      expect(relay.room.snapshot()).toEqual({ host: false, phones: 0, pairing: 0, tickets: 0 });
      await relay.stop();
    } finally {
      finalAdmission.mockRestore();
    }
  });

  it('establishes native encrypted sessions over real loopback sockets and rejects altered ciphertext before revocation', async () => {
    relay = new ReferenceRelayServer({
      roomId: id(1),
      hostTicketHash: hashRelayTicket(ticket(1)),
      browserOrigin: ORIGIN,
    });
    const { url } = await relay.start();
    expect(new URL(url).hostname).toBe('127.0.0.1');
    const hostWire = await open(url, 'host');
    const hostSocket = relay.hostSocket();
    if (!hostSocket) throw new Error('Reference host did not attach');
    expect(
      relay.room.setTickets(hostSocket, [
        {
          deviceId: id(2),
          ticketHash: hashRelayTicket(ticket(2)),
          expiresAt: Date.now() + 120_000,
        },
      ]),
    ).toBe(true);
    const phoneWire = await open(url, 'phone');

    // ORIGIN is the configured protocol context. The actual transport here is explicitly loopback reference WS;
    // this test neither contacts that HTTPS origin nor supplies public TLS/deployment proof.
    const context = { origin: ORIGIN, room: id(1), device: id(2) };
    const hostIdentity = await generateIdentity();
    const phoneIdentity = await generateIdentity();
    const secret = randomId(32);
    const binding = {
      origin: context.origin,
      room: context.room,
      pairingId: id(3),
      hostKey: hostIdentity.publicKey,
      phoneKey: phoneIdentity.publicKey,
    };
    const [hostPairKey, phonePairKey] = await Promise.all([
      derivePairKey(hostIdentity, phoneIdentity.publicKey, secret, binding),
      derivePairKey(phoneIdentity, hostIdentity.publicKey, secret, binding),
    ]);
    const [hostSession, phoneSession] = await Promise.all([
      RelaySession.create({
        role: 'host',
        context,
        pairKey: hostPairKey,
        identity: hostIdentity,
        peerPublicKey: phoneIdentity.publicKey,
      }),
      RelaySession.create({
        role: 'phone',
        context,
        pairKey: phonePairKey,
        identity: phoneIdentity,
        peerPublicKey: hostIdentity.publicKey,
      }),
    ]);

    const transit = async (
      sender: WebSocket,
      receiver: WebSocket,
      message: unknown,
    ): Promise<{ value: unknown; packet: Buffer }> => {
      const json = JSON.stringify(message);
      if (typeof json !== 'string') throw new Error('Reference message did not encode');
      const packet = Buffer.concat([Buffer.from(context.device, 'base64url'), Buffer.from(json, 'utf8')]);
      const incoming = once(receiver, 'message');
      sender.send(packet);
      const event: readonly unknown[] = await incoming;
      const received = event[0];
      expect(event[1]).toBe(true);
      if (!Buffer.isBuffer(received)) throw new Error('Reference message was not binary');
      expect(received).toEqual(packet);
      expect(received.subarray(0, 16)).toEqual(Buffer.from(context.device, 'base64url'));
      const value: unknown = JSON.parse(received.subarray(16).toString('utf8'));
      return { value, packet: received };
    };

    const helloAtPhone = await transit(hostWire, phoneWire, hostSession.hello());
    const helloAtHost = await transit(phoneWire, hostWire, phoneSession.hello());
    await Promise.all([phoneSession.complete(helloAtPhone.value), hostSession.complete(helloAtHost.value)]);
    expect(hostSession.state()).toBe('ready');
    expect(phoneSession.state()).toBe('ready');

    const [hostConfirm, phoneConfirm] = await Promise.all([hostSession.confirm(), phoneSession.confirm()]);
    const confirmAtPhone = await transit(hostWire, phoneWire, hostConfirm);
    const confirmAtHost = await transit(phoneWire, hostWire, phoneConfirm);
    expect(await phoneSession.open(confirmAtPhone.value)).toEqual({
      kind: 'confirm',
      payload: new Uint8Array(),
    });
    expect(await hostSession.open(confirmAtHost.value)).toEqual({
      kind: 'confirm',
      payload: new Uint8Array(),
    });
    expect(hostSession.state()).toBe('confirmed');
    expect(phoneSession.state()).toBe('confirmed');

    const control = new TextEncoder().encode('placeholder control');
    const controlFrame = await hostSession.send(control);
    const controlAtPhone = await transit(hostWire, phoneWire, controlFrame);
    expect(controlAtPhone.packet.includes(Buffer.from(control))).toBe(false);
    expect(await phoneSession.open(controlAtPhone.value)).toEqual({ kind: 'data', payload: control });

    const receipt = new TextEncoder().encode('placeholder receipt');
    const receiptFrame = await phoneSession.send(receipt);
    const receiptAtHost = await transit(phoneWire, hostWire, receiptFrame);
    expect(receiptAtHost.packet.includes(Buffer.from(receipt))).toBe(false);
    expect(await hostSession.open(receiptAtHost.value)).toEqual({ kind: 'data', payload: receipt });

    // Preserve the authenticated header and expected next counter. The sole change is a ciphertext bit, encoded
    // as valid canonical base64url, so rejection must reach authentication rather than a malformed-input branch.
    const authentic = await hostSession.send(new TextEncoder().encode('placeholder next control'));
    const alteredBytes = unbase64url(authentic.box);
    const first = alteredBytes[0];
    if (first === undefined) throw new Error('Expected sealed bytes');
    alteredBytes[0] = first ^ 1;
    const altered = { ...authentic, box: base64url(alteredBytes) };
    expect(altered.counter).toBe('2');
    expect(altered.box).not.toBe(authentic.box);
    expect(unbase64url(altered.box)).toEqual(alteredBytes);
    const alteredAtPhone = await transit(hostWire, phoneWire, altered);
    await expect(phoneSession.open(alteredAtPhone.value)).rejects.toThrow('Relay refused');
    expect(phoneSession.state()).toBe('closed');
    await expect(phoneSession.open(authentic)).rejects.toThrow('Relay refused');

    const closed = once(phoneWire, 'close');
    expect(relay.room.setTickets(hostSocket, [])).toBe(true);
    expect((await closed)[0]).toBe(1008);
    expect(relay.room.snapshot()).toEqual({ host: true, phones: 0, pairing: 0, tickets: 0 });
    expect(await rejected(url, protocols('phone'))).toBe(401);
    hostSession.close();
  });
});
