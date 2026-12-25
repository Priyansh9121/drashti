import { basename, dirname } from 'node:path';
import type { StreamCompletion } from '../../../shared/stream/stream';
/** Main owns all targets. A renderer may only name the currently displayed completion. */
export class StreamCompletion30 {
  private waiting = new Map<string, object>();
  private latest: StreamCompletion | undefined;
  private destination: { file: string } | { url: string } | null = null;
  private sequence = 0;
  constructor(private readonly now: () => number) {}
  pending(file: string, worker: object): void {
    this.waiting.set(file, worker);
  }
  failed(file: string): void {
    this.waiting.delete(file);
  }
  forget(worker: object): void {
    for (const [file, owner] of this.waiting) if (owner === worker) this.waiting.delete(file);
  }
  closed(file: string, elapsedMs: number, worker: object): boolean {
    if (this.waiting.get(file) !== worker || !Number.isFinite(elapsedMs) || elapsedMs < 0) return false;
    this.waiting.delete(file);
    this.record(file, elapsedMs, 'video');
    return true;
  }
  sound(file: string, elapsedMs: number): void {
    this.record(file, elapsedMs, 'sound');
  }
  private record(file: string, elapsedMs: number, kind: 'video' | 'sound'): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return;
    this.latest = {
      id: `completed-${this.now()}-${++this.sequence}`,
      kind,
      elapsedMs,
      file: basename(file),
      location: dirname(file),
      canOpen: true,
    };
    this.destination = { file };
  }
  stream(elapsedMs: number, location: string, url: string | null): void {
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return;
    this.latest = {
      id: `completed-${this.now()}-${++this.sequence}`,
      kind: 'stream',
      elapsedMs,
      location,
      canOpen: url !== null,
    };
    this.destination = url ? { url } : null;
  }
  view(): StreamCompletion | undefined {
    return this.latest;
  }
  target(id: string): { file: string } | { url: string } | null {
    return this.latest?.id === id ? this.destination : null;
  }
}
