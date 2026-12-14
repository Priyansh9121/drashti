import { cleanLevel } from '../../../shared/sound';

export interface SoundDeskSnapshot {
  disabled: boolean;
}

/** Existing renderer commands only; this module never imports a bridge or changes the engine. */
export interface SoundDeskActionPorts {
  current(): SoundDeskSnapshot;
  writeLevel(level: number): Promise<boolean>;
}

/** Adapts the original manual Volume command; owns no playback clock or ramp. */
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

  dispose(): void {
    this.disposed = true;
  }
}
