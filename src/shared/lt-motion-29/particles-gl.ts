/**
 * particles-gl "Depth current" (Max rework, LT-ANIMATION-REWORKS-29.json item sha c620e690…).
 *
 * Two seeded point layers (p0 front, p1 back) gather onto a horizontal current whose axis is a line (p2). The
 * back layer draws behind the axis and the front layer in front of it, smaller/dimmer behind for parallax.
 * scene()/frame() are the automatic Pro flat twin: every point is a fixed-seed dot, the axis one line. `gpu`
 * carries the axis as a swept rail; the two point fields cannot be expressed as template volumes (see report).
 *
 * Mechanisms:
 * - gatherProgress: each point travels from its seeded scattered spot in its layer to its seeded place on the
 *   current; it brightens on the way and settles at the loop's first maxOpacity, so in -> still has no jump.
 * - depthDrain: front points drain to the layer's near (bottom) edge and grow; back points to the far (top) edge
 *   and shrink; both fade as they drain.
 * - currentPhase: points drift along the current (front twice the back's distance) with a small sway that is 0
 *   at phase 0 and 1, so the loop returns exactly to its first frame.
 * - contourMapMorph: the same seeded points remap from their places on the outgoing band's current to this one's.
 */
import type { ReviewedPoseFrame } from '../lower-third-29';
import type { TemplateVolume29, VolumeKeyframe29 } from '../lower-third-template-types-29';
import {
  ltLoopMs29,
  ltSample29,
  registerLtMotion29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from './contract';
import { ltOutFromLoop29 } from './out-from-loop';

export const PARTICLES_GL_ID_29 = 'particles-gl';
export const PARTICLES_GL_SHA256_29 = 'c620e690c36891d93a59e8d2868905d12c32b6e45d5c03d914c31bb7a9630303';

const keys = (...pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** Parts, verbatim (normalised band). */
export const PARTICLES_GL_PARTS_29 = {
  /** point-field, front-depth-layer */
  p0: { x: 0, y: 0.56, width: 1, height: 0.34 },
  /** point-field, back-depth-layer */
  p1: { x: 0.04, y: 0.52, width: 0.92, height: 0.38 },
  /** line, current-axis */
  p2: { x: 0, y: 0.75, width: 1, height: 0.008 },
} as const;

/** Keyframes, verbatim. */
export const PARTICLES_GL_TRACKS_29 = {
  in: {
    durationMs: 700,
    p0GatherProgress: keys([0, 0], [460, 1], [700, 1]),
    p1GatherProgress: keys([60, 0], [500, 1], [700, 1]),
    p2Opacity: keys([260, 0], [500, 1], [700, 1]),
    name: keys([0, 0], [240, 0], [500, 1]),
    role: keys([0, 0], [300, 0], [560, 1]),
  },
  out: {
    durationMs: 420,
    p0DepthDrain: keys([0, 0], [340, 1], [420, 1]),
    p1DepthDrain: keys([60, 0], [420, 1]),
    p2Opacity: keys([160, 1], [420, 0]),
    name: keys([0, 1], [140, 0], [420, 0]),
    role: keys([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    durationMs: 600,
    pointsContourMapMorph: keys([0, 0], [400, 1], [600, 1]),
    toP2Opacity: keys([100, 0], [360, 1], [600, 1]),
    fromWords: keys([0, 1], [300, 1], [600, 0]),
    toWords: keys([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    durationMs: 12000,
    currentPhase: keys([0, 0], [6000, 1], [12000, 0]),
    maxOpacity: keys([0, 0.1], [6000, 0.18], [12000, 0.1]),
  },
} as const;

/** The item's calm rule, verbatim. */
export const PARTICLES_GL_CALM_29 = {
  handoverMs: 250,
  inMs: 250,
  outMs: 180,
  maxOrnamentOpacity: 0.1,
  loopPeriodMs: 24000,
} as const;

// ---- Values the JSON does not give (owner's look) ----
/** Bounded point counts (the reviewed shader drew 64). */
export const PARTICLES_GL_FRONT_COUNT_29 = 24;
export const PARTICLES_GL_BACK_COUNT_29 = 32;
/** Point radii, authored 1080p px. */
export const PARTICLES_GL_FRONT_RADIUS_PX_29 = 2.4;
export const PARTICLES_GL_BACK_RADIUS_PX_29 = 1.5;
/** The back layer's opacity relative to the front (parallax depth). */
export const PARTICLES_GL_BACK_OPACITY_29 = 0.6;
/** Extra opacity a point carries mid-gather (sin-shaped over gatherProgress; 0 at both ends). */
export const PARTICLES_GL_GATHER_PEAK_OPACITY_29 = 0.8;
/** Thickness of the gathered current, as a fraction of each layer's height. */
export const PARTICLES_GL_CURRENT_SPREAD_29 = 0.12;
/** Drift along the current at currentPhase 1, authored 1080p px (back = half: parallax). */
export const PARTICLES_GL_FRONT_DRIFT_PX_29 = 48;
export const PARTICLES_GL_BACK_DRIFT_PX_29 = 24;
/** Sway across the current, authored 1080p px. */
export const PARTICLES_GL_SWAY_PX_29 = 6;
/** Radius scale at full depthDrain: front points come nearer (grow), back points recede (shrink). */
export const PARTICLES_GL_FRONT_DRAIN_RADIUS_29 = 1.8;
export const PARTICLES_GL_BACK_DRAIN_RADIUS_29 = 0.4;
/** The native reading ground's landed opacity (the reviewed item's own panel, 0.85). */
export const PARTICLES_GL_PANEL_OPACITY_29 = 0.85;
/** Fixed seed for both layers. */
export const PARTICLES_GL_SEED_29 = 4829;
/** GPU volumes are static data: authored on this reference band (scene px), origin at its centre, y up. */
export const PARTICLES_GL_GPU_BAND_29 = { width: 1280, height: 216, unitPx: 100 } as const;
export const PARTICLES_GL_GPU_Z_29 = 0;
export const PARTICLES_GL_GPU_MATERIAL_29 = {
  roughness: 0.42,
  metalness: 0.35,
  colourRole: 'accent',
} as const;
export const PARTICLES_GL_GPU_SEGMENTS_29 = 24;

const P2 = PARTICLES_GL_PARTS_29.p2;
const T = PARTICLES_GL_TRACKS_29;
const CALM = PARTICLES_GL_CALM_29;
/** The points' landed opacity: the loop's first maxOpacity. */
const REST = ltSample29(T.loop.maxOpacity, 0);

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface PointSeed {
  /** Scattered spot in the layer, 0..1 each. */
  readonly sx: number;
  readonly sy: number;
  /** Place along the current (0..1) and across it (0..1, 0.5 = on the axis). */
  readonly gx: number;
  readonly gy: number;
  /** Sway phase. */
  readonly phase: number;
}
const SEEDS = (() => {
  const next = seeded(PARTICLES_GL_SEED_29);
  const layer = (count: number): PointSeed[] =>
    Array.from({ length: count }, (_, j) => ({
      sx: next(),
      sy: next(),
      gx: (j + 0.5 + (next() - 0.5) * 0.8) / count,
      gy: next(),
      phase: next(),
    }));
  return { p0: layer(PARTICLES_GL_FRONT_COUNT_29), p1: layer(PARTICLES_GL_BACK_COUNT_29) };
})();

type Layer = 'p0' | 'p1';
const LAYER = {
  p0: {
    part: PARTICLES_GL_PARTS_29.p0,
    radiusPx: PARTICLES_GL_FRONT_RADIUS_PX_29,
    driftPx: PARTICLES_GL_FRONT_DRIFT_PX_29,
    opacity: 1,
    drainRadius: PARTICLES_GL_FRONT_DRAIN_RADIUS_29,
    /** Near edge: the layer's bottom. */
    drainEdge: 1,
  },
  p1: {
    part: PARTICLES_GL_PARTS_29.p1,
    radiusPx: PARTICLES_GL_BACK_RADIUS_PX_29,
    driftPx: PARTICLES_GL_BACK_DRIFT_PX_29,
    opacity: PARTICLES_GL_BACK_OPACITY_29,
    drainRadius: PARTICLES_GL_BACK_DRAIN_RADIUS_29,
    /** Far edge: the layer's top. */
    drainEdge: 0,
  },
} as const;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const round = (n: number) => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

interface Size {
  readonly width: number;
  readonly height: number;
  readonly px: number;
}
interface Pt {
  readonly x: number;
  readonly y: number;
}
interface Dot extends Pt {
  readonly r: number;
  readonly op: number;
}

/** One layer's geometry on one band, in band pixels. */
function layerGeo(layer: Layer, box: Size) {
  const L = LAYER[layer];
  const drift = L.driftPx * box.px;
  const w = L.part.width * box.width;
  return {
    x0: L.part.x * box.width,
    w,
    y0: L.part.y * box.height,
    h: L.part.height * box.height,
    axisY: (P2.y + P2.height / 2) * box.height,
    r: L.radiusPx * box.px,
    drift,
    run: Math.max(0, w - drift),
    sway: PARTICLES_GL_SWAY_PX_29 * box.px,
  };
}
type LayerGeo = ReturnType<typeof layerGeo>;
/** Both layers' geometry, computed once per frame. */
const geoOf = (box: Size): Record<Layer, LayerGeo> => ({ p0: layerGeo('p0', box), p1: layerGeo('p1', box) });

const scattered = (s: PointSeed, g: LayerGeo): Pt => ({ x: g.x0 + s.sx * g.w, y: g.y0 + s.sy * g.h });
const gathered = (s: PointSeed, g: LayerGeo): Pt => ({
  x: g.x0 + s.gx * g.run,
  y: g.axisY + (s.gy - 0.5) * PARTICLES_GL_CURRENT_SPREAD_29 * g.h,
});
const TAU = Math.PI * 2;
function inCurrent(s: PointSeed, g: LayerGeo, phase: number): Pt {
  const at = gathered(s, g);
  return {
    x: at.x + phase * g.drift,
    y: at.y + g.sway * (Math.sin(TAU * (phase + s.phase)) - Math.sin(TAU * s.phase)),
  };
}

type LayerFrame = (s: PointSeed, layer: Layer) => Dot;
interface State {
  readonly points: LayerFrame;
  readonly axis: number;
}

function inState(ms: number, box: Size): State {
  const geo = geoOf(box);
  const gather = { p0: ltSample29(T.in.p0GatherProgress, ms), p1: ltSample29(T.in.p1GatherProgress, ms) };
  return {
    points: (s, layer) => {
      const g = geo[layer];
      const q = gather[layer];
      const from = scattered(s, g);
      const to = gathered(s, g);
      const op = REST * q + PARTICLES_GL_GATHER_PEAK_OPACITY_29 * Math.sin(Math.PI * q);
      return { x: lerp(from.x, to.x, q), y: lerp(from.y, to.y, q), r: g.r, op: op * LAYER[layer].opacity };
    },
    axis: ltSample29(T.in.p2Opacity, ms),
  };
}
const landedState = (box: Size) => inState(T.in.durationMs, box);

function outState(ms: number, box: Size): State {
  const geo = geoOf(box);
  const drain = { p0: ltSample29(T.out.p0DepthDrain, ms), p1: ltSample29(T.out.p1DepthDrain, ms) };
  return {
    points: (s, layer) => {
      const g = geo[layer];
      const d = drain[layer];
      const L = LAYER[layer];
      const at = gathered(s, g);
      return {
        x: at.x,
        y: lerp(at.y, g.y0 + L.drainEdge * g.h, d),
        r: g.r * lerp(1, L.drainRadius, d),
        op: REST * L.opacity * (1 - d),
      };
    },
    axis: ltSample29(T.out.p2Opacity, ms),
  };
}

/** The on-air current; calm runs the same keys on its own (longer) period. */
function loopState(ms: number, box: Size, periodMs: number): State {
  const geo = geoOf(box);
  const at = ltLoopMs29(ms, periodMs) * (T.loop.durationMs / periodMs);
  const phase = ltSample29(T.loop.currentPhase, at);
  const max = ltSample29(T.loop.maxOpacity, at);
  return {
    points: (s, layer) => {
      const g = geo[layer];
      return { ...inCurrent(s, g, phase), r: g.r, op: max * LAYER[layer].opacity };
    },
    axis: 1,
  };
}

/** Takeover: the same seeded points remap from the outgoing band's current to this one's; the current holds. */
function takeoverState(ms: number, box: Size, from: Size): State {
  const geo = geoOf(box);
  const was = geoOf(from);
  const m = ltSample29(T.takeover.pointsContourMapMorph, ms);
  return {
    points: (s, layer) => {
      const a = was[layer];
      const z = geo[layer];
      const p = gathered(s, a);
      const q = gathered(s, z);
      return {
        x: lerp(p.x, q.x, m),
        y: lerp(p.y, q.y, m),
        r: lerp(a.r, z.r, m),
        op: REST * LAYER[layer].opacity,
      };
    },
    axis: ltSample29(T.takeover.toP2Opacity, ms),
  };
}

const axisY = (box: Size) => (P2.y + P2.height / 2) * box.height;

function paint(state: State, box: Size, cap = 1, alpha = 1): LtNodeFrame29[] {
  const op = (o: number) => round(Math.min(cap, Math.max(0, o)) * alpha);
  const dots = (layer: Layer) =>
    SEEDS[layer].map((s, j): LtNodeFrame29 => {
      const d = state.points(s, layer);
      return {
        id: `${layer}-${String(j)}`,
        cx: round(d.x),
        cy: round(d.y),
        r: round(d.r),
        opacity: op(d.op),
      };
    });
  const y = round(axisY(box));
  return [
    ...dots('p1'),
    {
      id: 'p2',
      x1: round(P2.x * box.width),
      y1: y,
      x2: round((P2.x + P2.width) * box.width),
      y2: y,
      opacity: op(state.axis),
    },
    ...dots('p0'),
  ];
}

/** Words move only through native name/role; the reviewed gl particles and accent line are replaced. */
function native(name: number, role: number, panel: number): ReviewedPoseFrame {
  return {
    panel: { op: round(panel) },
    accent: { op: 0 },
    flare: { op: 0 },
    name: { op: round(name) },
    role: { op: round(role) },
    gl: { p: 0 },
  };
}
/** The reading ground follows its words (it never travels with the ornament). */
const words = (name: number, role: number) =>
  native(name, role, PARTICLES_GL_PANEL_OPACITY_29 * Math.max(name, role));

/** Calm keeps no construction: it crossfades to and from the current's first frame, capped at 0.1. */
function calmFrame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const cap = CALM.maxOrnamentOpacity;
  const box = ctx.box;
  if (phase === 'still')
    return { native: words(1, 1), nodes: paint(loopState(ms, box, CALM.loopPeriodMs), box, cap) };
  const rest = loopState(0, box, CALM.loopPeriodMs);
  const length = phase === 'in' ? CALM.inMs : phase === 'out' ? CALM.outMs : CALM.handoverMs;
  const up = ltSample29(keys([0, 0], [length, 1]), ms);
  if (phase === 'out') return { native: words(1 - up, 1 - up), nodes: paint(rest, box, cap, 1 - up) };
  if (phase === 'in') return { native: words(up, up), nodes: paint(rest, box, cap, up) };
  return {
    native: native(up, up, PARTICLES_GL_PANEL_OPACITY_29),
    nodes: paint(rest, box, cap, up),
    fromWords: round(1 - up),
  };
}

/** Reduced: the landed frame, no loop; out and takeover are cuts. */
function reducedFrame(phase: LtMotionPhase29, ctx: LtMotionContext29): LtMotionFrame29 {
  const cap = ctx.movement === 'calm' ? CALM.maxOrnamentOpacity : 1;
  const landed = landedState(ctx.box);
  if (phase === 'out') return { native: words(0, 0), nodes: paint(landed, ctx.box, cap, 0) };
  if (phase === 'takeover')
    return {
      native: native(1, 1, PARTICLES_GL_PANEL_OPACITY_29),
      nodes: paint(landed, ctx.box, cap),
      fromWords: 0,
    };
  return { native: words(1, 1), nodes: paint(landed, ctx.box, cap) };
}

export function particlesGlFrame29(
  phase: LtMotionPhase29,
  ms: number,
  ctx: LtMotionContext29,
): LtMotionFrame29 {
  if (ctx.reduced) return reducedFrame(phase, ctx);
  if (ctx.movement === 'calm') return calmFrame(phase, ms, ctx);
  const box = ctx.box;
  switch (phase) {
    case 'in':
      return {
        native: words(ltSample29(T.in.name, ms), ltSample29(T.in.role, ms)),
        nodes: paint(inState(ms, box), box),
      };
    case 'out':
      return {
        native: words(ltSample29(T.out.name, ms), ltSample29(T.out.role, ms)),
        nodes: paint(outState(ms, box), box),
      };
    case 'still':
      return { native: words(1, 1), nodes: paint(loopState(ms, box, T.loop.durationMs), box) };
    case 'takeover': {
      const incoming = ltSample29(T.takeover.toWords, ms);
      // The seeded points start on the outgoing current: their colour goes from the outgoing look's with the
      // remap. The axis (p2) is the incoming's own, faded in.
      const fromInk = Math.min(1, Math.max(0, 1 - ltSample29(T.takeover.pointsContourMapMorph, ms)));
      return {
        native: native(incoming, incoming, PARTICLES_GL_PANEL_OPACITY_29),
        nodes: paint(takeoverState(ms, box, ctx.from ?? box), box).map((node) =>
          node.id === 'p2' ? node : { ...node, fromInk },
        ),
        fromWords: round(ltSample29(T.takeover.fromWords, ms)),
      };
    }
  }
}

export function particlesGlScene29(ctx: LtMotionContext29): LtNode29[] {
  const rest = paint(landedState(ctx.box), ctx.box);
  return rest.map(({ id, ...paintOf }): LtNode29 => {
    if (id === 'p2')
      return {
        id,
        part: 'p2',
        kind: 'line',
        stroke: 'accent',
        strokeWidth: round(P2.height * ctx.box.height),
        rest: paintOf,
      };
    return { id, part: id.startsWith('p0') ? 'p0' : 'p1', kind: 'dot', fill: 'accent', rest: paintOf };
  });
}

// ---- GPU: the 3D parts the template volume type can express ----
const G = PARTICLES_GL_GPU_BAND_29;
const unit = (scenePx: number) => round(scenePx / G.unitPx);
/** Phase-fraction keyframes from a verbatim track (held before its first key, as the sampler holds). */
function volumeKeys(track: readonly LtKey29[], durationMs: number): VolumeKeyframe29[] {
  const first = track[0];
  const out: VolumeKeyframe29[] = [];
  if (first && first.atMs > 0) out.push({ p: 0, z: PARTICLES_GL_GPU_Z_29, opacity: first.value });
  for (const k of track)
    out.push({ p: round(k.atMs / durationMs), z: PARTICLES_GL_GPU_Z_29, opacity: k.value });
  return out;
}

/**
 * p2 (the current axis line) as a swept rounded rail. The two point fields (p0, p1) have no template volume
 * geometry (no point instances, no x/y track for gather/drain/drift) and stay with the flat twin.
 */
export const PARTICLES_GL_GPU_29: readonly TemplateVolume29[] = [
  {
    id: 'volume-p2',
    sourceNode: 'p2',
    geometry: 'swept-profile',
    profile: 'rounded-rail',
    position: [
      unit((P2.x + P2.width / 2 - 0.5) * G.width),
      unit((0.5 - (P2.y + P2.height / 2)) * G.height),
      PARTICLES_GL_GPU_Z_29,
    ],
    path: [
      [unit((-P2.width / 2) * G.width), 0, 0],
      [unit((P2.width / 2) * G.width), 0, 0],
    ],
    depth: unit(P2.height * G.height),
    segmentsMax: PARTICLES_GL_GPU_SEGMENTS_29,
    material: PARTICLES_GL_GPU_MATERIAL_29,
    assembly: volumeKeys(T.in.p2Opacity, T.in.durationMs),
    exit: volumeKeys(T.out.p2Opacity, T.out.durationMs),
    takeover: {
      kind: 'continuous-volume-anchor-remap',
      mechanism:
        'contourMapMorph: the same seeded particles remap between the two accent contours without resetting the current',
      from: 'previous-volume-anchors',
      keyframes: volumeKeys(T.takeover.toP2Opacity, T.takeover.durationMs),
    },
    liveLoop: {
      periodMs: T.loop.durationMs,
      activeFraction: 1,
      activePartOnly: false,
      wordsAffected: false,
      // p2 has no loop track: the axis holds while the flat points drift in the current.
      keyframes: [
        { p: 0, z: PARTICLES_GL_GPU_Z_29, opacity: 1 },
        { p: 1, z: PARTICLES_GL_GPU_Z_29, opacity: 1 },
      ],
    },
  },
];

export const PARTICLES_GL_MOTION_29: LtMotion29 = ltOutFromLoop29({
  id: PARTICLES_GL_ID_29,
  kind: 'rework',
  sha256: PARTICLES_GL_SHA256_29,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: T.in.durationMs,
  outMs: T.out.durationMs,
  takeoverMs: T.takeover.durationMs,
  loopMs: T.loop.durationMs,
  gpu: PARTICLES_GL_GPU_29,
  scene: particlesGlScene29,
  frame: particlesGlFrame29,
});

registerLtMotion29(PARTICLES_GL_MOTION_29);
