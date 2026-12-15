/**
 * Phase handovers of the 48 alpha.29 lower-third motions (contract.ts): where one phase hands over to the next, the
 * picture must not jump. This replays what the view does (render/LowerThirdView.tsx, render/lt-motion-overlay-29.tsx)
 * without a DOM:
 * - the overlay: the scene's rest paint, then each frame()'s fields on top (an absent field keeps its last paint);
 *   the svg is drawn only in the phases the item owns (hidden in a lifecycle's native 'in');
 * - the native faces: the reviewed item's own live pose (lowerThirdLiveFrame) under the item's native slots
 *   (mergeReviewedNative29), at the same share of the reviewed item's own in or out.
 * It measures, per node and per native slot, the jump in opacity and in pixels (geometry, transform, dashes, clips)
 * at each handover (a: in -> still, b: the loop wrap and any jump inside the still, c: still -> out at landing and at
 * mid-loop, d: takeover end -> still 0, e: everything gone at the end of out), in Bold and Calm.
 *
 * Every jump above the thresholds must be one listed in KNOWN_POPS with its class (see there), and every listed one
 * must still happen. Set LT29_HANDOVER_DUMP=1 (with --silent=false) to print every measured jump as one JSON line;
 * N/reports/ui29/build/SC-CONT-REPORT.md is that list with sizes.
 */
import { describe, expect, it } from 'vitest';
import './index';
import { animationById } from '../lower-third-animations';
import { mergeReviewedNative29 } from '../lower-third-29-frame';
import type { ReviewedPose, ReviewedPoseFrame } from '../lower-third-29';
import { lowerThirdLiveFrame, lowerThirdLiveLength, lowerThirdTakeoverLength } from '../lower-third-live';
import type { Movement } from '../looks';
import { ltMotion29, ltMotionIds29 } from './contract';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtNode29,
  LtNodePaint29,
} from './contract';
import { sampleLtBox29, sampleLtContext29 } from './conformance';

/** A jump is visible from these sizes on (band px at 1080p, px = 1). */
const OP = 0.02;
const PX = 0.5;
const FRAME_MS = 1000 / 60;
const UNITS = 6;
/** A target that steps more often than this inside one scan is rounding, not a jump. */
const ROUNDING_REPEATS = 8;

type Value = number | string;
type Paint = Map<string, Value>;

export interface Pop29 {
  readonly id: string;
  readonly movement: Movement;
  readonly handover: string;
  readonly target: string;
  readonly field: string;
  readonly size: number;
  readonly unit: 'op' | 'px' | '%';
}

// ---------------------------------------------------------------- geometry

type Point = readonly [number, number];
type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Matrix, [x, y]: Point): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const numbers = (text: string): number[] =>
  Array.from(text.matchAll(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu), (m) => Number(m[0]));
const num = (paint: Paint, key: string, fallback = 0): number => {
  const v = paint.get(key);
  return typeof v === 'number' ? v : typeof v === 'string' && v !== '' ? Number(v) : fallback;
};
const str = (paint: Paint, key: string): string => {
  const v = paint.get(key);
  return v === undefined ? '' : String(v);
};

/** Absolute points of an SVG path (end and control points), for M L H V C S Q T A Z, either case. */
function pathPoints(d: string): Point[] {
  const out: Point[] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  for (const m of d.matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/giu)) {
    const command = m[1] ?? 'Z';
    const args = numbers(m[2] ?? '');
    const rel = command === command.toLowerCase();
    const up = command.toUpperCase();
    const step =
      up === 'H' || up === 'V'
        ? 1
        : up === 'C'
          ? 6
          : up === 'S' || up === 'Q'
            ? 4
            : up === 'A'
              ? 7
              : up === 'Z'
                ? 0
                : 2;
    if (step === 0) {
      x = sx;
      y = sy;
      continue;
    }
    for (let i = 0; i + step <= args.length; i += step) {
      const a = args.slice(i, i + step);
      const ox = rel ? x : 0;
      const oy = rel ? y : 0;
      const at = (j: number): Point => [(a[j] ?? 0) + ox, (a[j + 1] ?? 0) + oy];
      if (up === 'H') x = (a[0] ?? 0) + (rel ? x : 0);
      else if (up === 'V') y = (a[0] ?? 0) + (rel ? y : 0);
      else if (up === 'A') [x, y] = at(5);
      else {
        for (let j = 0; j + 2 < step; j += 2) out.push(at(j));
        [x, y] = at(step - 2);
      }
      out.push([x, y]);
      if (up === 'M' && i === 0) {
        sx = x;
        sy = y;
      }
    }
  }
  return out;
}

function shapePoints(kind: LtNode29['kind'], paint: Paint): Point[] {
  if (kind === 'rect') {
    const x = num(paint, 'x');
    const y = num(paint, 'y');
    const w = num(paint, 'width');
    const h = num(paint, 'height');
    return [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
  }
  if (kind === 'line')
    return [
      [num(paint, 'x1'), num(paint, 'y1')],
      [num(paint, 'x2'), num(paint, 'y2')],
    ];
  if (kind === 'ellipse' || kind === 'dot') {
    const cx = num(paint, 'cx');
    const cy = num(paint, 'cy');
    const rx = kind === 'dot' ? num(paint, 'r') : num(paint, 'rx', num(paint, 'r'));
    const ry = kind === 'dot' ? num(paint, 'r') : num(paint, 'ry', rx);
    return [
      [cx - rx, cy],
      [cx, cy - ry],
      [cx + rx, cy],
      [cx, cy + ry],
    ];
  }
  if (kind === 'polygon') {
    const n = numbers(str(paint, 'points'));
    const out: Point[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i] ?? 0, n[i + 1] ?? 0]);
    return out;
  }
  return pathPoints(str(paint, 'd'));
}

interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
function bounds(points: readonly Point[]): Bounds {
  if (points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
const corners = (b: Bounds): Point[] => [
  [b.x, b.y],
  [b.x + b.width, b.y],
  [b.x + b.width, b.y + b.height],
  [b.x, b.y + b.height],
];

/** A length or percentage along one axis of the fill box. */
function along(token: string, size: number): number {
  const keyword: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };
  const k = keyword[token];
  if (k !== undefined) return k * size;
  const n = Number.parseFloat(token);
  if (!Number.isFinite(n)) return size / 2;
  return token.endsWith('%') ? (n / 100) * size : n;
}
function originOf(text: string, box: Bounds): Point {
  const parts = (text === '' ? 'center' : text).trim().split(/\s+/u);
  let [h = 'center', v = 'center'] = parts;
  if (parts.length === 1 && (h === 'top' || h === 'bottom')) [h, v] = ['center', h];
  if (h === 'top' || h === 'bottom') [h, v] = [v, h];
  return [box.x + along(h, box.width), box.y + along(v, box.height)];
}

/** A CSS 2D transform about its origin, on the fill box (transform-box: fill-box). */
function transformOf(text: string, origin: string, box: Bounds): Matrix {
  let m: Matrix = IDENTITY;
  for (const f of text.matchAll(/([a-zA-Z0-9]+)\(([^)]*)\)/gu)) {
    const name = f[1] ?? '';
    const raw = (f[2] ?? '').split(/[\s,]+/u).filter(Boolean);
    const len = (i: number, size: number) => along(raw[i] ?? '0', size);
    const n = (i: number, fallback: number) => {
      const v = Number.parseFloat(raw[i] ?? '');
      return Number.isFinite(v) ? v : fallback;
    };
    const rad = (i: number) => (n(i, 0) * Math.PI) / 180;
    let next: Matrix;
    if (name === 'translate') next = [1, 0, 0, 1, len(0, box.width), raw[1] ? len(1, box.height) : 0];
    else if (name === 'translateX') next = [1, 0, 0, 1, len(0, box.width), 0];
    else if (name === 'translateY') next = [1, 0, 0, 1, 0, len(0, box.height)];
    else if (name === 'scale') next = [n(0, 1), 0, 0, n(1, n(0, 1)), 0, 0];
    else if (name === 'scaleX') next = [n(0, 1), 0, 0, 1, 0, 0];
    else if (name === 'scaleY') next = [1, 0, 0, n(0, 1), 0, 0];
    else if (name === 'rotate')
      next = [Math.cos(rad(0)), Math.sin(rad(0)), -Math.sin(rad(0)), Math.cos(rad(0)), 0, 0];
    else if (name === 'skewX') next = [1, 0, Math.tan(rad(0)), 1, 0, 0];
    else if (name === 'skewY') next = [1, Math.tan(rad(0)), 0, 1, 0, 0];
    else if (name === 'matrix') next = [n(0, 1), n(1, 0), n(2, 0), n(3, 1), n(4, 0), n(5, 0)];
    else throw new Error(`transform function not measured: ${name}`);
    m = times(m, next);
  }
  const [ox, oy] = originOf(origin, box);
  return times(times([1, 0, 0, 1, ox, oy], m), [1, 0, 0, 1, -ox, -oy]);
}

function drawnPoints(kind: LtNode29['kind'], paint: Paint): Point[] {
  const points = shapePoints(kind, paint);
  const box = bounds(points);
  const m = transformOf(str(paint, 'transform'), str(paint, 'origin'), box);
  return points.map((p) => apply(m, p));
}

const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function displacement(a: readonly Point[], b: readonly Point[]): number {
  if (a.length === b.length && a.length > 0) return Math.max(...a.map((p, i) => dist(p, b[i] ?? p)));
  const ca = corners(bounds(a));
  const cb = corners(bounds(b));
  return Math.max(...ca.map((p, i) => dist(p, cb[i] ?? p)));
}
function polylineLength(points: readonly Point[], closed: boolean): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1] ?? [0, 0], points[i] ?? [0, 0]);
  const first = points[0];
  const last = points[points.length - 1];
  if (closed && first && last) total += dist(first, last);
  return total;
}

/** The drawn intervals of a pathLength=1 stroke under its dash pattern and offset (SVG repeats an odd pattern twice). */
function dashIntervals(paint: Paint): (readonly [number, number])[] {
  const raw = numbers(str(paint, 'dashArray')).map((n) => Math.max(0, n));
  const pattern = raw.length % 2 === 1 ? [...raw, ...raw] : raw;
  const cycle = pattern.reduce((x, y) => x + y, 0);
  if (pattern.length === 0 || !(cycle > 0)) return [[0, 1]];
  const offset = num(paint, 'dashOffset');
  const out: (readonly [number, number])[] = [];
  // Position s on the stroke is at (s + offset) on the pattern.
  const first = Math.floor(offset / cycle) - 1;
  for (let k = first; k * cycle - offset < 1; k++) {
    let at = k * cycle - offset;
    for (let j = 0; j < pattern.length; j++) {
      const piece = pattern[j] ?? 0;
      if (j % 2 === 0) {
        const lo = Math.max(0, at);
        const hi = Math.min(1, at + piece);
        if (hi > lo) out.push([lo, hi]);
      }
      at += piece;
    }
  }
  return out;
}
const drawnShare = (intervals: readonly (readonly [number, number])[]) =>
  intervals.reduce((sum, [lo, hi]) => sum + hi - lo, 0);
/** The share of the stroke drawn in one and not the other. */
function dashDifference(a: Paint, b: Paint): number {
  const ia = dashIntervals(a);
  const ib = dashIntervals(b);
  const cuts = [0, 1, ...ia.flat(), ...ib.flat()].sort((x, y) => x - y);
  const inside = (set: readonly (readonly [number, number])[], s: number) =>
    set.some(([lo, hi]) => s >= lo && s < hi);
  let differ = 0;
  for (let i = 1; i < cuts.length; i++) {
    const lo = cuts[i - 1] ?? 0;
    const hi = cuts[i] ?? 0;
    if (hi <= lo) continue;
    const mid = (lo + hi) / 2;
    if (inside(ia, mid) !== inside(ib, mid)) differ += hi - lo;
  }
  return differ;
}

/** Shoelace area of a closed outline. */
function area(points: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i] ?? [0, 0];
    const [x1, y1] = points[(i + 1) % points.length] ?? [0, 0];
    sum += x0 * y1 - x1 * y0;
  }
  return Math.abs(sum) / 2;
}

const GRID_X = 48;
const GRID_Y = 24;
/**
 * Which of a grid of sample points of a part's box a CSS clip-path (inset, polygon or circle, in % or px of the box)
 * keeps.
 */
const MASKS = new Map<string, readonly boolean[]>();
function clipMask(clip: string, width: number, height: number): readonly boolean[] {
  const key = `${clip}|${String(width)}|${String(height)}`;
  const known = MASKS.get(key);
  if (known) return known;
  const mask = clipMaskOf(clip, width, height);
  if (MASKS.size > 20000) MASKS.clear();
  MASKS.set(key, mask);
  return mask;
}
function clipMaskOf(clip: string, width: number, height: number): boolean[] {
  const text = clip.trim();
  const len = (token: string, size: number) =>
    token.endsWith('%') ? (Number.parseFloat(token) / 100) * size : Number.parseFloat(token) || 0;
  const args = (/\(([^)]*)\)/u.exec(text)?.[1] ?? '').trim();
  let keep: (x: number, y: number) => boolean = () => true;
  if (text.startsWith('inset(')) {
    const t =
      args
        .split(/\s+round\s+/u)[0]
        ?.split(/[\s,]+/u)
        .filter(Boolean) ?? [];
    const [top = '0', right = top, bottom = top, left = right] = t;
    const box = [len(top, height), len(right, width), len(bottom, height), len(left, width)] as const;
    keep = (x, y) => x >= box[3] && x <= width - box[1] && y >= box[0] && y <= height - box[2];
  } else if (text.startsWith('polygon(')) {
    const corners = args.split(',').map((pair): Point => {
      const [x = '0', y = '0'] = pair.trim().split(/\s+/u);
      return [len(x, width), len(y, height)];
    });
    keep = (x, y) => {
      let inside = false;
      for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
        const [xi, yi] = corners[i] ?? [0, 0];
        const [xj, yj] = corners[j] ?? [0, 0];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    };
  } else if (text.startsWith('circle(')) {
    const [r = '50%', , cx = '50%', cy = '50%'] = args.split(/\s+/u);
    const radius = r.endsWith('%')
      ? (Number.parseFloat(r) / 100) * Math.sqrt((width * width + height * height) / 2)
      : Number.parseFloat(r) || 0;
    const ox = len(cx, width);
    const oy = len(cy, height);
    keep = (x, y) => Math.hypot(x - ox, y - oy) <= radius;
  }
  const out: boolean[] = [];
  for (let j = 0; j < GRID_Y; j++)
    for (let i = 0; i < GRID_X; i++)
      out.push(keep(((i + 0.5) / GRID_X) * width, ((j + 0.5) / GRID_Y) * height));
  return out;
}
const SHARES = new WeakMap<readonly boolean[], number>();
function kept(mask: readonly boolean[]): number {
  let share = SHARES.get(mask);
  if (share === undefined) {
    share = mask.filter(Boolean).length / mask.length;
    SHARES.set(mask, share);
  }
  return share;
}
/** The share of a part a clip keeps; with `whole`, any part kept counts in full (a thin strip still shows). */
const keptShare = (mask: readonly boolean[], whole: boolean) =>
  whole ? (kept(mask) > 0 ? 1 : 0) : kept(mask);
/** A clip's change as the share of the part it shows in one and not the other, in % of the part. */
function clipChange(a: string, b: string, width: number, height: number): number {
  if (a === b) return 0;
  const ma = clipMask(a, width, height);
  const mb = clipMask(b, width, height);
  return (100 * ma.filter((v, i) => v !== mb[i]).length) / ma.length;
}

// ---------------------------------------------------------------- the view, replayed

interface NativeAt {
  readonly box: number;
  readonly parts: ReviewedPoseFrame;
}
interface Picture {
  /** The overlay svg's own opacity (0 in a phase the item does not own). */
  svg: number;
  readonly nodes: Map<string, Paint>;
  readonly kinds: ReadonlyMap<string, LtNode29['kind']>;
  readonly stroked: ReadonlySet<string>;
  readonly fills: ReadonlyMap<string, string>;
  native: NativeAt;
}

function restPicture(motion: LtMotion29, ctx: LtMotionContext29, native: NativeAt): Picture {
  const nodes = new Map<string, Paint>();
  const kinds = new Map<string, LtNode29['kind']>();
  const stroked = new Set<string>();
  const fills = new Map<string, string>();
  for (const node of motion.scene(ctx)) {
    nodes.set(node.id, new Map(Object.entries(node.rest) as [string, Value][]));
    kinds.set(node.id, node.kind);
    if (node.stroke !== undefined && node.stroke !== 'none') stroked.add(node.id);
    if (node.fill !== undefined && node.fill !== 'none') fills.set(node.id, node.fill);
  }
  return { svg: 0, nodes, kinds, stroked, fills, native };
}
const clonePicture = (p: Picture): Picture => ({
  ...p,
  nodes: new Map(Array.from(p.nodes, ([id, paint]) => [id, new Map(paint)])),
});
function paint(p: Picture, frame: LtMotionFrame29): void {
  for (const node of frame.nodes ?? []) {
    const own = p.nodes.get(node.id);
    if (!own) continue;
    for (const [key, value] of Object.entries(node) as [keyof LtNodePaint29 | 'id', unknown][])
      if (key !== 'id' && (typeof value === 'number' || typeof value === 'string')) own.set(key, value);
  }
}

interface Run {
  readonly motion: LtMotion29;
  readonly movement: Movement;
  readonly ctx: LtMotionContext29;
  readonly tier: 'pro' | 'max';
  readonly inMs: number;
  readonly outMs: number;
  readonly takeoverMs: number;
  /** The reviewed item's own (approved) in and out, under an owned one. */
  readonly reviewedIn: number;
  readonly reviewedOut: number;
}

function runOf(motion: LtMotion29, movement: Movement): Run {
  const animation = animationById(motion.id);
  const tier = animation.reviewed?.tier === 'max' ? 'max' : 'pro';
  const options = { movement, tier, reduced: false, drawing: 'tiered' } as const;
  const reviewedIn = lowerThirdLiveLength(animation, 'in', UNITS, options);
  const reviewedOut = lowerThirdLiveLength(animation, 'out', UNITS, options);
  const calm = movement === 'calm';
  return {
    motion,
    movement,
    ctx: sampleLtContext29({ movement }),
    tier,
    inMs: !calm && motion.owns.includes('in') ? motion.inMs : reviewedIn,
    outMs: !calm && motion.owns.includes('out') ? motion.outMs : reviewedOut,
    takeoverMs: calm ? lowerThirdTakeoverLength(options) : motion.takeoverMs,
    reviewedIn,
    reviewedOut,
  };
}

/** The native faces as the view paints them: the reviewed live pose, the item's native slots merged over it. */
function nativeAt(
  run: Run,
  phase: 'in' | 'out' | 'still',
  t: number,
  frame: LtMotionFrame29 | null,
): NativeAt {
  const animation = animationById(run.motion.id);
  const options = { movement: run.movement, tier: run.tier, reduced: false, drawing: 'tiered' } as const;
  const length = phase === 'in' ? run.inMs : phase === 'out' ? run.outMs : 0;
  const reviewedLength = phase === 'in' ? run.reviewedIn : phase === 'out' ? run.reviewedOut : 0;
  const at = frame && length > 0 && reviewedLength > 0 ? (t * reviewedLength) / length : t;
  const live = lowerThirdLiveFrame(animation, phase, at, UNITS, options).frame;
  const merged = frame ? mergeReviewedNative29(live, frame.native) : live;
  return { box: merged.box.opacity, parts: merged.reviewed?.parts ?? {} };
}

function steps(from: number, to: number): number[] {
  const out: number[] = [];
  for (let t = from; t < to; t += FRAME_MS) out.push(t);
  out.push(to);
  return out;
}

// ---------------------------------------------------------------- comparing two pictures

const HIDDEN_SLOTS = new Set(['panel', 'accent', 'flare']);
const SLOTS = ['panel', 'accent', 'flare', 'name', 'role'] as const;
type Slot = (typeof SLOTS)[number];

function slotSize(box: LtBox29, slot: string): readonly [number, number] {
  const line = slot === 'name' ? box.lines[0] : slot === 'role' ? box.lines[1] : undefined;
  return line ? [line.rect.width, line.rect.height] : [box.width, box.height];
}

/** A reviewed pose as the corners of its part's box: pixels, % of the part, scale, rotate, rotateX's projected height. */
function posePoints(pose: ReviewedPose | undefined, size: readonly [number, number], px: number): Point[] {
  const [w, h] = size;
  const p = pose ?? {};
  const box: Bounds = { x: 0, y: 0, width: w, height: h };
  const tx = (p.x ?? 0) * px + ((p.xp ?? 0) / 100) * w;
  const ty = (p.y ?? 0) * px + ((p.yp ?? 0) / 100) * h;
  const s = p.s ?? 1;
  const sx = s * (p.sx ?? 1);
  const sy = s * (p.sy ?? 1) * Math.cos(((p.rx ?? 0) * Math.PI) / 180);
  const r = ((p.r ?? 0) * Math.PI) / 180;
  // As reviewedPose writes it: translate, scale, rotate, about the origin.
  const own: Matrix = times(times([1, 0, 0, 1, tx, ty], [sx, 0, 0, sy, 0, 0]), [
    Math.cos(r),
    Math.sin(r),
    -Math.sin(r),
    Math.cos(r),
    0,
    0,
  ]);
  const [ox, oy] = originOf(p.org ?? '', box);
  const about = times(times([1, 0, 0, 1, ox, oy], own), [1, 0, 0, 1, -ox, -oy]);
  return corners(box).map((c) => apply(about, c));
}

/** How strongly a native face shows: the band's opacity, its own, 0 when it has no area, times the share it clips to. */
function slotShown(run: Run, n: NativeAt, slot: Slot, whole = false, pose = n.parts[slot]): number {
  if (!pose) return HIDDEN_SLOTS.has(slot) ? 0 : n.box;
  const size = slotSize(run.ctx.box, slot);
  if (area(posePoints(pose, size, run.ctx.box.px)) < 0.25) return 0;
  return (
    n.box *
    Math.min(1, Math.max(0, pose.op ?? 1)) *
    keptShare(clipMask(pose.cl ?? '', size[0], size[1]), whole)
  );
}

interface NodeLook {
  readonly shown: number;
  readonly points: Point[];
  readonly bounds: Bounds;
}
/** How strongly an overlay node shows: opacity, 0 when it draws nothing (no area, no stroke left), times its clip. */
function nodeLook(p: Picture, id: string, own: Paint, whole = false): NodeLook {
  const kind = p.kinds.get(id) ?? 'rect';
  const points = drawnPoints(kind, own);
  const raw = shapePoints(kind, own);
  const box = bounds(raw);
  const m = transformOf(str(own, 'transform'), str(own, 'origin'), box);
  // SVG draws no rect or ellipse of zero width or height, and nothing under a flat (non-invertible) transform.
  const degenerate =
    Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-9 ||
    ((kind === 'rect' || kind === 'ellipse' || kind === 'dot') && (box.width <= 0 || box.height <= 0));
  const closed = kind === 'rect' || kind === 'polygon' || /z/iu.test(str(own, 'd'));
  // Visibility ramps in over the first 4 px² of area or 2 px of drawn stroke (no step at a size of 0).
  const fill = p.fills.has(id) && kind !== 'line' ? Math.min(1, area(points) / 4) : 0;
  const stroke = p.stroked.has(id)
    ? Math.min(1, (drawnShare(dashIntervals(own)) * polylineLength(points, closed)) / 2)
    : 0;
  const clip = keptShare(clipMask(str(own, 'clipPath'), box.width, box.height), whole);
  const opacity = Math.max(0, num(own, 'opacity', 1));
  const shown = degenerate ? 0 : p.native.box * p.svg * opacity * clip * Math.max(fill, stroke);
  return { shown, points, bounds: box };
}

/** The native panel, whole and unmoved at full strength: ground-ink overlay nodes over it change nothing seen. */
function panelOpaque(run: Run, n: NativeAt): boolean {
  const pose = n.parts.panel;
  if (!pose || slotShown(run, n, 'panel') < 0.99) return false;
  const size = slotSize(run.ctx.box, 'panel');
  return displacement(posePoints(pose, size, run.ctx.box.px), posePoints(undefined, size, 1)) < PX;
}

function compare(run: Run, handover: string, a: Picture, b: Picture, whole = false): Pop29[] {
  const pops: Pop29[] = [];
  const push = (target: string, field: string, size: number, unit: 'op' | 'px' | '%') => {
    if (unit === 'op' ? size >= OP : size >= PX)
      pops.push({
        id: run.motion.id,
        movement: run.movement,
        handover,
        target,
        field,
        size: Math.round(size * 1000) / 1000,
        unit,
      });
  };
  // Overlay nodes, under the band's own (box) opacity.
  const masked = panelOpaque(run, a.native) && panelOpaque(run, b.native);
  for (const [id, pa] of a.nodes) {
    const pb = b.nodes.get(id);
    if (!pb) continue;
    if (masked && a.fills.get(id) === 'ground' && !a.stroked.has(id)) continue;
    const la = nodeLook(a, id, pa, whole);
    const lb = nodeLook(b, id, pb, whole);
    push(id, 'opacity', Math.abs(la.shown - lb.shown), 'op');
    if (Math.min(la.shown, lb.shown) < OP) continue;
    push(id, 'geometry', displacement(la.points, lb.points), 'px');
    push(id, 'rx', Math.abs(num(pa, 'rx') - num(pb, 'rx')), 'px');
    if (a.stroked.has(id)) {
      const closed = a.kinds.get(id) === 'rect' || a.kinds.get(id) === 'polygon';
      push(id, 'dash', dashDifference(pa, pb) * polylineLength(lb.points, closed), 'px');
    }
    push(
      id,
      'clip',
      clipChange(str(pa, 'clipPath'), str(pb, 'clipPath'), la.bounds.width, la.bounds.height),
      '%',
    );
  }
  // Native faces.
  const px = run.ctx.box.px;
  for (const slot of SLOTS) {
    const oa = slotShown(run, a.native, slot, whole);
    const ob = slotShown(run, b.native, slot, whole);
    push(`native.${slot}`, 'opacity', Math.abs(oa - ob), 'op');
    if (Math.min(oa, ob) < OP) continue;
    const size = slotSize(run.ctx.box, slot);
    const pa = a.native.parts[slot];
    const pb = b.native.parts[slot];
    push(
      `native.${slot}`,
      'geometry',
      displacement(posePoints(pa, size, px), posePoints(pb, size, px)),
      'px',
    );
    push(`native.${slot}`, 'clip', clipChange(pa?.cl ?? '', pb?.cl ?? '', size[0], size[1]), '%');
  }
  for (const [key, line] of [
    ['nu', 'name'],
    ['ru', 'role'],
  ] as const) {
    const fa = a.native.parts[key];
    const fb = b.native.parts[key];
    if (!fa && !fb) continue;
    const size = slotSize(run.ctx.box, line);
    const unitSize = [size[0] / UNITS, size[1]] as const;
    for (let i = 0; i < UNITS; i++) {
      const ua = fa?.(i, UNITS - 1);
      const ub = fb?.(i, UNITS - 1);
      const oa = slotShown(run, a.native, line, whole) * Math.min(1, Math.max(0, ua?.op ?? 1));
      const ob = slotShown(run, b.native, line, whole) * Math.min(1, Math.max(0, ub?.op ?? 1));
      push(`native.${key}[${String(i)}]`, 'opacity', Math.abs(oa - ob), 'op');
      if (Math.min(oa, ob) < OP) continue;
      push(
        `native.${key}[${String(i)}]`,
        'geometry',
        displacement(posePoints(ua, unitSize, px), posePoints(ub, unitSize, px)),
        'px',
      );
    }
  }
  const caretA = a.native.parts.caret;
  const caretB = b.native.parts.caret;
  if (caretA || caretB)
    push('native.caret', 'opacity', Math.abs((caretA?.op ?? 0) - (caretB?.op ?? 0)), 'op');
  return pops;
}

/** What still shows at the end of an out: it must be nothing (the view then removes the lower third). */
function leftOver(run: Run, p: Picture): Pop29[] {
  const gone: Picture = {
    ...p,
    svg: 0,
    native: {
      box: p.native.box,
      parts: {
        ...p.native.parts,
        ...Object.fromEntries(SLOTS.map((slot) => [slot, { ...p.native.parts[slot], op: 0 }])),
      },
    },
  };
  return compare(run, 'e:out-end', p, gone, true).filter((pop) => pop.field === 'opacity');
}

// ---------------------------------------------------------------- the handovers

function landedIn(run: Run): Picture {
  const { motion, ctx } = run;
  const p = restPicture(motion, ctx, nativeAt(run, 'in', 0, null));
  if (!motion.owns.includes('in')) {
    p.native = nativeAt(run, 'in', run.inMs, null);
    return p;
  }
  p.svg = 1;
  for (const t of steps(0, run.inMs)) {
    const frame = motion.frame('in', t, ctx);
    paint(p, frame);
    p.native = nativeAt(run, 'in', t, frame);
  }
  return p;
}

function still(run: Run, p: Picture, ms: number, ctx = run.ctx): Picture {
  const frame = run.motion.frame('still', ms, ctx);
  const next = clonePicture(p);
  paint(next, frame);
  next.svg = 1;
  next.native = nativeAt(run, 'still', ms, frame);
  return next;
}

/** How big a set of jumps is, in thresholds. */
const score = (pops: readonly Pop29[]) =>
  pops.reduce((sum, pop) => sum + pop.size / (pop.unit === 'op' ? OP : PX), 0);

/**
 * Jumps inside the still: each frame step whose change does not shrink as the step does (a discontinuity), found by
 * halving the step down to 0.01 ms.
 */
function stillJumps(run: Run, start: Picture, until: number): { picture: Picture; pops: Pop29[] } {
  let p = start;
  const pops: Pop29[] = [];
  let t0 = 0;
  for (const t1 of steps(FRAME_MS, until)) {
    const next = still(run, p, t1);
    let whole = score(compare(run, 'scan', p, next));
    let lo = t0;
    let hi = t1;
    // A smooth change splits about evenly between the two halves of a step; a jump stays whole in one of them.
    while (whole > 0 && hi - lo > 0.01) {
      const mid = (lo + hi) / 2;
      const at = still(run, p, mid);
      const left = score(compare(run, 'scan', still(run, p, lo), at));
      const right = score(compare(run, 'scan', at, still(run, p, hi)));
      if (Math.max(left, right) < 0.75 * whole) whole = 0;
      else if (left >= right) [hi, whole] = [mid, left];
      else [lo, whole] = [mid, right];
    }
    if (whole > 0)
      pops.push(...compare(run, `b:still@${String(Math.round(hi))}`, still(run, p, lo), still(run, p, hi)));
    p = next;
    t0 = t1;
  }
  return { picture: p, pops };
}

function outFrom(run: Run, p: Picture, handover: string): { pops: Pop29[]; end: Picture } {
  const { motion, ctx } = run;
  const first = motion.frame('out', 0, ctx);
  const at0 = clonePicture(p);
  paint(at0, first);
  at0.svg = 1;
  at0.native = nativeAt(run, 'out', 0, first);
  const pops = compare(run, handover, p, at0);
  const end = at0;
  // The last frame the view paints is just before the out's end (at its end it removes the lower third).
  for (const t of steps(FRAME_MS, run.outMs - 0.01)) {
    const frame = motion.frame('out', t, ctx);
    paint(end, frame);
    end.native = nativeAt(run, 'out', t, frame);
  }
  return { pops, end };
}

/** The outgoing band for a takeover, in the incoming band's pixels: a shorter, narrower one 12 px lower. */
function fromBox(): LtBox29 {
  const own = sampleLtBox29();
  const shift = (r: { x: number; y: number; width: number; height: number }, w: number) => ({
    x: r.x,
    y: r.y + 12,
    width: r.width * w,
    height: r.height * 0.8,
  });
  return {
    ...own,
    x: 0,
    y: 12,
    width: 820,
    height: 172,
    lines: own.lines.map((line) => ({
      rect: shift(line.rect, 0.7),
      words: line.words.map((r) => shift(r, 0.7)),
      graphemes: line.graphemes.map((r) => shift(r, 0.7)),
    })),
  };
}

function takeover(run: Run, withFrom: boolean): Pop29[] {
  const { motion } = run;
  const ctx = withFrom ? { ...run.ctx, from: fromBox() } : run.ctx;
  const p = restPicture(motion, run.ctx, nativeAt(run, 'still', 0, null));
  p.svg = 1;
  for (const t of steps(0, run.takeoverMs)) {
    const frame = motion.frame('takeover', t, ctx);
    paint(p, frame);
    p.native = nativeAt(run, 'still', 0, frame);
  }
  return compare(run, withFrom ? 'd:takeover-end' : 'd:takeover-end(no from)', p, still(run, p, 0));
}

export function measureHandovers29(id: string, movement: Movement): Pop29[] {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`not registered: ${id}`);
  const run = runOf(motion, movement);
  const pops: Pop29[] = [];
  // a: in -> still.
  const landed = landedIn(run);
  const still0 = still(run, landed, 0);
  pops.push(...compare(run, 'a:in-still', landed, still0));
  // b: the loop wrap (Bold: loopMs; Calm: 24000 as well), and any jump inside the still.
  const periods = [motion.loopMs, ...(movement === 'calm' ? [24000] : [])].filter((ms) => ms > 0);
  const longest = Math.max(1000, ...periods);
  for (const period of periods) {
    const before = still(run, still0, period - 1);
    pops.push(...compare(run, `b:wrap@${String(period)}`, before, still(run, before, period)));
  }
  const scanned = stillJumps(run, still0, longest + 200).pops.filter(
    (pop) => !periods.some((ms) => pop.handover === `b:still@${String(ms)}`),
  );
  // A value rounded to a few decimals steps the same small amount again and again: one entry, not a jump each time.
  const repeats = new Map<string, Pop29[]>();
  for (const pop of scanned) {
    const key = `${pop.target}.${pop.field}`;
    repeats.set(key, [...(repeats.get(key) ?? []), pop]);
  }
  for (const list of repeats.values()) {
    const first = list[0];
    if (!first) continue;
    if (list.length > ROUNDING_REPEATS)
      pops.push({ ...first, handover: 'b:still-rounding', size: Math.max(...list.map((pop) => pop.size)) });
    else pops.push(...list);
  }
  // c: still -> out, at landing and mid-loop; e: nothing left at the end of the out.
  const atLanding = outFrom(run, still0, 'c:still0-out');
  pops.push(...atLanding.pops, ...leftOver(run, atLanding.end));
  const half = (movement === 'calm' ? 24000 : motion.loopMs) / 2;
  if (half > 0) {
    let mid = still0;
    for (const t of steps(FRAME_MS, half)) mid = still(run, mid, t);
    pops.push(...outFrom(run, mid, `c:still${String(half)}-out`).pops);
  }
  // d: takeover end -> the incoming item's still at 0.
  if (motion.owns.includes('takeover')) pops.push(...takeover(run, true), ...takeover(run, false));
  return pops;
}

// ---------------------------------------------------------------- the known pops

/**
 * Why a listed jump stays (N/reports/ui29/build/SC-CONT-REPORT.md has each one's size):
 * - json: the pinned JSON's own keys, or a value the port names where the JSON is silent, differ on the two sides;
 * - pinned: a porting choice an existing test pins (the owner's call);
 * - handoff: an overlay copy takes over from, or back to, a native part in the same place (nothing seen changes);
 * - hidden: the jump happens under an opaque part drawn over it;
 * - contract: frame() is a pure seek with no memory of the loop, so an out from mid-loop starts from landed;
 * - look: the port's own geometry, left for the owner's look;
 * - rounding: a shared painter rounds a normalised dash to 3 decimals, so a slow light steps a few px at a time;
 * - model: this replay sizes a native part (accent, flare) as the band; read in the code, nothing seen changes.
 */
type PopClass29 = 'json' | 'pinned' | 'handoff' | 'hidden' | 'contract' | 'look' | 'rounding' | 'model';
interface KnownPop29 {
  readonly id: string;
  /** The node or native slot; '*' stands for any run of characters. */
  readonly target: string;
  /** Handover letters: a in -> still, b loop, c still -> out, d takeover end, e out end. */
  readonly at: string;
  readonly why: PopClass29;
  readonly note: string;
}
const k = (id: string, target: string, at: string, why: PopClass29, note: string): KnownPop29 => ({
  id,
  target,
  at,
  why,
  note,
});
// prettier-ignore
const KNOWN_POPS: readonly KnownPop29[] = [
  k('split-cross', 'p2', 'a', 'pinned', 'joint at SPLIT_CROSS_JOINT_REST_OPACITY 1 (not in the JSON) after an in that never shows it; split-cross.test.ts:26'),
  k('split-cross', 'native.panel', 'e', 'json', 'out holds base.panel (LCC report); the JSON out never clears the plate'),
  k('letter-spread', 'p*-*-l', 'a', 'pinned', 'guides appear at GUIDE_OPACITY 0.1 at landing; letter-spread.test.ts:100,115'),
  k('letter-spread', 'p*-*-r', 'a', 'pinned', 'guides appear at GUIDE_OPACITY 0.1 at landing; letter-spread.test.ts:100,115'),
  k('hairline-centre', 'upper', 'd', 'json', 'takeover ground lines at 1, landed item has none (LCA report)'),
  k('hairline-centre', 'lower', 'd', 'json', 'takeover ground lines at 1, landed item has none (LCA report)'),
  k('hairline-centre', 'native.accent', 'e', 'json', 'hairline "retained" through the out (JSON)'),
  k('gold-sparks', 'p*', 'acd', 'json', 'in/takeover end with the emitter at e = 1, op GOLD_SPARKS_EMITTER_OPACITY_29; loop starts at e = 0, op 0.08'),
  k('glint-twice', 'p0', 'acd', 'pinned', 'GLINT_TWICE_LANDED_OPACITY 0.18 full arc; loop starts at arcProgress 0, op 0.08 (JSON); glint-twice.test.ts:62'),
  k('ribbon-wave', 'p*', 'acd', 'json', 'in ends at fold depth 0; loop key 0 is depth 1 px'),
  k('word-cascade-fade', 'p1', 'acd', 'json', 'loop frame 0 is not the landed pose (JSON)'),
  k('swap-roll', 'hl-*', 'acd', 'pinned', 'loop highlight at 0.1 from loop frame 0; swap-roll.test.ts:98'),
  k('plate-iris', 'highlight', 'acd', 'pinned', 'loop highlight at 0.1 from loop frame 0; plate-iris.test.ts:109'),
  k('card-lift', 'reflection', 'acd', 'pinned', 'reflection at LND_LOOP_OPACITY_MAX 0.1 from loop frame 0; card-lift.test.ts:144'),
  k('name-first', 'margin-light', 'acd', 'pinned', 'margin light at LND_LOOP_OPACITY_MAX 0.1 from loop frame 0; name-first.test.ts:131'),
  k('sidebar-glint', 'contour', 'acd', 'pinned', 'contour at 0.1 from loop frame 0; sidebar-glint.test.ts:80'),
  k('ticker-band', 'p1', 'acd', 'pinned', 'dotted path at LNB_LOOP_OPACITY_MAX from loop frame 0; ticker-band.test.ts:95'),
  k('ticker-in', 'p2-h', 'acd', 'pinned', 'highlight at 0.1 from loop frame 0; ticker-in.test.ts:87'),
  k('underline-dual', 'p0-dash', 'ac', 'pinned', 'dash at 0.1 from loop frame 0; underline-dual.test.ts:96'),
  k('underline-dual', 'p0-dash', 'd', 'json', 'takeover ends with the dash drawn to 1 at its takeover constant; loop key 0 is progress 0'),
  k('swap-slide', 'p2-glow', 'acd', 'pinned', 'glow at 0.1 from loop frame 0; swap-slide.test.ts:73'),
  k('tab-stack', 'p1-edge', 'acd', 'pinned', 'edge highlight at 0.08 from loop frame 0; tab-stack.test.ts:70'),
  k('split-stagger', 'p2-light', 'acd', 'pinned', 'light at 0.08 from loop frame 0; split-stagger.test.ts:78'),
  k('corner-close', 'p2-hl', 'acd', 'pinned', 'highlight at 0.08 from loop frame 0; corner-close.test.ts:93'),
  k('glint-edge', 'p0-*', 'acd', 'json', 'in/takeover end with all 12 points lit; the loop relay starts with one dim point'),
  k('sidebar-push', 'p0', 'acd', 'json', 'loop p0 opacity key 0 is 0.8; landed (and out key 240) is 1'),
  k('hairline-type', 'p2', 'acd', 'json', 'shuttle at 1 when landed; loop opacity key 0 is 0'),
  k('beam-gl', 'p*-light', 'd', 'json', 'takeover ends with the light front at 1; loop key 0 is 0'),
  k('corner-close', 'p0', 'c', 'json', 'out planes held at the JSON first key (180 ms) 0.2 from 0, CORNER_CLOSE_OUT_PLANE_SCALE_29 = 1'),
  k('corner-close', 'p1', 'c', 'json', 'out planes held at the JSON first key (180 ms) 0.2 from 0, CORNER_CLOSE_OUT_PLANE_SCALE_29 = 1'),
  k('double-hairline', 'cap*', 'c', 'pinned', 'caps at 1 from out 0; double-hairline.test.ts:26'),
  k('letter-rise', 'base-*', 'c', 'pinned', 'baselines show at BASELINE_OPACITY 0.6 (not in the JSON) from out 0; letter-rise.test.ts:61'),
  k('swap-roll', 'edge-*', 'c', 'pinned', 'viewport edges at 1 from out 0; swap-roll.test.ts:40-41'),
  k('letter-drop', 'p0-*', 'c', 'hidden', 'resting dots at the JSON first key 1 from out 0, under their own opaque cells (p1 drawn over p0)'),
  k('corner-fill', 'p0-*', 'c', 'handoff', 'strips tile the plate at flatten 0 and replace it (square corners: a rounded look shows its corners change)'),
  k('corner-fill', 'native.panel', 'c', 'handoff', 'strips tile the plate at flatten 0 and replace it (square corners: a rounded look shows its corners change)'),
  k('plate-iris', 'wedge-*', 'c', 'handoff', 'wedges are the plate: the native ground hands over at the first out frame (square corners: a rounded look shows its corners change)'),
  k('plate-iris', 'native.panel', 'c', 'handoff', 'wedges are the plate: the native ground hands over at the first out frame (square corners: a rounded look shows its corners change)'),
  k('card-lift', 'accent-fold', 'c', 'handoff', 'flat fold copy of the accent replaces the native accent (accent CSS geometry not modelled)'),
  k('card-lift', 'native.accent', 'c', 'handoff', 'flat fold copy of the accent replaces the native accent (accent CSS geometry not modelled)'),
  k('ticker-band', 'p0', 'cd', 'handoff', 'overlay copy of the native role band, identical geometry'),
  k('underline-ink', 'ink', 'cd', 'handoff', 'overlay copy of the native vector ink (rests hidden while the native draws it); drawn in accent while the native ink is gold, so the colour can jump'),
  k('split-meet', 'nameGround', 'cd', 'look', 'row grounds stand in for the full-width plate at the width of their own row; takeover widths pinned split-meet.test.ts:51-52'),
  k('split-meet', 'roleGround', 'cd', 'look', 'row grounds stand in for the full-width plate at the width of their own row; takeover widths pinned split-meet.test.ts:51-52'),
  k('split-meet', 'native.panel', 'cd', 'look', 'row grounds stand in for the full-width plate at the width of their own row; takeover widths pinned split-meet.test.ts:51-52'),
  k('corner-brackets', 'native.accent', 'cd', 'model', 'probe sizes the bracket part as the band; armClip at full arm length keeps the whole bracket (no change seen)'),
  k('corner-brackets', 'native.flare', 'cd', 'model', 'probe sizes the bracket part as the band; armClip at full arm length keeps the whole bracket (no change seen)'),
  k('ribbon-left', 'toPanel', 'd', 'handoff', 'incoming surface (full box) hands back to the native plate'),
  k('ribbon-left', 'native.panel', 'd', 'handoff', 'incoming surface (full box) hands back to the native plate'),
  k('sidebar-rise', 'toPanel', 'd', 'handoff', 'incoming ground (full box) hands back to the native plate'),
  k('sidebar-rise', 'native.panel', 'd', 'handoff', 'incoming ground (full box) hands back to the native plate'),
  k('tab-pop-slide', 'ground', 'd', 'handoff', 'incoming ground (full box) hands back to the native plate'),
  k('tab-pop-slide', 'native.panel', 'd', 'handoff', 'incoming ground (full box) hands back to the native plate'),
  k('letter-drop', 'p2', 'e', 'json', 'role underline: no p2 track in the JSON out'),
  k('plate-drop', 'p2', 'e', 'json', 'lower stop: no track clears it in the JSON out'),
  k('type-both', 'p2', 'e', 'json', '0.08 depth face: no track clears it in the JSON out'),
  k('plate-shutter', 'p2', 'e', 'json', '0.08 depth face: no track clears it in the JSON out'),
  k('word-cascade-settle', 'p1-*', 'e', 'json', 'dashes: no track clears them in the JSON out'),
  k('plate-slant', 'p0', 'e', 'json', 'facet outline flattens onto its edge and stays (no opacity track in the JSON out)'),
  k('plate-slant', 'p1', 'e', 'json', 'facet outline flattens onto its edge and stays (no opacity track in the JSON out)'),
  k('plate-slant', 'p2', 'e', 'json', 'facet outline flattens onto its edge and stays (no opacity track in the JSON out)'),
  k('sidebar-glint', 'contour', 'b', 'look', 'loop dot jumps between segments: the port runs them p0, p2, p1 (builder look choice)'),
  k('corner-close', 'p2-hl', 'b', 'rounding', 'lccFixed rounds the normalised dash to 3 decimals'),
  k('underline-dual', 'p0-dash', 'b', 'rounding', 'rw2bNum rounds the normalised dash to 3 decimals'),
  k('underline-ink', 'glow', 'b', 'rounding', 'the normalised dash is rounded to 3 decimals'),
  k('word-cascade-up', 'edge-*', 'b', 'rounding', 'the normalised dash is rounded to 3 decimals'),
  k('beam-gl', 'p*-light', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('gold-thread', 'p*-light', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('particles-gl', 'p*-*', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('plate-breath', 'native.accent', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('plate-drop', 'p*-point', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('plate-shutter', 'p*-light', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('plate-slant', 'p3-dash', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('ribbon-gl', 'p*-light-*', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('swap-cross', 'p*-seg-*', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('tab-flip', 'native.accent', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
  k('type-caret', 'p2', 'c', 'contract', 'out from mid-loop starts from the landed pose (frame() has no loop memory)'),
];

function glob(pattern: string): RegExp {
  const parts = pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/gu, '\\$&'));
  return new RegExp(`^${parts.join('.*')}$`, 'u');
}
const GLOBS = new Map(KNOWN_POPS.map((known) => [known, glob(known.target)]));
export const knownPop29 = (pop: Pop29): KnownPop29 | undefined =>
  KNOWN_POPS.find(
    (known) =>
      known.id === pop.id &&
      known.at.includes(pop.handover.charAt(0)) &&
      GLOBS.get(known)?.test(pop.target) === true,
  );
const label = (pop: Pop29) =>
  `${pop.movement} ${pop.handover} ${pop.target}.${pop.field} ${String(pop.size)}${pop.unit === 'op' ? '' : pop.unit}`;

const dump = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env[
  'LT29_HANDOVER_DUMP'
];

describe('alpha.29 lower-third motions: phase handovers (SC-CONT)', () => {
  const ids = ltMotionIds29();
  it('measures all 48 reviewed motions, and lists pops only for them', () => {
    expect(ids).toHaveLength(48);
    expect(KNOWN_POPS.filter((known) => !ids.includes(known.id))).toEqual([]);
  });
  for (const id of ids)
    it(`${id}: every pop at a handover is a known one`, () => {
      const pops = (['bold', 'calm'] as const).flatMap((movement) => measureHandovers29(id, movement));
      if (dump === '1')
        console.log(
          `LT29-HANDOVER-JSON ${JSON.stringify({ id, pops: pops.map((pop) => ({ ...pop, why: knownPop29(pop)?.why ?? 'UNLISTED' })) })}`,
        );
      expect(pops.filter((pop) => Number.isNaN(pop.size))).toEqual([]);
      expect(pops.filter((pop) => !knownPop29(pop)).map(label)).toEqual([]);
      const used = new Set(pops.map(knownPop29));
      expect(
        KNOWN_POPS.filter((known) => known.id === id && !used.has(known)).map((known) => known.target),
      ).toEqual([]);
    });
});
