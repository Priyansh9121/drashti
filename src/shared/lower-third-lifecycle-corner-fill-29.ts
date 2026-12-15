import type { LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item corner-fill (sha256 5675c5b4…). */
export const CORNER_FILL_LIFECYCLE: LifecycleSpec = {
  id: 'corner-fill',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel',
    op: 'triangularStripRelease',
    keys: [
      [0, 0],
      [189, 0.7],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.cornerUnion',
    op: 'polygonUnionMorph',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'panel.edge',
    op: 'diagonalJoinTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.7 keyframe (189 ms) ends the flattening; the strips fade over the remainder. */
export const CORNER_FILL_FLATTEN_END = 0.7;
/** The entry's own diagonal: k = 200 is the fully filled plate (polygon(0 0, k 0, k-100 100, 0 100)). */
export const CORNER_FILL_FULL_K = 200;
export const CORNER_FILL_STRIPS = 3;
/** NOT AUTHORED: length of the small light segment on the diagonal join (fraction). */
export const CORNER_FILL_DASH_LENGTH = 0.1;
