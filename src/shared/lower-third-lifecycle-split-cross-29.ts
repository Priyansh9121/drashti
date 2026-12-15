import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item split-cross (sha256 d917e38d…). */
export const SPLIT_CROSS_LIFECYCLE: LifecycleSpec = {
  id: 'split-cross',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'overlapJoint',
    op: 'fourEdgeRelease',
    keys: [
      [0, 0],
      [189, 0.6],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.overlap+to.grounds',
    op: 'interlockMorph',
    keys: [
      [0, 0],
      [270, 0.78],
      [600, 1],
    ],
  },
  loop: {
    target: 'overlapJoint',
    op: 'jointCornerTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.6 keyframe (189 ms) ends the release; the four pieces fade over the remainder. */
export const SPLIT_CROSS_RELEASE_END = 0.6;
export const SPLIT_CROSS_EDGES = ['top', 'right', 'bottom', 'left'] as const;
/** NOT AUTHORED: piece length once released (fraction of its edge). */
export const SPLIT_CROSS_PIECE_LENGTH = 0.3;
/** NOT AUTHORED: the four pieces fade one after another, each over this much of the out track value. */
export const SPLIT_CROSS_PIECE_FADE = 0.1;
/** NOT AUTHORED: length of the corner-tracing dash (fraction of the joint contour). */
export const SPLIT_CROSS_DASH_LENGTH = 0.12;
/** Horizontal extent (px) of the overlap joint between name and role grounds, before and after. */
export interface InterlockGeometry {
  from: { x: number; w: number };
  to: { x: number; w: number };
}

const ops: LifecycleOps<InterlockGeometry> = {
  // fourEdgeRelease: the coloured overlap joint opens (its filled surface fades) into four short edge pieces,
  // one per edge; each piece shortens to its own short length and then fades on its own staggered window.
  out: (value) => {
    const release = clamp01(value / SPLIT_CROSS_RELEASE_END);
    const metrics: Record<string, number> = {
      release,
      surface: 1 - release,
      pieceLength: lerp(1, SPLIT_CROSS_PIECE_LENGTH, release),
    };
    SPLIT_CROSS_EDGES.forEach((edge, i) => {
      const start = SPLIT_CROSS_RELEASE_END + SPLIT_CROSS_PIECE_FADE * i;
      metrics[`${edge}Opacity`] = 1 - clamp01((value - start) / SPLIT_CROSS_PIECE_FADE);
    });
    return { parts: { joint: { op: 1 - release } }, dashes: [], metrics };
  },
  // interlockMorph: the joint stays one continuous coloured surface (opacity 1) and slides/resizes from the
  // outgoing to the incoming overlap, re-interlocking the new grounds around it (name ground ends at the joint's
  // right edge, role ground starts at its left edge).
  takeover: (value, g) => {
    const x = lerp(g.from.x, g.to.x, value);
    const w = lerp(g.from.w, g.to.w, value);
    return {
      parts: { joint: { x: x - g.to.x, sx: w / g.to.w, org: '0% 50%', op: 1 } },
      dashes: [],
      metrics: { jointX: x, jointW: w, nameGroundRight: x + w, roleGroundLeft: x },
    };
  },
  // jointCornerTrace: a low-opacity accent runs round the joint's contour, passing its corners.
  loop: (value) => {
    const half = SPLIT_CROSS_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return {
      parts: {},
      dashes: [{ part: 'joint.contour', from: at - half, to: at + half, opacity: dashOpacity(value) }],
      metrics: { at, corner: Math.round(at * 4) },
    };
  },
};
export const splitCrossSnapshot = (phase: LifecyclePhase, tMs: number, geometry: InterlockGeometry) =>
  buildLifecycleSnapshot(SPLIT_CROSS_LIFECYCLE, ops, phase, tMs, geometry);
