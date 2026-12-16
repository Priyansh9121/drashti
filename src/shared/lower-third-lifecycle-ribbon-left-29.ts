import type { LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item ribbon-left (sha256 d250226b…). */
export const RIBBON_LEFT_LIFECYCLE: LifecycleSpec = {
  id: 'ribbon-left',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel+accent',
    op: 'tailCurlToStrip',
    keys: [
      [0, 0],
      [189, 0.65],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.seam+to.panel',
    op: 'surfaceExchange',
    keys: [
      [0, 0],
      [270, 0.7],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'ribbonEdgeHighlight',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.65 keyframe (189 ms) ends the curl; the remaining strip disappears over the rest. */
export const RIBBON_CURL_END = 0.65;
/** NOT AUTHORED: width of the "short edge strip" the tail curls into (px). Owner look decides. */
export const RIBBON_STRIP_PX = 12;
/** NOT AUTHORED: length of the travelling edge highlight (fraction of the ribbon edge). */
export const RIBBON_DASH_LENGTH = 0.1;
