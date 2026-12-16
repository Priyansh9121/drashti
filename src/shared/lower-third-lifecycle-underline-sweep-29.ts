import { WORD_CROSSFADE_29, type LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item underline-sweep (sha256 1af8c80e…). */
export const UNDERLINE_SWEEP_LIFECYCLE: LifecycleSpec = {
  id: 'underline-sweep',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'accent+flare',
    op: 'underlineToDash',
    keys: [
      [0, 0],
      [189, 0.72],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.underline',
    op: 'baselineAnchorMorph',
    keys: [
      [0, 0],
      [270, 0.76],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'underlineDashTravel',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.72 keyframe (189 ms) ends the shortening; the remaining dash fades over the rest. */
export const UNDERLINE_SHORTEN_END = 0.72;
/** NOT AUTHORED: length of the one remaining dash (fraction of the underline). */
export const UNDERLINE_DASH_FRACTION = 0.08;
/** The dim level reuses the JSON's authored loopOpacityMax (0.1) for "one remaining dim dash". */
export const UNDERLINE_DIM_OPACITY = WORD_CROSSFADE_29.loopOpacityMax;
/** NOT AUTHORED: length of the travelling light dash (fraction of the underline). */
export const UNDERLINE_TRAVEL_LENGTH = 0.1;
