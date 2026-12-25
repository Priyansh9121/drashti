/*
 * Loads that a page does not need for its first frame, asked for once it has drawn that frame and is idle (sc-pstart,
 * for the owner's older Intel Macs): the template designs (template-designs.ts) and the lower third's drawing
 * (lower-third-drawing-load.ts).
 */

/** How long a load waits for an idle moment at most, on a page that is never idle (as render/letters/studio-fonts.ts). */
const IDLE_WAIT_MS = 200;
/** How long a warm-up that waits for a load waits for frames at most (a window not yet shown draws none). */
const NO_FRAMES_MS = 1000;

/**
 * `run` once this page has drawn the frame it is drawing now (two frames on) and then is idle (IDLE_WAIT_MS at most);
 * with `noFramesMs`, also that long after asked should no frame come. Its cancel.
 */
export function onceDrawnAndIdle(run: () => void, noFramesMs?: number): () => void {
  let gone = false;
  let first = 0;
  let second = 0;
  let idle: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    gone = true;
    cancelAnimationFrame(first);
    cancelAnimationFrame(second);
    if (idle !== null) cancelIdleCallback(idle);
    if (timer !== null) clearTimeout(timer);
  };
  const go = () => {
    if (gone) return;
    cancel();
    run();
  };
  first = requestAnimationFrame(() => {
    second = requestAnimationFrame(() => {
      if (typeof requestIdleCallback === 'function')
        // eslint-disable-next-line no-restricted-syntax -- only paces when a chunk is asked for: no frame waits on it
        idle = requestIdleCallback(go, { timeout: IDLE_WAIT_MS });
      else go();
    });
  });
  // eslint-disable-next-line no-restricted-syntax -- only when frames never come: it starts a load, it decides no frame
  if (noFramesMs !== undefined) timer = setTimeout(go, noFramesMs);
  return cancel;
}

/**
 * For a warm-up that needs what `load` brings before it draws: `load` asked for once the page has drawn and is idle,
 * or NO_FRAMES_MS after at most in a window that draws no frames (not yet shown). Resolves once it has loaded, or
 * could not; at once where there are no frames to wait for.
 */
export function loadOnceDrawnAndIdle(load: () => Promise<unknown>): Promise<void> {
  const done = (): Promise<void> =>
    load().then(
      () => undefined,
      () => undefined,
    );
  if (typeof requestAnimationFrame !== 'function') return done();
  return new Promise((resolve) => {
    onceDrawnAndIdle(() => {
      void done().then(resolve);
    }, NO_FRAMES_MS);
  });
}
