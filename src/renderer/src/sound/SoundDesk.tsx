import { type CSSProperties, useId } from 'react';
import { formatDuration } from '../../../shared/format';
import { cleanLevel } from '../../../shared/sound';
import { Pause, Play } from '../ui/icons';
import { TimeBar } from '../ui/TimeBar';
import type { SoundDeskProps } from './sound-desk-contract';
import { SOUND_DESK_HEIGHT_PX, SOUND_DESK_MIN_WIDTH_PX } from './sound-desk-contract';
import { soundDeskMeter } from './sound-desk';
import './sound-desk.css';

export type { SoundDeskProps, SoundDeskTrack } from './sound-desk-contract';
export { SOUND_DESK_HEIGHT_PX, SOUND_DESK_MIN_WIDTH_PX } from './sound-desk-contract';

/** Pure body for the desk slot. The shell owns placement and the adapter owns commands. */
export function SoundDesk({
  playlistName,
  track,
  volume,
  muted,
  meterLevel,
  soundOutput,
  fading = false,
  disabled = false,
  onTogglePlayback,
  onSeek,
  onVolumeChange,
  onFadeOut,
  onStop,
  onOpenAudio,
}: SoundDeskProps) {
  const id = useId();
  const percent = Math.round(cleanLevel(volume) * 100);
  const stopped = !track || track.paused || track.ended;
  const Icon = stopped ? Play : Pause;
  const readout = muted
    ? 'Audio muted'
    : `Configured audio level ${String(Math.round(cleanLevel(meterLevel ?? 0) * 100))}%`;
  return (
    <section
      aria-label="Sound"
      data-testid="sound-desk"
      data-zone="desk"
      data-fading={fading ? 'true' : undefined}
      className="sound-desk"
      style={{ height: SOUND_DESK_HEIGHT_PX, minWidth: SOUND_DESK_MIN_WIDTH_PX }}
    >
      <div className="sound-desk__band">
        <span className="sound-desk__heading">
          <strong>Sound</strong>
        </span>
        <span className="sound-desk__playlist" title={playlistName ?? undefined}>
          {playlistName}
        </span>
        {soundOutput !== undefined && soundOutput !== null && (
          <span className="sound-desk__output" data-testid="sound-desk-output">
            {soundOutput}
          </span>
        )}
      </div>
      <div className="sound-desk__playing">
        <button
          type="button"
          aria-label={stopped ? 'Play' : 'Pause'}
          title={stopped ? 'Play' : 'Pause'}
          data-testid="sound-desk-play"
          data-show-control=""
          data-space-next=""
          className="sound-desk__play"
          disabled={disabled || !track}
          onClick={onTogglePlayback}
        >
          <Icon size={14} aria-hidden="true" />
        </button>
        <span className="sound-desk__track">
          <span
            className="sound-desk__title"
            title={track?.title}
            role={track ? 'status' : undefined}
            aria-atomic={track ? true : undefined}
            data-testid="sound-desk-track-status"
          >
            {track?.paused && <span className="sr-only">Paused: </span>}
            {track?.title ?? 'Nothing playing'}
          </span>
          {track?.repeating && (
            <span className="sound-desk__repeat" data-testid="sound-desk-ab">
              A-B
            </span>
          )}
        </span>
        <TimeBar
          key={track?.key ?? 'empty'}
          label="Time of the sound playing"
          testId="sound-desk-time"
          className="sound-desk__time"
          atMs={track?.atMs ?? 0}
          durationMs={track?.durationMs ?? null}
          startMs={track?.startMs ?? 0}
          endMs={track?.endMs}
          markers={track?.markers}
          elapsed={false}
          onMove={disabled ? undefined : onSeek}
        />
        <span className="sound-desk__times" aria-hidden="true" data-testid="sound-desk-times">
          {track?.durationMs
            ? `${formatDuration(track.atMs)} / ${formatDuration(track.durationMs)}`
            : '–:–– / –:––'}
        </span>
      </div>
      <div className="sound-desk__level">
        <label htmlFor={`${id}-volume`}>Volume</label>
        <span className="sound-desk__range" style={{ '--sound-desk-volume': percent / 100 } as CSSProperties}>
          <span className="sound-desk__rail" aria-hidden="true" />
          <span className="sound-desk__fill" aria-hidden="true" />
          <input
            id={`${id}-volume`}
            type="range"
            min={0}
            max={100}
            step={1}
            value={percent}
            aria-label="Volume"
            aria-valuetext={`${String(percent)}%`}
            disabled={disabled}
            data-testid="sound-desk-volume"
            data-show-control=""
            onChange={(event) => onVolumeChange(Number(event.currentTarget.value) / 100)}
          />
        </span>
        <span aria-hidden="true" data-testid="sound-desk-meter" className="sound-desk__meter">
          {soundDeskMeter(meterLevel).map((step, index) => (
            <span
              key={index}
              data-meter-step={index + 1}
              data-hot={step.hot ? 'true' : undefined}
              data-lit={step.lit ? 'true' : undefined}
            />
          ))}
        </span>
        <span aria-live="off" data-testid="sound-desk-readout" className="sr-only">
          {readout}
        </span>
      </div>
      <div className="sound-desk__actions">
        <button
          type="button"
          data-testid="sound-desk-fade"
          data-show-control=""
          data-space-next=""
          disabled={disabled || !track || stopped || muted || percent === 0 || fading}
          onClick={onFadeOut}
        >
          Fade out
        </button>
        <button
          type="button"
          data-testid="sound-desk-stop"
          data-show-control=""
          data-space-next=""
          disabled={disabled || !track}
          onClick={onStop}
        >
          Stop
        </button>
        <button type="button" data-testid="sound-desk-effects" onClick={onOpenAudio}>
          Sound effects
        </button>
      </div>
    </section>
  );
}
