import { create } from 'zustand';
import type { DrashtiBridge } from '../../../../shared/bridge/bridge';

/*
 * On a node (Session 13), a screen can ask for a picture or video before
 * its copy has arrived, and be told it is not there (Main could not be
 * reached, say). When the copy lands later, the node says so: each file's
 * count goes up, and whatever draws it loads it again. Main's verified repairs
 * use a separate generation for failed-only recovery: they never change the
 * legacy arrival key of a healthy audience decoder.
 */

const useAttempts = create<Record<string, number>>(() => ({}));

type ReadyListener = (mediaId: string, generation: number) => void;
const readyListeners = new Set<ReadyListener>();
const readyVersions = new Map<string, number>();

/** The latest verified copy/repair generation for this file on this page, retained with its cache lifetime. */
export function mediaReadyVersion(mediaId: string): number {
  return readyVersions.get(mediaId) ?? 0;
}

/** Page services share the existing watcher; subscribing does not add another bridge listener. */
export function subscribeMediaReady(listener: ReadyListener): () => void {
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

let watching = false;

/** Follow verified node arrivals or Main repairs once per page, before its thumbnails start. */
export function watchMediaReady(): void {
  if (watching) return;
  watching = true;
  const bridge = (globalThis as { drashti?: DrashtiBridge }).drashti;
  bridge?.output.onMediaReady((mediaId, kind) => {
    const generation = mediaReadyVersion(mediaId) + 1;
    readyVersions.set(mediaId, generation);
    // Default/Node arrivals retain their exact old counter; Main repairs leave healthy legacy players alone.
    if (kind !== 'repair') useAttempts.setState((s) => ({ [mediaId]: (s[mediaId] ?? 0) + 1 }));
    for (const listener of [...readyListeners]) listener(mediaId, generation);
  });
}

/** How many times this file's copy has landed since the page opened (a key that changes when it does). */
export function useMediaAttempt(mediaId: string): number {
  return useAttempts((s) => s[mediaId] ?? 0);
}

/*
 * A GPU process that stops (Sessions 31–36, ROB-5) takes with it the decoders of the videos playing: macOS
 * and Windows decode H.264 there, and each such video fails ("video decode error"). Chromium starts another
 * GPU process by itself, and Main says so: each video that failed loads again (a new address, as Chromium
 * keeps a failed one in mind for a while) and plays from the engine's time, as it would have.
 */

const useGpu = create<{ restarts: number }>(() => ({ restarts: 0 }));

let watchingGpu = false;

/** Follow Main's word that the GPU process started again (once per page). */
export function watchGpuRestarts(): void {
  if (watchingGpu) return;
  watchingGpu = true;
  const bridge = (globalThis as { drashti?: DrashtiBridge }).drashti;
  bridge?.output.onGpuRestarted(() => {
    useGpu.setState((s) => ({ restarts: s.restarts + 1 }));
  });
}

/** How many times the GPU process has started again since the page opened. */
export function useGpuRestarts(): number {
  return useGpu((s) => s.restarts);
}
