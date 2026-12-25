/**
 * plate-slant (rework): three irregular flat facets close around an off-axis junction. Parts: p0 upper facet,
 * p1 lower facet, p2 right facet (polygons), p3 the offset joint (open path). The JSON gives each part's bounds only,
 * so the vertex shapes below are named constants for the owner's look. Words stay native.
 */
import { paintPolygonMorph29, paintUnzip29 } from '../../rework/lower-third-rework-lt4-paint';
import type { LtRect29 } from '../kit/contract';
import {
  RW4_OUTLINE_PX,
  registerRw4,
  rw4FromOffset,
  rw4Moved,
  rw4PartRect,
  rw4Points,
  type Pt,
  type Rw4Node,
} from '../kit/rw4-kit';

/** Not in the JSON: facet vertices, normalised inside each part's bounds (x, y). */
export const PLATE_SLANT_FACETS = {
  p0: [
    [0, 0],
    [1, 0],
    [0.78, 1],
    [0.06, 0.86],
  ],
  p1: [
    [0.12, 0.2],
    [0.94, 0],
    [1, 0.92],
    [0, 1],
  ],
  p2: [
    [0.3, 0],
    [1, 0.06],
    [0.94, 1],
    [0, 0.9],
  ],
} as const satisfies Record<string, readonly Pt[]>;
/** Not in the JSON: the edge each facet flattens onto (indices into its vertices): upper onto top, lower onto bottom, right onto right. */
export const PLATE_SLANT_FLATTEN_EDGE = { p0: [0, 1], p1: [2, 3], p2: [1, 2] } as const;
/** Not in the JSON: the offset joint's vertices, normalised inside p3's bounds. */
export const PLATE_SLANT_JOINT = [
  [0, 0.12],
  [0.46, 0],
  [0.62, 0.58],
  [1, 1],
] as const satisfies readonly Pt[];
/** Not in the JSON: how far the facet wipe leans (the paint core's facetProgress default, 18 % of the facet width). */
export const PLATE_SLANT_WIPE_LEAN = 0.18;
/** Not in the JSON: the joint's rest opacity (the JSON's 0.1 to 0.18 is the loop dash, not the joint). */
export const PLATE_SLANT_JOINT_OPACITY = 0.35;
/** Not in the JSON: the loop dash length, as a fraction of the joint, and its ink. */
export const PLATE_SLANT_DASH_LENGTH = 0.12;
export const PLATE_SLANT_DASH_INK = 'text';

type FacetId = keyof typeof PLATE_SLANT_FACETS;
const FACETS: readonly FacetId[] = ['p0', 'p1', 'p2'];

interface State {
  facet: readonly [number, number, number];
  flat: number;
  draw: number;
  unzip: number;
  morph: number;
  dashPos: number;
  dashOp: number;
  /** Takeover only: the outgoing look's share of the facets' colour, which morph from the outgoing facets. */
  fromInk?: number;
}

const ORIGIN: Pt = [0, 0];
const mapPts = (shape: readonly Pt[], r: LtRect29): Pt[] =>
  shape.map(([u, v]): Pt => [r.x + u * r.width, r.y + v * r.height]);

/** Keep the part of a polygon left of the leaning wipe edge (Sutherland-Hodgman against one half-plane). */
export function wipeFacet(pts: readonly Pt[], r: LtRect29, progress: number): Pt[] {
  if (progress >= 1) return [...pts];
  const S = PLATE_SLANT_WIPE_LEAN * r.width;
  const e = (-PLATE_SLANT_WIPE_LEAN + progress * (1 + PLATE_SLANT_WIPE_LEAN)) * r.width;
  const f = (p: Pt) => p[0] - r.x - e - S * (1 - (p[1] - r.y) / r.height);
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i] ?? ORIGIN;
    const b = pts[(i + 1) % pts.length] ?? ORIGIN;
    const fa = f(a);
    const fb = f(b);
    if (fa <= 0) out.push(a);
    if (fa <= 0 !== fb <= 0) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** flattenToEdges: collapse every vertex toward the line through one edge; at 1 only that edge remains. */
export function flattenFacet(pts: readonly Pt[], edge: readonly [number, number], amount: number): Pt[] {
  const a = pts[edge[0]] ?? ORIGIN;
  const b = pts[edge[1]] ?? ORIGIN;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy || 1;
  return pts.map(([x, y]): Pt => {
    const t = ((x - a[0]) * dx + (y - a[1]) * dy) / len2;
    return [x + (a[0] + dx * t - x) * amount, y + (a[1] + dy * t - y) * amount];
  });
}

export const plateSlant29 = registerRw4<State>({
  id: 'plate-slant',
  state(phase, ms, _ctx, v) {
    const base: State = { facet: [1, 1, 1], flat: 0, draw: 1, unzip: 0, morph: 1, dashPos: 0, dashOp: 0 };
    const loopOp = v('loop', 'p3', 'opacity', 0, 0.1);
    if (phase === 'loop')
      return {
        ...base,
        dashPos: v('loop', 'p3', 'dashProgress', ms, 0),
        dashOp: v('loop', 'p3', 'opacity', ms, 0.1),
      };
    if (phase === 'in') {
      const draw = v('in', 'p3', 'drawProgress', ms, 1);
      return {
        ...base,
        facet: [
          v('in', 'p0', 'facetProgress', ms, 1),
          v('in', 'p1', 'facetProgress', ms, 1),
          v('in', 'p2', 'facetProgress', ms, 1),
        ],
        draw,
        dashOp: loopOp * draw,
      };
    }
    if (phase === 'out') {
      const unzip = v('out', 'p3', 'unzipProgress', ms, 0);
      return { ...base, unzip, flat: v('out', 'p0', 'flattenToEdges', ms, 0), dashOp: loopOp * (1 - unzip) };
    }
    const draw = v('takeover', 'to.p3', 'drawProgress', ms, 1);
    const morph = v('takeover', 'shared.junction', 'polygonMorph', ms, 1);
    return {
      ...base,
      morph,
      draw,
      dashOp: loopOp * draw,
      // The facets start as the outgoing ones: their colour goes from the outgoing look's with them.
      fromInk: Math.min(1, Math.max(0, 1 - morph)),
    };
  },
  nodes(s, ctx, item) {
    const box = ctx.box;
    const from = ctx.from ?? box;
    const fills: Rw4Node[] = [];
    const outlines: Rw4Node[] = [];
    FACETS.forEach((id, i) => {
      const r = rw4PartRect(item, id, box);
      const own = mapPts(PLATE_SLANT_FACETS[id], r);
      const old = mapPts(PLATE_SLANT_FACETS[id], rw4PartRect(item, id, from));
      const morphed = paintPolygonMorph29(s.morph, old, own);
      const pts: Pt[] = morphed ? [...morphed.points] : own;
      const edge = PLATE_SLANT_FLATTEN_EDGE[id];
      const progress = s.facet[i] ?? 1;
      fills.push({
        id: `${id}-fill`,
        part: id,
        kind: 'polygon',
        fill: 'ground',
        paint: {
          points: rw4Points(wipeFacet(flattenFacet(pts, edge, s.flat), r, progress)),
          opacity: progress > 0 ? 1 - s.flat : 0,
          ...(s.fromInk !== undefined && { fromInk: s.fromInk }),
        },
      });
      outlines.push({
        id,
        part: id,
        kind: 'polygon',
        stroke: 'accent',
        strokeWidth: RW4_OUTLINE_PX * box.px,
        // the outline arrives with its facet; the wipe's own cut edge is never drawn
        paint: {
          points: rw4Points(flattenFacet(pts, edge, s.flat)),
          opacity: progress,
          ...(s.fromInk !== undefined && { fromInk: s.fromInk }),
        },
      });
    });
    // Takeover: the joint starts where the outgoing band is drawn and comes home with the facets.
    const j = mapPts(PLATE_SLANT_JOINT, rw4Moved(rw4PartRect(item, 'p3', box), rw4FromOffset(ctx, s.morph)));
    const d = j
      .map(
        ([x, y], i) =>
          `${i === 0 ? 'M' : 'L'}${String(Math.round(x * 1e3) / 1e3)} ${String(Math.round(y * 1e3) / 1e3)}`,
      )
      .join('');
    const dash = PLATE_SLANT_DASH_LENGTH;
    const joint: Rw4Node = {
      id: 'p3',
      part: 'p3',
      kind: 'path',
      stroke: 'accent',
      strokeWidth: RW4_OUTLINE_PX * box.px,
      paint: {
        d,
        dashArray: s.unzip > 0 ? paintUnzip29(s.unzip).strokeDasharray : `${String(s.draw)} 1`,
        dashOffset: 0,
        opacity: PLATE_SLANT_JOINT_OPACITY,
      },
    };
    const mover: Rw4Node = {
      id: 'p3-dash',
      part: 'p3',
      kind: 'path',
      stroke: PLATE_SLANT_DASH_INK,
      strokeWidth: RW4_OUTLINE_PX * box.px,
      paint: {
        d,
        dashArray: `${String(dash)} ${String(1 - dash)}`,
        dashOffset: -s.dashPos * (1 - dash),
        opacity: s.dashOp,
      },
    };
    return [...fills, ...outlines, joint, mover];
  },
});
