import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item double-hairline (sha256 2c3b3d37…). */
export const DOUBLE_HAIRLINE_LIFECYCLE: LifecycleSpec = {
  id: 'double-hairline',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'accent+flare',
    op: 'zipToCorners',
    keys: [
      [0, 0],
      [189, 0.7],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.upper+shared.lower',
    op: 'railBoundsMorph',
    keys: [
      [0, 0],
      [270, 0.72],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent+flare',
    op: 'counterphaseHighlights',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's own 0.7 keyframe (189 ms) ends the zip; the end caps fade only over the remainder. */
export const DOUBLE_HAIRLINE_ZIP_END = 0.7;
export const DOUBLE_HAIRLINE_DASH_LENGTH = 0.06;
/** Rail centre lines (px, relative to the shared centre) of the outgoing and incoming plates. */
export interface RailBounds {
  from: { upper: number; lower: number };
  to: { upper: number; lower: number };
}

const ops: LifecycleOps<RailBounds> = {
  // zipToCorners: the upper rail zips (shortens) to the left corner, the lower rail to the right corner;
  // only when the zip is complete (authored value 0.7) do the two end caps, left at those corners, fade.
  out: (value) => {
    const zip = clamp01(value / DOUBLE_HAIRLINE_ZIP_END);
    const cap = 1 - clamp01((value - DOUBLE_HAIRLINE_ZIP_END) / (1 - DOUBLE_HAIRLINE_ZIP_END));
    return {
      parts: {
        accent: { sx: 1 - zip, org: '0% 50%', op: 1, kind: 'line' },
        flare: { sx: 1 - zip, org: '100% 50%', op: 1, kind: 'line' },
      },
      dashes: [],
      metrics: { zip, capOpacity: cap, upperCapAt: 0, lowerCapAt: 1 },
    };
  },
  // railBoundsMorph: both rails stay visible and move from the outgoing to the incoming upper/lower bounds.
  takeover: (value, bounds) => ({
    parts: {
      accent: { y: lerp(bounds.from.upper, bounds.to.upper, value), op: 1, kind: 'line' },
      flare: { y: lerp(bounds.from.lower, bounds.to.lower, value), op: 1, kind: 'line' },
    },
    dashes: [],
    metrics: {
      upperY: lerp(bounds.from.upper, bounds.to.upper, value),
      lowerY: lerp(bounds.from.lower, bounds.to.lower, value),
    },
  }),
  // counterphaseHighlights: a dim highlight on each rail, travelling in opposite directions.
  loop: (value) => {
    const o = dashOpacity(value);
    const half = DOUBLE_HAIRLINE_DASH_LENGTH / 2;
    const upper = lerp(half, 1 - half, value);
    const lower = lerp(half, 1 - half, 1 - value);
    return {
      parts: {},
      dashes: [
        { part: 'accent', from: upper - half, to: upper + half, opacity: o },
        { part: 'flare', from: lower - half, to: lower + half, opacity: o },
      ],
      metrics: { upperAt: upper, lowerAt: lower },
    };
  },
};
export const doubleHairlineSnapshot = (phase: LifecyclePhase, tMs: number, bounds?: RailBounds) =>
  buildLifecycleSnapshot(
    DOUBLE_HAIRLINE_LIFECYCLE,
    ops,
    phase,
    tMs,
    bounds ?? { from: { upper: -46, lower: 46 }, to: { upper: -46, lower: 46 } },
  );
