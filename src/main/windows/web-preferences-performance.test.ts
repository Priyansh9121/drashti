import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetRenderingGpu, readRenderingGpu } from './rendering-gpu';
import { performanceMode, secureWebPreferences } from './web-preferences';

/*
 * Every window's page is told how to draw (sc-plow): a packaged Drashti's read their computer; development, the tests
 * and the self-tests draw as before unless they ask.
 */

const run = vi.hoisted((): { packaged: boolean; switches: Record<string, string | undefined> } => ({
  packaged: false,
  switches: {},
}));
vi.mock('../switches', () => ({
  packaged: () => run.packaged,
  sw: (name: string) => run.switches[name],
}));

afterEach(() => {
  run.packaged = false;
  run.switches = {};
  forgetRenderingGpu();
});

describe('how Main tells each page to draw', () => {
  it('a packaged Drashti: auto', () => {
    run.packaged = true;
    expect(performanceMode()).toBe('auto');
    expect(secureWebPreferences().additionalArguments).toEqual(['--drashti-performance=auto']);
  });

  it('development and the end-to-end tests: capable, as always, unless a test asks', () => {
    expect(secureWebPreferences().additionalArguments).toEqual(['--drashti-performance=capable']);
    run.switches = { DRASHTI_TEST_PERFORMANCE: 'auto' };
    expect(performanceMode()).toBe('auto');
    run.switches = { DRASHTI_TEST_PERFORMANCE: 'minimal' };
    expect(secureWebPreferences().additionalArguments).toEqual(['--drashti-performance=minimal']);
    run.switches = { DRASHTI_TEST_PERFORMANCE: 'turbo' };
    expect(performanceMode()).toBe('capable');
  });

  it('a self-test (the Performance check among them) measures what it always has, unless it asks', () => {
    run.packaged = true;
    run.switches = { DRASHTI_SELFTEST: 'performance' };
    expect(performanceMode()).toBe('capable');
    run.switches = { DRASHTI_SELFTEST: 'performance', DRASHTI_PERF_MODE: 'auto' };
    expect(performanceMode()).toBe('auto');
  });

  it('the Performance check’s trace folder (DRASHTI_PERF_PROFILE) never sets how its pages draw (sc-secrev S1)', () => {
    run.packaged = true;
    for (const folder of ['auto', 'light', 'minimal', 'capable', 'traces']) {
      run.switches = { DRASHTI_SELFTEST: 'performance', DRASHTI_PERF_PROFILE: folder };
      expect(performanceMode(), folder).toBe('capable');
      expect(secureWebPreferences().additionalArguments, folder).toEqual(['--drashti-performance=capable']);
    }
    // With both, the mode is DRASHTI_PERF_MODE's alone.
    run.switches = {
      DRASHTI_SELFTEST: 'performance',
      DRASHTI_PERF_PROFILE: 'light',
      DRASHTI_PERF_MODE: 'minimal',
    };
    expect(performanceMode()).toBe('minimal');
  });

  it('DRASHTI_PERF_MODE is honoured packaged only under the performance check (the DRASHTI_PERF_* rule); DRASHTI_TEST_PERFORMANCE never', async () => {
    const { honouredPackaged } = await vi.importActual<{
      honouredPackaged: (name: string, performance: boolean) => boolean;
    }>('../switches');
    expect(honouredPackaged('DRASHTI_PERF_MODE', true)).toBe(true);
    expect(honouredPackaged('DRASHTI_PERF_MODE', false)).toBe(false);
    expect(honouredPackaged('DRASHTI_TEST_PERFORMANCE', true)).toBe(false);
    expect(honouredPackaged('DRASHTI_TEST_PERFORMANCE', false)).toBe(false);
  });

  it('an auto page made once Chromium’s GPU info has said is told the GPU Chromium draws with; a pinned one never (B011)', async () => {
    await readRenderingGpu({
      platform: 'darwin',
      gpuInfo: () =>
        Promise.resolve({
          gpuDevice: [
            { active: false, vendorId: 0x1002, deviceId: 0x7340, gpuPreference: 3 },
            { active: true, vendorId: 0x8086, deviceId: 0x3e9b, gpuPreference: 2 },
          ],
        }),
      log: () => undefined,
    });
    run.packaged = true;
    expect(secureWebPreferences().additionalArguments).toEqual([
      '--drashti-performance=auto',
      '--drashti-gpu=intel-integrated',
    ]);
    for (const [mode, switches] of [
      ['capable', { DRASHTI_SELFTEST: 'performance' }],
      ['light', { DRASHTI_SELFTEST: 'performance', DRASHTI_PERF_MODE: 'light' }],
    ] as const) {
      run.switches = switches;
      expect(secureWebPreferences().additionalArguments, mode).toEqual([`--drashti-performance=${mode}`]);
    }
    run.packaged = false;
    run.switches = {};
    expect(secureWebPreferences().additionalArguments).toEqual(['--drashti-performance=capable']);
  });

  it('keeps every page isolated and sandboxed', () => {
    expect(secureWebPreferences()).toMatchObject({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    });
  });
});
