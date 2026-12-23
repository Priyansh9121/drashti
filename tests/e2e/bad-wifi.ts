import { connect, createServer, type Server, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';

/*
 * A bad Wi-Fi between Drashti and a phone or a second computer, on this computer's loopback only (alpha.31's hard
 * tests). It carries TCP as a real one does over a radio that loses packets: a lost packet is sent again after 0.2 s,
 * then 0.4, 0.8 and so on (64 s at most), what comes after it waits behind it, and neither side is told anything. So a
 * break shows as silence, never as a closed connection: a side that closed meanwhile is only found out when the other's
 * packet next gets through (it is answered with a reset). Chance is seeded, so every run can be repeated.
 */

/** Seeded chance (mulberry32). */
export function chance(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Faults {
  /** Of a hundred packets, how many are lost. */
  lossPct?: number;
  /** Each way. */
  delayMs?: number;
  /** More delay for some packets, up to this (they still arrive in order, as TCP hands them on). */
  jitterMs?: number;
  /** Bytes a second, each way and connection. */
  bytesPerSecond?: number;
}

const FIRST_RESEND_MS = 200;
const LONGEST_RESEND_MS = 64_000;
/** A computer gives up a connection whose packets are never answered after about nine minutes (macOS). */
const GIVES_UP_AFTER_MS = 9 * 60_000;
/** The last words of a program that has closed its end are sent again only for so long. */
const LAST_WORDS_FOR_MS = 60_000;

type Packet = { bytes: Buffer } | 'end';

/** One way of one connection. */
class Lane {
  private readonly queue: Packet[] = [];
  private tries = 0;
  private firstLostAt = 0;
  private timer: NodeJS.Timeout | null = null;
  /** When the last packet handed on lands: the next never lands before it. */
  private landsAt = 0;
  /** On their way, in order: two timers due in the same millisecond may ring in either order, TCP's bytes never do. */
  private readonly flying: (() => void)[] = [];
  private free = 0;
  dead = false;

  constructor(
    private readonly wifi: BadWifi,
    private readonly from: Socket,
    private readonly to: Socket,
    /** The connection is reset for the side this lane sends from. */
    private readonly reset: () => void,
  ) {}

  put(packet: Packet): void {
    if (this.dead) return;
    this.queue.push(packet);
    if (this.queue.length > 64) this.from.pause();
    if (!this.timer) this.send();
  }

  private later(ms: number): void {
    this.timer = setTimeout(() => {
      this.timer = null;
      this.send();
    }, ms);
  }

  private send(): void {
    while (!this.dead) {
      const packet = this.queue[0];
      if (packet === undefined) {
        if (this.from.isPaused()) this.from.resume();
        return;
      }
      const now = Date.now();
      if (this.free > now) {
        this.later(this.free - now);
        return;
      }
      if (this.wifi.loses()) {
        if (this.tries === 0) this.firstLostAt = now;
        const gone = now - this.firstLostAt;
        if (gone > (this.from.destroyed ? LAST_WORDS_FOR_MS : GIVES_UP_AFTER_MS)) {
          this.stop();
          this.reset();
          return;
        }
        const wait = Math.min(LONGEST_RESEND_MS, FIRST_RESEND_MS * 2 ** this.tries);
        this.tries += 1;
        this.later(wait);
        return;
      }
      this.tries = 0;
      this.queue.shift();
      const { bytesPerSecond } = this.wifi.faults;
      if (bytesPerSecond && packet !== 'end') this.free = now + (packet.bytes.length / bytesPerSecond) * 1000;
      this.landsAt = Math.max(this.landsAt, now + this.wifi.delay(), this.free);
      const land = () => {
        if (this.dead) return;
        if (packet === 'end') {
          this.to.destroy();
          return;
        }
        // The other side closed long ago: its computer answers with a reset, and only now is this side told.
        if (this.to.destroyed || !this.to.writable) {
          this.stop();
          this.reset();
          return;
        }
        this.to.write(packet.bytes);
      };
      this.flying.push(land);
      const next = () => this.flying.shift()?.();
      const wait = this.landsAt - now;
      if (wait <= 0 && this.flying.length === 1) next();
      else setTimeout(next, Math.max(0, wait));
    }
  }

  stop(): void {
    this.dead = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.queue.length = 0;
  }
}

export class BadWifi {
  faults: Faults = {};
  private away = false;
  private port = 0;
  private server: Server | null = null;
  private readonly pairs = new Set<{ near: Socket; far: Socket; up: Lane; down: Lane }>();
  private readonly roll: () => number;
  /** Connections made through it so far. */
  made = 0;
  /** The port the next connection to Drashti comes from (so that a test can stand in for 40 phones' own addresses). */
  nextPort: (() => number) | null = null;

  constructor(
    private readonly target: number,
    seed = 1,
  ) {
    this.roll = chance(seed);
  }

  /** The port phones (or a node) reach Drashti at through this Wi-Fi. */
  async listen(port = 0): Promise<number> {
    const server = createServer({ noDelay: true }, (near) => {
      this.made += 1;
      const far = connect({
        port: this.target,
        host: '127.0.0.1',
        noDelay: true,
        ...(this.nextPort ? { localPort: this.nextPort() } : {}),
      });
      const up = new Lane(this, near, far, () => near.resetAndDestroy());
      const down = new Lane(this, far, near, () => far.resetAndDestroy());
      const pair = { near, far, up, down };
      this.pairs.add(pair);
      near.on('data', (bytes: Buffer) => up.put({ bytes: this.addressed(bytes) }));
      far.on('data', (bytes: Buffer) => down.put({ bytes }));
      const gone = () => {
        if (near.destroyed && far.destroyed) {
          up.stop();
          down.stop();
          this.pairs.delete(pair);
        }
      };
      near.on('close', () => {
        up.put('end');
        gone();
      });
      far.on('close', () => {
        down.put('end');
        gone();
      });
      near.on('error', () => undefined);
      far.on('error', () => undefined);
    });
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    this.port = (server.address() as AddressInfo).port;
    return this.port;
  }

  /** Drashti answers only its own address and port (the Host and Origin a browser sends): the proxy's is made that. */
  private addressed(bytes: Buffer): Buffer {
    const at = (port: number) => `127.0.0.1:${port}`;
    if (!bytes.includes(at(this.port)) || at(this.port).length !== at(this.target).length) return bytes;
    return Buffer.from(bytes.toString('latin1').replaceAll(at(this.port), at(this.target)), 'latin1');
  }

  /** The Wi-Fi is gone: nothing passes, and neither side is told. */
  goAway(): void {
    this.away = true;
  }

  comeBack(): void {
    this.away = false;
  }

  loses(): boolean {
    return this.away || (this.faults.lossPct !== undefined && this.roll() * 100 < this.faults.lossPct);
  }

  delay(): number {
    return (this.faults.delayMs ?? 0) + (this.faults.jitterMs ? this.roll() * this.faults.jitterMs : 0);
  }

  /** Every connection reset at once, both sides told (a router started again). */
  cut(): void {
    for (const { near, far } of this.pairs) {
      near.resetAndDestroy();
      far.resetAndDestroy();
    }
  }

  get open(): number {
    return this.pairs.size;
  }

  async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    for (const { near, far, up, down } of this.pairs) {
      up.stop();
      down.stop();
      near.destroy();
      far.destroy();
    }
    this.pairs.clear();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
