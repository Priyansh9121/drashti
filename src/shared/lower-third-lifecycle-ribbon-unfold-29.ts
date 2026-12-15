import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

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

const ops: LifecycleOps<undefined> = {
  // foldToLeadingEdge: the plane folds towards its leading (left) vertical edge down to the entry's narrow
  // edge width; that edge is a single low-opacity line, which then fades. The thickness bar goes with it.
  out: (value) => {
    const fold = clamp01(value / RIBBON_FOLD_END);
    const fade = 1 - clamp01((value - RIBBON_FOLD_END) / (1 - RIBBON_FOLD_END));
    const op = lerp(1, RIBBON_EDGE_LOW_OPACITY, fold) * fade;
    return {
      parts: {
        panel: { sx: lerp(1, RIBBON_EDGE_SX, fold), org: '0% 50%', op },
        accent: { op, kind: 'bar' },
      },
      dashes: [],
      metrics: { fold, edgeOpacity: op },
    };
  },
  // edgeUnfold: the leading edge stays fixed (accent unchanged) while the incoming plane unfolds from the
  // narrow edge width to full width underneath the static incoming ground.
  takeover: (value) => ({
    parts: {
      accent: { op: 1, kind: 'bar' },
      toPanel: { sx: lerp(RIBBON_EDGE_SX, 1, value), org: '0% 50%', op: 1 },
    },
    dashes: [],
    metrics: { unfold: value },
  }),
  // thicknessHighlight: a reflection runs up the thickness edge; the text ground is not folded or moved.
  loop: (value) => {
    const half = RIBBON_UNFOLD_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return {
      parts: {},
      dashes: [{ part: 'accent.thickness', from: at - half, to: at + half, opacity: dashOpacity(value) }],
      metrics: { at },
    };
  },
};
export const ribbonUnfoldSnapshot = (phase: LifecyclePhase, tMs: number) =>
  buildLifecycleSnapshot(RIBBON_UNFOLD_LIFECYCLE, ops, phase, tMs, undefined);
