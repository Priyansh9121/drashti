import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item corner-brackets (sha256 5446d1dc…). */
export const CORNER_BRACKETS_LIFECYCLE: LifecycleSpec = {
  id: 'corner-brackets',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'accent+flare',
    op: 'bracketStrokeErase',
    keys: [
      [0, 0],
      [189, 0.8],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.brackets',
    op: 'bracketContourMorph',
    keys: [
      [0, 0],
      [270, 0.76],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent+flare',
    op: 'openBracketTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.8 keyframe (189 ms) ends the stroke erase; the detached end points fade over the rest. */
export const BRACKET_ERASE_END = 0.8;
export const BRACKET_DASH_LENGTH = 0.14;
export interface BracketArms {
  /** Arm lengths in px: `x` along the top/bottom edge, `y` along the left/right edge. */
  from: { x: number; y: number };
  to: { x: number; y: number };
}
/** The reviewed bracket box is 58 px square. */
export const BRACKET_BOX_PX = 58;

const ops: LifecycleOps<BracketArms> = {
  // bracketStrokeErase: each bracket's two arms are erased as drawn strokes, from their free ends back to the
  // corner (the corner keeps its place; nothing slides away). Each free end leaves a detached end point, and
  // those points are the last thing to disappear.
  out: (value) => {
    const erase = clamp01(value / BRACKET_ERASE_END);
    const points = 1 - clamp01((value - BRACKET_ERASE_END) / (1 - BRACKET_ERASE_END));
    return {
      parts: {
        accent: { op: 1, kind: 'bracket-tl' },
        flare: { op: 1, kind: 'bracket-br' },
      },
      dashes: [],
      metrics: { strokeRemaining: 1 - erase, endPointOpacity: points, erase },
    };
  },
  // bracketContourMorph: both bracket corners stay anchored where they are (tl at its corner, br at its own);
  // only the arm lengths interpolate from the outgoing to the incoming word-ground contour.
  takeover: (value, arms) => {
    const x = lerp(arms.from.x, arms.to.x, value);
    const y = lerp(arms.from.y, arms.to.y, value);
    return {
      parts: {
        accent: { op: 1, kind: 'bracket-tl', org: '0% 0%' },
        flare: { op: 1, kind: 'bracket-br', org: '100% 100%' },
      },
      dashes: [],
      metrics: { armX: x, armY: y, scaleX: x / BRACKET_BOX_PX, scaleY: y / BRACKET_BOX_PX },
    };
  },
  // openBracketTrace: a dim dash follows each open bracket contour (free end -> corner -> other free end),
  // so across the pair it passes round two corners.
  loop: (value) => {
    const half = BRACKET_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    const o = dashOpacity(value);
    return {
      parts: {},
      dashes: [
        { part: 'accent.contour', from: at - half, to: at + half, opacity: o },
        { part: 'flare.contour', from: at - half, to: at + half, opacity: o },
      ],
      // the corner sits at the middle of the open contour
      metrics: { at, aroundCorner: Math.abs(at - 0.5) <= half ? 1 : 0 },
    };
  },
};
export const cornerBracketsSnapshot = (phase: LifecyclePhase, tMs: number, arms?: BracketArms) =>
  buildLifecycleSnapshot(
    CORNER_BRACKETS_LIFECYCLE,
    ops,
    phase,
    tMs,
    arms ?? { from: { x: BRACKET_BOX_PX, y: BRACKET_BOX_PX }, to: { x: BRACKET_BOX_PX, y: BRACKET_BOX_PX } },
  );
