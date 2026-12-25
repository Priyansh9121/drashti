import { laterPiece } from '../../later-piece';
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

/**
 * The backends, once loaded (null before), and what loads them, once. A failed load fails each effect that waited for
 * it; they are asked for again by themselves, and by the next effect.
 */
export const { now: threeBackendsNow, load: loadThreeBackends } = laterPiece<ThreeBackends>(
  () => import('./three-backends'),
);
