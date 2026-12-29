import type { MediaMarkers } from '../../../shared/markers';
import { keepScene, type VideoAnalysis } from '../../../shared/video-and-sound/video-analysis';
import { Button } from '../ui/buttons/Button';
import { Bookmark } from '../ui/drawing/icons';

/**
 * A marker at each change of scene Drashti found: one button (alpha.33; the owner, of a dozen rows of Keep and Drop: "why
 * are there so many keep and drop?"). They come into the editor's draft, each taken away as any marker is.
 */
export function SceneSuggestions({
  analysis,
  points,
  onChange,
}: {
  analysis: VideoAnalysis | null;
  points: MediaMarkers;
  onChange: (points: MediaMarkers) => void;
}) {
  if (analysis?.state !== 'ready' || analysis.scenes.length === 0) return null;
  const left = analysis.scenes.filter((atMs) => !points.markers.some((m) => m.atMs === atMs));
  const full = points.markers.length >= 50;
  return (
    <section aria-label="Scene changes" className="space-y-1" data-testid="scene-suggestions">
      <Button
        type="button"
        icon={Bookmark}
        disabled={full || left.length === 0}
        onClick={() =>
          onChange(left.reduce((all, atMs) => keepScene(all, atMs, crypto.randomUUID()), points))
        }
      >
        Add a marker at each scene change
      </Button>
      <p className="text-xs text-muted">
        {full
          ? 'All 50 marker places are used. Remove a marker first.'
          : left.length === 0
            ? 'Each scene change has its marker.'
            : `The picture changes at ${String(left.length)} ${left.length === 1 ? 'place' : 'places'}.`}
      </p>
    </section>
  );
}
