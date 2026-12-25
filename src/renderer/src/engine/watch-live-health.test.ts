import { afterEach, expect, it, vi } from 'vitest';
import type { LiveHealthReport } from '../../../shared/stream/live-health-report';
import { watchLiveHealth } from './watch-live-health';

class Media extends EventTarget {
  paused = false;
  isConnected = true;
}
class Video extends Media {
  dropped = 0;
  getVideoPlaybackQuality() {
    return { droppedVideoFrames: this.dropped, corruptedVideoFrames: 0 };
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('keeps first-interval and detached reused-video decoder counters', () => {
  vi.useFakeTimers();
  const video = new Video();
  const doc = new EventTarget() as EventTarget & { querySelectorAll: () => Video[] };
  doc.querySelectorAll = () => (video.isConnected ? [video] : []);
  vi.stubGlobal('HTMLMediaElement', Media);
  vi.stubGlobal('HTMLVideoElement', Video);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('PerformanceObserver', undefined);
  const reports: LiveHealthReport[] = [];
  const stop = watchLiveHealth(
    (report) => reports.push(report),
    () => true,
  );
  try {
    video.dropped = 3;
    vi.advanceTimersByTime(10_000);
    expect(reports.at(-1)?.videoDropped).toBe(3);
    video.isConnected = false;
    video.dispatchEvent(new Event('loadstart'));
    video.dropped = 5;
    video.dispatchEvent(new Event('ended'));
    vi.advanceTimersByTime(10_000);
    expect(reports.at(-1)?.videoDropped).toBe(5);
  } finally {
    stop();
  }
});
