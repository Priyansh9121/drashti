import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item hairline-centre (sha256 cace46a1…). */
export const HAIRLINE_CENTRE_LIFECYCLE: LifecycleSpec = {
  id: 'hairline-centre',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel',
    op: 'scaleY',
    keys: [
      [0, 1],
      [189, 0.28],
      [420, 0],
    ],
  },
  takeover: {
    target: 'shared.hairline+to.panel',
    op: 'splitHeightMorph',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'bilateralDash',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** Length of the tiny dash as a fraction of the hairline (the approved loop says only "tiny"). */
export const HAIRLINE_DASH_LENGTH = 0.04;

const ops: LifecycleOps<undefined> = {
  // scaleY: the two colour halves of the panel close vertically into the retained middle hairline.
  // The hairline (accent, sx 1) stays drawn; its centre is the panel's own vertical centre.
  out: (value) => ({
    parts: {
      panel: { sy: value, org: '50% 50%' },
      accent: { sx: 1, op: 1, kind: 'line' },
    },
    dashes: [],
    metrics: { panelScaleY: value },
  }),
  // splitHeightMorph: the existing hairline persists; the incoming plate is one band whose upper and lower
  // halves each grow outward from it (scaleY 0 -> 1 about the hairline's centre), so the plate is split in two.
  takeover: (value) => ({
    parts: {
      accent: { sx: 1, op: 1, kind: 'line' },
      toPanel: { sy: clamp01(value), org: '50% 50%', op: 1 },
    },
    dashes: [],
    metrics: { upperHeight: clamp01(value), lowerHeight: clamp01(value) },
  }),
  // bilateralDash: a tiny reflected dash leaves the centre (0.5), reaches both ends at value 1 and returns.
  loop: (value) => {
    const half = 0.5 * value;
    const o = dashOpacity(value);
    return {
      parts: {},
      dashes: [
        {
          part: 'accent',
          from: 0.5 - half - HAIRLINE_DASH_LENGTH / 2,
          to: 0.5 - half + HAIRLINE_DASH_LENGTH / 2,
          opacity: o,
        },
        {
          part: 'accent',
          from: 0.5 + half - HAIRLINE_DASH_LENGTH / 2,
          to: 0.5 + half + HAIRLINE_DASH_LENGTH / 2,
          opacity: o,
        },
      ],
      metrics: { offset: half },
    };
  },
};
export const hairlineCentreSnapshot = (phase: LifecyclePhase, tMs: number) =>
  buildLifecycleSnapshot(HAIRLINE_CENTRE_LIFECYCLE, ops, phase, tMs, undefined);
