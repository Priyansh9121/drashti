import { describe, expect, it } from 'vitest';
import { derivePairKey, generateIdentity, randomId } from './crypto';
import { base64url, MAX_RELAY_PAYLOAD } from './protocol';
import { RelaySession } from './session';

const setup = async () => {
  const host = await generateIdentity();
  const phone = await generateIdentity();
  const secret = randomId(32);
  const context = { room: randomId(), device: randomId(), origin: 'https://relay.example' };
  const binding = { ...context, pairingId: randomId(), hostKey: host.publicKey, phoneKey: phone.publicKey };
  const hostKey = await derivePairKey(host, phone.publicKey, secret, binding);
  const phoneKey = await derivePairKey(phone, host.publicKey, secret, binding);
  const fresh = async () => {
    const a = await RelaySession.create({
      role: 'host',
      context,
      pairKey: hostKey,
      identity: host,
      peerPublicKey: phone.publicKey,
    });
    const b = await RelaySession.create({
      role: 'phone',
      context,
      pairKey: phoneKey,
      identity: phone,
      peerPublicKey: host.publicKey,
    });
    return { a, b };
  };
  const make = async () => {
    const pair = await fresh();
    await Promise.all([pair.a.complete(pair.b.hello()), pair.b.complete(pair.a.hello())]);
    return pair;
  };
  return { make, fresh };
};
const confirmed = async () => {
  const { make } = await setup();
  const pair = await make();
  const [a, b] = await Promise.all([pair.a.confirm(), pair.b.confirm()]);
  await Promise.all([pair.a.open(b), pair.b.open(a)]);
  return { ...pair, make };
};

describe('authenticated directional relay sessions', () => {
  it('rejects altered proofs and reflected roles before establishing any session', async () => {
    const { fresh } = await setup();
    const other = await generateIdentity();
    const changes = {
      proof: randomId(32),
      staticKey: other.publicKey,
      ephemeralKey: other.publicKey,
      nonce: randomId(),
      room: randomId(),
      device: randomId(),
      origin: 'https://other.example',
      role: 'host',
      version: 2,
    };
    for (const [field, value] of Object.entries(changes)) {
      const { a, b } = await fresh();
      const hello = b.hello();
      await expect(a.complete({ ...hello, [field]: value })).rejects.toThrow('Relay refused');
      expect(a.state()).toBe('closed');
    }
  });
  it('captures peer hello and frame values before any asynchronous work', async () => {
    const { fresh } = await setup();
    const { a, b } = await fresh();
    const hostHello = a.hello();
    const phoneHello = b.hello();
    const ready = Promise.all([a.complete(phoneHello), b.complete(hostHello)]);
    phoneHello.proof = randomId(32);
    phoneHello.origin = 'https://changed.example';
    hostHello.ephemeralKey = (await generateIdentity()).publicKey;
    await ready;
    const [ca, cb] = await Promise.all([a.confirm(), b.confirm()]);
    await Promise.all([a.open(cb), b.open(ca)]);
    const frame = await a.send(new Uint8Array([7]));
    const opened = b.open(frame);
    frame.counter = '999';
    frame.box = randomId(32);
    expect((await opened).payload).toEqual(new Uint8Array([7]));
  });
  it('cannot resurrect or return data when stopped during complete, send or open', async () => {
    const { fresh } = await setup();
    const pair = await fresh();
    const completing = pair.a.complete(pair.b.hello());
    pair.a.close();
    await expect(completing).rejects.toThrow('Relay refused');
    expect(pair.a.state()).toBe('closed');
    const sending = await confirmed();
    const pendingSend = sending.a.send(new Uint8Array([1]));
    await Promise.resolve();
    sending.a.close();
    await expect(pendingSend).rejects.toThrow('Relay refused');
    expect(sending.a.state()).toBe('closed');
    const receiving = await confirmed();
    const frame = await receiving.a.send(new Uint8Array([1]));
    const pendingOpen = receiving.b.open(frame);
    await Promise.resolve();
    receiving.b.close();
    await expect(pendingOpen).rejects.toThrow('Relay refused');
    expect(receiving.b.state()).toBe('closed');
  });
  it('confirms both directions before delivering application data', async () => {
    const { a, b } = await confirmed();
    const payload = new TextEncoder().encode('placeholder control');
    const sealed = await a.send(payload);
    expect(Object.keys(sealed).sort()).toEqual([
      'box',
      'counter',
      'device',
      'direction',
      'room',
      'session',
      'version',
    ]);
    expect(JSON.stringify(sealed)).not.toContain('placeholder');
    expect(await b.open(sealed)).toEqual({ kind: 'data', payload });
    expect(a.state()).toBe('confirmed');
    expect(b.state()).toBe('confirmed');
  });
  it('serializes concurrent seal/open calls with unique strict counters', async () => {
    const { a, b } = await confirmed();
    const frames = await Promise.all(Array.from({ length: 8 }, (_, i) => a.send(new Uint8Array([i]))));
    expect(frames.map((f) => f.counter)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    const opened = await Promise.all(frames.map((f) => b.open(f)));
    expect(opened.map((f) => f.payload[0])).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });
  it.each(['room', 'device', 'direction', 'counter', 'box', 'version', 'session'])(
    'permanently closes on altered %s',
    async (field) => {
      const { a, b } = await confirmed();
      const frame = await a.send(new Uint8Array([1]));
      const changed = {
        ...frame,
        [field]: field === 'version' ? 2 : field === 'box' ? base64url(new Uint8Array(528)) : 'altered',
      };
      await expect(b.open(changed)).rejects.toThrow('Relay refused');
      expect(b.state()).toBe('closed');
      await expect(b.open(frame)).rejects.toThrow('Relay refused');
    },
  );
  it('closes on replay, a dropped/reordered frame and reflection', async () => {
    const { a, b } = await confirmed();
    const first = await a.send(new Uint8Array([1]));
    await b.open(first);
    await expect(b.open(first)).rejects.toThrow('Relay refused');
    const pair = await confirmed();
    await pair.a.send(new Uint8Array([1]));
    const second = await pair.a.send(new Uint8Array([2]));
    await expect(pair.b.open(second)).rejects.toThrow('Relay refused');
    const reflected = await confirmed();
    await expect(reflected.a.open(await reflected.a.send(new Uint8Array([1])))).rejects.toThrow(
      'Relay refused',
    );
  });
  it('rejects replay across fresh connections with the same pair authority', async () => {
    const { a, make } = await confirmed();
    const old = await a.send(new Uint8Array([1]));
    const next = await make();
    expect(next.a.hello().ephemeralKey).not.toBe(a.hello().ephemeralKey);
    const [ca, cb] = await Promise.all([next.a.confirm(), next.b.confirm()]);
    await Promise.all([next.a.open(cb), next.b.open(ca)]);
    await expect(next.b.open(old)).rejects.toThrow('Relay refused');
  });
  it('rejects application sends before confirmation and bounds pending crypto', async () => {
    const { make } = await setup();
    const pair = await make();
    await expect(pair.a.send(new Uint8Array([1]))).rejects.toThrow('Relay refused');
    const { a } = await confirmed();
    await expect(a.send(new Uint8Array(MAX_RELAY_PAYLOAD + 1))).rejects.toThrow('Relay refused');
    const concurrent = await confirmed();
    const results = await Promise.allSettled(
      Array.from({ length: 17 }, () => concurrent.a.send(new Uint8Array(MAX_RELAY_PAYLOAD))),
    );
    expect(results.some((r) => r.status === 'rejected')).toBe(true);
    expect(concurrent.a.state()).toBe('closed');
  });
  it('rejects repeated completed handshakes and closes on explicit stop', async () => {
    const { make } = await setup();
    const { a, b } = await make();
    await expect(a.complete(a.hello())).rejects.toThrow('Relay refused');
    b.close();
    expect(b.state()).toBe('closed');
    await expect(b.confirm()).rejects.toThrow('Relay refused');
  });
});
