import { useEffect, useSyncExternalStore } from 'react';
import { loadOnceDrawnAndIdle, onceDrawnAndIdle } from './once-drawn-idle';

/**
 * A piece of what the screens draw with that a page's start does without, a chunk of its own (sc-pstart, for the
 * owner's older Intel Macs; tests/e2e/page-weight.spec.ts). Each page asks for it once it has drawn and is idle (200 ms
 * at most: a film leaves no idle moment), so it is there before it is first wanted.
 */
export function laterPiece<M extends object>(ask: () => Promise<M>) {
  let piece: M | null = null;
  let loading: Promise<M> | null = null;
  let asked = false;
  const heard = new Set<() => void>();

  /** The piece once loaded; null until then. */
  const now = (): M | null => piece;

  /** Called once it has loaded. Its removal. */
  const on = (listener: () => void): (() => void) => {
    heard.add(listener);
    return () => {
      heard.delete(listener);
    };
  };

  /**
   * Loads it (once; every later call shares the first). One that fails is asked for again by the next call: Safari then
   * asks the network, Chromium keeps the failure until the page is opened again, which a phone's page does once by
   * itself (web/recover-once.ts).
   */
  const load = (): Promise<M> => {
    loading ??= ask().then(
      (loaded) => {
        piece = loaded;
        for (const listener of [...heard]) listener();
        return loaded;
      },
      (error: unknown) => {
        loading = null;
        throw error;
      },
    );
    return loading;
  };

  /** Asks for it once this page has drawn and is idle (once a page; a later call does nothing). */
  const preload = (): void => {
    if (asked || loading || typeof requestAnimationFrame !== 'function') return;
    asked = true;
    onceDrawnAndIdle(() => {
      void load().catch(() => {
        asked = false;
      });
    });
  };

  /** For a warm-up that draws with it: asked for as `preload` does; resolves once it is loaded (or could not be). */
  const loadOnceDrawn = (): Promise<void> =>
    loading
      ? loading.then(
          () => undefined,
          () => undefined,
        )
      : loadOnceDrawnAndIdle(load);

  /**
   * The piece, or null until it is there: asked for at once with something up that draws with it (`up`; one that could
   * not load is asked for again by the next), else ahead.
   */
  const use = (up: unknown): M | null => {
    const there = useSyncExternalStore(on, now, now);
    useEffect(() => {
      if (there) return;
      if (up === null) preload();
      else void load().catch(() => undefined);
    }, [there, up]);
    return there;
  };

  return { now, on, load, preload, loadOnceDrawn, use };
}
