import { SoundLevels, SoundStatus } from './SoundLevels';
import type { SoundDeskProps } from './sound-desk-contract';
import { SOUND_DESK_HEIGHT_PX, SOUND_DESK_MIN_WIDTH_PX } from './sound-desk-contract';
import './sound-desk.css';

export type { SoundDeskProps, SoundDeskTrack } from './sound-desk-contract';
export { SOUND_DESK_HEIGHT_PX, SOUND_DESK_MIN_WIDTH_PX } from './sound-desk-contract';

/** Layout only: the original audio row and complete SoundLevels retain their own controls and commands. */
export function SoundDesk({ playback, onOpenSound }: SoundDeskProps) {
  return (
    <section
      aria-label="Sound"
      data-testid="sound-desk"
      data-zone="desk"
      className="sound-desk"
      style={{ height: SOUND_DESK_HEIGHT_PX, minWidth: SOUND_DESK_MIN_WIDTH_PX }}
    >
      <div className="sound-desk__playback">
        <div className="sound-desk__row">{playback}</div>
        <div className="sound-desk__output" data-testid="sound-desk-output">
          <SoundStatus onOpen={onOpenSound} />
        </div>
      </div>
      <SoundLevels showOutput={false} />
    </section>
  );
}
