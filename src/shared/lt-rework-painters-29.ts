/*
 * Pure painters for the rework channels the template painter (template-paint-29.ts) has no field for. Each takes the
 * channel's frame value plus the part's native geometry (normalised or px, whatever the caller measured) and returns
 * the paint output: SVG path text, dash values, a CSS clip or a rect. No DOM, no clock, no randomness. Dash values
 * follow the template painter's pathLength=1 convention ('0.14 1' dash, offset -p * 0.86).
 */
export type Pt29 = readonly [number, number];
export interface Rect29 {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface DashPaint29 {
  readonly strokeDasharray: string;
  readonly strokeDashoffset: string;
  readonly opacity: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t);
const lerpRect = (a: Rect29, b: Rect29, t: number): Rect29 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});
const num = (v: number) => String(Math.round(v * 1000) / 1000);
const pathText = (points: readonly Pt29[]) =>
  points.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(y)}`).join(' ');

/** Resample a point list to n points by index-proportional linear interpolation (n >= 2, list >= 1). */
function resample(points: readonly Pt29[], n: number): readonly Pt29[] {
  const last = points.length - 1;
  return Array.from({ length: n }, (_, i): Pt29 => {
    const f = n === 1 ? 0 : (i / (n - 1)) * last,
      lo = Math.floor(f),
      a = points[lo] ?? [0, 0],
      b = points[Math.min(last, lo + 1)] ?? a;
    return [lerp(a[0], b[0], f - lo), lerp(a[1], b[1], f - lo)];
  });
}

/** pathMorph / boundaryMapMorph: the shared stroke between two measured point lists (counts may differ). */
export function pathMorph29(from: readonly Pt29[], to: readonly Pt29[], t: number): string {
  const n = Math.max(from.length, to.length, 2);
  const a = resample(from, n),
    b = resample(to, n);
  return pathText(
    a.map((p, i): Pt29 => [lerp(p[0], b[i]?.[0] ?? p[0], t), lerp(p[1], b[i]?.[1] ?? p[1], t)]),
  );
}
export const boundaryMapMorph29 = pathMorph29;

/** curveFlatten: every point of the curve eases to the baseline y; 1 is a straight rule. */
export function curveFlatten29(curve: readonly Pt29[], baselineY: number, t: number): string {
  return pathText(curve.map(([x, y]): Pt29 => [x, lerp(y, baselineY, t)]));
}

/** dashProgress / highlightProgress with dashOpacity / highlightOpacity: one short dash travelling a path. */
export function dashPaint29(progress: number, opacity: number): DashPaint29 {
  const p = clamp(progress);
  return { strokeDasharray: '0.14 1', strokeDashoffset: num(-p * 0.86), opacity: clamp(opacity) };
}
export const dashProgressPaint29 = dashPaint29;
export const highlightProgressPaint29 = dashPaint29;
/** dashOpacity / highlightOpacity / maxOpacity: a plain clamped opacity (the ceiling for a loop's lit parts). */
export const channelOpacity29 = clamp;

/** relayProgress (construct): dot i of n switches on in sequence; opacity ramps 0..1 as the relay passes it. */
export function relayChain29(index: number, count: number, progress: number): number {
  return clamp(clamp(progress) * count - index);
}
/** relayProgress (loop) with maxOpacity: one lit point travels the chain; triangular falloff to its neighbours. */
export function relayTravel29(index: number, count: number, progress: number, maxOpacity: number): number {
  const at = clamp(progress) * Math.max(1, count - 1);
  return clamp(maxOpacity) * clamp(1 - Math.abs(index - at));
}

/** drainToBottom: a column's rect settles into the bottom rule's rect. */
export function drainToBottom29(column: Rect29, rule: Rect29, t: number): Rect29 {
  return lerpRect(column, rule, t);
}
/** spacingMorph: the persisting point chain's x positions move from the old spacing to the new one. */
export function spacingMorph29(
  from: readonly number[],
  to: readonly number[],
  t: number,
): readonly number[] | null {
  return from.length === to.length ? from.map((x, i) => lerp(x, to[i] ?? x, t)) : null;
}

/** arcProgress: the elliptical arc from startDeg sweeping sweepDeg, drawn to progress (SVG path, empty at 0). */
export function arcPath29(
  ellipse: { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number },
  startDeg: number,
  sweepDeg: number,
  progress: number,
): string {
  const p = clamp(progress);
  if (p <= 0) return '';
  const at = (deg: number) => {
    const r = (deg * Math.PI) / 180;
    return `${num(ellipse.cx + ellipse.rx * Math.cos(r))} ${num(ellipse.cy + ellipse.ry * Math.sin(r))}`;
  };
  const sweep = sweepDeg * p;
  return `M${at(startDeg)} A${num(ellipse.rx)} ${num(ellipse.ry)} 0 ${Math.abs(sweep) > 180 ? 1 : 0} 1 ${at(startDeg + sweep)}`;
}
/** radiusScale: both radii scale about the centre. */
export function radiusScale29(
  rx: number,
  ry: number,
  scale: number,
): { readonly rx: number; readonly ry: number } {
  const s = Math.max(0, scale);
  return { rx: rx * s, ry: ry * s };
}
/** centreMorph: old and new ellipse centres interpolate. */
export function centreMorph29(from: Pt29, to: Pt29, t: number): Pt29 {
  return [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
}

/** depositProgress: a word-sized opaque cell is laid left to right as an inset clip on its right edge. */
export function depositClip29(progress: number): string {
  const p = clamp(progress);
  return p >= 1 ? '' : `inset(0 ${num(100 * (1 - p))}% 0 0)`;
}
/** wordBoundaryProgress: the relay point rides the measured word boundaries (x list) at the given y. */
export function wordBoundaryPoint29(
  boundariesX: readonly number[],
  y: number,
  progress: number,
): Pt29 | null {
  const first = boundariesX[0];
  if (first === undefined) return null;
  const f = clamp(progress) * (boundariesX.length - 1),
    lo = Math.floor(f),
    a = boundariesX[lo] ?? first,
    b = boundariesX[Math.min(boundariesX.length - 1, lo + 1)] ?? a;
  return [lerp(a, b, f - lo), y];
}
/** mergeToRibbon: a word cell keeps its x extent while its height settles onto the thin ribbon. */
export function mergeToRibbon29(
  cell: Rect29,
  ribbon: { readonly y: number; readonly height: number },
  t: number,
): Rect29 {
  return lerpRect(cell, { x: cell.x, width: cell.width, y: ribbon.y, height: ribbon.height }, t);
}
