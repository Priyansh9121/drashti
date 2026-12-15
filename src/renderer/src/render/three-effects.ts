import type * as Backends from './three-backends';

/**
 * three.js and the GPU effects' backends, loaded the first time a page needs one (sc-pstart, alpha.29). A page only
 * draws a GPU effect in an output's scope or an operator preview's (output-effect-session.ts's gate), with a graphics
 * chip, so the operator window, a phone's pages and the Lower Thirds studio started with ~0.9 MB of script they did not
 * use until then: on an older Mac, about a tenth of a second before each window could draw. The callers wait in their
 * own not-yet state until it has loaded (the transitions as while their pictures are captured, a Max volume as its
 * Pro version); an output's warm-up loads it before the show's first frame, as it makes every effect's pipelines.
 */
export type ThreeBackends = typeof Backends;

let loaded: ThreeBackends | null = null;
let loading: Promise<ThreeBackends> | null = null;

/** The backends, once loaded; null before. */
export function threeBackendsNow(): ThreeBackends | null {
  return loaded;
}

/** Loads them once (every later call shares the first): a failed load fails each effect that waited for it. */
export function loadThreeBackends(): Promise<ThreeBackends> {
  loading ??= import('./three-backends').then((backends) => (loaded = backends));
  return loading;
}
