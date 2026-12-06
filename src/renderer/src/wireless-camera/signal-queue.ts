import {
  CAMERA_ICE_MAX,
  CAMERA_RECEIVERS_MAX,
  readCameraPhoneMessage,
  type CameraPhoneMessage,
} from '../../../shared/wireless-camera';

type Message = Exclude<CameraPhoneMessage, { type: 'join' | 'resume' }>;
interface Item {
  message: Message;
  bytes: number;
}
export interface CameraQueueClock {
  now(): number;
  schedule(ms: number, run: () => void): () => void;
}
const browser: CameraQueueClock = {
  now: () => performance.now(),
  schedule: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};
const RATE = 32;
const BURST = 48;
const MAX_ITEMS = CAMERA_RECEIVERS_MAX * (CAMERA_ICE_MAX + 2) + 8;
const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Control signaling only, below the server's phone-wide64/s/burst128 limit even with simultaneous receivers.
 * A complete bounded set of descriptions/candidates fits; Stop discards obsolete queued work immediately.
 * This queue never contains camera frames, admission credentials or reconnect credentials.
 */
export class CameraSignalQueue {
  private readonly items: Item[] = [];
  private bytes = 0;
  private tokens = BURST;
  private at: number;
  private cancel: (() => void) | null = null;
  private closed = false;

  constructor(
    private readonly send: (message: Message) => boolean,
    private readonly failed: () => void,
    private readonly clock: CameraQueueClock = browser,
  ) {
    this.at = clock.now();
  }

  enqueue(raw: CameraPhoneMessage): boolean {
    if (this.closed) return false;
    const parsed = readCameraPhoneMessage(JSON.stringify(raw));
    if (!parsed || parsed.type === 'join' || parsed.type === 'resume') return false;
    if (parsed.type === 'ready' && !parsed.ready) {
      this.clear();
      return this.sendNow(parsed);
    }
    if (parsed.type === 'stop') {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const item = this.items[i];
        if (item && item.message.type !== 'ready' && item.message.sessionId === parsed.sessionId) {
          this.bytes -= item.bytes;
          this.items.splice(i, 1);
        }
      }
      return this.sendNow(parsed);
    }
    const bytes = new TextEncoder().encode(JSON.stringify(parsed)).byteLength;
    if (this.items.length >= MAX_ITEMS || this.bytes + bytes > MAX_BYTES) {
      this.fail();
      return false;
    }
    this.items.push({ message: parsed, bytes });
    this.bytes += bytes;
    this.drain();
    return !this.closed;
  }

  close(): void {
    this.closed = true;
    this.clear();
  }

  private clear(): void {
    this.cancel?.();
    this.cancel = null;
    this.items.length = 0;
    this.bytes = 0;
  }

  private drain(): void {
    if (this.closed) return;
    const now = this.clock.now();
    this.tokens = Math.min(BURST, this.tokens + (Math.max(0, now - this.at) * RATE) / 1000);
    this.at = now;
    while (this.tokens >= 1 && this.items.length > 0) {
      const item = this.items.shift();
      if (!item) break;
      this.bytes -= item.bytes;
      this.tokens--;
      if (!this.sendNow(item.message)) return;
    }
    if (this.items.length > 0 && !this.cancel)
      this.cancel = this.clock.schedule(Math.max(1, Math.ceil(((1 - this.tokens) * 1000) / RATE)), () => {
        this.cancel = null;
        this.drain();
      });
  }

  private sendNow(message: Message): boolean {
    try {
      if (this.send(message)) return true;
    } catch {
      /* A gone transport owns no queued work. */
    }
    this.fail();
    return false;
  }

  private fail(): void {
    if (this.closed) return;
    this.close();
    this.failed();
  }
}
