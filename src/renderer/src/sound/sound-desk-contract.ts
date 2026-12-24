import type { ReactNode } from 'react';

/** Border-box room reserved by the LIVE/side-column shell, in every arrangement. */
export const SOUND_DESK_HEIGHT_PX = 116;
export const SOUND_DESK_MIN_WIDTH_PX = 250;

/** Layout-only integration: pass the canonical alpha.28 audio row, never a replacement transport. */
export interface SoundDeskProps {
  playback: ReactNode;
  /** Existing Screens opener; null preserves the original mode restriction. */
  onOpenSound: (() => void) | null;
}
