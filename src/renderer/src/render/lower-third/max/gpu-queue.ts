/*
 * The GPU's queue got through without holding the page (alpha.31). The LIVE picture's warm-up reads a canvas back as it
 * begins (WarmUp.tsx, makeStructurePicture), and the first read a page makes waits for every GPU job queued before it, a
 * hall screen's last frames among them (its warm-up is over by then: Main's outputs-warm.ts, settled). toBlob waits the
 * same, in its call. So a worker reads first, and waits in the page's place: the page's own read then takes a few ms.
 */

/** The longest it is waited for: the warm-up then begins as it did, whatever the queue holds. */
export const GPU_QUEUE_WAIT_MS = 15_000;

/** Resolves once the GPU has done what was queued by now, or cannot be asked; never rejects. */
export function gpuQueueThrough(): Promise<void> {
  if (typeof Worker === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    let worker: Worker | null = null;
    const over = () => {
      clearTimeout(timer);
      worker?.terminate();
      resolve();
    };
    // eslint-disable-next-line no-restricted-syntax -- only a limit on when the warm-up begins: it decides no frame
    const timer = setTimeout(over, GPU_QUEUE_WAIT_MS);
    try {
      worker = new Worker(new URL('./gpu-queue-worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = over;
      worker.onerror = over;
    } catch {
      over();
    }
  });
}
