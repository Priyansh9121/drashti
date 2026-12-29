import { useSyncExternalStore } from 'react';
import { mediaUrl, STILL_WIDTH, stillUrl } from '../../../../shared/video-and-sound/media';
import { useEngine } from '../../engine/engine-store';
import { showUpNow31 } from '../../engine/show-up';
import { readPersisted, writePersisted } from '../../ui/panels/persist';
import { engineNow } from '../timer/clock';
import { handsOff } from '../warm-up/hands-off';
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
let made = 0;

/** Those a list asked for: each made once nobody presses or scrolls, and after what is asked for at once. */
const atLeisure = new Set<string>();

/** Stills to make again once nothing is up: black ones kept from before, and those that failed beside a show. */
const again = new Set<string>();
/** Kept stills to look at once nothing is up, and those looked at (or made) since the page opened. */
const toLookAt = new Set<string>();
const lookedAt = new Set<string>();
/** Those being made again whose old still stands until the new one is there. */
const replacing = new Set<string>();
/** How often each was made again by itself: a file that has no picture is left alone after a few times. */
const triedAgain = new Map<string, number>();
const TRIES_AGAIN = 3;

/** The videos whose black still was made again, on this computer: one that is black throughout is read once, not at each start. */
const REDONE = 'stills-made-again';
const REDONE_MOST = 500;
const redone = (): string[] =>
  readPersisted(
    REDONE,
    [],
    (v): v is string[] => Array.isArray(v) && v.every((id) => typeof id === 'string'),
  );

function set(mediaId: string, state: StillState): void {
  states.set(mediaId, state);
  for (const l of listeners) l();
}

export function refreshStill(mediaId: string): void {
  asked.add(mediaId);
  lookedAt.delete(mediaId);
  triedAgain.delete(mediaId);
  const kept = redone();
  if (kept.includes(mediaId))
    writePersisted(
      REDONE,
      kept.filter((id) => id !== mediaId),
    );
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

/** From this share of its pixels lit on, a frame is a picture: a title's few white words on black are one too. */
const LIT_ENOUGH = 0.01;
const LIT_FROM = 40;

/** The share of a drawn frame that is not black; 1 where the page may not read it. */
function litShare(ctx: CanvasRenderingContext2D, width: number, height: number): number {
  try {
    const { data } = ctx.getImageData(0, 0, width, height);
    let lit = 0;
    for (let i = 0; i < data.length; i += 4)
      if (Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) > LIT_FROM) lit++;
    return (lit * 4) / Math.max(1, data.length);
  } catch {
    return 1;
  }
}

/** Where a picture is looked for in a video that is still black at its usual place (shares of its length). */
const FURTHER_IN = [0.05, 0.15, 0.3, 0.5, 0.75] as const;
/** On a slow disk the lightest found by then is taken, well inside the 20 s a still may take (ms). */
const LOOKING_MS = 8000;

/**
 * One frame of the video, as a JPEG: a tenth of the way in, at most 2 s (the first frame is often black), or, black
 * there too, the first further in that is not, or the lightest there is.
 */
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
    const started = engineNow();
    ctx.drawImage(v, 0, 0, width, height);
    let best = litShare(ctx, width, height);
    if (best < LIT_ENOUGH && Number.isFinite(v.duration)) {
      let lightest = ctx.getImageData(0, 0, width, height);
      for (const share of FURTHER_IN) {
        const place = v.duration * share;
        if (place <= at) continue;
        if (engineNow() - started > LOOKING_MS) break;
        const there = once(v, 'seeked', signal);
        v.currentTime = place;
        await there;
        ctx.drawImage(v, 0, 0, width, height);
        const lit = litShare(ctx, width, height);
        if (lit <= best) continue;
        best = lit;
        lightest = ctx.getImageData(0, 0, width, height);
        if (best >= LIT_ENOUGH) break;
      }
      ctx.putImageData(lightest, 0, 0);
    }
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

/** No still came: the one it was to replace stays; else it has none, and beside a show it is tried again after it. */
function notMade(mediaId: string, instead: boolean): void {
  if (!instead || states.get(mediaId)?.failed === true) set(mediaId, { version: 0, failed: true });
  if (showUpNow31()) makeAgain(mediaId);
}

/** Make this still again as soon as nothing is up, a few times at most. */
function makeAgain(mediaId: string): void {
  const times = triedAgain.get(mediaId) ?? 0;
  if (times >= TRIES_AGAIN || replacing.has(mediaId) || again.has(mediaId)) return;
  triedAgain.set(mediaId, times + 1);
  again.add(mediaId);
  goOn();
}

/** What waited for the show to be over. */
function goOn(): void {
  if ((again.size === 0 && toLookAt.size === 0) || showUpNow31()) return;
  for (const mediaId of again) {
    asked.add(mediaId);
    replacing.add(mediaId);
    atLeisure.add(mediaId);
  }
  again.clear();
  void goThrough();
}

/** Whether a kept still is black, as those made before alpha.33 may be: a better one takes its place. */
async function lookAt(mediaId: string): Promise<void> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = stillUrl(mediaId, states.get(mediaId)?.version);
  try {
    await img.decode();
  } catch {
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, img.naturalWidth);
  canvas.height = Math.max(1, img.naturalHeight);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(img, 0, 0);
  if (litShare(ctx, canvas.width, canvas.height) < LIT_ENOUGH && !redone().includes(mediaId))
    makeAgain(mediaId);
}

/** A kept still is drawn in a thumbnail: looked at once, when nothing is up. */
export function stillShown(mediaId: string): void {
  if (lookedAt.has(mediaId)) return;
  lookedAt.add(mediaId);
  toLookAt.add(mediaId);
  goOn();
}

/** A thumbnail of a video that has no still comes up: its file may be another by now (converted, or let go of). */
export function stillWantedAgain(mediaId: string): void {
  if (states.get(mediaId)?.failed === true) makeAgain(mediaId);
}

let going = false;
/** What can wait, one at a time: a list that has just come, or is scrolled, has nothing made beside it (alpha.33). */
async function goThrough(): Promise<void> {
  if (going) return;
  going = true;
  while (atLeisure.size > 0 || (toLookAt.size > 0 && !showUpNow31())) {
    await handsOff();
    const [kept] = toLookAt;
    if (kept !== undefined && !showUpNow31()) {
      toLookAt.delete(kept);
      await lookAt(kept);
      continue;
    }
    const [mediaId] = atLeisure;
    if (mediaId === undefined) continue;
    atLeisure.delete(mediaId);
    queue.push(mediaId);
    await drain();
  }
  going = false;
}

let draining: Promise<void> | null = null;
function drain(): Promise<void> {
  if (draining) return draining;
  const work = makeAll();
  if (making) draining = work;
  return work;
}

/** Said within the loop itself: one asked for as it ends is never left lying. */
let making = false;
async function makeAll(): Promise<void> {
  making = true;
  for (let mediaId = queue.shift(); mediaId !== undefined; mediaId = queue.shift()) {
    const instead = replacing.has(mediaId);
    // Only for the eye of whoever looks at a list: it waits behind the show, which may have begun meanwhile.
    if (instead && showUpNow31()) {
      replacing.delete(mediaId);
      again.add(mediaId);
      continue;
    }
    const generation = mediaReadyVersion(mediaId);
    issued.set(mediaId, generation);
    try {
      const jpeg = await timedStill(mediaId, generation);
      const saved = await window.drashti.media.saveStill(mediaId, jpeg);
      if (saved.ok) {
        lookedAt.add(mediaId);
        if (instead) writePersisted(REDONE, [...redone(), mediaId].slice(-REDONE_MOST));
        set(mediaId, { version: ++made, failed: false });
      } else notMade(mediaId, instead);
    } catch {
      notMade(mediaId, instead);
    }
    replacing.delete(mediaId);
    // A repair may have arrived while this old draw/save was pending and while its thumbnail was unmounted.
    retryStillAfterRepair(mediaId);
  }
  making = false;
  draining = null;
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

/**
 * A thumbnail found no still for this video: make one (at most once per file while Drashti runs). `version` is that of
 * the still it asked for: where that is the newest, made or named anew since, its file is another now and has none yet.
 * `inList`: it can wait until the list stands (goThrough).
 */
export function requestStill(mediaId: string, version = 0, inList = false): void {
  const waits = atLeisure.has(mediaId);
  if (waits && !inList) {
    atLeisure.delete(mediaId);
    queue.push(mediaId);
    void drain();
    return;
  }
  if (version > 0 && version === states.get(mediaId)?.version && !waits && !queue.includes(mediaId)) {
    const times = triedAgain.get(mediaId) ?? 0;
    if (times >= TRIES_AGAIN) return;
    triedAgain.set(mediaId, times + 1);
    asked.delete(mediaId);
  }
  if (asked.has(mediaId)) return;
  asked.add(mediaId);
  if (inList) {
    atLeisure.add(mediaId);
    void goThrough();
    return;
  }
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

useEngine.subscribe(goOn);
