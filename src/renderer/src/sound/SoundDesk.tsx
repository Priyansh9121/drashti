import type { ReactNode } from 'react';
import { SoundLevels } from './SoundLevels';
import './sound-desk.css';

/** Layout-only integration: pass the canonical alpha.28 audio row, never a replacement transport. */
export interface SoundDeskProps {
  playback: ReactNode;
  /** Existing Screens opener; null preserves the original mode restriction. */
  onOpenSound: (() => void) | null;
}

/** Layout only: the original audio row and complete SoundLevels retain their own controls and commands. */
export function SoundDesk({ playback, onOpenSound }: SoundDeskProps) {
  return (
    <section aria-label="Sound" data-testid="sound-desk" data-zone="desk" className="sound-desk">
      <div className="sound-desk__playback">
        <div className="sound-desk__row">{playback}</div>
      </div>
      <SoundLevels onOpenSound={onOpenSound} long />
    </section>
  );
}
