import { getEventListeners } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mediaUrl, STILL_WIDTH } from '../../../shared/video-and-sound/media';

const JPEG = new Uint8Array([1, 2, 3]);
const MEDIA_EVENTS = ['loadedmetadata', 'seeked', 'loadeddata', 'error'];
type BlobCallback = (blob: Blob | null) => void;
interface StillsQueue {
  requestStill(mediaId: string): void;
  retryFailedStill(mediaId: string): void;
  retryStillAfterRepair(mediaId: string): void;
}
interface ReadyPage {
  watchMediaReady(): void;
  mediaReadyVersion(mediaId: string): number;
  subscribeMediaReady(listener: (mediaId: string, generation: number) => void): () => void;
}

class PendingVideo extends EventTarget {
  src = '';
  duration = 12;
  currentTime = 0;
  readyState = 0;
  videoWidth = 3840;
  videoHeight = 2160;
  error: { message: string } | null = null;
  crossOrigin = '';
  muted = false;
  preload = '';
  load = vi.fn();
  pause = vi.fn();
  getAttribute(name: string): string | null {
    return name === 'src' && this.src !== '' ? this.src : null;
  }
  removeAttribute(name: string): void {
    if (name === 'src') this.src = '';
  }
}

describe('page-level verified repairs reach the real offscreen still queue', () => {
  let stills: StillsQueue;
  let page: ReadyPage;
  let arrivals: Set<(mediaId: string, kind?: 'repair') => void>;
  let videos: PendingVideo[];
  let previousSourceAtCreation: boolean[];
  let saveStill: ReturnType<typeof vi.fn<(id: string, bytes: Uint8Array) => Promise<{ ok: boolean }>>>;
  let canvas: { width: number; height: number };
  let toBlob: ReturnType<typeof vi.fn>;
  const flush = () => vi.advanceTimersByTimeAsync(0);
  const current = (index: number) => {
    const video = videos[index];
    if (!video) throw new Error('The queued video did not open.');
    return video;
  };
  const ready = (id: string, kind?: 'repair') => {
    for (const arrived of [...arrivals]) {
      if (kind === undefined) arrived(id);
      else arrived(id, kind);
    }
  };
  const fail = async (video: PendingVideo) => {
    video.dispatchEvent(new Event('error'));
    await flush();
  };
  const complete = async (video: PendingVideo) => {
    video.readyState = 1;
    video.dispatchEvent(new Event('loadedmetadata'));
    await flush();
    video.readyState = 2;
    video.dispatchEvent(new Event('seeked'));
    await flush();
  };
  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    arrivals = new Set();
    videos = [];
    previousSourceAtCreation = [];
    saveStill = vi.fn<(id: string, bytes: Uint8Array) => Promise<{ ok: boolean }>>(() =>
      Promise.resolve({ ok: true }),
    );
    canvas = { width: 0, height: 0 };
    toBlob = vi.fn((done: BlobCallback) => {
      done(new Blob([JPEG], { type: 'image/jpeg' }));
    });
    vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 });
    vi.stubGlobal('document', {
      createElement: (kind: string) => {
        if (kind === 'video') {
          previousSourceAtCreation.push(videos.some((video) => video.getAttribute('src') !== null));
          const video = new PendingVideo();
          videos.push(video);
          return video;
        }
        if (kind === 'canvas')
          return Object.defineProperties(canvas, {
            getContext: { configurable: true, value: () => ({ drawImage: () => undefined }) },
            toBlob: { configurable: true, value: toBlob },
          });
        throw new Error('Unexpected browser element.');
      },
    });
    const bridge = {
      media: { saveStill },
      output: {
        onMediaReady: (listener: (mediaId: string, kind?: 'repair') => void) => {
          arrivals.add(listener);
          return () => {
            arrivals.delete(listener);
          };
        },
      },
    };
    vi.stubGlobal('window', { drashti: bridge });
    vi.stubGlobal('drashti', bridge);
    page = await vi.importActual<ReadyPage>('../../../renderer/src/render/video/media-attempts');
    stills = await vi.importActual<StillsQueue>('../../../renderer/src/render/video/stills');
    page.watchMediaReady();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps one page listener and repairs a cached failure with every thumbnail unmounted', async () => {
    page.watchMediaReady();
    expect(arrivals.size).toBe(1);
    stills.requestStill('placeholder-first');
    await fail(current(0));
    expect(videos).toHaveLength(1);
    ready('placeholder-first');
    expect(videos).toHaveLength(2);
    expect(current(1).src).toBe(mediaUrl('placeholder-first', 1));
    ready('placeholder-first');
    expect(videos).toHaveLength(2);
    await complete(current(1));
    expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-first', JPEG);
    ready('placeholder-first');
    stills.requestStill('placeholder-first');
    expect(videos).toHaveLength(2);
    expect(arrivals.size).toBe(1);
  });

  it('retains a matching arrival through an unmounted pending draw and spends it only on its later failure', async () => {
    stills.requestStill('placeholder-first');
    ready('placeholder-first');
    expect(videos).toHaveLength(1);
    await fail(current(0));
    expect(videos).toHaveLength(2);
    expect(current(1).src).toBe(mediaUrl('placeholder-first', 1));
    await fail(current(1));
    expect(videos).toHaveLength(2);
    stills.retryFailedStill('placeholder-first');
    expect(videos).toHaveLength(3);
    await complete(current(2));
    ready('placeholder-first');
    expect(videos).toHaveLength(3);
  });

  it('leaves a healthy cache alone and preserves the still point, size and JPEG quality', async () => {
    stills.requestStill('placeholder-first');
    await complete(current(0));
    expect(current(0).currentTime).toBeCloseTo(1.2);
    expect(canvas).toEqual({ width: STILL_WIDTH, height: Math.round((STILL_WIDTH * 9) / 16) });
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.82);
    ready('placeholder-first');
    ready('placeholder-other');
    stills.requestStill('placeholder-first');
    expect(videos).toHaveLength(1);
    expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-first', JPEG);
    expect(current(0).src).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not retry one file for another id and coalesces repeated matching arrivals while its next attempt is pending', async () => {
    stills.requestStill('placeholder-first');
    ready('placeholder-other');
    await fail(current(0));
    expect(videos).toHaveLength(1);
    ready('placeholder-other');
    expect(videos).toHaveLength(1);
    ready('placeholder-first');
    ready('placeholder-first');
    expect(videos).toHaveLength(2);
    expect(current(1).src).toBe(mediaUrl('placeholder-first', 1));
    await fail(current(1));
    // The second verification arrived after that attempt started, so exactly one further retry is available.
    expect(videos).toHaveLength(3);
    await fail(current(2));
    expect(videos).toHaveLength(3);
  });

  it('captures a queued file verification at actual issue and never retries that same generation after failure', async () => {
    stills.requestStill('placeholder-first');
    stills.requestStill('placeholder-second');
    ready('placeholder-second');
    await complete(current(0));
    expect(videos).toHaveLength(2);
    expect(current(1).src).toBe(mediaUrl('placeholder-second', 1));
    await fail(current(1));
    expect(videos).toHaveLength(2);
  });

  it('keeps the old 20-second abort cleanup and FIFO ahead of one retained verified retry', async () => {
    stills.requestStill('placeholder-first');
    const first = current(0);
    stills.requestStill('placeholder-second');
    ready('placeholder-first');
    await vi.advanceTimersByTimeAsync(19_999);
    expect(videos).toHaveLength(1);
    expect(first.src).toBe(mediaUrl('placeholder-first'));
    await vi.advanceTimersByTimeAsync(1);
    expect(first.src).toBe('');
    expect(MEDIA_EVENTS.map((event) => getEventListeners(first, event).length)).toEqual([0, 0, 0, 0]);
    expect(first.pause).toHaveBeenCalledOnce();
    expect(first.load).toHaveBeenCalledOnce();
    expect(videos).toHaveLength(2);
    expect(previousSourceAtCreation[1]).toBe(false);
    await complete(current(1));
    expect(videos).toHaveLength(3);
    expect(previousSourceAtCreation[2]).toBe(false);
    expect(current(2).src).toBe(mediaUrl('placeholder-first', 1));
    first.readyState = 2;
    for (const event of MEDIA_EVENTS.slice(0, 3)) first.dispatchEvent(new Event(event));
    await flush();
    expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-second', JPEG);
    await complete(current(2));
    expect(saveStill.mock.calls).toEqual([
      ['placeholder-second', JPEG],
      ['placeholder-first', JPEG],
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('releases a page-service subscriber without adding or removing the single native watcher', () => {
    const observed = vi.fn();
    const stop = page.subscribeMediaReady(observed);
    ready('placeholder-first');
    expect(observed).toHaveBeenCalledExactlyOnceWith('placeholder-first', 1);
    stop();
    ready('placeholder-first');
    expect(observed).toHaveBeenCalledTimes(1);
    expect(page.mediaReadyVersion('placeholder-first')).toBe(2);
    expect(arrivals.size).toBe(1);
  });

  it('does not let a mounted-stage guard spend the same verified generation a second time', async () => {
    stills.requestStill('placeholder-first');
    ready('placeholder-first');
    await fail(current(0));
    expect(videos).toHaveLength(2);
    await fail(current(1));
    stills.retryStillAfterRepair('placeholder-first');
    ready('placeholder-other');
    stills.retryStillAfterRepair('placeholder-first');
    expect(videos).toHaveLength(2);
    ready('placeholder-first');
    expect(videos).toHaveLength(3);
    await fail(current(2));
    stills.retryStillAfterRepair('placeholder-first');
    expect(videos).toHaveLength(3);
  });

  it('delivers verified Main repair metadata to the offscreen queue and keeps its healthy cache', async () => {
    stills.requestStill('placeholder-first');
    await fail(current(0));
    ready('placeholder-first', 'repair');
    expect(videos).toHaveLength(2);
    expect(current(1).src).toBe(mediaUrl('placeholder-first', 1));
    await complete(current(1));
    ready('placeholder-first', 'repair');
    expect(videos).toHaveLength(2);
    expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-first', JPEG);
  });

  it('does not duplicate an existing Node arrival retry callback and preserves its manual NEXT retry', async () => {
    arrivals.add((id) => {
      stills.retryFailedStill(id);
    });
    stills.requestStill('placeholder-first');
    await fail(current(0));
    ready('placeholder-first');
    expect(videos).toHaveLength(2);
    ready('placeholder-first');
    expect(videos).toHaveLength(2);
    await fail(current(1));
    expect(videos).toHaveLength(3);
    await fail(current(2));
    expect(videos).toHaveLength(3);
    stills.retryFailedStill('placeholder-first');
    expect(videos).toHaveLength(4);
    await complete(current(3));
    expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-first', JPEG);
  });
});
