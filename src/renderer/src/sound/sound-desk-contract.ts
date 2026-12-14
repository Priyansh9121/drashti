import type { PlaybackMarker } from '../../../shared/markers';
import type { ReactNode } from 'react';

/** Border-box room reserved by the LIVE/side-column shell, in every arrangement. */
export const SOUND_DESK_HEIGHT_PX = 116;
export const SOUND_DESK_MIN_WIDTH_PX = 250;

export interface SoundDeskTrack {
  key: string;
  title: string;
  paused: boolean;
  ended: boolean;
  atMs: number;
  durationMs: number | null;
  startMs: number;
  endMs: number | null;
  markers: readonly PlaybackMarker[];
  /** Existing A-B repeat status, retained when the legacy audio row is moved. */
  repeating?: boolean;
}

export interface SoundDeskModel {
  playlistName: string | null;
  track: SoundDeskTrack | null;
  /** The operator's configured Audio level, 0..1, retained while muted. */
  volume: number;
  muted: boolean;
  /** Configured effective level, not a measured amplitude or peak. Null means nothing is playing. */
  meterLevel: number | null;
}

/** Body-only integration API. The shell owns placement; the connected adapter owns existing commands. */
export interface SoundDeskProps extends SoundDeskModel {
  /** Existing sound-output/status control from the status-bar checkpoint. */
  soundOutput?: ReactNode;
  fading?: boolean;
  disabled?: boolean;
  onTogglePlayback: () => void;
  onSeek: (ms: number) => void;
  onVolumeChange: (level: number) => void;
  onFadeOut: () => void;
  onStop: () => void;
  onOpenAudio: () => void;
}

export interface SoundDeskMeterStep {
  hot: boolean;
  lit: boolean;
}
