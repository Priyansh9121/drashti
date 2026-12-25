import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSlowVideoTeller } from './slow-video';
import { watchSlowVideo } from './slow-video-watch';

/*
 * The slow-video watch looks at a video's frames only while its picture is large enough to judge (sc-pout, alpha.29):
 * a frame callback makes the page draw a frame for each of the video's, which a smaller picture cost for nothing.
 */

function video(width: number, height: number) {
  const asked = new Map<number, VideoFrameRequestCallback>();
  const listeners = new Map<string, Set<() => void>>();
  let id = 0;
  const v = {
    videoWidth: width,
    videoHeight: height,
    paused: false,
    seeking: false,
    playbackRate: 1,
    requestVideoFrameCallback: (cb: VideoFrameRequestCallback) => {
      id++;
      asked.set(id, cb);
      return id;
    },
    cancelVideoFrameCallback: (i: number) => {
      asked.delete(i);
    },
    getVideoPlaybackQuality: () => ({ totalVideoFrames: 0 }),
    addEventListener: (name: string, l: () => void) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)?.add(l);
    },
    removeEventListener: (name: string, l: () => void) => {
      listeners.get(name)?.delete(l);
    },
  };
  return {
    v,
    element: v as unknown as HTMLVideoElement,
    asked: () => asked.size,
    present: () => {
      const due = [...asked.values()];
      asked.clear();
      for (const cb of due)
        cb(0, { mediaTime: 0, presentedFrames: 0 } as unknown as VideoFrameCallbackMetadata);
    },
    fire: (name: string) => {
      for (const l of listeners.get(name) ?? []) l();
    },
    listening: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  };
}

describe('the slow-video watch on a page that listens', () => {
  beforeEach(() => {
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
    setSlowVideoTeller(() => undefined);
  });
  afterEach(() => {
    setSlowVideoTeller(null);
    vi.unstubAllGlobals();
  });

  it('asks for no frame of a 1080p picture, nor of one whose size is not known yet', () => {
    const hd = video(1920, 1080);
    const stop = watchSlowVideo(hd.element, 'm1');
    expect(hd.asked()).toBe(0);
    stop();
    const unknown = video(0, 0);
    const stop2 = watchSlowVideo(unknown.element, 'm2');
    expect(unknown.asked()).toBe(0);
    stop2();
  });

  it('looks at every frame of a 4K picture, from when its size is known, and stops when told', () => {
    const uhd = video(0, 0);
    const stop = watchSlowVideo(uhd.element, 'm3');
    expect(uhd.asked()).toBe(0);
    uhd.v.videoWidth = 3840;
    uhd.v.videoHeight = 2160;
    uhd.fire('loadedmetadata');
    expect(uhd.asked()).toBe(1);
    // A second size event never asks twice.
    uhd.fire('resize');
    expect(uhd.asked()).toBe(1);
    uhd.present();
    expect(uhd.asked()).toBe(1);
    stop();
    expect(uhd.asked()).toBe(0);
    expect(uhd.listening()).toBe(0);
  });

  it('stops looking when the picture becomes smaller, and looks again when it grows', () => {
    const v = video(3840, 2160);
    const stop = watchSlowVideo(v.element, 'm4');
    expect(v.asked()).toBe(1);
    v.v.videoWidth = 1280;
    v.v.videoHeight = 720;
    v.present();
    expect(v.asked()).toBe(0);
    v.v.videoWidth = 4096;
    v.v.videoHeight = 2160;
    v.fire('resize');
    expect(v.asked()).toBe(1);
    stop();
  });

  it('watches nothing on a page where no one listens', () => {
    setSlowVideoTeller(null);
    const uhd = video(3840, 2160);
    watchSlowVideo(uhd.element, 'm5')();
    expect(uhd.asked()).toBe(0);
    expect(uhd.listening()).toBe(0);
  });
});
