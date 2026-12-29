import type { MediaMarkers, PlaybackMarker } from '../../../shared/markers';
import { NO_MARKERS } from '../../../shared/markers';
import type { VideoEditRecipe, VideoEditResult } from '../../../shared/video-and-sound/video-edit';
import type { Db } from '../../db/base/database';
import type { MediaRepo } from '../../db/media/media';

type Trim = VideoEditRecipe['trim'];
export const NO_TRIM: Trim = { startMs: null, endMs: null };

/** Where a video plays for every place: between its own points, inside a trim its saved edits still hold. */
export function shownTrim(made: Trim, marks: Pick<MediaMarkers, 'startMs' | 'endMs'> | null): Trim {
  const start = Math.max(made.startMs ?? 0, marks?.startMs ?? 0);
  const ends = [made.endMs, marks?.endMs ?? null].filter((ms) => ms !== null);
  const endMs = ends.length > 0 ? Math.min(...ends) : null;
  if (endMs !== null && endMs <= start) return made;
  return { startMs: start === 0 ? null : start, endMs };
}

class Refused extends Error {
  constructor(readonly refusal: VideoEditResult & { ok: false }) {
    super(refusal.message);
  }
}

/** A video's trim is its start and end points (alpha.33): kept with its other edits, or not at all. */
export class EditPoints {
  constructor(
    private readonly db: Db,
    private readonly media: Pick<MediaRepo, 'markersOf' | 'setMarkers'>,
  ) {}

  shown(mediaId: string, made: Trim): Trim {
    return shownTrim(made, this.media.markersOf(mediaId));
  }

  put(mediaId: string, trim: Trim, markers?: PlaybackMarker[]): void {
    const was = this.media.markersOf(mediaId) ?? NO_MARKERS;
    this.media.setMarkers(mediaId, {
      startMs: trim.startMs === 0 ? null : trim.startMs,
      endMs: trim.endMs,
      markers: markers ? [...markers].sort((a, b) => a.atMs - b.atMs) : was.markers,
    });
  }

  keep(
    mediaId: string,
    trim: Trim,
    markers: PlaybackMarker[] | undefined,
    save: () => VideoEditResult,
  ): VideoEditResult {
    try {
      return this.db.transaction(() => {
        const result = save();
        if (!result.ok) throw new Refused(result);
        this.put(mediaId, trim, markers);
        return result;
      })();
    } catch (error) {
      if (error instanceof Refused) return error.refusal;
      throw error;
    }
  }
}
