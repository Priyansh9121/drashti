import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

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

const ops: LifecycleOps<undefined> = {
  // peelThenHinge: first the plate peels towards its tab (clips away to the tab side) and clears; only then
  // the empty tab turns upward on its own hinge as the last piece, fading as it goes.
  out: (value) => {
    const peel = clamp01(value / TAB_FLIP_PEEL_END);
    const hinge = clamp01((value - TAB_FLIP_PEEL_END) / (1 - TAB_FLIP_PEEL_END));
    return {
      parts: {
        panel: { cl: `inset(0 ${(100 * peel).toFixed(3)}% 0 0)`, op: 1 },
        accent: { r: TAB_FLIP_HINGE_DEG * hinge, org: TAB_FLIP_HINGE_ORIGIN, op: 1 - hinge, kind: 'tab' },
      },
      dashes: [],
      metrics: { peel, hinge },
    };
  },
  // hingeFaceExchange: the hinge point stays put (fixed origin); the empty tab face turns once about it
  // (scaleX through -1 = the face is seen from behind half way), and the new ground replaces the old one
  // beneath the fixed word faces (old ground stays opaque underneath while the new one comes up).
  takeover: (value) => ({
    parts: {
      panel: { op: 1 },
      accent: { sx: Math.cos(Math.PI * value), org: TAB_FLIP_HINGE_ORIGIN, op: 1, kind: 'tab' },
      toPanel: { op: value },
    },
    dashes: [],
    metrics: { faceTurn: Math.cos(Math.PI * value), showingNewFace: value >= 0.5 ? 1 : 0, hingeVisible: 1 },
  }),
  // hingeFaceReflection: only a narrow reflected face of the tab changes apparent tilt by under one degree.
  loop: (value) => {
    const half = TAB_FLIP_REFLECTION_WIDTH / 2;
    const at = lerp(half, 1 - half, value);
    return {
      parts: { accent: { r: TAB_FLIP_REFLECTION_TILT_DEG * value, org: TAB_FLIP_HINGE_ORIGIN, kind: 'tab' } },
      dashes: [{ part: 'accent.face', from: at - half, to: at + half, opacity: dashOpacity(value) }],
      metrics: { tilt: TAB_FLIP_REFLECTION_TILT_DEG * value },
    };
  },
};
export const tabFlipSnapshot = (phase: LifecyclePhase, tMs: number) =>
  buildLifecycleSnapshot(TAB_FLIP_LIFECYCLE, ops, phase, tMs, undefined);
