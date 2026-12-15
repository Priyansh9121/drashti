import { join } from 'node:path';
import { performanceArg, performanceModeFor, type PerformanceMode } from '../../shared/capability-profile';
import { packaged, sw } from '../switches';

export const preloadPath = (): string => join(__dirname, '../preload/index.js');

/**
 * How Main tells each page to draw (alpha.29, sc-plow; shared/capability-profile.ts): a packaged Drashti's pages read
 * their computer and adapt to it; development, the end-to-end tests and the self-tests draw as they always have,
 * unless a test asks (DRASHTI_TEST_PERFORMANCE) or the Performance check does (DRASHTI_PERF_MODE: never
 * DRASHTI_PERF_PROFILE, which names the check's trace folder).
 */
export function performanceMode(): PerformanceMode {
  return performanceModeFor({
    packaged: packaged(),
    selfTest: sw('DRASHTI_SELFTEST') !== undefined,
    perfAsk: sw('DRASHTI_PERF_MODE'),
    testAsk: sw('DRASHTI_TEST_PERFORMANCE'),
  });
}

/**
 * webPreferences shared by every window: isolated, sandboxed, no Node; and no Developer Tools in a packaged Drashti
 * (the owner's item 9, ELEC1-A), whatever opens them. A development run keeps them. Each page is told how to draw
 * (its argument, read by the preload onto <html>: preload/performance-mode.ts).
 */
export function secureWebPreferences(): Electron.WebPreferences {
  return {
    preload: preloadPath(),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    spellcheck: false,
    devTools: !packaged(),
    additionalArguments: [performanceArg(performanceMode())],
  };
}
