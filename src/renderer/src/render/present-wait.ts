import { watchStart } from './no-picture';

/*
 * A background video drawn over the picture before (render/BackgroundMedia.tsx, alpha.20): its data is in, and the
 * picture before (another background, the Wallpaper or black-out's cover: render/Scene.tsx) stays under it until
 * Chromium has presented a frame of it on the screen, so the picture before goes only then, never leaving the hall a
 * black frame between (CI x54-1121-023510-80364: shown the moment its data was in, it was not yet presented).
 *
 * Never with nothing of its own to show (alpha.24, the owner's "never black"): until then a timer let the picture
 * before go PRESENT_WAIT_MS after the video was drawn over it, whatever the video was doing. On CI's Mac
 * (a22-cuelive-1127-024127-21311, video-cue-cost.spec.ts:104) the stream page drew nothing for 222 ms while the new
 * video, playing but stalled, was sent on by its check's catch-up seek: the timer took the picture before away mid-seek,
 * with no frame of the new video presented, and the stream was black until the seek landed. Now the timer is only for
 * a video that holds still (its frame drawn already, no new one to come by itself); a video that plays waits for its
 * first presented frame, with the slot's no-first-frame watch as the end of that wait, so the picture before is never
 * kept for ever either.
 *
 * Decoded is not presented (alpha.27): on CI's Windows (48221775238, S5's reset cut from blue to red during a 7 s trace
 * flush) the red held still with its frame decoded (readyState 4), the timer let the blue go 300 ms on, before Chromium
 * had presented any frame of the red, and the stream had one pure black frame between them. Now the timer lets a video
 * that holds still go only once a frame of its load has been presented (watchFirstFrame, watched from its file's
 * setting, so a frame presented before the wait began counts too); until then it waits for that frame like one that
 * plays, the no-first-frame watch still its end. On a page that draws, a video held still goes 300 ms on as before. On
 * a page that draws nothing (hidden, minimised, covered: Chromium calls no frame callback there), one with no frame of
 * its load presented now waits as one that plays does, until the page draws again (it goes then) or the watch's end;
 * it went at 300 ms before, unseen either way. A later seek of a load that has presented a frame is let go 300 ms on
 * as before, its new frame perhaps not presented yet: the frame before it shows meanwhile, never black.
 */

/** How long a video that holds still, drawn over the picture before, is waited on before it is taken as ready. */
export const PRESENT_WAIT_MS = 300;

/**
 * The most a video that holds still, drawn over the picture before, is waited on with no frame of its load presented:
 * from when it began to hold still, so one that never paints keeps the picture before a short while only.
 */
export const PRESENT_CAP_MS = 2_000;

/** HTMLMediaElement.HAVE_CURRENT_DATA: it has a frame at the place it is. */
const HAVE_CURRENT_DATA = 2;

/** What the wait reads of the video element. */
export type PresentingVideo = Pick<
  HTMLVideoElement,
  | 'requestVideoFrameCallback'
  | 'cancelVideoFrameCallback'
  | 'paused'
  | 'ended'
  | 'seeking'
  | 'playbackRate'
  | 'readyState'
  | 'addEventListener'
  | 'removeEventListener'
>;

/**
 * What ends a wait for a frame that never comes: given the wait's end, it calls it when it gives up, later (never as it
 * starts: the slot's no-first-frame watch, render/no-picture.ts watchStart, gives up at one of its looks), and returns
 * its own stop.
 */
export type EndOfWait = (end: () => void) => () => void;

/**
 * The end of a background video's wait (render/BackgroundMedia.tsx): the no-first-frame watch on its element (no
 * progress for FIRST_FRAME_MS, or SLOW_START_MS gone by: shared/no-picture.ts), saying nothing to Main when it gives up
 * (a24-review-bgblack SHOULD-2). Given no showing, it says no "Starting…" words either; its only ask of Main is how much
 * of the file it has sent. This page decoded the video's first frame (said as it loaded), and a page out of sight,
 * drawing nothing, must not take the show's video off.
 */
export const quietEndOfWait =
  (video: HTMLVideoElement, mediaId: string): EndOfWait =>
  (end) =>
    watchStart(video, mediaId, () => {
      end();
    });

/** Whether a frame of a video's load has been presented yet, and its ask of Chromium's word, to stop with its load. */
export interface FirstFrame {
  readonly presented: () => boolean;
  readonly stop: () => void;
}

/**
 * Watch for the first presented frame of a video's load (render/BackgroundMedia.tsx: started with its playback, as its
 * file is set, so no frame of it can be presented before). Chromium tells a frame presented as it hands it to the
 * compositor: a paused video's first frame, and each seek's frame, too. A frame decoded alone (readyState, loadeddata,
 * seeked) may not be presented yet.
 */
export function watchFirstFrame(video: PresentingVideo): FirstFrame {
  let presented = false;
  let callback = video.requestVideoFrameCallback(() => {
    callback = 0;
    presented = true;
  });
  return {
    presented: () => presented,
    stop: () => {
      if (callback !== 0) video.cancelVideoFrameCallback(callback);
      callback = 0;
    },
  };
}

/** After these a video may hold still (paused, at its end, held at rate 0), or have its frame where it is again. */
const STILL_EVENTS = ['pause', 'ended', 'ratechange', 'seeked', 'loadeddata', 'canplay'] as const;

/**
 * Whether the video holds still with a frame of it drawn: paused or at its end (a paused video presents no new frame),
 * or held at rate 0 (a cue's Go lead, render/playback.ts), at a place it has a frame for, no seek landing. A video
 * seeking, or with no frame where it is, has nothing new drawn yet: its seek's frame is waited for.
 */
const holdsStill = (video: PresentingVideo): boolean =>
  (video.paused || video.ended || video.playbackRate === 0) &&
  !video.seeking &&
  video.readyState >= HAVE_CURRENT_DATA;

/**
 * Wait for the video's first presented frame, then say so (`presented`, once). A video that holds still presents no new
 * frame, so it is not waited on long once a frame of its load has been presented (`firstFrame`, from watchFirstFrame):
 * PRESENT_WAIT_MS, while it still holds still. One that plays (or seeks), or holds still with no frame of it presented
 * yet, is waited on until a frame of it is presented, or until `endOfWait` gives up. The wait, to stop as the slot
 * changes.
 */
export function untilPresented(
  video: PresentingVideo,
  presented: () => void,
  endOfWait: EndOfWait,
  firstFrame: () => boolean,
): () => void {
  let done = false;
  let still: ReturnType<typeof setTimeout> | null = null;
  const listening = new AbortController();
  let stopWatch: (() => void) | null = null;
  let callback = 0;
  const stop = () => {
    done = true;
    video.cancelVideoFrameCallback(callback);
    if (still !== null) clearTimeout(still);
    still = null;
    listening.abort();
    stopWatch?.();
  };
  const finish = () => {
    if (done) return;
    stop();
    presented();
  };
  /**
   * Holding still now: let go after PRESENT_WAIT_MS, if it still does then and a frame of its load has been presented
   * (played or sent on meanwhile, or decoded with nothing of it presented yet, it waits on for its frame).
   */
  const holding = () => {
    if (done || still !== null || !holdsStill(video)) return;
    // eslint-disable-next-line no-restricted-syntax -- only stops waiting for a frame callback of a video that holds still: what shows is decided by the slots
    still = setTimeout(() => {
      still = null;
      if (holdsStill(video) && firstFrame()) finish();
    }, PRESENT_WAIT_MS);
  };
  callback = video.requestVideoFrameCallback(finish);
  for (const event of STILL_EVENTS) video.addEventListener(event, holding, { signal: listening.signal });
  holding();
  stopWatch = endOfWait(finish);
  return stop;
}
