import { cleanLevel } from '../../../shared/sound';

export interface SoundDeskSnapshot {
  key: string | null;
  disabled: boolean;
}

/** Existing renderer commands only; this module never imports a bridge or changes the engine. */
export interface SoundDeskActionPorts {
  current(): SoundDeskSnapshot;
  writeLevel(level: number): Promise<boolean>;
  clearAudio(): Promise<void>;
}

/** Adapts the original manual Volume and immediate Stop commands; owns no playback clock or ramp. */
export class SoundDeskActions {
  private disposed = false;

  constructor(private readonly ports: SoundDeskActionPorts) {}

  open(): void {
    this.disposed = false;
  }

  volume(level: number): void {
    if (this.disposed || this.ports.current().disabled) return;
    void this.ports.writeLevel(cleanLevel(level)).catch(() => undefined);
  }

  stop(): void {
    const state = this.ports.current();
    if (this.disposed || !state.key || state.disabled) return;
    void this.ports.clearAudio().catch(() => undefined);
  }

  dispose(): void {
    this.disposed = true;
  }
}
