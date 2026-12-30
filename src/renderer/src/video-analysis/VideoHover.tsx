import { useState } from 'react';
import { markerTime } from '../../../shared/markers';
import { STORY_FRAMES, storyFrame } from '../../../shared/video-and-sound/video-analysis';
import { VideoStill } from '../render/slide/SlideView';
import { PictureBox } from '../ui/Near';
import { Film } from '../ui/drawing/icons';
import { useAnalysis } from './use-analysis';

const STILL = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' } as const;

/** The picture of its strip that stands for a video with no still. */
const UNBROWSED = 3;

/** One JPEG strip, never a hidden video or a seek into a live player. */
export function VideoHover({ mediaId, name, active }: { mediaId: string; name: string; active: boolean }) {
  const [focused, setFocused] = useState(false);
  const [over, setOver] = useState(false);
  const [frame, setFrame] = useState(0);
  const { result, retry } = useAnalysis(mediaId, 0, active || focused);
  const analysis = result?.ok ? result.analysis : null;
  const duration = analysis?.durationMs ?? 0;
  const time = (frame / STORY_FRAMES) * duration;
  // Its strip's first picture is the video's first, which is often black: until it is browsed, it has its still.
  const browsed = analysis?.storyboard != null && (over || focused);
  const words =
    result && !result.ok
      ? result.message
      : analysis?.state === 'ready'
        ? `Approximate frame at ${markerTime(time)}`
        : (analysis?.message ?? analysis?.note ?? 'Preview prepares while idle.');
  return (
    <div className="relative ml-2 shrink-0" data-testid="video-hover">
      <div
        tabIndex={0}
        role="slider"
        aria-label={`Browse frames of ${name}`}
        aria-valuemin={0}
        aria-valuemax={Math.max(0, duration / 1000)}
        aria-valuenow={time / 1000}
        aria-valuetext={words}
        title={words}
        className="relative grid h-9 w-16 place-items-center overflow-hidden rounded border [&_[data-still=none]]:hidden [&_[data-still=coming]]:hidden border-line bg-panel-3 outline-offset-2 forced-colors:outline-offset-0 @max-[17rem]/arrangement-list:h-6 @max-[17rem]/arrangement-list:w-10"
        style={
          analysis?.storyboard
            ? {
                backgroundImage: `url("${analysis.storyboard}")`,
                backgroundSize: `${String(STORY_FRAMES * 100)}% 100%`,
                backgroundPosition: `${String(((browsed ? frame : UNBROWSED) / (STORY_FRAMES - 1)) * 100)}% center`,
              }
            : undefined
        }
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onPointerLeave={() => setOver(false)}
        onPointerMove={(event) => {
          setOver(true);
          const box = event.currentTarget.getBoundingClientRect();
          if (box.width > 0) setFrame(storyFrame((event.clientX - box.left) / box.width));
        }}
        onKeyDown={(event) => {
          const step =
            event.key === 'ArrowRight' || event.key === 'ArrowUp'
              ? 1
              : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
                ? -1
                : 0;
          if (step || event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            event.stopPropagation();
            setFrame((was) =>
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? STORY_FRAMES - 1
                  : Math.max(0, Math.min(STORY_FRAMES - 1, was + step)),
            );
          }
        }}
      >
        {!analysis?.storyboard && <Film size={14} aria-hidden="true" className="text-muted" />}
        {/* Its still, as a playlist's row has it: a list of films was one of grey and black squares (alpha.33). */}
        <PictureBox className={browsed ? 'hidden' : 'absolute inset-0'}>
          <VideoStill mediaId={mediaId} style={STILL} />
        </PictureBox>
      </div>
      {(active || focused) && (analysis?.state === 'failed' || (result && !result.ok)) && (
        <button
          type="button"
          className="absolute inset-0 rounded bg-panel-2 text-xs text-danger-fg"
          onClick={retry}
          title={words}
          aria-label="Retry preview"
        >
          Retry<span className="@max-[17rem]/arrangement-list:hidden"> preview</span>
        </button>
      )}
      <span className="sr-only" role="status">
        {active || focused ? words : ''}
      </span>
    </div>
  );
}
