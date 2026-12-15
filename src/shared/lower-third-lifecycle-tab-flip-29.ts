import type { LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item tab-flip (sha256 22bd9170…). */
export const TAB_FLIP_LIFECYCLE: LifecycleSpec = {
  id: 'tab-flip',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel+accent',
    op: 'peelThenHinge',
    keys: [
      [0, 0],
      [189, 0.7],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.hinge+to.accent',
    op: 'hingeFaceExchange',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'hingeFaceReflection',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.7 keyframe (189 ms) ends the peel; the tab hinges over the remainder. */
export const TAB_FLIP_PEEL_END = 0.7;
/** The reviewed entry's own tab hinge: rotates about the tab's top-left from -90 deg. */
export const TAB_FLIP_HINGE_ORIGIN = '0% 0%';
export const TAB_FLIP_HINGE_DEG = -90;
/** NOT AUTHORED: the JSON says "less than one degree"; this is the peak apparent tilt (deg). */
export const TAB_FLIP_REFLECTION_TILT_DEG = 0.8;
/** NOT AUTHORED: width of the narrow reflected face (fraction of the tab face). */
export const TAB_FLIP_REFLECTION_WIDTH = 0.2;
