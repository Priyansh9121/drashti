import {
  aesKey,
  authenticate,
  digest,
  generateIdentity,
  randomId,
  sharedSecret,
  verifyAuthentication,
} from './crypto';
import type { RelayCryptoKey, RelayIdentity } from './crypto';
import type { RelayContext, RelayFrame, RelayRole } from './protocol';
import {
  base64url,
  encodeParts,
  frameHeader,
  isRelayRole,
  MAX_COUNTER,
  MAX_RELAY_PAYLOAD,
  nonceFor,
  packPayload,
  relayError,
  unbase64url,
  unpackPayload,
  validateContext,
} from './protocol';

export interface RelayHello {
  version: 1;
  role: RelayRole;
  room: string;
  device: string;
  origin: string;
  staticKey: string;
  ephemeralKey: string;
  nonce: string;
  proof: string;
}
export interface SessionOptions {
  role: RelayRole;
  context: RelayContext;
  pairKey: RelayCryptoKey;
  identity: RelayIdentity;
  peerPublicKey: string;
}
const opposite = (role: RelayRole): RelayRole => (role === 'host' ? 'phone' : 'host');
const helloBytes = (hello: RelayHello, peerKey: string): Uint8Array<ArrayBuffer> =>
  encodeParts(
    'hello',
    '1',
    hello.origin,
    hello.room,
    hello.device,
    hello.role,
    hello.staticKey,
    peerKey,
    hello.ephemeralKey,
    hello.nonce,
  );
const HELLO_FIELDS = [
  'version',
  'role',
  'room',
  'device',
  'origin',
  'staticKey',
  'ephemeralKey',
  'nonce',
  'proof',
];
const FRAME_FIELDS = ['version', 'room', 'device', 'session', 'direction', 'counter', 'box'];
const objectWith = (value: unknown, fields: readonly string[]): Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw relayError();
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== fields.length || !fields.every((field) => Object.hasOwn(record, field)))
    throw relayError();
  return record;
};

/** Memory-only, bounded per-device session. It never dispatches or retries an application request. */
export class RelaySession {
  private phase: 'new' | 'completing' | 'ready' | 'closed' = 'new';
  private generation = 0;
  private sentConfirm = false;
  private queuedConfirm = false;
  private receivedConfirm = false;
  private sendCounter = 0n;
  private receiveCounter = 0n;
  private sendTail: Promise<unknown> = Promise.resolve();
  private receiveTail: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private pendingBytes = 0;
  private outgoing: RelayCryptoKey | undefined;
  private incoming: RelayCryptoKey | undefined;
  private sessionId = '';
  private ephemeral: RelayIdentity | undefined;
  private pairKey: RelayCryptoKey | undefined;
  private readonly context: RelayContext;
  private readonly role: RelayRole;
  private readonly peerPublicKey: string;
  private readonly localHello: RelayHello;

  private constructor(options: SessionOptions, ephemeral: RelayIdentity, hello: RelayHello) {
    this.context = { ...options.context };
    this.role = options.role;
    this.peerPublicKey = options.peerPublicKey;
    this.pairKey = options.pairKey;
    this.ephemeral = ephemeral;
    this.localHello = { ...hello };
  }
  static async create(options: SessionOptions): Promise<RelaySession> {
    try {
      const captured: SessionOptions = {
        ...options,
        context: { ...options.context },
        identity: { ...options.identity },
      };
      validateContext(captured.context);
      if (
        !isRelayRole(captured.role) ||
        captured.pairKey.type !== 'secret' ||
        captured.pairKey.extractable ||
        captured.pairKey.algorithm.name !== 'HMAC'
      )
        throw relayError();
      if (
        unbase64url(captured.identity.publicKey, 65)[0] !== 4 ||
        unbase64url(captured.peerPublicKey, 65)[0] !== 4 ||
        captured.peerPublicKey === captured.identity.publicKey
      )
        throw relayError();
      const ephemeral = await generateIdentity();
      const hello: RelayHello = {
        version: 1,
        role: captured.role,
        ...captured.context,
        staticKey: captured.identity.publicKey,
        ephemeralKey: ephemeral.publicKey,
        nonce: randomId(),
        proof: '',
      };
      hello.proof = base64url(
        await authenticate(captured.pairKey, helloBytes(hello, captured.peerPublicKey)),
      );
      return new RelaySession(captured, ephemeral, hello);
    } catch {
      throw relayError();
    }
  }
  hello(): RelayHello {
    return { ...this.localHello };
  }
  complete(peer: unknown): Promise<void> {
    if (this.phase !== 'new') {
      this.close();
      return Promise.reject(relayError());
    }
    this.phase = 'completing';
    const generation = this.generation;
    return this.finish(peer, generation).catch(() => {
      this.close();
      throw relayError();
    });
  }
  private async finish(raw: unknown, generation: number): Promise<void> {
    const record = objectWith(raw, HELLO_FIELDS);
    if (
      record['version'] !== 1 ||
      record['role'] !== opposite(this.role) ||
      record['room'] !== this.context.room ||
      record['device'] !== this.context.device ||
      record['origin'] !== this.context.origin ||
      record['staticKey'] !== this.peerPublicKey ||
      typeof record['ephemeralKey'] !== 'string' ||
      typeof record['nonce'] !== 'string' ||
      typeof record['proof'] !== 'string'
    )
      throw relayError();
    const peer: RelayHello = {
      version: 1,
      role: opposite(this.role),
      ...this.context,
      staticKey: this.peerPublicKey,
      ephemeralKey: record['ephemeralKey'],
      nonce: record['nonce'],
      proof: record['proof'],
    };
    unbase64url(peer.nonce, 16);
    unbase64url(peer.ephemeralKey, 65);
    const key = this.pairKey;
    const ephemeral = this.ephemeral;
    if (
      !key ||
      !ephemeral ||
      !(await verifyAuthentication(
        key,
        helloBytes(peer, this.localHello.staticKey),
        unbase64url(peer.proof, 32),
      ))
    )
      throw relayError();
    this.check(generation);
    const host = this.role === 'host' ? this.localHello : peer;
    const phone = this.role === 'phone' ? this.localHello : peer;
    const transcript = encodeParts(
      'session',
      '1',
      this.context.origin,
      this.context.room,
      this.context.device,
      host.staticKey,
      phone.staticKey,
      host.ephemeralKey,
      phone.ephemeralKey,
      host.nonce,
      phone.nonce,
    );
    const rawSecret = await sharedSecret(ephemeral, peer.ephemeralKey);
    let salt: Uint8Array | undefined;
    try {
      salt = await authenticate(key, transcript);
      const [outgoing, incoming, sessionId] = await Promise.all([
        aesKey(rawSecret, salt, encodeParts(base64url(transcript), this.role)),
        aesKey(rawSecret, salt, encodeParts(base64url(transcript), opposite(this.role))),
        digest(transcript),
      ]);
      this.check(generation);
      this.outgoing = outgoing;
      this.incoming = incoming;
      this.sessionId = sessionId;
      this.phase = 'ready';
      this.ephemeral = undefined;
      this.pairKey = undefined;
    } finally {
      rawSecret.fill(0);
      salt?.fill(0);
    }
  }
  confirm(): Promise<RelayFrame> {
    if (this.phase !== 'ready' || this.queuedConfirm || this.sentConfirm) {
      this.close();
      return Promise.reject(relayError());
    }
    this.queuedConfirm = true;
    return this.enqueue('send', 512, async () => {
      const frame = await this.seal('confirm', new Uint8Array());
      this.sentConfirm = true;
      return frame;
    });
  }
  send(payload: Uint8Array): Promise<RelayFrame> {
    if (this.state() !== 'confirmed' || payload.length > MAX_RELAY_PAYLOAD) {
      this.close();
      return Promise.reject(relayError());
    }
    const captured = new Uint8Array(payload);
    return this.enqueue('send', captured.length + 512, () => this.seal('data', captured));
  }
  private async seal(kind: 'confirm' | 'data', payload: Uint8Array): Promise<RelayFrame> {
    if (!this.outgoing || this.sendCounter > MAX_COUNTER) throw relayError();
    // Reserve before awaiting; encryption failure ends the session, never reuses an IV.
    const counter = this.sendCounter++;
    const frame: RelayFrame = {
      version: 1,
      room: this.context.room,
      device: this.context.device,
      session: this.sessionId,
      direction: this.role,
      counter: counter.toString(),
      box: '',
    };
    const cipher = await globalThis.crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: nonceFor(this.role, counter),
        additionalData: frameHeader(frame),
        tagLength: 128,
      },
      this.outgoing,
      packPayload(kind, payload),
    );
    return { ...frame, box: base64url(new Uint8Array(cipher)) };
  }
  open(raw: unknown): Promise<{ kind: 'confirm' | 'data'; payload: Uint8Array<ArrayBuffer> }> {
    try {
      const record = objectWith(raw, FRAME_FIELDS);
      if (
        record['version'] !== 1 ||
        record['room'] !== this.context.room ||
        record['device'] !== this.context.device ||
        record['session'] !== this.sessionId ||
        record['direction'] !== opposite(this.role) ||
        typeof record['counter'] !== 'string' ||
        typeof record['box'] !== 'string'
      )
        throw relayError();
      const frame: RelayFrame = {
        version: 1,
        room: this.context.room,
        device: this.context.device,
        session: this.sessionId,
        direction: opposite(this.role),
        counter: record['counter'],
        box: record['box'],
      };
      const header = frameHeader(frame);
      const box = unbase64url(frame.box);
      if (box.length < 528 || box.length > Math.ceil((MAX_RELAY_PAYLOAD + 5) / 512) * 512 + 16)
        throw relayError();
      return this.enqueue('receive', box.length, async () => {
        if (
          !this.incoming ||
          frame.counter !== this.receiveCounter.toString() ||
          this.receiveCounter > MAX_COUNTER
        )
          throw relayError();
        const opened = new Uint8Array(
          await globalThis.crypto.subtle.decrypt(
            {
              name: 'AES-GCM',
              iv: nonceFor(frame.direction, this.receiveCounter),
              additionalData: header,
              tagLength: 128,
            },
            this.incoming,
            box,
          ),
        );
        const message = unpackPayload(opened);
        if (message.kind === 'confirm') {
          if (this.receivedConfirm || this.receiveCounter !== 0n) throw relayError();
          this.receivedConfirm = true;
        } else if (!this.sentConfirm || !this.receivedConfirm) throw relayError();
        this.receiveCounter++;
        return message;
      });
    } catch {
      this.close();
      return Promise.reject(relayError());
    }
  }
  private enqueue<T>(direction: 'send' | 'receive', bytes: number, action: () => Promise<T>): Promise<T> {
    if (this.phase !== 'ready' || this.pending >= 16 || this.pendingBytes + bytes > 256 * 1024) {
      this.close();
      return Promise.reject(relayError());
    }
    this.pending++;
    this.pendingBytes += bytes;
    const generation = this.generation;
    const previous = direction === 'send' ? this.sendTail : this.receiveTail;
    const result = previous.then(async () => {
      try {
        this.check(generation);
        const value = await action();
        this.check(generation);
        return value;
      } catch {
        this.close();
        throw relayError();
      }
    });
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    if (direction === 'send') this.sendTail = settled;
    else this.receiveTail = settled;
    return result.finally(() => {
      this.pending--;
      this.pendingBytes -= bytes;
    });
  }
  private check(generation: number): void {
    if (this.phase === 'closed' || this.generation !== generation) throw relayError();
  }
  state(): 'new' | 'ready' | 'confirmed' | 'closed' {
    if (this.phase === 'closed') return 'closed';
    if (this.phase !== 'ready') return 'new';
    return this.sentConfirm && this.receivedConfirm ? 'confirmed' : 'ready';
  }
  close(): void {
    this.phase = 'closed';
    this.generation++;
    this.outgoing = undefined;
    this.incoming = undefined;
    this.ephemeral = undefined;
    this.pairKey = undefined;
  }
}
