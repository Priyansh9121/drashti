/**
 * gold-thread, "Extruded frame" (Max, LT-ANIMATION-REWORKS-29.json item sha 18490e5e…): four shallow extruded
 * rails meet around the reading ground, leaving one open gap. scene()/frame() are the Pro flat twin: the rail frame
 * (p0) is drawn as its front faces, its projected depth faces (one-point perspective toward the band centre) and a
 * reflected segment; the gap's hairline (p1) as a stroked path; the background depth plane (p2) as a projected
 * polygon. Rails are intervals of one contour parameter, so growth at the joints, the gap and the circulating
 * highlight are real geometry. `gpuFor(box)` is the whole design for the shared three kernel (goldThreadGpu29: eight
 * joint-anchored rail arms on one shared contour, the gap's hairline and the back plane, in the same perspective,
 * with their growth, depth, gap, circulating light and takeover morph); `gpu` is the sample band's copy.
 */
import type { TemplateVolume29, VolumeKeyframe29 } from '../../templates/lower-third-template-types';
import {
  ltLoopMs29,
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from '../kit/contract';
import { sampleLtBox29 } from '../kit/conformance';
import { LT_GPU_SECTION_MIN_29, ltGpuLength29, ltGpuPoint29, ltGpuSpace29 } from './gpu';
import {
  LT_MAXC_MATERIAL_29,
  LT_MAXC_SEGMENTS_MAX_29,
  clamp01,
  ltCalmFade29,
  ltDepthK29,
  ltFromPanel29,
  ltGpuKeys29,
  ltKeys29,
  ltKeysAt29,
  ltMapKeys29,
  ltPath29,
  ltPerspective29,
  ltPoints29,
  type LtPoint29,
} from './maxc-shared';
import { lerp } from '../../../lerp';

export const GOLD_THREAD_ID_29 = 'gold-thread';
export const GOLD_THREAD_SHA256_29 = '18490e5ec47231e854a3619d2fdb9c79e4809a2dc5421d285293dcd548948c58';

/** Parts, verbatim (normalised band). */
export const GOLD_THREAD_PARTS_29 = {
  p0: { x: 0.01, y: 0.02, width: 0.98, height: 0.96 },
  p1: { x: 0.72, y: 0.02, width: 0.2, height: 0.008 },
  p2: { x: 0.02, y: 0.04, width: 0.96, height: 0.92 },
} as const;

/** Tracks, verbatim. depthPx is authored 1080p px. */
export const GOLD_THREAD_TRACKS_29 = {
  in: {
    ms: 700,
    railBuildProgress: ltKeys29([0, 0], [460, 1], [700, 1]),
    depthPx: ltKeys29([0, 0], [320, 5], [700, 5]),
    gapProgress: ltKeys29([0, 0], [460, 1], [700, 1]),
    name: ltKeys29([0, 0], [240, 0], [500, 1]),
    role: ltKeys29([0, 0], [300, 0], [560, 1]),
  },
  out: {
    ms: 420,
    gapLength: ltKeys29([0, 0.05], [260, 1], [420, 1]),
    depthPx: ltKeys29([80, 5], [320, 0], [420, 0]),
    p2Opacity: ltKeys29([160, 1], [420, 0]),
    name: ltKeys29([0, 1], [140, 0], [420, 0]),
    role: ltKeys29([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    ms: 600,
    cornerContourMorph: ltKeys29([0, 0], [380, 1], [600, 1]),
    gapProgress: ltKeys29([0, 0], [460, 1], [600, 1]),
    fromWords: ltKeys29([0, 1], [300, 1], [600, 0]),
    toWords: ltKeys29([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    ms: 12000,
    railHighlight: ltKeys29([0, 0], [6000, 1], [12000, 0]),
    lightOpacity: ltKeys29([0, 0.08], [6000, 0.18], [12000, 0.08]),
  },
} as const;

/** Calm, verbatim. */
export const GOLD_THREAD_CALM_29 = {
  inMs: 250,
  outMs: 180,
  handoverMs: 250,
  maxOrnamentOpacity: 0.1,
  loopPeriodMs: 24000,
} as const;

// ---- Values the JSON does not give (owner's look) ----
/** Rail face thickness in the band plane, authored 1080p px. */
export const GOLD_THREAD_RAIL_PX_1080 = 4;
/** The flat twin's perspective focal length, authored 1080p px; the depth faces recede toward the vanishing point. */
export const GOLD_THREAD_FOCAL_PX_1080 = 400;
/** The vanishing point, normalised band (the centre, so every rail shows its inner depth face). */
export const GOLD_THREAD_VANISH_29 = { x: 0.5, y: 0.5 } as const;
/** Face shading, as opacity of the accent fill; the back plane is a faint tint of the recess. */
export const GOLD_THREAD_FACE_OPACITY_29 = { front: 1, depth: 0.5, plane: 0.06 } as const;
/** Length of the circulating reflected segment, as a fraction of the open rail contour. */
export const GOLD_THREAD_HIGHLIGHT_LENGTH_29 = 0.08;
/** GPU only: the background depth plane's thickness, authored 1080p px. */
export const GOLD_THREAD_PLANE_PX_1080 = 1;

/** The landed frame in band px. */
interface FrameLayout {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  /** Gap ends on the top rail (x), and the hairline's centre y and stroke width. */
  readonly g0: number;
  readonly g1: number;
  readonly yLine: number;
  readonly line: number;
  /** Back plane (p2). */
  readonly bx0: number;
  readonly by0: number;
  readonly bx1: number;
  readonly by1: number;
  readonly rail: number;
  readonly px: number;
  readonly focal: number;
  readonly vx: number;
  readonly vy: number;
}

function layout(box: LtBox29): FrameLayout {
  const { width: W, height: H, px } = box;
  const { p0, p1, p2 } = GOLD_THREAD_PARTS_29;
  return {
    x0: p0.x * W,
    y0: p0.y * H,
    x1: (p0.x + p0.width) * W,
    y1: (p0.y + p0.height) * H,
    g0: p1.x * W,
    g1: (p1.x + p1.width) * W,
    yLine: (p1.y + p1.height / 2) * H,
    line: Math.max(1, p1.height * H),
    bx0: p2.x * W,
    by0: p2.y * H,
    bx1: (p2.x + p2.width) * W,
    by1: (p2.y + p2.height) * H,
    rail: GOLD_THREAD_RAIL_PX_1080 * px,
    px,
    focal: GOLD_THREAD_FOCAL_PX_1080 * px,
    vx: GOLD_THREAD_VANISH_29.x * W,
    vy: GOLD_THREAD_VANISH_29.y * H,
  };
}

/**
 * The outgoing band's frame where that band is drawn: ctx.from carries its top-left (x, y) in this band's pixels.
 * Flat twin only: the GPU volumes keep layout() (they take the band's place from its unit space).
 */
function fromLayout(from: LtBox29): FrameLayout {
  const L = layout(from);
  const dx = from.x ?? 0;
  const dy = from.y ?? 0;
  return {
    ...L,
    x0: L.x0 + dx,
    y0: L.y0 + dy,
    x1: L.x1 + dx,
    y1: L.y1 + dy,
    g0: L.g0 + dx,
    g1: L.g1 + dx,
    yLine: L.yLine + dy,
    bx0: L.bx0 + dx,
    by0: L.by0 + dy,
    bx1: L.bx1 + dx,
    by1: L.by1 + dy,
    vx: L.vx + dx,
    vy: L.vy + dy,
  };
}

function mixLayout(a: FrameLayout, b: FrameLayout, t: number): FrameLayout {
  const out = {} as Record<keyof FrameLayout, number>;
  for (const key of Object.keys(b) as (keyof FrameLayout)[]) out[key] = lerp(a[key], b[key], t);
  return out;
}

/** Every track value one frame needs. */
export interface GoldThreadState29 {
  readonly railBuild: number;
  readonly depthPx: number;
  readonly gapProgress: number;
  /** 0.05 (landed) .. 1 (the gap has taken the whole contour). */
  readonly gapLength: number;
  readonly morph: number;
  readonly highlight: number;
  readonly lightOpacity: number;
  readonly plane: number;
  /** Ornament presence 0..1 (the Calm crossfade; 0 for the Reduced out cut). */
  readonly ornament: number;
  /** Ornament opacity cap: 1, or Calm's maxOrnamentOpacity. */
  readonly cap: number;
  readonly name: number;
  readonly role: number;
  readonly fromWords?: number;
}

const LANDED = {
  railBuild: 1,
  depthPx: 5,
  gapProgress: 1,
  gapLength: GOLD_THREAD_TRACKS_29.out.gapLength[0]?.value ?? 0.05,
  morph: 1,
  highlight: GOLD_THREAD_TRACKS_29.loop.railHighlight[0]?.value ?? 0,
  lightOpacity: GOLD_THREAD_TRACKS_29.loop.lightOpacity[0]?.value ?? 0,
  plane: 1,
  ornament: 1,
  cap: 1,
  name: 1,
  role: 1,
} as const satisfies GoldThreadState29;

/**
 * The track values for a phase at ms, honouring Calm and Reduced (pure). An out taken mid-loop (the contract's
 * loopMsAtOut) starts from the live loop: the light stays where the loop had it (the out never moves it; its rails, or
 * Calm's fade, take it away) and its opacity fades from the loop's to the out's own. Its path cannot carry as numbers
 * (it gains a segment where it turns a corner), so the item carries the highlight itself, not ltOutFromLoop29.
 */
export function goldThreadState29(
  phase: LtMotionPhase29,
  ms: number,
  ctx: Pick<LtMotionContext29, 'movement' | 'reduced' | 'loopMsAtOut'>,
): GoldThreadState29 {
  const own = ownState(phase, ms, ctx);
  if (phase !== 'out' || ctx.reduced || ctx.loopMsAtOut === undefined) return own;
  const loop = ownState('still', ctx.loopMsAtOut, ctx);
  const length = ctx.movement === 'calm' ? GOLD_THREAD_CALM_29.outMs : GOLD_THREAD_TRACKS_29.out.ms;
  const w = 1 - clamp01(ms / length);
  return {
    ...own,
    highlight: loop.highlight,
    lightOpacity: own.lightOpacity + (loop.lightOpacity - own.lightOpacity) * w,
  };
}

function ownState(
  phase: LtMotionPhase29,
  ms: number,
  ctx: Pick<LtMotionContext29, 'movement' | 'reduced'>,
): GoldThreadState29 {
  const T = GOLD_THREAD_TRACKS_29;
  const cap = GOLD_THREAD_CALM_29.maxOrnamentOpacity;
  if (ctx.reduced) {
    if (phase === 'out') return { ...LANDED, ornament: 0, name: 0, role: 0 };
    if (phase === 'takeover') return { ...LANDED, fromWords: 0 };
    return LANDED;
  }
  if (ctx.movement === 'calm') {
    const calm = { ...LANDED, cap, lightOpacity: Math.min(cap, LANDED.lightOpacity) };
    if (phase === 'in') {
      const f = ltCalmFade29(ms, GOLD_THREAD_CALM_29.inMs);
      return { ...calm, ornament: f, name: f, role: f };
    }
    if (phase === 'out') {
      const f = 1 - ltCalmFade29(ms, GOLD_THREAD_CALM_29.outMs);
      return { ...calm, ornament: f, name: f, role: f };
    }
    if (phase === 'takeover') {
      const f = ltCalmFade29(ms, GOLD_THREAD_CALM_29.handoverMs);
      return { ...calm, name: f, role: f, fromWords: 1 - f };
    }
    const at =
      ltLoopMs29(ms, GOLD_THREAD_CALM_29.loopPeriodMs) * (T.loop.ms / GOLD_THREAD_CALM_29.loopPeriodMs);
    return {
      ...calm,
      highlight: ltSample29(T.loop.railHighlight, at),
      lightOpacity: Math.min(cap, ltSample29(T.loop.lightOpacity, at)),
    };
  }
  if (phase === 'in') {
    const railBuild = ltSample29(T.in.railBuildProgress, ms);
    return {
      ...LANDED,
      railBuild,
      depthPx: ltSample29(T.in.depthPx, ms),
      gapProgress: ltSample29(T.in.gapProgress, ms),
      // The loop's resting highlight rides the rails as they grow, so the landed frame is the loop's first frame.
      lightOpacity: LANDED.lightOpacity * railBuild,
      name: ltSample29(T.in.name, ms),
      role: ltSample29(T.in.role, ms),
    };
  }
  if (phase === 'out')
    return {
      ...LANDED,
      gapLength: ltSample29(T.out.gapLength, ms),
      depthPx: ltSample29(T.out.depthPx, ms),
      plane: ltSample29(T.out.p2Opacity, ms),
      name: ltSample29(T.out.name, ms),
      role: ltSample29(T.out.role, ms),
    };
  if (phase === 'takeover') {
    const words = ltSample29(T.takeover.toWords, ms);
    return {
      ...LANDED,
      morph: ltSample29(T.takeover.cornerContourMorph, ms),
      gapProgress: ltSample29(T.takeover.gapProgress, ms),
      name: words,
      role: words,
      fromWords: ltSample29(T.takeover.fromWords, ms),
    };
  }
  const at = ltLoopMs29(ms, T.loop.ms);
  return {
    ...LANDED,
    highlight: ltSample29(T.loop.railHighlight, at),
    lightOpacity: ltSample29(T.loop.lightOpacity, at),
  };
}

/** One rail edge of the contour: start point, unit direction, inward normal, length, contour offset. */
interface Edge {
  readonly a: LtPoint29;
  readonly d: LtPoint29;
  readonly n: LtPoint29;
  readonly len: number;
  readonly s: number;
}
/** Clockwise from the top-left joint: top, right, bottom, left. */
function edges(L: FrameLayout): { list: Edge[]; perimeter: number; gapStart: number; gapEnd: number } {
  const w = L.x1 - L.x0;
  const h = L.y1 - L.y0;
  const list: Edge[] = [
    { a: [L.x0, L.y0], d: [1, 0], n: [0, 1], len: w, s: 0 },
    { a: [L.x1, L.y0], d: [0, 1], n: [-1, 0], len: h, s: w },
    { a: [L.x1, L.y1], d: [-1, 0], n: [0, -1], len: w, s: w + h },
    { a: [L.x0, L.y1], d: [0, -1], n: [1, 0], len: h, s: 2 * w + h },
  ];
  return { list, perimeter: 2 * (w + h), gapStart: L.g0 - L.x0, gapEnd: L.g1 - L.x0 };
}

type Interval = readonly [number, number];

/** The rails' visible contour intervals (contour px), for build progress r and the out gap length. */
function railIntervals(L: FrameLayout, railBuild: number, gapLength: number): Interval[] {
  const { list, perimeter: P, gapStart, gapEnd } = edges(L);
  const r = clamp01(railBuild);
  const restGap = gapEnd - gapStart;
  if (r >= 1) {
    // The gap expands along the rails from its centre: 0.05 is the landed gap (p1), 1 the whole contour.
    const t = clamp01((gapLength - 0.05) / (1 - 0.05));
    const gap = lerp(restGap, P, t);
    const centre = (gapStart + gapEnd) / 2;
    const open = P - gap;
    return open > 0 ? [[centre + gap / 2, centre + gap / 2 + open]] : [];
  }
  // Rails grow at their four joints. Each joint sends one arm along each of its two rails, to the rail's middle,
  // except on the top rail, whose arms run to the gap's ends: the one open gap remains.
  const [top, right, bottom, left] = list;
  if (!top || !right || !bottom || !left) return [];
  const arms: Interval[] = [
    [0, gapStart * r],
    [top.len - (top.len - gapEnd) * r, top.len],
    [right.s, right.s + (right.len / 2) * r],
    [right.s + right.len - (right.len / 2) * r, right.s + right.len],
    [bottom.s, bottom.s + (bottom.len / 2) * r],
    [bottom.s + bottom.len - (bottom.len / 2) * r, bottom.s + bottom.len],
    [left.s, left.s + (left.len / 2) * r],
    [left.s + left.len - (left.len / 2) * r, P],
  ];
  return arms.filter(([a, b]) => b - a > 1e-6);
}

/** Intersect contour intervals (which may wrap past the perimeter) with each edge: [edge, u0, u1] pieces. */
function pieces(L: FrameLayout, intervals: readonly Interval[]): { e: Edge; u0: number; u1: number }[] {
  const { list, perimeter: P } = edges(L);
  const out: { e: Edge; u0: number; u1: number }[] = [];
  for (const [a, b] of intervals)
    for (const shift of [-P, 0, P])
      for (const e of list) {
        const u0 = Math.max(e.s, a + shift) - e.s;
        const u1 = Math.min(e.s + e.len, b + shift) - e.s;
        if (u1 - u0 > 1e-6) out.push({ e, u0, u1 });
      }
  return out;
}

const at = (e: Edge, u: number, inset = 0, along = 0): LtPoint29 => [
  e.a[0] + e.d[0] * (u + along) + e.n[0] * inset,
  e.a[1] + e.d[1] * (u + along) + e.n[1] * inset,
];

/** Front face (outer contour inward by the rail) and its depth face, mitred at the joints. */
function railFaces(
  L: FrameLayout,
  list: { e: Edge; u0: number; u1: number }[],
  k: number,
): { front: LtPoint29[][]; depth: LtPoint29[][] } {
  const t = L.rail;
  const vanish: LtPoint29 = [L.vx, L.vy];
  const front: LtPoint29[][] = [];
  const depth: LtPoint29[][] = [];
  for (const { e, u0, u1 } of list) {
    const length = u1 - u0;
    const s0 = u0 <= 1e-6 ? Math.min(t, length) : 0;
    const s1 = u1 >= e.len - 1e-6 ? Math.min(t, length - s0) : 0;
    const innerA = at(e, u0, t, s0);
    const innerB = at(e, u1, t, -s1);
    front.push([at(e, u0), at(e, u1), innerB, innerA]);
    depth.push([innerA, innerB, ltPerspective29(innerB, vanish, k), ltPerspective29(innerA, vanish, k)]);
  }
  return { front, depth };
}

/** The projected geometry for a state (band px). */
export interface GoldThreadGeometry29 {
  readonly front: readonly (readonly LtPoint29[])[];
  readonly depth: readonly (readonly LtPoint29[])[];
  readonly highlight: readonly (readonly LtPoint29[])[];
  readonly hairline: readonly (readonly LtPoint29[])[];
  readonly hairlineWidth: number;
  readonly plane: readonly LtPoint29[];
  /** The visible rail length, contour px. */
  readonly railLength: number;
}

export function goldThreadGeometry29(
  state: GoldThreadState29,
  box: LtBox29,
  from: LtBox29 | undefined,
): GoldThreadGeometry29 {
  const own = layout(box);
  // A takeover starts on the outgoing contour where it is drawn, and eases to this band's with the morph.
  const L = state.morph < 1 ? mixLayout(from ? fromLayout(from) : own, own, clamp01(state.morph)) : own;
  const k = ltDepthK29(L.focal, state.depthPx * L.px);
  const visible = railIntervals(L, state.railBuild, state.gapLength);
  const faces = railFaces(L, pieces(L, visible), k);
  // The reflected segment circulates the landed open contour and shows only where a rail is.
  const { perimeter: P, gapStart, gapEnd } = edges(L);
  const open = P - (gapEnd - gapStart);
  const span = GOLD_THREAD_HIGHLIGHT_LENGTH_29 * open;
  const h0 = gapEnd + clamp01(state.highlight) * (open - span);
  const lit: Interval[] = [];
  for (const [a, b] of visible)
    for (const shift of [-P, 0, P]) {
      const lo = Math.max(a + shift, h0);
      const hi = Math.min(b + shift, h0 + span);
      if (hi - lo > 1e-6) lit.push([lo, hi]);
    }
  const highlight = railFaces(L, pieces(L, lit), 1).front;
  // The hairline bridges the gap until the gap opens from its centre (gapProgress 1 = fully open).
  const centre = (L.g0 + L.g1) / 2;
  const half = ((L.g1 - L.g0) / 2) * clamp01(state.gapProgress);
  const halves: [LtPoint29, LtPoint29][] = [
    [
      [L.g0, L.yLine],
      [centre - half, L.yLine],
    ],
    [
      [centre + half, L.yLine],
      [L.g1, L.yLine],
    ],
  ];
  const hairline = halves.filter(([a, b]) => b[0] - a[0] > 1e-6);
  // The background depth plane sits at the rails' depth.
  const vanish: LtPoint29 = [L.vx, L.vy];
  const corners: LtPoint29[] = [
    [L.bx0, L.by0],
    [L.bx1, L.by0],
    [L.bx1, L.by1],
    [L.bx0, L.by1],
  ];
  const plane = corners.map((p) => ltPerspective29(p, vanish, k));
  return {
    front: faces.front,
    depth: faces.depth,
    highlight,
    hairline,
    hairlineWidth: L.line,
    plane,
    railLength: visible.reduce((sum, [a, b]) => sum + (b - a), 0),
  };
}

function paint(state: GoldThreadState29, ctx: LtMotionContext29): LtNodeFrame29[] {
  const g = goldThreadGeometry29(state, ctx.box, ctx.from);
  const o = state.ornament * state.cap;
  const F = GOLD_THREAD_FACE_OPACITY_29;
  return [
    { id: 'p2', points: ltPoints29(g.plane), opacity: F.plane * state.plane * o },
    { id: 'p0-depth', d: ltPath29(g.depth), opacity: F.depth * o },
    { id: 'p0-front', d: ltPath29(g.front), opacity: F.front * o },
    { id: 'p0-light', d: ltPath29(g.highlight), opacity: state.lightOpacity * state.ornament },
    { id: 'p1', d: ltPath29(g.hairline, false), opacity: o },
  ];
}

const strip = ({ id: _id, ...rest }: LtNodeFrame29) => rest;

function scene(ctx: LtMotionContext29): LtNode29[] {
  const landed = paint(LANDED, { ...ctx, from: undefined });
  const rest = (id: string) => strip(landed.find((node) => node.id === id) ?? { id });
  const width = layout(ctx.box).line;
  return [
    { id: 'p2', part: 'p2', kind: 'polygon', fill: 'accent', rest: rest('p2') },
    { id: 'p0-depth', part: 'p0', kind: 'path', fill: 'accent', rest: rest('p0-depth') },
    { id: 'p0-front', part: 'p0', kind: 'path', fill: 'accent', rest: rest('p0-front') },
    { id: 'p0-light', part: 'p0', kind: 'path', fill: 'text', rest: rest('p0-light') },
    {
      id: 'p1',
      part: 'p1',
      kind: 'path',
      fill: 'none',
      stroke: 'accent',
      strokeWidth: width,
      rest: rest('p1'),
    },
  ];
}

/** The rail frame, its hairline and the depth plane: the takeover remaps them from the outgoing band's contour. */
const GOLD_THREAD_RETAINED = new Set(['p2', 'p0-depth', 'p0-front', 'p1']);

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const state = goldThreadState29(phase, ms, ctx);
  const nodes = paint(state, ctx);
  // Takeover: the contour starts as the outgoing one, so its colour goes from the outgoing look's with the remap.
  const fromInk = 1 - clamp01(state.morph);
  return {
    native: {
      name: { op: state.name },
      role: { op: state.role },
      // The rail frame replaces the reviewed 'thread' vector: progress 0 draws nothing.
      lottie: 0,
      // Takeover: the reading ground starts where the outgoing band is and eases home with the remap.
      ...(phase === 'takeover' ? ltFromPanel29(GOLD_THREAD_ID_29, ctx, state.morph) : {}),
    },
    nodes:
      phase === 'takeover'
        ? nodes.map((node) => (GOLD_THREAD_RETAINED.has(node.id) ? { ...node, fromInk } : node))
        : nodes,
    ...(phase === 'takeover' && state.fromWords !== undefined ? { fromWords: state.fromWords } : {}),
  };
}

/**
 * The full design on a measured band, in its ONE unit space (gpu.ts), drawn in the flat twin's one-point perspective
 * (GOLD_THREAD_FOCAL_PX_1080 toward GOLD_THREAD_VANISH_29), so the landed frame projects as the flat twin draws it:
 * - p0, the rails: eight arms, each a rectangular rail (a flat ribbon GOLD_THREAD_RAIL_PX_1080 wide in the band and
 *   depthPx deep) along its rail's centreline, from its joint to the rail's middle (the top rail's two arms to the
 *   gap's ends). The top and bottom arms hold the corners; the side arms start below and above them. Each is anchored
 *   at its joint with its front face at z 0, so sweep grows it from the joint (railBuildProgress) and scaleZ
 *   (depthPx / its landed 5) gives and takes its depth behind a fixed front. The arms share one closed contour, the
 *   flat twin's outer rail contour clockwise from the top-left joint, so one gap (out: gapLength, centred on p1) and
 *   one hard reflected segment in the text ink (railHighlight round the open contour, lightOpacity) cross them all.
 * - p1, the gap's hairline: a rounded rail as thick as the flat twin's stroke across the gap; its own gap opens it
 *   from its centre (gapProgress).
 * - p2, the background depth plane: a GOLD_THREAD_PLANE_PX_1080 slab, GOLD_THREAD_FACE_OPACITY_29.plane strong, its
 *   front at the rails' depth (scaleZ with theirs), fading on its own out opacity. Every key gives opacity, so a key
 *   at the rails' 320 ms would bend that fade: in out the plane keeps its own JSON times (160 and 420 ms, and 80 ms
 *   where the rails start to flatten), its fade exact and its depth the rails' read there (within 1.8 px of it).
 * Takeover: every volume morphs from the outgoing band's (cornerContourMorph) while the hairline opens at the gap.
 */
export function goldThreadGpu29(box: LtBox29): TemplateVolume29[] {
  const L = layout(box);
  const s = ltGpuSpace29(box);
  const T = GOLD_THREAD_TRACKS_29;
  const F = GOLD_THREAD_FACE_OPACITY_29;
  const units = (px: number) => px / s.bandPxPerUnit;
  const at = (x: number, y: number) => ltGpuPoint29(s, (box.x ?? 0) + x, (box.y ?? 0) + y);
  const view = {
    kind: 'perspective',
    focal: ltGpuLength29(GOLD_THREAD_FOCAL_PX_1080),
    vanish: at(L.vx, L.vy),
  } as const;
  const thickness = ltGpuLength29(LANDED.depthPx);
  const depthOf = (px: number) => px / LANDED.depthPx;
  const morph = { morph: T.takeover.cornerContourMorph };
  const takeover = (keyframes: VolumeKeyframe29[]) => ({
    kind: 'continuous-volume-anchor-remap' as const,
    mechanism:
      'cornerContourMorph: the frame corners morph continuously from the outgoing contour (0 at 0 ms, 1 at 380 ms of 600) while the gap opens at its new joint',
    from: 'previous-volume-anchors' as const,
    keyframes,
  });
  const liveLoop = (moves: boolean, keyframes: VolumeKeyframe29[]) => ({
    periodMs: T.loop.ms,
    activeFraction: 1,
    activePartOnly: moves,
    wordsAffected: false as const,
    keyframes,
  });

  // The shared contour, in contour px (the flat twin's edges()): its gap and its reflected segment, as fractions.
  const { perimeter: P, gapStart, gapEnd } = edges(L);
  const open = P - (gapEnd - gapStart);
  const lit = GOLD_THREAD_HIGHLIGHT_LENGTH_29 * open;
  const lightAt = (highlight: number) => (gapEnd + lit / 2 + highlight * (open - lit)) / P;
  const light = { lightAt: lightAt(LANDED.highlight), lightWidth: lit / P };
  const restGap = (gapEnd - gapStart) / P;
  // 0.05 (landed) is the gap as it stands and 1 the whole contour, as the flat twin maps it.
  const gapLength = (v: number) =>
    restGap + (1 - restGap) * clamp01((v - LANDED.gapLength) / (1 - LANDED.gapLength));
  const w = L.x1 - L.x0;
  const h = L.y1 - L.y0;
  const t = L.rail;
  const [midX, midY] = [(L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2];
  // Each arm's stretch of the contour runs from its joint's corner (a side arm's rail starts below or above the
  // corner, which is its top or bottom arm's), so the gap and the light run on round every corner.
  const arms: { id: string; joint: LtPoint29; to: LtPoint29; span: readonly [number, number] }[] = [
    { id: 'tl-top', joint: [L.x0, L.y0 + t / 2], to: [L.g0, L.y0 + t / 2], span: [0, gapStart] },
    { id: 'tr-top', joint: [L.x1, L.y0 + t / 2], to: [L.g1, L.y0 + t / 2], span: [w, gapEnd] },
    { id: 'tr-right', joint: [L.x1 - t / 2, L.y0 + t], to: [L.x1 - t / 2, midY], span: [w, w + h / 2] },
    { id: 'br-right', joint: [L.x1 - t / 2, L.y1 - t], to: [L.x1 - t / 2, midY], span: [w + h, w + h / 2] },
    { id: 'br-bottom', joint: [L.x1, L.y1 - t / 2], to: [midX, L.y1 - t / 2], span: [w + h, w + h + w / 2] },
    {
      id: 'bl-bottom',
      joint: [L.x0, L.y1 - t / 2],
      to: [midX, L.y1 - t / 2],
      span: [2 * w + h, w + h + w / 2],
    },
    {
      id: 'bl-left',
      joint: [L.x0 + t / 2, L.y1 - t],
      to: [L.x0 + t / 2, midY],
      span: [2 * w + h, 2 * w + h + h / 2],
    },
    {
      id: 'tl-left',
      joint: [L.x0 + t / 2, L.y0 + t],
      to: [L.x0 + t / 2, midY],
      span: [P, 2 * w + h + h / 2],
    },
  ];
  const rails = arms.map(({ id, joint, to, span }): TemplateVolume29 => {
    const [jx, jy] = at(joint[0], joint[1]);
    const [tx, ty] = at(to[0], to[1]);
    return {
      id: `gold-thread-p0-${id}`,
      sourceNode: 'p0',
      geometry: 'swept-profile',
      profile: 'flat-ribbon',
      position: [jx, jy, 0],
      path: [
        [0, 0, -thickness / 2],
        [tx - jx, ty - jy, -thickness / 2],
      ],
      depth: units(t),
      thickness,
      segmentsMax: LT_MAXC_SEGMENTS_MAX_29,
      material: LT_MAXC_MATERIAL_29,
      contour: { span: [span[0] / P, span[1] / P], closed: true },
      light: { colourRole: 'text', edge: 'hard' },
      view,
      assembly: ltGpuKeys29(T.in.ms, {
        sweep: T.in.railBuildProgress,
        scaleZ: ltMapKeys29(T.in.depthPx, depthOf),
        // The loop's resting highlight rides the rails as they grow (the flat twin's).
        lightOpacity: ltMapKeys29(T.in.railBuildProgress, (v) => v * LANDED.lightOpacity),
        ...light,
      }),
      exit: ltGpuKeys29(T.out.ms, {
        gapAt: (gapStart + gapEnd) / 2 / P,
        gapLength: ltMapKeys29(T.out.gapLength, gapLength),
        scaleZ: ltMapKeys29(T.out.depthPx, depthOf),
        lightOpacity: LANDED.lightOpacity,
        ...light,
      }),
      takeover: takeover(
        ltGpuKeys29(T.takeover.ms, { ...morph, lightOpacity: LANDED.lightOpacity, ...light }),
      ),
      liveLoop: liveLoop(
        true,
        ltGpuKeys29(T.loop.ms, {
          ...light,
          lightAt: ltMapKeys29(T.loop.railHighlight, lightAt),
          lightOpacity: T.loop.lightOpacity,
        }),
      ),
    };
  });

  const line = Math.max(LT_GPU_SECTION_MIN_29, units(L.line));
  const [hx, hy] = at(L.g0, L.yLine);
  const hairline: TemplateVolume29 = {
    id: 'gold-thread-p1',
    sourceNode: 'p1',
    geometry: 'swept-profile',
    profile: 'rounded-rail',
    position: [hx, hy, 0],
    path: [
      [0, 0, -line / 2],
      [units(L.g1 - L.g0), 0, -line / 2],
    ],
    depth: line,
    segmentsMax: LT_MAXC_SEGMENTS_MAX_29,
    material: LT_MAXC_MATERIAL_29,
    view,
    assembly: ltGpuKeys29(T.in.ms, { gapAt: 0.5, gapLength: T.in.gapProgress }),
    exit: ltGpuKeys29(T.out.ms, { gapAt: 0.5, gapLength: LANDED.gapProgress }),
    takeover: takeover(
      ltGpuKeys29(T.takeover.ms, { ...morph, gapAt: 0.5, gapLength: T.takeover.gapProgress }),
    ),
    liveLoop: liveLoop(false, ltGpuKeys29(T.loop.ms, { gapAt: 0.5, gapLength: LANDED.gapProgress })),
  };

  const [cx, cy] = at((L.bx0 + L.bx1) / 2, (L.by0 + L.by1) / 2);
  const [hw, hh] = [units(L.bx1 - L.bx0) / 2, units(L.by1 - L.by0) / 2];
  const slab = ltGpuLength29(GOLD_THREAD_PLANE_PX_1080);
  const z = -(thickness + slab / 2);
  const plane: TemplateVolume29 = {
    id: 'gold-thread-p2',
    sourceNode: 'p2',
    geometry: 'chamfered-solid',
    profile: 'flat-ribbon',
    position: [cx, cy, 0],
    path: [
      [-hw, hh, z],
      [hw, hh, z],
      [hw, -hh, z],
      [-hw, -hh, z],
    ],
    depth: slab,
    segmentsMax: LT_MAXC_SEGMENTS_MAX_29,
    material: LT_MAXC_MATERIAL_29,
    view,
    assembly: ltGpuKeys29(T.in.ms, { opacity: F.plane, scaleZ: ltMapKeys29(T.in.depthPx, depthOf) }),
    exit: ltGpuKeys29(T.out.ms, {
      opacity: ltMapKeys29(T.out.p2Opacity, (v) => v * F.plane),
      scaleZ: ltKeysAt29(ltMapKeys29(T.out.depthPx, depthOf), [
        T.out.depthPx[0]?.atMs ?? 0,
        ...T.out.p2Opacity.map((key) => key.atMs),
      ]),
    }),
    takeover: takeover(ltGpuKeys29(T.takeover.ms, { opacity: F.plane, ...morph })),
    liveLoop: liveLoop(false, ltGpuKeys29(T.loop.ms, { opacity: F.plane })),
  };
  return [...rails, hairline, plane];
}

export const goldThread29: LtMotion29 = {
  id: GOLD_THREAD_ID_29,
  kind: 'rework',
  sha256: GOLD_THREAD_SHA256_29,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: GOLD_THREAD_TRACKS_29.in.ms,
  outMs: GOLD_THREAD_TRACKS_29.out.ms,
  takeoverMs: GOLD_THREAD_TRACKS_29.takeover.ms,
  loopMs: GOLD_THREAD_TRACKS_29.loop.ms,
  gpu: goldThreadGpu29(sampleLtBox29()),
  gpuFor: goldThreadGpu29,
  scene,
  frame,
};

registerLtMotion29(goldThread29);
