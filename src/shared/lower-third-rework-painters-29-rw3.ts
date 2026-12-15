/**
 * Pure paint functions for the rework channels the template painter lacks.
 * Each takes the authored track value (clamped to its own range) plus the part's native geometry and returns plain
 * paint output: CSS transform/clip strings or SVG numbers. No DOM, no clock.
 */
export interface Rect29 {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface Point29 {
  readonly x: number;
  readonly y: number;
}
export interface Segment29 {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const fmt = (n: number) => String(Math.round(n * 1000) / 1000);

/** rotateXdeg on a blank flap plane only (never words). The flap is invisible edge-on. */
export function paintRotateX29(deg: number, perspectivePx = 900) {
  return {
    transform: `perspective(${fmt(perspectivePx)}px) rotateX(${fmt(deg)}deg)`,
    transformOrigin: '50% 50%',
    opacity: Math.abs(deg) >= 90 ? 0 : 1,
  };
}

/** Whole-length progress draws a line along pathLength=1 (as the template does). */
export function paintDraw29(v: number) {
  return { strokeDasharray: '1 1', strokeDashoffset: 1 - clamp(v), opacity: 1 };
}
/** Erase runs the same stroke off from its start: offset goes negative. */
export function paintErase29(v: number) {
  return { strokeDasharray: '1 1', strokeDashoffset: -clamp(v), opacity: clamp(v) >= 1 ? 0 : 1 };
}

/** Connector breaks into `count` short dashes that separate and drop a few px. */
export function paintDashDetach29(v: number, count = 5, dropPx = 6) {
  const p = clamp(v),
    cell = 1 / count,
    dash = cell * (1 - 0.6 * p),
    gap = cell - dash;
  return {
    strokeDasharray: `${fmt(dash)} ${fmt(gap)}`,
    strokeDashoffset: 0,
    transform: `translate(0px, ${fmt(dropPx * p)}px)`,
  };
}

/** Dot (centre, radius) grows into the cell rectangle; the corner radius eases from a circle to the cell's own. */
export function paintDotToCell29(
  v: number,
  dot: Point29,
  dotRadius: number,
  cell: Rect29,
  cellRadius: number,
) {
  const p = clamp(v),
    w = lerp(dotRadius * 2, cell.width, p),
    h = lerp(dotRadius * 2, cell.height, p),
    cx = lerp(dot.x, cell.x + cell.width / 2, p),
    cy = lerp(dot.y, cell.y + cell.height / 2, p);
  return { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: lerp(dotRadius, cellRadius, p) };
}
/** The reverse: cell rounds back into its small resting disc. */
export function paintCellToDot29(
  v: number,
  dot: Point29,
  dotRadius: number,
  cell: Rect29,
  cellRadius: number,
) {
  return paintDotToCell29(1 - clamp(v), dot, dotRadius, cell, cellRadius);
}

/** A ground is impressed: starts offset and slightly large, lands flat; shadow opacity follows depth. */
export function paintPress29(v: number, depthPx = 8) {
  const p = clamp(v),
    d = 1 - p;
  return {
    transform: `translate(${fmt(-depthPx * d)}px, ${fmt(-depthPx * 0.6 * d)}px) scale(${fmt(1 + 0.03 * d)})`,
    opacity: p,
    shadowOpacity: 0.35 * d,
  };
}

/** Ground erases as `blocks` stepped slabs from the left; returns the clip and how many slabs are gone. */
export function paintBlockErase29(v: number, blocks = 4) {
  const gone = Math.round(clamp(v) * blocks);
  return {
    clipPath: gone >= blocks ? 'inset(0 0 0 100%)' : `inset(0 0 0 ${fmt((100 * gone) / blocks)}%)`,
    blocksGone: gone,
  };
}

/** Junction splits into two short dashes moving apart along different axes (horizontal and vertical). */
export function paintJointSplit29(
  v: number,
  joint: Point29,
  dashLength: number,
  travel: number,
): readonly [Segment29, Segment29] {
  const p = clamp(v),
    half = dashLength / 2,
    d = travel * p;
  return [
    { x1: joint.x + d - half, y1: joint.y, x2: joint.x + d + half, y2: joint.y },
    { x1: joint.x, y1: joint.y + d - half, x2: joint.x, y2: joint.y + d + half },
  ];
}

export function morphRect29(v: number, from: Rect29, to: Rect29): Rect29 {
  const p = clamp(v);
  return {
    x: lerp(from.x, to.x, p),
    y: lerp(from.y, to.y, p),
    width: lerp(from.width, to.width, p),
    height: lerp(from.height, to.height, p),
  };
}
/**
 * Index-wise morph between two runs of extents. A run with fewer cells collapses the surplus onto the centre of its
 * last cell (zero width), so extra cells grow out of / shrink into a neighbour. Covers boundsMorph (one rect),
 * wordBoundsMorph and graphemeContourMorph (many).
 */
export function morphRects29(v: number, from: readonly Rect29[], to: readonly Rect29[]): Rect29[] {
  const n = Math.max(from.length, to.length);
  const pad = (list: readonly Rect29[], i: number, other: Rect29 | undefined): Rect29 | undefined => {
    const hit = list[i];
    if (hit) return hit;
    const last = list.at(-1) ?? other;
    return last ? { x: last.x + last.width / 2, y: last.y, width: 0, height: last.height } : undefined;
  };
  const out: Rect29[] = [];
  for (let i = 0; i < n; i++) {
    const a = pad(from, i, to[i]),
      b = pad(to, i, from[i]);
    if (a && b) out.push(morphRect29(v, a, b));
  }
  return out;
}
/** endpointMorph: connector endpoints remap from the old word centres to the new ones. */
export function morphPoints29(v: number, from: readonly Point29[], to: readonly Point29[]): Point29[] {
  const p = clamp(v),
    n = Math.max(from.length, to.length),
    out: Point29[] = [];
  for (let i = 0; i < n; i++) {
    const a = from[i] ?? from.at(-1) ?? to[i],
      b = to[i] ?? to.at(-1) ?? from[i];
    if (a && b) out.push({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) });
  }
  return out;
}

/** A short light travels the path (pathLength=1), faint at both ends: contourHighlight / highlightProgress. */
export function paintHighlight29(v: number) {
  const p = clamp(v);
  return { opacity: p > 0 && p < 1 ? 0.85 * Math.sin(Math.PI * p) : 0, strokeDashoffset: -p * 0.86 };
}
/** relayProgress: the same light handed from cell to cell; each of `count` cells runs its own window of the progress. */
export function paintRelay29(v: number, count: number) {
  const p = clamp(v),
    n = Math.max(1, count);
  return Array.from({ length: n }, (_, i) => paintHighlight29(clamp(p * n - i)));
}
/** branchProgress: a point traces the crossing strokes in alternating branches, first half branch A, then B. */
export function paintBranch29(v: number) {
  const p = clamp(v);
  return { a: paintHighlight29(clamp(p * 2)), b: paintHighlight29(clamp(p * 2 - 1)) };
}
