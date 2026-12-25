import { useSyncExternalStore } from 'react';
import { mediaUrl, STILL_WIDTH } from '../../../../shared/video-and-sound/media';
import { mediaReadyVersion, subscribeMediaReady } from './media-attempts';

/*
 * Still frames for video thumbnails: thumbnails never play video. The main
 * process keeps one still per file. When a thumbnail finds none, this window
 * makes it (a canvas draws one frame of the real file), once, and hands it to
 * the main process, which keeps it for next time.
 */

export interface StillState {
  /** Bumped when a still has just been made, so thumbnails load it again. */
  version: number;
  /** No still could be made (the file is missing, or cannot be played). */
  failed: boolean;
}

const IDLE: StillState = { version: 0, failed: false };
const states = new Map<string, StillState>();
const listeners = new Set<() => void>();
const queue: string[] = [];
/** Videos a still was asked for while Drashti runs (made, being made, or failed). */
const asked = new Set<string>();
/** Verification already known when each requested draw actually began, including failures no thumbnail now shows. */
const issued = new Map<string, number>();
let busy = false;
let made = 0;

function set(mediaId: string, state: StillState): void {
  states.set(mediaId, state);
  for (const l of listeners) l();
}

export function refreshStill(mediaId: string): void {
  asked.add(mediaId);
  set(mediaId, { version: ++made, failed: false });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The still for a video, as thumbnails should load it. */
export function useStill(mediaId: string): StillState {
  return useSyncExternalStore(subscribe, () => states.get(mediaId) ?? IDLE);
}

function once(target: HTMLVideoElement, event: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const clean = () => {
      target.removeEventListener(event, done);
      target.removeEventListener('error', fail);
      signal.removeEventListener('abort', abort);
    };
    const done = () => {
      clean();
      resolve();
    };
    const fail = () => {
      clean();
      reject(new Error(target.error?.message ?? 'cannot play'));
    };
    const abort = () => {
      clean();
      const reason: unknown = signal.reason;
      reject(reason instanceof Error ? reason : new Error('still preparation was cancelled'));
    };
    target.addEventListener(event, done, { once: true });
    target.addEventListener('error', fail, { once: true });
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
}

/** Canvas encoding and Blob reads have no native cancellation API; ignore their result after this job ends. */
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const clean = () => signal.removeEventListener('abort', abort);
    const abort = () => {
      clean();
      const reason: unknown = signal.reason;
      reject(reason instanceof Error ? reason : new Error('still preparation was cancelled'));
    };
    signal.addEventListener('abort', abort, { once: true });
    void work.then(
      (value) => {
        clean();
        resolve(value);
      },
      (error: unknown) => {
        clean();
        reject(error instanceof Error ? error : new Error('cannot read the still'));
      },
    );
    if (signal.aborted) abort();
  });
}

/** One frame of the video (a tenth of the way in, at most 2 s: the first frame is often black), as a JPEG. */
async function drawStill(mediaId: string, signal: AbortSignal, attempt: number): Promise<Uint8Array> {
  signal.throwIfAborted();
  const v = document.createElement('video');
  // CORS, so the canvas can be read back (the media scheme allows it for Drashti's pages).
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.preload = 'auto';
  try {
    v.src = mediaUrl(mediaId, attempt);
    await once(v, 'loadedmetadata', signal);
    const at = Number.isFinite(v.duration) ? Math.min(v.duration * 0.1, 2) : 0;
    if (at > 0.01) {
      v.currentTime = at;
      await once(v, 'seeked', signal);
    }
    if (v.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await once(v, 'loadeddata', signal);
    const width = Math.max(1, Math.min(STILL_WIDTH, v.videoWidth));
    const height = Math.max(1, Math.round((width * v.videoHeight) / Math.max(1, v.videoWidth)));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(v, 0, 0, width, height);
    const blob = await abortable(
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', 0.82);
      }),
      signal,
    );
    if (!blob) throw new Error('no still');
    return new Uint8Array(await abortable(blob.arrayBuffer(), signal));
  } finally {
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
}

async function timedStill(mediaId: string, attempt: number): Promise<Uint8Array> {
  const controller = new AbortController();
  // eslint-disable-next-line no-restricted-syntax -- gives up on making a thumbnail's still frame: not a frame of the show
  const timer = setTimeout(() => controller.abort(new Error('timed out')), 20_000);
  try {
    return await drawStill(mediaId, controller.signal, attempt);
  } finally {
    clearTimeout(timer);
  }
}

async function drain(): Promise<void> {
  if (busy) return;
  busy = true;
  for (let mediaId = queue.shift(); mediaId !== undefined; mediaId = queue.shift()) {
    const generation = mediaReadyVersion(mediaId);
    issued.set(mediaId, generation);
    try {
      const jpeg = await timedStill(mediaId, generation);
      const saved = await window.drashti.media.saveStill(mediaId, jpeg);
      set(mediaId, saved.ok ? { version: ++made, failed: false } : { version: 0, failed: true });
    } catch {
      set(mediaId, { version: 0, failed: true });
    }
    // A repair may have arrived while this old draw/save was pending and while its thumbnail was unmounted.
    retryStillAfterRepair(mediaId);
  }
  busy = false;
}

/** Once this video's still is made, or cannot be: a page that prints waits for it. */
export function stillSettled(mediaId: string): Promise<void> {
  return new Promise((resolve) => {
    const look = () => {
      if (!states.has(mediaId)) return;
      off();
      resolve();
    };
    const off = subscribe(look);
    look();
  });
}

/** A thumbnail found no still for this video: make one (at most once per file while Drashti runs). */
export function requestStill(mediaId: string): void {
  if (asked.has(mediaId)) return;
  asked.add(mediaId);
  queue.push(mediaId);
  void drain();
}

/** A verified node copy arrived after an earlier thumbnail failed offline: try that file once now. */
export function retryFailedStill(mediaId: string): void {
  if (states.get(mediaId)?.failed !== true) return;
  asked.delete(mediaId);
  set(mediaId, IDLE);
  requestStill(mediaId);
}

/** A verified repair can be spent once only after an older issued draw failed. Manual Node NEXT retry stays separate. */
export function retryStillAfterRepair(mediaId: string): void {
  if (states.get(mediaId)?.failed !== true) return;
  const atIssue = issued.get(mediaId);
  if (atIssue === undefined || mediaReadyVersion(mediaId) <= atIssue) return;
  retryFailedStill(mediaId);
}

// This service lives for the page, like the queue/cache and the one bridge watcher, even with no thumbnail mounted.
subscribeMediaReady((mediaId) => {
  retryStillAfterRepair(mediaId);
});
