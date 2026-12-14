import { MUSIC_FADE_OUT_MS } from '../../../shared/music';
import { cleanLevel } from '../../../shared/sound';

/** The existing audio showing and level, read before every deferred action. */
export interface SoundDeskSnapshot {
  key: string | null;
  volume: number;
  muted: boolean;
  paused: boolean;
  disabled: boolean;
}

/** Existing renderer commands only; this module never imports a bridge or changes the engine. */
export interface SoundDeskActionPorts {
  current(): SoundDeskSnapshot;
  writeLevel(level: number): Promise<boolean>;
  clearAudio(): Promise<void>;
  changed(fading: boolean): void;
}

interface Fade {
  key: string;
  from: number;
  expected: number;
  pending: number | null;
  began: number;
  clearing: boolean;
}

/** Ten ramp writes per second, below the approved twenty-write ceiling. */
const STEP_MS = 100;

/** Owns only an operator-requested fade; the shell can dispose it without pending late commands. */
export class SoundDeskActions {
  private run: Fade | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private serial: Promise<void> = Promise.resolve();
  private epoch = 0;
  private disposed = false;

  constructor(private readonly ports: SoundDeskActionPorts) {}

  get fading(): boolean {
    return this.run !== null;
  }

  open(): void {
    this.disposed = false;
  }

  cancelFade(): void {
    this.cancel();
  }

  fadeOut(): void {
    if (this.disposed || this.run) return;
    const state = this.ports.current();
    if (!state.key || state.disabled || state.muted || state.paused || state.volume <= 0) return;
    const volume = cleanLevel(state.volume);
    this.run = {
      key: state.key,
      from: volume,
      expected: volume,
      pending: null,
      began: Date.now(),
      clearing: false,
    };
    this.ports.changed(true);
    this.schedule(this.run);
  }

  volume(level: number): void {
    if (this.disposed) return;
    this.cancel();
    const epoch = this.epoch;
    // A pending old ramp write finishes first. Only this latest manual value can follow it.
    this.serial = this.serial
      .then(async () => {
        if (this.disposed || epoch !== this.epoch || this.ports.current().disabled) return;
        await this.ports.writeLevel(cleanLevel(level));
      })
      .catch(() => undefined);
  }

  stop(): void {
    if (this.disposed) return;
    const fade = this.run;
    this.cancel();
    const epoch = this.epoch;
    const state = this.ports.current();
    if (!state.key || state.disabled) return;
    // Stop never waits for the fade's clock or its next write.
    const cleared = this.ports.clearAudio();
    if (!fade) {
      void cleared.catch(() => undefined);
      return;
    }
    this.serial = this.serial
      .then(async () => {
        await cleared;
        const current = this.ports.current();
        if (
          this.disposed ||
          epoch !== this.epoch ||
          current.key !== null ||
          current.disabled ||
          current.muted ||
          (current.volume !== fade.expected && current.volume !== fade.pending)
        )
          return;
        await this.ports.writeLevel(fade.from);
      })
      .catch(() => undefined);
  }

  changed(): void {
    const run = this.run;
    if (run && !this.owns(run)) this.cancel();
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
  }

  private cancel(): void {
    this.epoch++;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const wasFading = this.run !== null;
    this.run = null;
    if (wasFading && !this.disposed) this.ports.changed(false);
  }

  private owns(run: Fade): boolean {
    if (this.disposed || this.run !== run) return false;
    const state = this.ports.current();
    const sameSource = state.key === run.key || (run.clearing && state.key === null);
    return (
      sameSource &&
      !state.disabled &&
      !state.muted &&
      !state.paused &&
      (state.volume === run.expected || state.volume === run.pending)
    );
  }

  private schedule(run: Fade): void {
    this.timer = setTimeout(() => {
      this.timer = null;
      this.step(run);
    }, STEP_MS);
  }

  private step(run: Fade): void {
    if (!this.owns(run)) {
      if (this.run === run) this.cancel();
      return;
    }
    const epoch = this.epoch;
    const progress = Math.max(0, Math.min(1, (Date.now() - run.began) / MUSIC_FADE_OUT_MS));
    const next = cleanLevel(run.from * (1 - progress));
    this.serial = this.serial
      .then(async () => {
        if (epoch !== this.epoch || !this.owns(run)) return;
        run.pending = next;
        const ok = await this.ports.writeLevel(next);
        if (epoch !== this.epoch || this.run !== run) return;
        if (!ok) {
          this.cancel();
          return;
        }
        run.expected = next;
        run.pending = null;
        if (!this.owns(run)) {
          this.cancel();
          return;
        }
        if (progress < 1) {
          this.schedule(run);
          return;
        }
        run.clearing = true;
        await this.ports.clearAudio();
        // A new track, manual level or mute during the clear takes ownership. Never restore over it.
        if (epoch !== this.epoch || this.run !== run) return;
        if (!this.owns(run) || this.ports.current().key !== null) {
          this.cancel();
          return;
        }
        run.pending = run.from;
        await this.ports.writeLevel(run.from);
        if (epoch === this.epoch && this.run === run) this.cancel();
      })
      .catch(() => {
        if (this.run === run) this.cancel();
      });
  }
}
