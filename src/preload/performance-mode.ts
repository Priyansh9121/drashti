import { gpuKindFrom, performanceModeFrom } from '../shared/screens/capability-profile';

/*
 * How Main tells a page to draw (alpha.29, sc-plow; shared/screens/capability-profile.ts): its window's argument, put on
 * <html> as data-perf-mode the moment the parser makes it, so the page's own code (render/warm-up/capability.ts) reads it
 * before anything is drawn; with it, on an 'auto' page made once Chromium had said, Main's word on the GPU Chromium
 * draws with (data-perf-gpu, from its GPU info). A page Main gave no word to is left as it is: it draws as it always
 * has.
 */

/** <html>, as far as this needs it (the preload has no DOM types). */
export interface PerformanceModeRoot {
  dataset: Record<string, string | undefined>;
}

/** Mark <html> with Main's word (`argv`: the page's process's arguments); false where Main said none. */
export function markPerformanceMode(root: PerformanceModeRoot, argv: readonly string[]): boolean {
  const mode = performanceModeFrom(argv);
  if (mode === null) return false;
  root.dataset['perfMode'] = mode;
  const gpu = gpuKindFrom(argv);
  if (gpu !== null) root.dataset['perfGpu'] = gpu;
  return true;
}
