import type { ScreensSnapshot } from '../../../../shared/screens/screens';

/*
 * A large background losing frames on this computer (s60-video4k3, alpha.27): a 4K video this computer decodes without
 * its graphics chip can show far fewer frames than it has, even as the one copy playing. Each playing copy of a picture
 * of 3840 × 2160 pixels or more (render/video/still-copy.ts) is watched (render/video/slow-video-watch.ts); when too few of its
 * frames reach the picture for long enough, the window that listens is told once (the operator window's notice,
 * operator/notices/slow-video-notice.ts, which says it only when this computer decodes that kind of video in software).
 *
 * The measure is the frames presented (requestVideoFrameCallback's presentedFrames) against the frames the video has in
 * that time (its frame rate, from the frames decoded over the media time played, times the time on the wall). Not
 * getVideoPlaybackQuality's dropped frames: the operator window's copies said 98 % "dropped" while presenting every
 * frame (CI run 46837598112: LIVE's VP9 2160p30 copy alone on Windows, 241 of 245 "dropped", 100.2 % presented).
 * In that run every copy that kept up presented 79.9 % or more of its frames in each 8 s; every copy that could not
 * (two VP9 2160p60 copies on a 4-core runner and a 3-core Mac) presented 67.6 % or less.
 */

/** One look at a playing video, at a frame it presented. */
export interface FrameSample {
  /** When the frame was presented (the page's clock, ms). */
  at: number;
  /** Its place in the video (s). */
  mediaTime: number;
  /** Frames presented since the element began (requestVideoFrameCallback's presentedFrames). */
  presented: number;
  /** Frames decoded since the element began (getVideoPlaybackQuality's totalVideoFrames). */
  decoded: number;
  /** Its playback rate (the playback sync eases it a little either side of 1). */
  rate: number;
}

/** What one window of play showed: the share of its frames presented, and its frame rate. */
export interface WindowShown {
  shown: number;
  fps: number;
}

/** Each window of play judged (ms on the wall). */
export const SLOW_WINDOW_MS = 8000;
/** Not judged in the first seconds after it starts, seeks, pauses or comes back into sight: its landing's. */
export const SLOW_SETTLE_MS = 4000;
/** A window losing frames: fewer than this share of its frames presented. */
export const SLOW_SHOWN_BELOW = 0.75;
/** Windows in a row losing frames before it is said (two: 16 s, never one hiccup). */
export const SLOW_WINDOWS = 2;
/** Frame rates a window is judged at (from its decoded frames over its media time); a still or a stall is not. */
export const SLOW_FPS_LEAST = 10;
export const SLOW_FPS_MOST = 121;
/** Media time a window must play to be judged (s): a window nearly all stall says too little of the frame rate. */
export const SLOW_MEDIA_LEAST = 2;

/**
 * The share of a window's frames presented, from its first and last samples and the media time it played (its positive
 * steps of under a second, so a loop's turn is no time played); null where it says too little to judge.
 */
export function windowShown(first: FrameSample, last: FrameSample, played: number): WindowShown | null {
  const wall = (last.at - first.at) / 1000;
  const decoded = last.decoded - first.decoded;
  const presented = last.presented - first.presented;
  if (wall <= 0 || played < SLOW_MEDIA_LEAST || decoded <= 0 || presented < 0) return null;
  const fps = decoded / played;
  if (fps < SLOW_FPS_LEAST || fps > SLOW_FPS_MOST) return null;
  const rate = last.rate > 0 ? last.rate : 1;
  return { shown: presented / (wall * fps * rate), fps };
}

/**
 * Judges one playing copy's samples, window by window: says once (a WindowShown, the last window's) when SLOW_WINDOWS
 * windows in a row each presented less than SLOW_SHOWN_BELOW of their frames; null otherwise. `restart()` at a start,
 * a seek, a pause or a return into sight: the next sample begins its settling.
 */
export class SlowVideoJudge {
  private settleUntil: number | null = null;
  private first: FrameSample | null = null;
  private last: FrameSample | null = null;
  private played = 0;
  private losing = 0;
  private said = false;

  constructor() {
    this.restart();
  }

  restart(): void {
    this.settleUntil = null;
    this.first = null;
    this.last = null;
    this.played = 0;
    this.losing = 0;
  }

  sample(s: FrameSample): WindowShown | null {
    if (this.said) return null;
    this.settleUntil ??= s.at + SLOW_SETTLE_MS;
    if (s.at < this.settleUntil) return null;
    const last = this.last;
    this.last = s;
    if (!this.first || !last) {
      this.first = s;
      this.played = 0;
      return null;
    }
    const step = s.mediaTime - last.mediaTime;
    if (step > 0 && step < 1) this.played += step;
    if (s.at - this.first.at < SLOW_WINDOW_MS) return null;
    const judged = windowShown(this.first, s, this.played);
    this.first = s;
    this.played = 0;
    if (!judged) return null;
    this.losing = judged.shown < SLOW_SHOWN_BELOW ? this.losing + 1 : 0;
    if (this.losing < SLOW_WINDOWS) return null;
    this.said = true;
    return judged;
  }
}

/** A large picture losing frames in this window: which file, its size, its frame rate and the share shown. */
export interface SlowVideo {
  mediaId: string;
  width: number;
  height: number;
  fps: number;
  shown: number;
}

/** Who is told (the operator window, operator/notices/slow-video-notice.ts); no one on every other page, which watches nothing. */
let teller: ((slow: SlowVideo) => void) | null = null;

/** The operator window only: tell this of each large picture found losing frames here (null: stop). */
export function setSlowVideoTeller(tell: ((slow: SlowVideo) => void) | null): void {
  teller = tell;
}

/** Who is told now, if anyone (render/video/slow-video-watch.ts watches only while someone is). */
export function slowVideoTeller(): ((slow: SlowVideo) => void) | null {
  return teller;
}

/**
 * What this computer's own screens say now of a large background losing frames on their pages (their output reports,
 * checked by Main: shared/screens/screens.ts slowVideoIn): only a screen of this computer that is showing. For the operator
 * window, which tells its notice of each as of its own copies (screens/screens-store.ts).
 */
export function slowVideosHere(snapshot: ScreensSnapshot | null | undefined): SlowVideo[] {
  if (!snapshot) return [];
  const here = new Set(
    snapshot.groups.flatMap((group) => group.screens.filter((s) => s.nodeId === null).map((s) => s.id)),
  );
  return snapshot.status.flatMap((status) =>
    status.state === 'showing' && status.slowVideo && here.has(status.screenId) ? [status.slowVideo] : [],
  );
}
