import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item corner-fill (sha256 5675c5b4…). */
export const CORNER_FILL_LIFECYCLE: LifecycleSpec = {
  id: 'corner-fill',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel',
    op: 'triangularStripRelease',
    keys: [
      [0, 0],
      [189, 0.7],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.cornerUnion',
    op: 'polygonUnionMorph',
    keys: [
      [0, 0],
      [270, 0.8],
      [600, 1],
    ],
  },
  loop: {
    target: 'panel.edge',
    op: 'diagonalJoinTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.7 keyframe (189 ms) ends the flattening; the strips fade over the remainder. */
export const CORNER_FILL_FLATTEN_END = 0.7;
/** The entry's own diagonal: k = 200 is the fully filled plate (polygon(0 0, k 0, k-100 100, 0 100)). */
export const CORNER_FILL_FULL_K = 200;
export const CORNER_FILL_STRIPS = 3;
/** NOT AUTHORED: length of the small light segment on the diagonal join (fraction). */
export const CORNER_FILL_DASH_LENGTH = 0.1;
/** Corner points (percent of the plate box) of the outgoing and incoming plate. */
export interface CornerUnion {
  from: { x: number; y: number };
  to: { x: number; y: number };
}

const fixed = (n: number) => n.toFixed(3);
/** A diagonal band between k = a and k = b, using the entry's own diagonal slope. */
const band = (a: number, b: number) =>
  `polygon(${fixed(a)}% 0%, ${fixed(b)}% 0%, ${fixed(b - 100)}% 100%, ${fixed(a - 100)}% 100%)`;

const ops: LifecycleOps<CornerUnion> = {
  // triangularStripRelease: the diagonal plate is cut along its own diagonal into three equal bands; each band
  // flattens (its width across the diagonal shrinks about its centre line) and then fades. The words and their
  // grounds are not moved; the strips carry no translation.
  out: (value) => {
    const flatten = clamp01(value / CORNER_FILL_FLATTEN_END);
    const fade = 1 - clamp01((value - CORNER_FILL_FLATTEN_END) / (1 - CORNER_FILL_FLATTEN_END));
    const width = CORNER_FILL_FULL_K / CORNER_FILL_STRIPS;
    const strip = (i: number) => {
      const centre = width * (i + 0.5);
      const half = (width / 2) * (1 - flatten);
      return { cl: band(centre - half, centre + half), op: fade };
    };
    return {
      parts: { strip0: strip(0), strip1: strip(1), strip2: strip(2) },
      dashes: [],
      metrics: { flatten, stripWidth: width * (1 - flatten), stripOpacity: fade },
    };
  },
  // polygonUnionMorph: one polygon (anchor corner, outgoing corner, travelling corner) expands from the
  // outgoing plate corner to the incoming one, so the two corners are connected by a single surface; the
  // incoming ground reaches full opacity at the authored 0.8 keyframe (270 ms), before the words exchange.
  takeover: (value, c) => {
    const px = lerp(c.from.x, c.to.x, value);
    const py = lerp(c.from.y, c.to.y, value);
    return {
      parts: {
        joint: {
          cl: `polygon(0% 0%, ${fixed(c.from.x)}% ${fixed(c.from.y)}%, ${fixed(px)}% ${fixed(py)}%)`,
          op: 1,
        },
        toPanel: {
          cl: `polygon(0% 0%, ${fixed(CORNER_FILL_FULL_K * value)}% 0%, ${fixed(CORNER_FILL_FULL_K * value - 100)}% 100%, 0% 100%)`,
          op: clamp01(value / 0.8),
        },
      },
      dashes: [],
      metrics: { cornerX: px, cornerY: py, groundOpacity: clamp01(value / 0.8) },
    };
  },
  // diagonalJoinTrace: a small light segment follows the diagonal join between the plate facets.
  loop: (value) => {
    const half = CORNER_FILL_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return {
      parts: {},
      dashes: [{ part: 'panel.edge', from: at - half, to: at + half, opacity: dashOpacity(value) }],
      metrics: { at },
    };
  },
};
export const cornerFillSnapshot = (phase: LifecyclePhase, tMs: number, corners?: CornerUnion) =>
  buildLifecycleSnapshot(
    CORNER_FILL_LIFECYCLE,
    ops,
    phase,
    tMs,
    corners ?? { from: { x: 0, y: 0 }, to: { x: 0, y: 0 } },
  );
