import { availableParallelism, totalmem } from 'node:os';
import { join } from 'node:path';
import {
  gpuArg,
  performanceArg,
  performanceModeFor,
  profileFor,
  readCapability,
  type CapabilityInputs,
  type CapabilityProfile,
  type PerformanceMode,
} from '../../shared/screens/capability-profile';
import { packaged, sw } from '../app/switches';
import { renderingGpuNow } from './rendering-gpu';

export const preloadPath = (): string => join(__dirname, '../preload/index.js');

/**
 * How Main tells each page to draw (alpha.29, sc-plow; shared/screens/capability-profile.ts): a packaged Drashti's pages read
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

/** Memory as Chromium tells it to a page: the nearest power of two, in GB. */
function memoryAsPagesHear(): number {
  const gb = totalmem() / 2 ** 30;
  const under = 2 ** Math.floor(Math.log2(gb));
  return gb - under <= under / 2 ? under : under * 2;
}

/**
 * This computer by the pages' own rule, from what Main holds anyway (alpha.31: whether a light is waited for as a token
 * is taken): Chromium's word on the chip, the GPU it draws with (a Mac's), the cores and the memory. Nothing is asked of
 * Chromium for it, and what a page reads is not kept, so an Intel chip on Windows, which only WebGL names, counts here
 * by the cores and memory alone.
 */
export function profileHere(chip: CapabilityInputs['chip']): CapabilityProfile {
  const gpu = renderingGpuNow();
  return profileFor(performanceMode(), () =>
    readCapability({
      chip,
      webgl: null,
      ...(gpu ? { gpuSaid: gpu.kind } : {}),
      cores: availableParallelism(),
      memoryGb: memoryAsPagesHear(),
    }),
  );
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
