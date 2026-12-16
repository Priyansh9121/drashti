import type { LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item ribbon-unfold (sha256 203a6a74…). */
export const RIBBON_UNFOLD_LIFECYCLE: LifecycleSpec = {
  id: 'ribbon-unfold',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel',
    op: 'foldToLeadingEdge',
    keys: [
      [0, 0],
      [189, 0.76],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.edge+to.panel',
    op: 'edgeUnfold',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'thicknessHighlight',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.76 keyframe (189 ms) ends the fold; the resulting line fades over the remainder. */
export const RIBBON_FOLD_END = 0.76;
/** The reviewed entry's own narrow-edge start width (panel sx 0.06 at the start of the unfold). */
export const RIBBON_EDGE_SX = 0.06;
/** NOT AUTHORED: the "low opacity" of the folded edge line. */
export const RIBBON_EDGE_LOW_OPACITY = 0.3;
/** NOT AUTHORED: length of the reflection running up the thickness edge (fraction). */
export const RIBBON_UNFOLD_DASH_LENGTH = 0.12;
