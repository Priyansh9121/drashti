import { SlowVideoJudge, slowVideoTeller } from './slow-video';
import { isLargePicture } from './still-copy';

/**
 * Watch a playing background video for a large picture losing frames (s60-video4k3, render/video/slow-video.ts), and tell
 * whoever listens once. Nothing at all on a page where no one listens, and no judgement of a picture under 3840 × 2160
 * pixels. Each frame it presents is a look (requestVideoFrameCallback); a seek, a pause, a start or a return into sight
 * begins the judge's settling again. Returns its stop.
 * It looks at frames only while the picture is that large (sc-pout, alpha.29): a frame callback makes the page draw a
 * frame of its own for each frame of the video, which a smaller picture (never judged) cost every screen for nothing.
 * Its size is looked at again as it becomes known or changes (loadedmetadata, resize).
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
  const large = () => isLargePicture(v.videoWidth, v.videoHeight);
  const frame: VideoFrameRequestCallback = (now, metadata) => {
    handle = 0;
    if (stopped || !large()) return;
    handle = v.requestVideoFrameCallback(frame);
    if (v.paused || v.seeking || document.visibilityState !== 'visible') {
      restart();
      return;
    }
    const said = judge.sample({
      at: now,
      mediaTime: metadata.mediaTime,
      presented: metadata.presentedFrames,
      decoded: v.getVideoPlaybackQuality().totalVideoFrames,
      rate: v.playbackRate,
    });
    if (said) tell({ mediaId, width: v.videoWidth, height: v.videoHeight, fps: said.fps, shown: said.shown });
  };
  const look = () => {
    if (!stopped && handle === 0 && large()) handle = v.requestVideoFrameCallback(frame);
  };
  const events = ['seeking', 'pause', 'play', 'emptied'] as const;
  for (const name of events) v.addEventListener(name, restart);
  const sized = ['loadedmetadata', 'resize'] as const;
  for (const name of sized) v.addEventListener(name, look);
  document.addEventListener('visibilitychange', restart);
  look();
  return () => {
    stopped = true;
    if (handle !== 0) v.cancelVideoFrameCallback(handle);
    handle = 0;
    for (const name of events) v.removeEventListener(name, restart);
    for (const name of sized) v.removeEventListener(name, look);
    document.removeEventListener('visibilitychange', restart);
  };
}
