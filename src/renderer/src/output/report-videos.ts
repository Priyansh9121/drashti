import { type ReportedDeckClip, REPORTED_VIDEOS_MAX, type ReportedVideo } from '../../../shared/screens';
import { decodedFrames } from '../render/no-picture';

/**
 * The videos on an output's page for its report (a-heartlog, measuring only; macp9: on CI's late Mac an output's
 * drawing stopped as its video started): how ready each is, whether it plays, where it is and the frames it has
 * decoded. Only read, never changed; Main logs them once for a page found behind its show.
 */
export function reportedVideos(videos: Iterable<HTMLVideoElement>): ReportedVideo[] {
  const out: ReportedVideo[] = [];
  for (const v of videos) {
    if (out.length >= REPORTED_VIDEOS_MAX) break;
    const at = Number.isFinite(v.currentTime) && v.currentTime > 0 ? Math.round(v.currentTime * 10) / 10 : 0;
    out.push({ readyState: v.readyState, paused: v.paused, at, decoded: decodedFrames(v) });
  }
  return out;
}

/** RED stub. */
export const DECK_CLIP_SELECTOR = '';

/** RED stub. */
export function reportedDeckClips(_videos: Iterable<HTMLVideoElement>): ReportedDeckClip[] {
  return [];
}

/** RED stub. */
export function deckClipWaiting(_clips: readonly ReportedDeckClip[]): boolean {
  return false;
}
