import { afterEach, describe, expect, it, vi } from 'vitest';
import { GPU_QUEUE_WAIT_MS, gpuQueueThrough } from './gpu-queue';

/* The LIVE warm-up's wait for the GPU's queue (alpha.31): a worker's, never the page's, and never for ever. */

class StandIn {
  static made: StandIn[] = [];
  onmessage: (() => void) | null = null;
  onerror: (() => void) | null = null;
  terminate = vi.fn();
  constructor() {
    StandIn.made.push(this);
  }
}

describe('the GPU’s queue got through without holding the page (alpha.31)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    StandIn.made = [];
  });

  const asked = () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', StandIn);
    const over = vi.fn();
    void gpuQueueThrough().then(over);
    return { over, worker: StandIn.made[0] };
  };

  it('is over as the worker has read its canvas back, not before, and lets the worker go', async () => {
    const { over, worker } = asked();
    await vi.advanceTimersByTimeAsync(GPU_QUEUE_WAIT_MS - 1);
    expect(over).not.toHaveBeenCalled();
    worker?.onmessage?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(over).toHaveBeenCalledTimes(1);
    expect(worker?.terminate).toHaveBeenCalledTimes(1);
  });

  it('is over at its limit, and at once where the worker fails or cannot be made', async () => {
    const limit = asked();
    await vi.advanceTimersByTimeAsync(GPU_QUEUE_WAIT_MS);
    expect(limit.over).toHaveBeenCalledTimes(1);
    StandIn.made = [];
    const failed = asked();
    failed.worker?.onerror?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(failed.over).toHaveBeenCalledTimes(1);
    vi.stubGlobal('Worker', function none() {
      throw new Error('no worker');
    });
    await expect(gpuQueueThrough()).resolves.toBeUndefined();
    vi.stubGlobal('Worker', undefined);
    await expect(gpuQueueThrough()).resolves.toBeUndefined();
  });
});
