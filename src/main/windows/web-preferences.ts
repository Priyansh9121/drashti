import { join } from 'node:path';
import {
  gpuArg,
  performanceArg,
  performanceModeFor,
  type PerformanceMode,
} from '../../shared/capability-profile';
import { packaged, sw } from '../switches';
import { renderingGpuNow } from './rendering-gpu';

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
 * A page's arguments on how to draw: Main's word, and on an 'auto' page, once Chromium's GPU info has said (a Mac's:
 * rendering-gpu.ts), the GPU Chromium draws with.
 */
function performanceArguments(): string[] {
  const mode = performanceMode();
  const gpu = mode === 'auto' ? renderingGpuNow() : null;
  return gpu ? [performanceArg(mode), gpuArg(gpu.kind)] : [performanceArg(mode)];
}

/**
 * webPreferences shared by every window: isolated, sandboxed, no Node; and no Developer Tools in a packaged Drashti
 * (the owner's item 9, ELEC1-A), whatever opens them. A development run keeps them. Each page is told how to draw
 * (its arguments, read by the preload onto <html>: preload/performance-mode.ts).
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
    additionalArguments: performanceArguments(),
  };
}
