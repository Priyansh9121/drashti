import { describe, expect, it } from 'vitest';
import type { DeviceKind } from '../../../shared/network';
import { derivePairKey, generateIdentity, randomId } from '../../../shared/relay/crypto';
import type { RelayCryptoKey } from '../../../shared/relay/crypto';
import { base64url, MAX_RELAY_PAYLOAD } from '../../../shared/relay/protocol';
import { RelaySession } from '../../../shared/relay/session';
import { AnnouncementRepo } from '../../db/announcements';
import { openDatabase } from '../../db/database';
import { DeviceRepo } from '../../db/devices';
import { MessageRepo } from '../../db/messages';
import { ShowEngine } from '../../engine/show-engine';
import { makeSource, RecordingTransport } from '../../engine/testing';
import { AnnouncementService } from '../announcement-service';
import { RelayAuthority, RELAY_AUTHORITY_LIMIT } from './authority';
import type {
  ConfirmedRelayCapability,
  RelayAuthorityConnection,
  RelayAuthorityDevice,
  RelayAuthorityOptions,
  RelayAuthorityPeer,
  RelayAuthorityState,
} from './authority';

const DEVICE_ID = '00000000-0000-4000-8000-000000000001';
const PRIVATE_FAILURE = 'Placeholder private registry failure';

const fixture = async (deviceId = DEVICE_ID) => {
  const host = await generateIdentity(); const phone = await generateIdentity(); const secret = randomId(32);
  const publicId = randomId(); const context = { room: randomId(), origin: 'https://publisher-placeholder.example' };
  const binding = { ...context, pairingId: randomId(), hostKey: host.publicKey, phoneKey: phone.publicKey };
  const [hostKey, phoneKey] = await Promise.all([
    derivePairKey(host, phone.publicKey, secret, binding),
    derivePairKey(phone, host.publicKey, secret, binding),
  ]);
  const state: RelayAuthorityState = { enabled: true, networkOn: true, accessAllowed: true, workerEpoch: 1 };
  const peer: RelayAuthorityPeer = { publicId, deviceId, phonePublicKey: phone.publicKey, pairKey: hostKey, keyGeneration: 1 };
  const peers = new Map<string, RelayAuthorityPeer>([[publicId, peer]]);
  const device: RelayAuthorityDevice = { id: deviceId, kind: 'remote', poster: false };
  const devices = new Map<string, RelayAuthorityDevice>([[device.id, device]]);
  const failures = { state: false, peer: false, device: false };
  const options: RelayAuthorityOptions = {
    identity: host, context,
    state: () => { if (failures.state) throw new Error(PRIVATE_FAILURE); return state; },
    peer: (id) => { if (failures.peer) throw new Error(PRIVATE_FAILURE); return peers.get(id) ?? null; },
    device: (id) => { if (failures.device) throw new Error(PRIVATE_FAILURE); return devices.get(id) ?? null; },
  };
  const authority = new RelayAuthority(options);
  const makePhone = (pairKey: RelayCryptoKey = phoneKey) => RelaySession.create({
    role: 'phone', context: { ...context, device: publicId }, pairKey, identity: phone, peerPublicKey: host.publicKey,
  });
  return { authority, options, host, phone, secret, binding, phoneKey, publicId, context, state, peer, peers, device, devices, failures, makePhone };
};

const capabilityOf = (connection: RelayAuthorityConnection): ConfirmedRelayCapability => {
  const capability = connection.capability();
  if (!capability) throw new Error('Confirmed runtime capability missing');
  return capability;
};

const confirmed = async (deviceId = DEVICE_ID) => {
  const data = await fixture(deviceId);
  const connection = await data.authority.begin(data.publicId); const phoneSession = await data.makePhone();
  await phoneSession.complete(connection.hello());
  const hostConfirm = await connection.complete(phoneSession.hello()); const phoneConfirm = await phoneSession.confirm();
  await phoneSession.open(hostConfirm); await connection.receive(phoneConfirm);
  return { ...data, connection, phoneSession, capability: capabilityOf(connection) };
};

const reconnect = async (data: Awaited<ReturnType<typeof confirmed>>) => {
  data.connection.close();
  const connection = await data.authority.begin(data.publicId);
  const phone = await data.makePhone();
  await phone.complete(connection.hello());
  const hostConfirm = await connection.complete(phone.hello());
  const phoneConfirm = await phone.confirm();
  await phone.open(hostConfirm);
  await connection.receive(phoneConfirm);
  const principal = data.authority.principal(capabilityOf(connection));
  if (!principal) throw new Error('Reconnected native authority missing');
  return { connection, phone, principal };
};

describe('runtime-owned confirmed relay authority', () => {
  it('keeps a stable paired-device address while a confirmed reconnect creates a fresh connection identity', async () => {
    const data = await confirmed();
    const first = data.authority.principal(data.capability);
    if (!first) throw new Error('Initial native authority missing');
    const next = await reconnect(data);
    try {
      expect(next.principal.deviceId).toBe(first.deviceId);
      expect(next.principal.connectionId).not.toBe(first.connectionId);
      expect(next.principal.address).toBe(first.address);
      expect(next.principal.address).toBe(`relay:${DEVICE_ID}`);
      expect(data.authority.principal(data.capability)).toBeNull();
    } finally {
      data.authority.invalidate(); next.phone.close(); data.phoneSession.close();
    }
  });

  it('retains the real announcement service three-per-phone and thirty-global limits across native reconnects', async () => {
    const db = openDatabase(':memory:');
    const devices = new DeviceRepo(db);
    const device = devices.add({ name: 'Placeholder paired phone', kind: 'announcements', tokenHash: 'a'.repeat(64) });
    const data = await confirmed(device.id); data.device.kind = 'announcements';
    const first = data.authority.principal(data.capability);
    if (!first) throw new Error('Initial announcements authority missing');
    const repo = new AnnouncementRepo(db); const messages = new MessageRepo(db);
    const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => 1_000_000);
    const service = new AnnouncementService({
      repo,
      engine: {
        state: () => engine.current, dispatch: (command) => engine.dispatch(command),
        showTicker: (item) => engine.showTicker(item), takeDown: (id) => engine.takeDown(id),
      },
      templates: { list: () => messages.list(), create: (template) => messages.create(template), changed: () => undefined },
      now: () => 1_000_000, minuteMs: 60_000, changed: () => undefined, log: () => undefined,
    });
    const input = { text: 'Placeholder announcement', from: 'Placeholder sender', minutes: 10 };
    let next: Awaited<ReturnType<typeof reconnect>> | null = null;
    try {
      for (let index = 0; index < 3; index++) expect(service.submit(device, first.address, input).status).toBe(202);
      expect(repo.waitingCount()).toBe(3);
      next = await reconnect(data);
      expect(next.principal.connectionId).not.toBe(first.connectionId);
      expect(service.submit(device, next.principal.address, input).status).toBe(429);
      expect(repo.waitingCount()).toBe(3);
      // Other paired devices retain their own allowance, while the actual global cap remains thirty.
      for (let index = 0; index < 27; index++) {
        const other = devices.add({ name: 'Placeholder other phone', kind: 'announcements', tokenHash: index.toString(16).padStart(64, '0') });
        expect(service.submit(other, `relay:${other.id}`, input).status).toBe(202);
      }
      expect(repo.waitingCount()).toBe(30);
      const final = devices.add({ name: 'Placeholder final phone', kind: 'announcements', tokenHash: 'b'.repeat(64) });
      expect(service.submit(final, `relay:${final.id}`, input).status).toBe(429);
      expect(repo.waitingCount()).toBe(30);
    } finally {
      data.authority.invalidate(); next?.phone.close(); data.phoneSession.close(); db.close();
    }
  });

  it('establishes real native host/phone crypto and resolves only the current confirmed device', async () => {
    const data = await confirmed(); const principal = data.authority.principal(data.capability);
    expect(principal).toMatchObject({ deviceId: DEVICE_ID, kind: 'remote', provenance: 'relay' });
    if (!principal) throw new Error('No confirmed principal');
    expect(principal.connectionId.length).toBeGreaterThan(0);
    expect(principal.connectionId).not.toBe(data.publicId);
    expect(principal.address).toBe(`relay:${principal.deviceId}`);
    const toPhone = new TextEncoder().encode('Placeholder host data');
    expect(await data.phoneSession.open(await data.connection.send(toPhone))).toEqual({ kind: 'data', payload: toPhone });
    const toHost = new TextEncoder().encode('Placeholder phone data');
    expect(await data.connection.receive(await data.phoneSession.send(toHost))).toEqual({ kind: 'data', payload: toHost });
    expect(data.connection.capability()).toBe(data.capability);
  });

  it('mints no capability before both encrypted confirmations have completed', async () => {
    const data = await fixture(); const connection = await data.authority.begin(data.publicId); const phone = await data.makePhone();
    expect(connection.capability()).toBeNull();
    await phone.complete(connection.hello()); const hostConfirm = await connection.complete(phone.hello());
    expect(connection.capability()).toBeNull();
    expect(data.authority.toJSON()).toEqual({ connections: 1, pending: 1, confirmed: 0 });
    const phoneConfirm = await phone.confirm(); await phone.open(hostConfirm);
    expect(connection.capability()).toBeNull();
    expect(await connection.receive(phoneConfirm)).toEqual({ kind: 'confirm', payload: new Uint8Array() });
    expect(data.authority.principal(capabilityOf(connection))?.deviceId).toBe(DEVICE_ID);
  });

  it('uses frozen empty pointer capabilities, never JSON, fields or another owner’s objects', async () => {
    const data = await confirmed();
    expect(Object.isFrozen(data.capability)).toBe(true);
    expect(Reflect.ownKeys(data.capability)).toEqual([]);
    expect(JSON.stringify(data.capability)).toBe('{}');
    const clone: unknown = JSON.parse(JSON.stringify(data.capability));
    const principal = data.authority.principal(data.capability);
    expect(data.authority.principal(clone)).toBeNull();
    expect(data.authority.principal(principal)).toBeNull();
    expect(data.authority.principal({ deviceId: DEVICE_ID, kind: 'remote', provenance: 'relay', address: '127.0.0.1' })).toBeNull();
    expect(data.authority.principal(null)).toBeNull();
    expect(data.authority.principal(data.publicId)).toBeNull();
    expect(new RelayAuthority(data.options).principal(data.capability)).toBeNull();
  });

  it('refuses a correctly encoded hello proved by the wrong pair authority and closes its reservation', async () => {
    const data = await fixture(); const connection = await data.authority.begin(data.publicId);
    const wrongKey = await derivePairKey(data.phone, data.host.publicKey, randomId(32), data.binding);
    const phone = await data.makePhone(wrongKey);
    await expect(connection.complete(phone.hello())).rejects.toThrow('Relay refused');
    expect(connection.capability()).toBeNull();
    expect(data.authority.toJSON().connections).toBe(0);
    await expect(connection.send(new Uint8Array([1]))).rejects.toThrow('Relay refused');
  });

  it('takes current device kinds from the live trusted registry, not the original handshake or wire data', async () => {
    const data = await confirmed();
    for (const kind of ['stage', 'announcements', 'remote'] as const satisfies readonly DeviceKind[]) {
      data.devices.set(DEVICE_ID, { id: DEVICE_ID, kind, poster: false });
      expect(data.authority.principal(data.capability)?.kind).toBe(kind);
    }
  });

  it.each(['device', 'peer', 'poster'] as const)('permanently invalidates a confirmed capability after %s authority is removed', async (change) => {
    const data = await confirmed();
    if (change === 'device') data.devices.delete(DEVICE_ID);
    else if (change === 'peer') data.peers.delete(data.publicId);
    else data.device.poster = true;
    expect(data.authority.principal(data.capability)).toBeNull();
    data.devices.set(DEVICE_ID, { ...data.device, poster: false }); data.peers.set(data.publicId, data.peer);
    expect(data.authority.principal(data.capability)).toBeNull();
    await expect(data.connection.send(new Uint8Array([1]))).rejects.toThrow('Relay refused');
  });

  it.each(['enabled', 'networkOn', 'accessAllowed'] as const)('invalidates permanently when current %s is false', async (gate) => {
    const data = await confirmed(); data.state[gate] = false;
    expect(data.authority.principal(data.capability)).toBeNull();
    data.state[gate] = true;
    expect(data.authority.principal(data.capability)).toBeNull();
    expect(data.connection.capability()).toBeNull();
  });

  it.each(['workerEpoch', 'keyGeneration', 'phonePublicKey'] as const)('invalidates after a live %s replacement', async (change) => {
    const data = await confirmed();
    if (change === 'workerEpoch') data.state.workerEpoch++;
    else if (change === 'keyGeneration') data.peer.keyGeneration++;
    else data.peer.phonePublicKey = (await generateIdentity()).publicKey;
    expect(data.authority.principal(data.capability)).toBeNull();
    await expect(data.connection.receive(await data.phoneSession.send(new Uint8Array([1])))).rejects.toThrow('Relay refused');
  });

  it.each(['workerEpoch', 'keyGeneration', 'phonePublicKey'] as const)('captures and rechecks %s across pending native key generation', async (change) => {
    const data = await fixture(); const originalKey = data.phone.publicKey;
    const pending = data.authority.begin(data.publicId);
    if (change === 'workerEpoch') data.state.workerEpoch++;
    else if (change === 'keyGeneration') data.peer.keyGeneration++;
    else data.peer.phonePublicKey = data.host.publicKey;
    await expect(pending).rejects.toThrow('Relay refused');
    expect(data.authority.toJSON().connections).toBe(0);
    data.peer.phonePublicKey = originalKey;
  });

  it('reserves one peer synchronously before awaiting native key generation', async () => {
    const data = await fixture(); const pending = data.authority.begin(data.publicId);
    const results = await Promise.allSettled([pending, data.authority.begin(data.publicId)]);
    expect(results[0]?.status).toBe('fulfilled');
    expect(results[1]?.status).toBe('rejected');
    expect(data.authority.toJSON()).toEqual({ connections: 1, pending: 1, confirmed: 0 });
    data.authority.invalidate();
  });

  it('bounds all confirmed and pending reservations together before any async work', async () => {
    const data = await fixture(); data.peers.clear(); data.devices.clear();
    const ids = Array.from({ length: RELAY_AUTHORITY_LIMIT + 1 }, (_, index) => base64url(new Uint8Array(16).fill(index + 1)));
    for (const [index, id] of ids.entries()) {
      const deviceId = `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
      data.peers.set(id, { ...data.peer, publicId: id, deviceId }); data.devices.set(deviceId, { id: deviceId, kind: 'remote' });
    }
    const first = ids.slice(0, RELAY_AUTHORITY_LIMIT).map((id) => data.authority.begin(id));
    const settled = Promise.allSettled(first); const extra = ids[RELAY_AUTHORITY_LIMIT]; if (!extra) throw new Error('Missing capacity fixture');
    await expect(data.authority.begin(extra)).rejects.toThrow('Relay refused');
    const results = await settled;
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(RELAY_AUTHORITY_LIMIT);
    expect(data.authority.toJSON().connections).toBe(RELAY_AUTHORITY_LIMIT);
    data.authority.invalidate(); expect(data.authority.toJSON().connections).toBe(0);
  });

  it('cancels pending begin without allowing its completion to remove a replacement reservation', async () => {
    const data = await fixture(); const old = data.authority.begin(data.publicId); data.authority.invalidate();
    const results = await Promise.allSettled([old, data.authority.begin(data.publicId)]);
    expect(results[0]?.status).toBe('rejected'); expect(results[1]?.status).toBe('fulfilled');
    expect(data.authority.toJSON()).toEqual({ connections: 1, pending: 1, confirmed: 0 });
    data.authority.invalidate();
  });

  it('does not finish a handshake or mint authority after invalidation during native proof verification', async () => {
    const data = await fixture(); const connection = await data.authority.begin(data.publicId); const phone = await data.makePhone();
    const pending = connection.complete(phone.hello()); data.authority.invalidate();
    await expect(pending).rejects.toThrow('Relay refused');
    expect(connection.capability()).toBeNull(); expect(data.authority.toJSON().connections).toBe(0);
  });

  it('rechecks owner authority after pending native decryption and releases no plaintext after stop', async () => {
    const data = await confirmed(); const frame = await data.phoneSession.send(new Uint8Array([7]));
    const pending = data.connection.receive(frame); await Promise.resolve(); data.authority.invalidate();
    await expect(pending).rejects.toThrow('Relay refused');
    expect(data.authority.principal(data.capability)).toBeNull();
  });

  it('rechecks after pending native sealing and returns no frame after peer revocation', async () => {
    const data = await confirmed(); const pending = data.connection.send(new Uint8Array([9]));
    await Promise.resolve(); data.authority.revoke(data.publicId);
    await expect(pending).rejects.toThrow('Relay refused');
    expect(data.authority.principal(data.capability)).toBeNull(); expect(data.authority.toJSON().connections).toBe(0);
  });

  it('closes ownership on replay or sealing refusal rather than continuing a broken counter stream', async () => {
    const data = await confirmed(); const frame = await data.phoneSession.send(new Uint8Array([1]));
    await data.connection.receive(frame); await expect(data.connection.receive(frame)).rejects.toThrow('Relay refused');
    expect(data.authority.principal(data.capability)).toBeNull();
    const sending = await confirmed();
    await expect(sending.connection.send(new Uint8Array(MAX_RELAY_PAYLOAD + 1))).rejects.toThrow('Relay refused');
    expect(sending.authority.principal(sending.capability)).toBeNull();
    await expect(sending.connection.send(new Uint8Array([1]))).rejects.toThrow('Relay refused');
  });

  it('closes idempotently and never revives capabilities after close/revoke/invalidate', async () => {
    const data = await confirmed(); data.connection.close(); data.connection.close();
    data.authority.revoke(data.publicId); data.authority.revoke(data.publicId); data.authority.invalidate(); data.authority.invalidate();
    expect(data.connection.capability()).toBeNull(); expect(data.authority.principal(data.capability)).toBeNull();
    expect(data.authority.toJSON()).toEqual({ connections: 0, pending: 0, confirmed: 0 });
    await expect(data.connection.receive(await data.phoneSession.send(new Uint8Array([1])))).rejects.toThrow('Relay refused');
  });

  it.each(['enabled', 'networkOn', 'accessAllowed'] as const)('does not start when %s is already false', async (gate) => {
    const data = await fixture(); data.state[gate] = false;
    await expect(data.authority.begin(data.publicId)).rejects.toThrow('Relay refused');
    expect(data.authority.toJSON().connections).toBe(0);
  });

  it('refuses unknown peers, noncurrent devices and posters before granting a connection', async () => {
    const data = await fixture(); await expect(data.authority.begin(randomId())).rejects.toThrow('Relay refused');
    data.devices.delete(DEVICE_ID); await expect(data.authority.begin(data.publicId)).rejects.toThrow('Relay refused');
    data.devices.set(DEVICE_ID, { ...data.device, poster: true }); await expect(data.authority.begin(data.publicId)).rejects.toThrow('Relay refused');
  });

  it('fails closed with generic errors if a live registry provider throws private details', async () => {
    const data = await fixture(); data.failures.state = true;
    await expect(data.authority.begin(data.publicId)).rejects.toThrow('Relay refused');
    const active = await confirmed(); active.failures.peer = true;
    expect(active.authority.principal(active.capability)).toBeNull();
    active.failures.peer = false; expect(active.authority.principal(active.capability)).toBeNull();
  });

  it('keeps identity/context snapshots owned and exposes only frozen numeric introspection', async () => {
    const data = await fixture(); const expected = { ...data.context }; const hostKey = data.host.publicKey;
    data.options.context.origin = 'https://changed-placeholder.example'; data.options.context.room = randomId(); data.options.identity.publicKey = (await generateIdentity()).publicKey;
    const connection = await data.authority.begin(data.publicId);
    expect(connection.hello()).toMatchObject(expected);
    expect(connection.hello().staticKey).toBe(hostKey);
    const snapshot = data.authority.toJSON(); expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.values(snapshot).every((value) => typeof value === 'number')).toBe(true);
    const json = JSON.stringify(data.authority);
    for (const privateValue of [data.publicId, DEVICE_ID, data.secret, data.peer.phonePublicKey, PRIVATE_FAILURE, expected.origin]) expect(json).not.toContain(privateValue);
    data.authority.invalidate();
  });
});
