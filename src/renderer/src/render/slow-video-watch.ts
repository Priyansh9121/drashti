import { SlowVideoJudge, slowVideoTeller } from './slow-video';
import { isLargePicture } from './still-copy';

/**
 * Watch a playing background video for a large picture losing frames (s60-video4k3, render/slow-video.ts), and tell
 * whoever listens once. Nothing at all on a page where no one listens (every page but the operator window's), and no
 * judgement of a picture under 3840 × 2160 pixels. Each frame it presents is a look (requestVideoFrameCallback); a
 * seek, a pause, a start or a return into sight begins the judge's settling again. Returns its stop.
 */
export function watchSlowVideo(v: HTMLVideoElement, mediaId: string): () => void {
  const tell = slowVideoTeller();
  if (!tell || typeof v.requestVideoFrameCallback !== 'function') return () => undefined;
  const judge = new SlowVideoJudge();
  let stopped = false;
  let handle = 0;
  const restart = () => {
    judge.restart();
  };
  const frame: VideoFrameRequestCallback = (now, metadata) => {
    if (stopped) return;
    handle = v.requestVideoFrameCallback(frame);
    if (v.paused || v.seeking || document.visibilityState !== 'visible') {
      restart();
      return;
    }
    if (!isLargePicture(v.videoWidth, v.videoHeight)) return;
    const said = judge.sample({
      at: now,
      mediaTime: metadata.mediaTime,
      presented: metadata.presentedFrames,
      decoded: v.getVideoPlaybackQuality().totalVideoFrames,
      rate: v.playbackRate,
    });
    if (said) tell({ mediaId, width: v.videoWidth, height: v.videoHeight, fps: said.fps, shown: said.shown });
  };
  const events = ['seeking', 'pause', 'play', 'emptied'] as const;
  for (const name of events) v.addEventListener(name, restart);
  document.addEventListener('visibilitychange', restart);
  handle = v.requestVideoFrameCallback(frame);
  return () => {
    stopped = true;
    v.cancelVideoFrameCallback(handle);
    for (const name of events) v.removeEventListener(name, restart);
    document.removeEventListener('visibilitychange', restart);
  };
}
