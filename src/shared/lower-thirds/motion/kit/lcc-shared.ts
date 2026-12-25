/**
 * Shared helpers for the four lifecycle items tab-flip, split-cross, corner-fill and underline-sweep
 * (pinned LT-ANIMATION-LIFECYCLES-29.json sha256 4814054aa40c917c...). Pure: no DOM, clock or randomness.
 *
 * The four items draw their named geometry here from rw5's exported specs and constants
 * (lower-third-lifecycle-<id>-29.ts), with every track going through ltSample29 (the shared ease-out).
 */
import { reviewedLowerThird, type ReviewedPose, type ReviewedPoseFrame } from '../../lower-third';
import { WORD_CROSSFADE_29, dashOpacity } from '../../lifecycle/lower-third-lifecycle-core';
import {
  ltLoopMs29,
  ltSample29,
  type LtBox29,
  type LtKey29,
  type LtMotionContext29,
  type LtMotionPhase29,
  type LtRect29,
} from './contract';

export const lccKeys = (pairs: readonly (readonly [number, number])[]): LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** The JSON's shared word crossfade (identical in all four items): from.words and to.words opacity. */
export const LCC_WORDS_FROM = lccKeys(WORD_CROSSFADE_29.from);
export const LCC_WORDS_TO = lccKeys(WORD_CROSSFADE_29.to);
/** Bold lengths and the JSON's calm rule: out 180, takeover 250 (crossfade), loop 24000 at <= 0.1 opacity. */
export const LCC_BOLD_OUT_MS = 420;
export const LCC_BOLD_TAKEOVER_MS = 600;
export const LCC_BOLD_LOOP_MS = 12000;
export const LCC_CALM_OUT_MS = 180;
export const LCC_CALM_TAKEOVER_MS = 250;
export const LCC_CALM_LOOP_MS = 24000;
export { dashOpacity };

export function lccReviewedInMs(id: string): number {
  const reviewed = reviewedLowerThird(id);
  if (!reviewed) throw new Error(`Not a reviewed lower third: ${id}`);
  return reviewed.inMs;
}

/**
 * ms -> authored time on the JSON's tracks. Calm rescales the same authored tracks to its own lengths (nothing is
 * invented); the calm loop runs on its 24 s period. Reduced motion: takeover is a cut (its end), still never loops.
 */
export function lccTime(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): number {
  const calm = ctx.movement === 'calm';
  if (phase === 'out') return calm ? (ms * LCC_BOLD_OUT_MS) / LCC_CALM_OUT_MS : ms;
  if (phase === 'takeover') {
    if (ctx.reduced) return LCC_BOLD_TAKEOVER_MS;
    return calm ? (ms * LCC_BOLD_TAKEOVER_MS) / LCC_CALM_TAKEOVER_MS : ms;
  }
  if (phase === 'still') {
    if (ctx.reduced) return 0;
    return calm
      ? (ltLoopMs29(ms, LCC_CALM_LOOP_MS) * LCC_BOLD_LOOP_MS) / LCC_CALM_LOOP_MS
      : ltLoopMs29(ms, LCC_BOLD_LOOP_MS);
  }
  return 0;
}

/** The takeover track value: calm crossfades (ornament already landed) and reduced cuts, so both read 1. */
export function lccTakeoverValue(keys: readonly LtKey29[], t: number, ctx: LtMotionContext29): number {
  return ctx.reduced || ctx.movement === 'calm' ? 1 : ltSample29(keys, t);
}

/** Outgoing words on 'out': opacity only, 1 -> 0 over the out track's first authored segment (endMs). */
export const lccOutWords = (t: number, endMs: number): number =>
  ltSample29(
    [
      { atMs: 0, value: 1 },
      { atMs: endMs, value: 0 },
    ],
    t,
  );

export interface LccLanded {
  readonly panel: ReviewedPose;
  readonly accent: ReviewedPose;
  readonly flare: ReviewedPose;
  readonly name: ReviewedPose;
  readonly role: ReviewedPose;
}
/** The retained native entry's landed pose (its own 'in' at progress 1, no idle). */
export function lccLanded(id: string): LccLanded {
  const frame: ReviewedPoseFrame = reviewedLowerThird(id)?.pose(1, null) ?? {};
  return {
    panel: { ...frame.panel },
    accent: { ...frame.accent },
    flare: { ...frame.flare },
    name: { ...frame.name },
    role: { ...frame.role },
  };
}

export const lccFixed = (n: number) => Number(n.toFixed(3));
export const lccLerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lccClamp01 = (n: number) => Math.min(1, Math.max(0, n));

export interface LccPoint {
  readonly x: number;
  readonly y: number;
}
export const lccPoints = (poly: readonly LccPoint[]): string =>
  poly.map((p) => `${String(lccFixed(p.x))},${String(lccFixed(p.y))}`).join(' ');
export const lccRectPoly = (r: LtRect29): LccPoint[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.width, y: r.y },
  { x: r.x + r.width, y: r.y + r.height },
  { x: r.x, y: r.y + r.height },
];

/** Sutherland-Hodgman clip of a polygon to an axis-aligned rect. */
export function lccClipToRect(poly: readonly LccPoint[], r: LtRect29): LccPoint[] {
  const edges: ((p: LccPoint) => number)[] = [
    (p) => p.x - r.x,
    (p) => r.x + r.width - p.x,
    (p) => p.y - r.y,
    (p) => r.y + r.height - p.y,
  ];
  let out = [...poly];
  for (const inside of edges) {
    const input = out;
    out = [];
    input.forEach((cur, i) => {
      const prev = input[(i + input.length - 1) % input.length] ?? cur;
      const a = inside(prev);
      const b = inside(cur);
      if (a >= 0 !== b >= 0) {
        const k = a / (a - b);
        out.push({ x: lccLerp(prev.x, cur.x, k), y: lccLerp(prev.y, cur.y, k) });
      }
      if (b >= 0) out.push(cur);
    });
  }
  return out;
}

/** Convex hull (monotone chain), clockwise on screen. */
export function lccHull(points: readonly LccPoint[]): LccPoint[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: LccPoint, a: LccPoint, b: LccPoint) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const build = (list: readonly LccPoint[]) => {
    const h: LccPoint[] = [];
    for (const p of list) {
      for (;;) {
        const a = h[h.length - 2];
        const b = h[h.length - 1];
        if (a && b && cross(a, b, p) <= 0) h.pop();
        else break;
      }
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...build(pts), ...build([...pts].reverse())];
}

/** The plate: the whole band (the native panel fills it). */
export const lccPlate = (box: LtBox29): LtRect29 => ({ x: 0, y: 0, width: box.width, height: box.height });

/** -0 as 0, so a shift that has run out never writes a signed zero. */
const plainZero = (n: number) => (n === 0 ? 0 : n);

/**
 * Takeover: how far the outgoing band (ctx.from x/y, its top-left in this band's pixels, a lift glide included) still
 * is from this band at morph value t: all of it at 0, none at 1. No ctx.from, or one at 0, 0: 0, 0.
 */
export function lccFromShift(ctx: LtMotionContext29, t: number): LccPoint {
  const rest = 1 - t;
  return { x: plainZero((ctx.from?.x ?? 0) * rest), y: plainZero((ctx.from?.y ?? 0) * rest) };
}

/**
 * A native face moved by `shift` band px (its x/y are authored px, so shift / px). A face that does not move is
 * returned as it is, and an axis that does not move gains no key.
 */
export function lccShiftPose(pose: ReviewedPose, shift: LccPoint, px: number): ReviewedPose {
  const dx = shift.x / px;
  const dy = shift.y / px;
  if (dx === 0 && dy === 0) return pose;
  return { ...pose, ...(dx !== 0 && { x: (pose.x ?? 0) + dx }), ...(dy !== 0 && { y: (pose.y ?? 0) + dy }) };
}
