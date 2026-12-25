import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Whether output pages skip their warm-up (O47, sc-review-2): such pages never say an end, so they take no turn among
 * the others (outputs-warm.ts). As loadPage decides it: a held warm-up's test modes still warm; translated, or the
 * test switch, skips (sc-rvmaxk-2: with no unit, ignoring the hold or the translation passed every test).
 */

const now = vi.hoisted((): { translated: boolean; packaged: boolean; switches: Record<string, string> } => ({
  translated: false,
  packaged: false,
  switches: {},
}));
vi.mock('electron', () => ({
  app: {
    get runningUnderARM64Translation() {
      return now.translated;
    },
  },
}));
vi.mock('../app/switches', () => ({
  packaged: () => now.packaged,
  sw: (name: string) => now.switches[name],
}));
vi.mock('../security/ipc-authority', () => ({ assignIpcPage: vi.fn() }));

import { pagesSkipWarmUp } from './renderer';

describe('output pages skip their warm-up (O47)', () => {
  beforeEach(() => {
    now.translated = false;
    now.packaged = false;
    now.switches = {};
  });

  it('neither translated nor told to: they warm up', () => {
    expect(pagesSkipWarmUp()).toBe(false);
  });

  it('translated (an Intel build under Rosetta, x64 under Windows’ emulation): they skip it, packaged too', () => {
    now.translated = true;
    expect(pagesSkipWarmUp()).toBe(true);
    now.packaged = true;
    expect(pagesSkipWarmUp()).toBe(true);
  });

  it('the test switch: they skip it, never in a packaged Drashti', () => {
    now.switches = { DRASHTI_TEST_SKIP_WARM_UP: '1' };
    expect(pagesSkipWarmUp()).toBe(true);
    now.packaged = true;
    expect(pagesSkipWarmUp()).toBe(false);
  });

  it('a held warm-up’s test modes warm up, translated or told to skip', () => {
    now.translated = true;
    now.switches = { DRASHTI_TEST_HOLD_WARM_UP: '1', DRASHTI_TEST_SKIP_WARM_UP: '1' };
    expect(pagesSkipWarmUp()).toBe(false);
    now.switches = { DRASHTI_TEST_GPU_SAID: 'late', DRASHTI_TEST_SKIP_WARM_UP: '1' };
    expect(pagesSkipWarmUp()).toBe(false);
  });
});
