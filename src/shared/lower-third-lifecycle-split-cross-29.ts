import type { LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item split-cross (sha256 d917e38d…). */
export const SPLIT_CROSS_LIFECYCLE: LifecycleSpec = {
  id: 'split-cross',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'overlapJoint',
    op: 'fourEdgeRelease',
    keys: [
      [0, 0],
      [189, 0.6],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.overlap+to.grounds',
    op: 'interlockMorph',
    keys: [
      [0, 0],
      [270, 0.78],
      [600, 1],
    ],
  },
  loop: {
    target: 'overlapJoint',
    op: 'jointCornerTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.6 keyframe (189 ms) ends the release; the four pieces fade over the remainder. */
export const SPLIT_CROSS_RELEASE_END = 0.6;
export const SPLIT_CROSS_EDGES = ['top', 'right', 'bottom', 'left'] as const;
/** NOT AUTHORED: piece length once released (fraction of its edge). */
export const SPLIT_CROSS_PIECE_LENGTH = 0.3;
/** NOT AUTHORED: the four pieces fade one after another, each over this much of the out track value. */
export const SPLIT_CROSS_PIECE_FADE = 0.1;
/** NOT AUTHORED: length of the corner-tracing dash (fraction of the joint contour). */
export const SPLIT_CROSS_DASH_LENGTH = 0.12;
