/*
 * What a frame of the unseen warm-up costs the graphics chip (alpha.33). The page's own time says nothing: it hands its
 * drawing on and goes on at once. So a worker of its own reads one pixel back after each frame
 * (render/lower-third/max/gpu-queue-worker.ts), which waits for all that was queued before it, in the page's place.
 */

/** A chip that never answers is waited for no longer. */
const ANSWER_WITHIN_MS = 5000;

export interface ChipCost {
  /** Resolves once the chip has done all that it was given by now. */
  through: () => Promise<void>;
  end: () => void;
}

export function chipCost(): ChipCost {
  let worker: Worker | null = null;
  let answered: () => void = () => undefined;
  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('../lower-third/max/gpu-queue-worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = () => {
        answered();
      };
      worker.onerror = () => {
        worker = null;
        answered();
      };
    } catch {
      worker = null;
    }
  }
  return {
    through: () =>
      new Promise((resolve) => {
        if (!worker) {
          resolve();
          return;
        }
        // eslint-disable-next-line no-restricted-syntax -- only paces the unseen warm-up: it decides no frame
        const limit = setTimeout(resolve, ANSWER_WITHIN_MS);
        answered = () => {
          clearTimeout(limit);
          resolve();
        };
        worker.postMessage(null);
      }),
    end: () => {
      worker?.terminate();
      worker = null;
      answered();
    },
  };
}
