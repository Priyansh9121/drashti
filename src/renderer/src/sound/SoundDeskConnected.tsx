import { PlayingAudioRow } from '../markers/PlayingBars';
import { SoundDesk } from './SoundDesk';

export interface SoundDeskConnectedProps {
  /** Source compatibility only. The Audio tool retains its original trigger; no extra desk action is rendered. */
  onOpenAudio?: () => void;
  /** The existing Screens opener, or null where the original mode does not allow it. */
  onOpenSound: (() => void) | null;
}

/** Original controls own their stores, clocks and commands; this adapter owns only their layout. */
export function SoundDeskConnected({ onOpenSound }: SoundDeskConnectedProps) {
  return <SoundDesk playback={<PlayingAudioRow />} onOpenSound={onOpenSound} />;
}
