import { type CSSProperties, useEffect, useLayoutEffect, useRef } from 'react';

/*
 * A live picture that keeps its last one (a video input, Session 50, kept as Session 48 keeps a window's): its
 * picture is copied about once a second, so when it stops (unplugged, or taken by another app) the screen keeps
 * the last one, never black, and the operator's notice says why. As a capture ends its video shows black, and
 * that black can be the next frame copied: nothing is copied once it has ended or while its frames are paused,
 * and what shows is the copy taken a second before the newest. Silent, always.
 */

/** How often the kept picture is taken from the live one. */
const KEEP_MS = 1000;

/** How long a keep may stay unanswered (a GPU that never answers) before it lapses and the next frame asks again. */
const LAPSE_MS = 3000;

export function KeptVideo({
  stream,
  live,
  fit,
  keep = true,
  onFrame,
}: {
  stream: MediaStream | null;
  /** Its video shows while live; otherwise the picture kept from it (black when none was). */
  live: boolean;
  fit: 'contain' | 'cover' | 'fill';
  /** Keep a copy to show once it stops: the screens do; Media's small pictures need none. */
  keep?: boolean;
  /** The stream's first frame is here (each new stream's). */
  onFrame?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const kept = useRef<HTMLCanvasElement>(null);
  const framed = useRef(onFrame);
  useLayoutEffect(() => {
    framed.current = onFrame;
  });
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.srcObject = stream;
    if (!stream) return;
    void v.play().catch(() => undefined);
    const first = () => {
      framed.current?.();
    };
    if (v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) first();
    else v.addEventListener('loadeddata', first, { once: true });
    return () => {
      v.removeEventListener('loadeddata', first);
      // Chromium keeps a video with a live stream for as long as that runs, gone from the page or not, and with it all
      // of the window it was in: each change of Pro and Simple beside a camera's small picture left the old columns.
      v.srcObject = null;
    };
  }, [stream]);
  useEffect(() => {
    const v = video.current;
    const c = kept.current;
    if (!keep || !v || !c || !stream) return;
    return keepLastFrames(v, c, stream.getVideoTracks()[0]);
  }, [stream, keep]);
  const placed: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: fit,
  };
  return (
    <>
      {keep && <canvas ref={kept} aria-hidden="true" style={{ ...placed, opacity: live ? 0 : 1 }} />}
      <video
        ref={video}
        muted
        playsInline
        disablePictureInPicture
        style={{ ...placed, opacity: live ? 1 : 0 }}
      />
    </>
  );
}

/**
 * Keep `video`'s last picture in `shown` (see above), from now until the returned stop. Each second a copy of the frame
 * presented is asked for (createImageBitmap) and handed to `shown` when it comes: the page never draws the video itself,
 * so it never waits on the GPU for a still picture (alpha.29, the lead's ruling of 16 Dec: on GitHub's Mac a 2D canvas
 * drawn from the camera there and then waited 6 to 8 s as the stream began its capture, and the watchdog killed the
 * hall's screen as stuck). While one copy is still coming no other is asked for, and the video's frames go on; one not
 * come in 3 s lapses, so the next frame asks again, and the lapsed copy is let go unseen if it ever comes. What shows
 * is as before: the first copy at once, then the copy taken a second before the newest, at the video's size.
 */
export function keepLastFrames(
  video: HTMLVideoElement,
  shown: HTMLCanvasElement,
  track: MediaStreamTrack | undefined,
): () => void {
  // The newest copy, never shown: it is shown as the next comes.
  let newest: ImageBitmap | null = null;
  let last = -Infinity;
  let handle = 0;
  let on = true;
  let taking = false;
  // Which ask is live: a lapsed one's copies are let go when they come.
  let asking = 0;
  const show = (frame: ImageBitmap) => {
    const pen = shown.getContext('bitmaprenderer');
    // A canvas holding another kind of context cannot be handed it (nor resized, which would clear it): let go.
    if (!pen) {
      frame.close();
      return;
    }
    if (shown.width !== frame.width) shown.width = frame.width;
    if (shown.height !== frame.height) shown.height = frame.height;
    // Handed over, never drawn: no pixel of it is read back on this page.
    pen.transferFromImageBitmap(frame);
  };
  const took = (frames: ImageBitmap[]) => {
    if (!on) {
      for (const f of frames) f.close();
      return;
    }
    const [frame, firstShown] = frames;
    if (!frame) return;
    if (newest) show(newest);
    // The first copy is shown too, until there is one a second older (its own copy: a shown one is handed over).
    else if (firstShown) show(firstShown);
    newest = frame;
  };
  const copy = (now: number) => {
    // Ended: the video now shows black, and the copies keep what came before.
    if (!on || track?.readyState === 'ended') return;
    // Unanswered for LAPSE_MS: it lapses, quietly (this runs each frame), and this frame may ask again.
    if (taking && now - last >= LAPSE_MS) {
      taking = false;
      asking++;
    }
    if (!taking && !track?.muted && now - last >= KEEP_MS && video.videoWidth > 0) {
      last = now;
      taking = true;
      const mine = ++asking;
      // The first time two copies of the frame: one shown at once, one kept to show next.
      const asks = newest === null ? 2 : 1;
      void Promise.allSettled(Array.from({ length: asks }, () => createImageBitmap(video))).then(
        (answers) => {
          const frames = answers.flatMap((a) => (a.status === 'fulfilled' ? [a.value] : []));
          // Lapsed meanwhile: let go unseen, and the ask now live is left be.
          if (mine !== asking) {
            for (const f of frames) f.close();
            return;
          }
          taking = false;
          if (frames.length === asks) {
            took(frames);
            return;
          }
          // Not given (the frame went meanwhile): nothing kept from this one, and the next second asks again.
          for (const f of frames) f.close();
        },
      );
    }
    handle = video.requestVideoFrameCallback(copy);
  };
  handle = video.requestVideoFrameCallback(copy);
  return () => {
    on = false;
    video.cancelVideoFrameCallback(handle);
    newest?.close();
    newest = null;
  };
}
