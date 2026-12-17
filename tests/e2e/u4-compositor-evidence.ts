import type { ElectronApplication, Page } from '@playwright/test';
import type { BrowserWindow } from 'electron';

interface CaptureState {
  frames: { receivedAt: number; data: string; metadata: unknown }[];
  received: number;
  overflow: number;
  errors: string[];
  message: (event: unknown, method: string, params: Record<string, unknown>) => void;
}

export interface U4Presented {
  wall: number;
  callbackAt: number;
  mediaTime: number;
  presentedFrames: number;
  expectedDisplayTime: number;
  presentationTime: number;
}

export interface U4MediaFrame {
  at: number;
  ready: boolean;
  opacity: number;
  readyState: number | null;
  seeking: boolean | null;
  currentSrc: string | null;
  currentTime: number | null;
  paused: boolean | null;
  ended: boolean | null;
  quality: { total: number; dropped: number; createdAt: number } | null;
  presented: U4Presented | null;
}

/** Decoder and presentation receipts only: readyState is not itself a compositor pixel oracle. */
export async function watchU4Media(page: Page, mediaId: string) {
  await page.evaluate((mediaId) => {
    const g = globalThis as {
      a30OutgoingEvents?: unknown[];
      a30U4LastPresented?: WeakMap<HTMLVideoElement, U4Presented>;
      a30U4EventOverflow?: number;
      a30U4MediaCoverage?: { installedAt: number; until: number; expiredAt: number | null; errors: string[] };
    };
    const events: unknown[] = [];
    const presented = new WeakMap<HTMLVideoElement, U4Presented>();
    const watched = new WeakSet<HTMLVideoElement>();
    const until = Date.now() + 25_000;
    const coverage = {
      installedAt: Date.now(),
      until,
      expiredAt: null as number | null,
      errors: [] as string[],
    };
    g.a30U4MediaCoverage = coverage;
    g.a30OutgoingEvents = events;
    g.a30U4LastPresented = presented;
    g.a30U4EventOverflow = 0;
    const record = (video: HTMLVideoElement, event: string) => {
      if (events.length >= 2000) {
        g.a30U4EventOverflow = (g.a30U4EventOverflow ?? 0) + 1;
        return;
      }
      const quality = video.getVideoPlaybackQuality();
      events.push({
        at: Date.now(),
        event,
        readyState: video.readyState,
        seeking: video.seeking,
        currentSrc: video.currentSrc,
        currentTime: video.currentTime,
        paused: video.paused,
        ended: video.ended,
        width: video.videoWidth,
        height: video.videoHeight,
        quality: {
          total: quality.totalVideoFrames,
          dropped: quality.droppedVideoFrames,
          createdAt: quality.creationTime,
        },
        presented: presented.get(video) ?? null,
      });
    };
    const watch = (video: HTMLVideoElement) => {
      if (watched.has(video)) return;
      watched.add(video);
      if (typeof video.requestVideoFrameCallback !== 'function') {
        coverage.errors.push('requestVideoFrameCallback unavailable');
        return;
      }
      const frame: VideoFrameRequestCallback = (at, metadata) => {
        presented.set(video, {
          wall: Date.now(),
          callbackAt: at,
          mediaTime: metadata.mediaTime,
          presentedFrames: metadata.presentedFrames,
          expectedDisplayTime: metadata.expectedDisplayTime,
          presentationTime: metadata.presentationTime,
        });
        record(video, 'video-frame');
        if (Date.now() < until) video.requestVideoFrameCallback(frame);
      };
      video.requestVideoFrameCallback(frame);
    };
    const found = () =>
      document.querySelectorAll<HTMLVideoElement>(`video[data-media-id="${mediaId}"]`).forEach(watch);
    const observer = new MutationObserver(found);
    observer.observe(document, { subtree: true, childList: true });
    found();
    const kinds = [
      'loadstart',
      'loadedmetadata',
      'loadeddata',
      'waiting',
      'stalled',
      'seeking',
      'seeked',
      'playing',
      'pause',
      'emptied',
      'abort',
      'error',
    ] as const;
    const event = (event: Event) => {
      const video = event.target;
      if (video instanceof HTMLVideoElement && video.dataset['mediaId'] === mediaId) {
        watch(video);
        record(video, event.type);
      }
    };
    for (const kind of kinds) document.addEventListener(kind, event, true);
    // Bounded evidence lifetime in this test-owned renderer, not a wait used to pass an assertion.
    setTimeout(() => {
      coverage.expiredAt = Date.now();
      observer.disconnect();
      for (const kind of kinds) document.removeEventListener(kind, event, true);
    }, 25_000);
  }, mediaId);
}

/** Test-owned compositor updates, bounded and acknowledged; no claim of physical scanout. */
export async function captureU4Compositor(app: ElectronApplication, page: Page, role: string) {
  const root = await page.getByTestId(role === 'hall' ? 'output-root' : 'program-root').evaluate((el) => {
    const box = el.getBoundingClientRect();
    return {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
    };
  });
  const native = await app.browserWindow(page);
  let startFailure: string | null = null;
  try {
    await native.evaluate(async (window: BrowserWindow) => {
      const owned = window as BrowserWindow & { a30U4Capture?: CaptureState };
      const debug = window.webContents.debugger;
      if (debug.isAttached()) throw new Error('U4 compositor target already has a debugger');
      debug.attach('1.3');
      const state: CaptureState = {
        frames: [],
        received: 0,
        overflow: 0,
        errors: [],
        message: (_event, method, params) => {
          if (method !== 'Page.screencastFrame') return;
          state.received++;
          if (typeof params['data'] === 'string') {
            if (state.frames.length < 1200)
              state.frames.push({
                receivedAt: Date.now(),
                data: params['data'],
                metadata: params['metadata'],
              });
            else state.overflow++;
          } else state.errors.push('Screencast frame missing PNG data');
          if (typeof params['sessionId'] === 'number')
            void debug
              .sendCommand('Page.screencastFrameAck', { sessionId: params['sessionId'] })
              .catch((error: unknown) => state.errors.push(String(error)));
          else state.errors.push('Screencast frame missing acknowledgement id');
        },
      };
      owned.a30U4Capture = state;
      debug.on('message', state.message);
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          debug.sendCommand('Page.startScreencast', {
            format: 'png',
            maxWidth: 320,
            maxHeight: 180,
            everyNthFrame: 1,
          }),
          new Promise<never>((_resolve, reject) => {
            timeout = setTimeout(() => reject(new Error('Screencast start timed out')), 2000);
          }),
        ]);
      } catch (error) {
        state.errors.push(`start: ${String(error)}`);
        try {
          debug.removeListener('message', state.message);
        } catch (cleanup) {
          state.errors.push(`start listener cleanup: ${String(cleanup)}`);
        }
        try {
          if (debug.isAttached()) debug.detach();
        } catch (cleanup) {
          state.errors.push(`start detach: ${String(cleanup)}`);
        }
        // Keep accumulated frames reachable: stop() must escrow them even after start/cleanup failure.
        throw error;
      } finally {
        if (timeout) clearTimeout(timeout);
      }
    });
  } catch (error) {
    startFailure = String(error);
  }
  return {
    role,
    stop: async () => {
      try {
        const captured = await native.evaluate(async (window: BrowserWindow) => {
          const owned = window as BrowserWindow & { a30U4Capture?: CaptureState };
          const state = owned.a30U4Capture;
          if (!state) throw new Error('U4 compositor capture state missing');
          let debug: BrowserWindow['webContents']['debugger'] | undefined;
          let timeout: ReturnType<typeof setTimeout> | undefined;
          try {
            debug = window.webContents.debugger;
            await Promise.race([
              debug.sendCommand('Page.stopScreencast'),
              new Promise<never>((_resolve, reject) => {
                timeout = setTimeout(() => reject(new Error('Screencast stop timed out')), 2000);
              }),
            ]);
          } catch (error) {
            state.errors.push(String(error));
          } finally {
            if (timeout) clearTimeout(timeout);
            try {
              debug?.removeListener('message', state.message);
            } catch (cleanup) {
              state.errors.push(`listener cleanup: ${String(cleanup)}`);
            }
            try {
              if (debug?.isAttached()) debug.detach();
            } catch (cleanup) {
              state.errors.push(`detach: ${String(cleanup)}`);
            }
            try {
              delete owned.a30U4Capture;
            } catch (cleanup) {
              state.errors.push(`state cleanup: ${String(cleanup)}`);
            }
          }
          return {
            frames: state.frames,
            received: state.received,
            overflow: state.overflow,
            errors: state.errors,
          };
        });
        return { available: true as const, role, root, startFailure, ...captured };
      } catch (error) {
        return { available: false as const, role, root, startFailure, error: String(error) };
      }
    },
  };
}
