import type { LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item sidebar-rise (sha256 72b537fb…). */
export const SIDEBAR_RISE_LIFECYCLE: LifecycleSpec = {
  id: 'sidebar-rise',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel+accent',
    op: 'drainIntoRule',
    keys: [
      [0, 0],
      [189, 0.72],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.rule+to.panel',
    op: 'ruleHeightAndGroundMorph',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'ruleFootTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.72 keyframe (189 ms) ends the drain of the ground into the rule. */
export const SIDEBAR_DRAIN_END = 0.72;
/** The reviewed 'bar' ornament is 12 px wide; its small lower foot is taken as one bar width long. */
export const SIDEBAR_FOOT_PX = 12;
export const SIDEBAR_DASH_LENGTH = 0.12;
