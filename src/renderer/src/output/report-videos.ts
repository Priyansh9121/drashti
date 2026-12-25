import {
  REPORTED_DECK_CLIPS_MAX,
  type ReportedDeckClip,
  REPORTED_VIDEOS_MAX,
  type ReportedVideo,
} from '../../../shared/screens/screens';
import { decodedFrames } from '../render/video/no-picture';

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

/**
 * A deck step's playing clip on the page (render/deck/DeckStep.tsx marks it so, its file's id with it): not the next click's
 * clip waiting out of sight ("preparing"), the step's hold, or one the Preloader loaded ahead.
 */
export const DECK_CLIP_SELECTOR = 'video[data-deck-video="clip"][data-media-id]';

/**
 * The deck clips on an output's page for its report (alpha.28, the owner's "Measure, then show"): each one's file and
 * how ready it is, in the page's order, at most REPORTED_DECK_CLIPS_MAX. Main says under LIVE that the clip is starting
 * on this screen while its ready state is under 2 (no first frame). Only read, never changed.
 */
export function reportedDeckClips(videos: Iterable<HTMLVideoElement>): ReportedDeckClip[] {
  const out: ReportedDeckClip[] = [];
  for (const v of videos) {
    if (out.length >= REPORTED_DECK_CLIPS_MAX) break;
    const mediaId = v.dataset['mediaId'];
    if (mediaId) out.push({ mediaId, readyState: v.readyState });
  }
  return out;
}

/** Whether a deck clip reported has no first frame yet: the page then reports again as soon as one comes. */
export function deckClipWaiting(clips: readonly ReportedDeckClip[]): boolean {
  // HTMLMediaElement.HAVE_CURRENT_DATA: its first frame is there.
  return clips.some((c) => c.readyState < 2);
}
