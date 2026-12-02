/** S5-only numeric observations of a native seek request and its exact media element's terminal event. */
export interface PictureSeekObservation {
  key: string;
  element: number;
  at: number;
  mono: number;
  before: number;
  target: number | null;
  duration: number | null;
  rate: number;
  paused: boolean;
  seeking: boolean;
  connected: boolean;
  returnedMono: number | null;
  finishedMono: number | null;
  supersededMono: number | null;
  closedBy: 'seeked' | 'emptied' | null;
  threw: boolean;
}

export interface PictureSeekProbe {
  installed: boolean;
  rows: PictureSeekObservation[];
  errors: number;
  dropped: number;
}

interface Video {
  dataset: Record<string, string | undefined>;
  duration: number;
  playbackRate: number;
  paused: boolean;
  seeking: boolean;
  isConnected: boolean;
  addEventListener(type: string, listener: () => void): void;
}

export interface PictureSeekEnvironment {
  HTMLMediaElement: { prototype: object };
  HTMLVideoElement: new (...args: never[]) => Video;
  performance: { now(): number };
  s5PictureIdentity?: (element: unknown) => number;
  s5PictureSeekProbe?: PictureSeekProbe;
}

/** Self-contained for page.evaluate; observes generated S5 pictures only and never changes a requested value. */
export function installPictureSeekProbe(environment?: PictureSeekEnvironment): void {
  const scope = environment ?? (globalThis as unknown as PictureSeekEnvironment);
  const probe: PictureSeekProbe = { installed: false, rows: [], errors: 0, dropped: 0 };
  scope.s5PictureSeekProbe = probe;
  const proto = scope.HTMLMediaElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'currentTime');
  if (!descriptor?.configurable || !descriptor.get || !descriptor.set || !scope.s5PictureIdentity) {
    probe.errors++;
    return;
  }
  const get = (el: Video): number => descriptor.get?.call(el) as number;
  const set = (el: Video, value: unknown): void => {
    descriptor.set?.call(el, value);
  };
  const pending = new WeakMap<Video, PictureSeekObservation>();
  const bound = new WeakSet<Video>();
  const finish = (el: Video, why: 'seeked' | 'emptied') => {
    if (why === 'seeked' && el.seeking) return;
    const row = pending.get(el);
    if (!row || row.threw || row.finishedMono !== null || row.supersededMono !== null) return;
    row.finishedMono = scope.performance.now();
    row.closedBy = why;
  };
  Object.defineProperty(proto, 'currentTime', {
    ...descriptor,
    set(this: Video, value: unknown) {
      let row: PictureSeekObservation | undefined;
      let prior: PictureSeekObservation | undefined;
      let superseded = false;
      if (this instanceof scope.HTMLVideoElement && this.dataset['bgSlot'] !== undefined) {
        try {
          if (probe.rows.length >= 4096) probe.dropped++;
          else {
            if (!bound.has(this)) {
              bound.add(this);
              this.addEventListener('seeked', () => finish(this, 'seeked'));
              this.addEventListener('emptied', () => finish(this, 'emptied'));
            }
            const mono = scope.performance.now();
            prior = pending.get(this);
            if (prior?.finishedMono === null && prior.supersededMono === null) {
              prior.supersededMono = mono;
              superseded = true;
            }
            row = {
              key: this.dataset['bgSlot'],
              element: scope.s5PictureIdentity?.(this) ?? 0,
              at: Date.now(),
              mono,
              before: get(this),
              target: typeof value === 'number' && Number.isFinite(value) ? value : null,
              duration: Number.isFinite(this.duration) ? this.duration : null,
              rate: this.playbackRate,
              paused: this.paused,
              seeking: this.seeking,
              connected: this.isConnected,
              returnedMono: null,
              finishedMono: null,
              supersededMono: null,
              closedBy: null,
              threw: false,
            };
            pending.set(this, row);
            probe.rows.push(row);
          }
        } catch {
          probe.errors++;
        }
      }
      try {
        // Delegate exactly once, with the original receiver and value, including native coercion/errors.
        set(this, value);
      } catch (error) {
        if (row) {
          row.threw = true;
          // A rejected setter did not supersede the native seek that was already in flight.
          if (prior) {
            if (superseded) prior.supersededMono = null;
            pending.set(this, prior);
          } else pending.delete(this);
        }
        throw error;
      } finally {
        if (row) row.returnedMono = scope.performance.now();
      }
    },
  });
  probe.installed = true;
}
