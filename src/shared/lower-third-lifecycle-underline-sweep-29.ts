import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  WORD_CROSSFADE_29,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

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
/** Underline lengths (px): the baseline's anchor length before and after the takeover. */
export interface UnderlineAnchor {
  from: { length: number };
  to: { length: number };
}

const ops: LifecycleOps<UnderlineAnchor> = {
  // underlineToDash: the underline shortens about its centre down to one dim dash (the glint is off); only
  // then does that dash fade. The words fade together with it through the shared out word opacity.
  out: (value) => {
    const z = clamp01(value / UNDERLINE_SHORTEN_END);
    const fade = 1 - clamp01((value - UNDERLINE_SHORTEN_END) / (1 - UNDERLINE_SHORTEN_END));
    const op = lerp(1, UNDERLINE_DIM_OPACITY, z) * fade;
    return {
      parts: {
        accent: { sx: lerp(1, UNDERLINE_DASH_FRACTION, z), org: '50% 50%', op, kind: 'under' },
        flare: { op: 0, kind: 'glint-under' },
      },
      dashes: [],
      metrics: { shorten: z, length: lerp(1, UNDERLINE_DASH_FRACTION, z), dashOpacity: op },
    };
  },
  // baselineAnchorMorph: the underline stays one continuous line (opacity 1) anchored at its left end and
  // changes length from the outgoing to the incoming anchor length; words cross-fade above it.
  takeover: (value, a) => {
    const length = lerp(a.from.length, a.to.length, value);
    return {
      parts: { accent: { sx: length / a.to.length, org: '0% 50%', op: 1, kind: 'under' } },
      dashes: [],
      metrics: { length, anchorX: 0 },
    };
  },
  // underlineDashTravel: a narrow light dash travels along the underline; the baseline itself is static.
  loop: (value) => {
    const half = UNDERLINE_TRAVEL_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return {
      parts: { accent: { sx: 1, op: 1, kind: 'under' } },
      dashes: [{ part: 'accent', from: at - half, to: at + half, opacity: dashOpacity(value) }],
      metrics: { at },
    };
  },
};
export const underlineSweepSnapshot = (phase: LifecyclePhase, tMs: number, anchor?: UnderlineAnchor) =>
  buildLifecycleSnapshot(
    UNDERLINE_SWEEP_LIFECYCLE,
    ops,
    phase,
    tMs,
    anchor ?? { from: { length: 1 }, to: { length: 1 } },
  );
