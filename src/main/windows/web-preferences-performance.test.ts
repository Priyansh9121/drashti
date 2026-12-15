import { afterEach, describe, expect, it, vi } from 'vitest';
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
    run.switches = { DRASHTI_SELFTEST: 'performance', DRASHTI_PERF_PROFILE: 'auto' };
    expect(performanceMode()).toBe('auto');
  });

  it('keeps every page isolated and sandboxed', () => {
    expect(secureWebPreferences()).toMatchObject({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    });
  });
});
