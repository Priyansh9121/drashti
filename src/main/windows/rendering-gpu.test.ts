import { afterEach, describe, expect, it } from 'vitest';
import { forgetRenderingGpu, readRenderingGpu, renderingGpuNow } from './rendering-gpu';

/*
 * The GPU Chromium draws with, as Main reads it from Chromium's GPU info (B011): a Mac's 'complete' info only, kept
 * and said once each time it changes. The GPU-info blobs for each Mac are in shared/screens/capability-profile.test.ts.
 */

/** A 16" MacBook Pro 2019's GPU info, Chromium drawing on the GPU marked active. */
const macBookPro = (active: 'intel' | 'amd') => ({
  gpuDevice: [
    { active: active === 'intel', vendorId: 0x8086, deviceId: 0x3e9b, gpuPreference: 2 },
    { active: active === 'amd', vendorId: 0x1002, deviceId: 0x7340, gpuPreference: 3 },
  ],
});

function chromium(answers: unknown[]) {
  const asked: string[] = [];
  const lines: string[] = [];
  return {
    asked,
    lines,
    deps: {
      platform: 'darwin' as NodeJS.Platform,
      gpuInfo: (kind: 'complete') => {
        asked.push(kind);
        const answer = answers.shift();
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
      },
      log: (line: string) => lines.push(line),
    },
  };
}

afterEach(() => {
  forgetRenderingGpu();
});

describe('the GPU Chromium draws with, from its GPU info (Main)', () => {
  it('a Mac: its complete GPU info, the GPU marked active, said once until it changes', async () => {
    const c = chromium([macBookPro('intel'), macBookPro('intel'), macBookPro('amd')]);
    expect(renderingGpuNow()).toBeNull();
    expect(await readRenderingGpu(c.deps)).toEqual({
      kind: 'intel-integrated',
      vendorId: 0x8086,
      deviceId: 0x3e9b,
      of: 2,
    });
    await readRenderingGpu(c.deps);
    expect(c.lines).toEqual([
      'Graphics: Chromium draws with GPU 0x8086:0x3e9b (intel-integrated), of 2 listed',
    ]);
    expect((await readRenderingGpu(c.deps))?.kind).toBe('discrete');
    expect(renderingGpuNow()?.vendorId).toBe(0x1002);
    expect(c.lines).toHaveLength(2);
    expect(c.asked).toEqual(['complete', 'complete', 'complete']);
  });

  it('off a Mac: never asks (WebGL’s word on each page is all there is, as before)', async () => {
    for (const platform of ['win32', 'linux'] as const) {
      const c = chromium([macBookPro('amd')]);
      expect(await readRenderingGpu({ ...c.deps, platform })).toBeNull();
      expect(c.asked).toEqual([]);
      expect(c.lines).toEqual([]);
    }
    expect(renderingGpuNow()).toBeNull();
  });

  it('an answer naming no GPU, a failed one or a slow one keeps what was known, said once', async () => {
    const c = chromium([macBookPro('intel'), { gpuDevice: [] }, new Error('GPU process gone')]);
    await readRenderingGpu(c.deps);
    expect((await readRenderingGpu(c.deps))?.kind).toBe('intel-integrated');
    expect((await readRenderingGpu(c.deps))?.kind).toBe('intel-integrated');
    expect(c.lines.at(-1)).toBe('Graphics: Chromium’s GPU info could not be read (GPU process gone)');
    const slow = chromium([]);
    const never = { ...slow.deps, gpuInfo: () => new Promise<unknown>(() => undefined), timeoutMs: 5 };
    expect((await readRenderingGpu(never))?.kind).toBe('intel-integrated');
    expect(slow.lines).toEqual([
      'Graphics: Chromium’s GPU info could not be read (not answered within 5 ms)',
    ]);
  });

  it('never read: nothing known, nothing said wrong', async () => {
    const c = chromium([{ gpuDevice: [] }]);
    expect(await readRenderingGpu(c.deps)).toBeNull();
    expect(c.lines).toEqual(['Graphics: Chromium’s GPU info names no GPU it draws with']);
  });
});
