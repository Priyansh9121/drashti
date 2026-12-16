import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { forgetRenderingGpu, gpuInfoUpdated, READ_ECHO_MS, renderingGpuNow } from './rendering-gpu';

/*
 * sc-secrev's review of B011: asking Chromium for its complete GPU info makes it say its GPU info again, one
 * 'gpu-info-update' for each ask (measured in the built app on an M5: 60,661 updates in 8 s, Main at more than a whole
 * core, in 'auto' only). Main's handler (index.ts: gpuInfoUpdated) must not read on that update, or each read starts
 * the next for as long as Drashti runs. A stand-in for Electron's app, answering as Chromium does: the update first or
 * the answer first.
 */

const appleM5 = { gpuDevice: [{ vendorId: 0x106b, deviceId: 0, active: true }] };

function electron(order: 'update first' | 'answer first', clock: () => number = Date.now) {
  const app = new EventEmitter();
  let asked = 0;
  const deps = {
    platform: 'darwin' as NodeJS.Platform,
    now: clock,
    gpuInfo: () => {
      asked += 1;
      return new Promise<unknown>((resolve) => {
        setImmediate(() => {
          if (order === 'update first') app.emit('gpu-info-update');
          resolve(appleM5);
          if (order === 'answer first') setImmediate(() => app.emit('gpu-info-update'));
        });
      });
    },
    log: () => undefined,
  };
  // As index.ts installs it.
  app.on('gpu-info-update', () => {
    void gpuInfoUpdated(deps);
  });
  return { app, deps, asked: () => asked };
}

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => {
  forgetRenderingGpu();
});

describe('a read of Chromium’s GPU info never sets off the next (sc-secrev, B011)', () => {
  for (const order of ['update first', 'answer first'] as const)
    it(`${order}: one update from Chromium, one read, however long Drashti runs`, async () => {
      const e = electron(order);
      e.app.emit('gpu-info-update');
      await settle(200);
      expect(e.asked()).toBe(1);
      expect(renderingGpuNow()?.kind).toBe('apple');
    });

  it('an update of Chromium’s own once the quiet time is over is read, as before', async () => {
    let now = 1_000_000;
    const e = electron('update first', () => now);
    e.app.emit('gpu-info-update');
    await settle(50);
    expect(e.asked()).toBe(1);
    now += READ_ECHO_MS - 1;
    e.app.emit('gpu-info-update');
    await settle(50);
    expect(e.asked()).toBe(1);
    now += 2;
    e.app.emit('gpu-info-update');
    await settle(50);
    expect(e.asked()).toBe(2);
  });

  it('off a Mac: never reads', () => {
    const e = electron('update first');
    expect(gpuInfoUpdated({ ...e.deps, platform: 'win32' })).toBeNull();
    expect(gpuInfoUpdated({ ...e.deps, platform: 'linux' })).toBeNull();
    expect(e.asked()).toBe(0);
  });
});
