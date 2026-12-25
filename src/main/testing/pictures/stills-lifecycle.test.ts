import { getEventListeners } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mediaUrl, STILL_WIDTH } from '../../../shared/video-and-sound/media';

const JPEG = new Uint8Array([1, 2, 3]);
const MEDIA_EVENTS = ['loadedmetadata', 'seeked', 'loadeddata', 'error'];
type BlobCallback = (blob: Blob | null) => void;

/** The public queue operations exercised here; the browser module itself is compiled by tsconfig.web. */
interface StillsQueue {
  requestStill(mediaId: string): void;
  retryFailedStill(mediaId: string): void;
}

/** Browser media events are advanced explicitly; these are real EventTarget listeners. */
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

describe('the real still-generation queue releases every timed-out media read', () => {
  let stills: StillsQueue;
  let videos: PendingVideo[];
  let previousSourceAtCreation: boolean[];
  let saveStill: ReturnType<typeof vi.fn<(id: string, bytes: Uint8Array) => Promise<{ ok: boolean }>>>;
  let drawImage: ReturnType<typeof vi.fn>;
  let toBlob: ReturnType<typeof vi.fn>;
  let canvas: { width: number; height: number };
  let holdBlob: boolean;
  let holdBytes: boolean;
  let finishBlob: BlobCallback | undefined;
  let finishBytes: ((bytes: ArrayBuffer) => void) | undefined;

  const flush = () => vi.advanceTimersByTimeAsync(0);
  const current = (index: number) => {
    const video = videos[index];
    if (!video) throw new Error('The queued video did not open.');
    return video;
  };
  const metadata = async (video: PendingVideo) => {
    video.readyState = 1;
    video.dispatchEvent(new Event('loadedmetadata'));
    await flush();
  };
  const complete = async (video: PendingVideo) => {
    await metadata(video);
    video.readyState = 2;
    video.dispatchEvent(new Event('seeked'));
    await flush();
  };

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    videos = [];
    previousSourceAtCreation = [];
    holdBlob = false;
    holdBytes = false;
    finishBlob = undefined;
    finishBytes = undefined;
    saveStill = vi.fn<(id: string, bytes: Uint8Array) => Promise<{ ok: boolean }>>(() =>
      Promise.resolve({ ok: true }),
    );
    drawImage = vi.fn();
    canvas = { width: 0, height: 0 };
    toBlob = vi.fn((done: BlobCallback) => {
      if (holdBlob) {
        finishBlob = done;
        return;
      }
      const blob = new Blob([JPEG], { type: 'image/jpeg' });
      vi.spyOn(blob, 'arrayBuffer').mockReturnValue(
        holdBytes
          ? new Promise<ArrayBuffer>((resolve) => {
              finishBytes = resolve;
            })
          : Promise.resolve(JPEG.buffer),
      );
      done(blob);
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
        if (kind === 'canvas') return Object.assign(canvas, { getContext: () => ({ drawImage }), toBlob });
        throw new Error('Unexpected browser element.');
      },
    });
    vi.stubGlobal('window', { drashti: { media: { saveStill } } });
    stills = await vi.importActual<StillsQueue>('../../../renderer/src/render/video/stills');
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  for (const phase of ['metadata', 'seek', 'data', 'blob', 'bytes'] as const)
    it(`disposes a stalled ${phase} read at the existing 20-second budget before opening the next file`, async () => {
      holdBlob = phase === 'blob';
      holdBytes = phase === 'bytes';
      stills.requestStill('placeholder-first');
      const first = current(0);
      if (phase !== 'metadata') await metadata(first);
      if (phase === 'data' || phase === 'blob' || phase === 'bytes') {
        first.readyState = phase === 'data' ? 1 : 2;
        first.dispatchEvent(new Event('seeked'));
        await flush();
      }
      stills.requestStill('placeholder-second');
      await vi.advanceTimersByTimeAsync(19_999);
      expect(first.getAttribute('src')).toBe(mediaUrl('placeholder-first'));
      expect(first.load).not.toHaveBeenCalled();
      expect(videos).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(1);
      expect({
        oldSource: first.getAttribute('src'),
        waitingListeners: MEDIA_EVENTS.map((event) => getEventListeners(first, event).length),
        nextOpenedWithOldSource: previousSourceAtCreation[1],
      }).toEqual({ oldSource: null, waitingListeners: [0, 0, 0, 0], nextOpenedWithOldSource: false });
      expect(first.load).toHaveBeenCalledOnce();
      expect(videos).toHaveLength(2);
      expect(saveStill).not.toHaveBeenCalled();

      // Events/native callbacks arriving after cancellation must not publish the abandoned still.
      holdBlob = false;
      holdBytes = false;
      first.readyState = 2;
      for (const event of MEDIA_EVENTS.slice(0, 3)) first.dispatchEvent(new Event(event));
      finishBlob?.(new Blob([JPEG], { type: 'image/jpeg' }));
      finishBytes?.(JPEG.buffer);
      await flush();
      expect(saveStill).not.toHaveBeenCalled();
      await complete(current(1));
      expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-second', JPEG);
      expect(current(1).getAttribute('src')).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    });

  it('keeps one request per file, the still point, size, JPEG quality and queue order on success', async () => {
    stills.requestStill('placeholder-first');
    stills.requestStill('placeholder-first');
    stills.requestStill('placeholder-second');
    expect(videos).toHaveLength(1);
    const first = current(0);
    await complete(first);
    expect(first.currentTime).toBeCloseTo(1.2);
    expect(canvas).toMatchObject({ width: STILL_WIDTH, height: Math.round((STILL_WIDTH * 9) / 16) });
    expect(drawImage).toHaveBeenCalledWith(first, 0, 0, canvas.width, canvas.height);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.82);
    expect(first.getAttribute('src')).toBeNull();
    expect(MEDIA_EVENTS.map((event) => getEventListeners(first, event).length)).toEqual([0, 0, 0, 0]);
    expect(previousSourceAtCreation).toEqual([false, false]);
    await complete(current(1));
    expect(saveStill.mock.calls).toEqual([
      ['placeholder-first', JPEG],
      ['placeholder-second', JPEG],
    ]);
    stills.requestStill('placeholder-first');
    expect(videos).toHaveLength(2);
  });

  it('releases a native media error and continues with the next queued file', async () => {
    stills.requestStill('placeholder-first');
    stills.requestStill('placeholder-second');
    const first = current(0);
    first.error = { message: 'Placeholder unreadable media.' };
    first.dispatchEvent(new Event('error'));
    await flush();
    expect(first.getAttribute('src')).toBeNull();
    expect(MEDIA_EVENTS.map((event) => getEventListeners(first, event).length)).toEqual([0, 0, 0, 0]);
    expect(previousSourceAtCreation).toEqual([false, false]);
    await complete(current(1));
    expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-second', JPEG);
  });

  it('keeps verified-copy retry available after failure and deduplicates it again after success', async () => {
    stills.requestStill('placeholder-first');
    await vi.advanceTimersByTimeAsync(20_000);
    stills.requestStill('placeholder-first');
    expect(videos).toHaveLength(1);
    stills.retryFailedStill('placeholder-first');
    expect(videos).toHaveLength(2);
    await complete(current(1));
    expect(saveStill).toHaveBeenCalledExactlyOnceWith('placeholder-first', JPEG);
    stills.retryFailedStill('placeholder-first');
    expect(videos).toHaveLength(2);
  });
});
