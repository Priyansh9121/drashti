/** Pure paint functions for rework channels the existing paint core lacks. Value + native geometry in, style/attribute values out. */
export type Rect29 = readonly [x: number, y: number, width: number, height: number];
export type Pt29 = readonly [number, number];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const num = (n: number) => String(Math.round(n * 1e4) / 1e4);

/** rotateXdeg: perspective hinge at the part's top edge (shutter) or centre. */
export function paintRotateX29(deg: number, hinge: 'top' | 'centre' = 'top') {
  return {
    transform: deg ? `perspective(1200px) rotateX(${num(deg)}deg)` : '',
    transformOrigin: hinge === 'top' ? '50% 0%' : '50% 50%',
  };
}

/** facetProgress: a slanted wipe reveals a polygon facet from its left edge. */
export function paintFacet29(progress: number, slantPct = 18) {
  const p = clamp(progress);
  if (p >= 1) return { clipPath: '' };
  const edge = -slantPct + p * (100 + slantPct);
  return { clipPath: `polygon(0% 0%, ${num(edge + slantPct)}% 0%, ${num(edge)}% 100%, 0% 100%)` };
}

/** flattenToEdges: a filled facet collapses onto its edge; only the stroke edge remains at 1. */
export function paintFlatten29(progress: number) {
  const p = clamp(progress);
  return { transform: `scale(1, ${num(1 - p)})`, fillOpacity: 1 - p, strokeOpacity: 1 };
}

/** unzipProgress: a pathLength=1 open path opens a gap from its middle, leaving both ends. */
export function paintUnzip29(progress: number) {
  const p = clamp(progress),
    a = (1 - p) / 2;
  return { strokeDasharray: `${num(a)} ${num(p)} ${num(a)} 0`, strokeDashoffset: '0' };
}

/** segmentErase: a pathLength=1 line made of `segments` equal dashes, each shrinking as it is erased. */
export function paintSegmentErase29(progress: number, segments = 6) {
  const p = clamp(progress);
  return {
    strokeDasharray: `${num((1 - p) / segments)} ${num(p / segments)}`,
    strokeDashoffset: '0',
  };
}

/** boundsMorph: interpolate retained native bounds into incoming bounds. */
export function paintBoundsMorph29(t: number, from: Rect29, to: Rect29): Rect29 {
  const k = clamp(t);
  return [lerp(from[0], to[0], k), lerp(from[1], to[1], k), lerp(from[2], to[2], k), lerp(from[3], to[3], k)];
}

/** connectorMorph: remap connector x positions (equal count) and return the vertical connector path. */
export function paintConnectorMorph29(
  t: number,
  from: readonly number[],
  to: readonly number[],
  y0: number,
  y1: number,
): { xs: number[]; d: string } | null {
  if (from.length !== to.length) return null;
  const xs = from.map((x, i) => lerp(x, to[i] ?? x, clamp(t)));
  return { xs, d: xs.map((x) => `M${num(x)} ${num(y0)}L${num(x)} ${num(y1)}`).join('') };
}

/** polygonMorph: vertex-for-vertex interpolation; null when the vertex counts differ (never guesses a mapping). */
export function paintPolygonMorph29(
  t: number,
  from: readonly Pt29[],
  to: readonly Pt29[],
): { points: Pt29[]; attr: string } | null {
  if (from.length !== to.length || from.length < 3) return null;
  const k = clamp(t);
  const points = from.map((a, i): Pt29 => {
    const b = to[i] ?? a;
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  });
  return { points, attr: points.map((q) => `${num(q[0])},${num(q[1])}`).join(' ') };
}

/** pointMorph: one anchor point moving to its new place. */
export function paintPointMorph29(t: number, from: Pt29, to: Pt29): Pt29 {
  const k = clamp(t);
  return [lerp(from[0], to[0], k), lerp(from[1], to[1], k)];
}

/** pointProgress + pointOpacity: a small point travelling along a straight tension line, with its own opacity. */
export function paintPoint29(progress: number, opacity: number, start: Pt29, end: Pt29) {
  const [x, y] = paintPointMorph29(progress, start, end);
  return { x, y, opacity: clamp(opacity) };
}

/** branchProgress: a branch line draws on from the joint (pathLength=1). */
export function paintBranch29(progress: number) {
  return { strokeDasharray: '1 1', strokeDashoffset: num(1 - clamp(progress)) };
}

/** jointSplit: one joint separates into an upper and lower strand by `spread` px at 1. */
export function paintJointSplit29(progress: number, spread: number) {
  const d = clamp(progress) * spread;
  return { upperY: -d, lowerY: d };
}
