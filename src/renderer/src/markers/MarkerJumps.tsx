import type { PlaybackMarker } from '../../../shared/markers';
import { useEngine } from '../engine/engine-store';
import { useNotice } from '../operator/actions';
import { Button } from '../ui/buttons/Button';
import { Bookmark } from '../ui/drawing/icons';
import { SkipButtons } from './SkipButtons';
import { type SkipsShown, skipsOf } from './skips';

/**
 * Under the live picture: the background video's and a single sound's Back 15 s and Forward 15 s
 * (Session 50; an audio playlist's track has them beside its Play and Pause, in the Music panel), and jumps
 * to the markers of the background video or the sound playing. One row each, as long as it plays.
 */
export function MarkerJumps() {
  const bg = useEngine((s) => {
    const b = s.state?.layers.background;
    return b?.kind === 'media' ? (b.marks ?? null) : null;
  });
  const audio = useEngine((s) => s.state?.layers.audio?.marks ?? null);
  const bgSkips = useEngine((s) => skipsOf(s.state, 'background'));
  const soundSkips = useEngine((s) => skipsOf(s.state, 'sound'));
  const bgRow = bg !== null || bgSkips !== null;
  const soundRow = audio !== null || soundSkips !== null;
  if (!bgRow && !soundRow) return null;
  const jump = (layer: 'background' | 'audio', markerId: string) => {
    void window.drashti.engine.dispatch({ type: 'jumpToMarker', layer, markerId }).then((r) => {
      if (!r.ok) useNotice.setState({ text: r.message });
    });
  };
  const row = (layer: 'background' | 'audio', skips: SkipsShown, marks: PlaybackMarker[] | null) => (
    <div
      className="flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label={layer === 'audio' ? 'The sound playing' : 'The background video'}
      data-testid={layer === 'audio' ? 'playing-sound' : 'playing-background'}
    >
      <span className="text-xs text-muted">{layer === 'audio' ? 'Sound' : 'Background'}:</span>
      {skips && <SkipButtons layer={layer} shown={skips} />}
      {marks && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={`Jump the ${layer === 'audio' ? 'sound' : 'background'} to a marker`}
        >
          {marks.map((m) => (
            <Button
              key={m.id}
              size="sm"
              icon={Bookmark}
              // A show control (alpha.24, QA24-UIMOTION-SKIP): the hall's video or sound jumps at once.
              instant
              data-testid="marker-jump"
              onClick={() => jump(layer, m.id)}
            >
              {m.name}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <div className="space-y-1.5 px-3 pt-2" data-testid="marker-jumps">
      {bgRow && row('background', bgSkips, bg)}
      {soundRow && row('audio', soundSkips, audio)}
    </div>
  );
}
