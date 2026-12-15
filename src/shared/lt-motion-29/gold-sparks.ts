/**
 * gold-sparks "Trace emitter" (Max rework, LT-ANIMATION-REWORKS-29.json item sha 27f0128b…).
 *
 * One light point (p0, point-emitter) writes an open underline (p2, open-path) and leaves six trailing points
 * that recede in depth (p1, point-field). scene()/frame() are the automatic Pro flat twin: the emitter and the
 * trail are fixed-seed dots, the underline is one stroked open path. `gpu` carries the 3D volumes the template
 * volume type can express (the underline as a swept rail); the point parts stay flat (see the report).
 *
 * Trail mechanism: trail point i sits where the trail head was i * GOLD_SPARKS_TRAIL_LAG_MS_29 earlier on the
 * same track, so the six points are always behind the emitter in its direction of travel (also when the loop
 * turns round), and recede into the p1 band with depth (smaller, dimmer, further from the line).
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

export const GOLD_SPARKS_ID_29 = 'gold-sparks';
export const GOLD_SPARKS_SHA256_29 = '27f0128ba7eedef1210e10611d124a8271f2c99a680461cfea6036914ec1d4f9';

const keys = (...pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** Parts, verbatim (normalised band). */
export const GOLD_SPARKS_PARTS_29 = {
  /** point-emitter, below-words */
  p0: { x: 0, y: 0.82, width: 1, height: 0.04 },
  /** point-field, local-depth-trail */
  p1: { x: 0, y: 0.7, width: 1, height: 0.26 },
  /** open-path, below-words */
  p2: { x: 0, y: 0.85, width: 1, height: 0.01 },
} as const;

/** Keyframes, verbatim. */
export const GOLD_SPARKS_TRACKS_29 = {
  in: {
    durationMs: 700,
    p0PathProgress: keys([0, 0], [460, 1], [700, 1]),
    p1TrailProgress: keys([0, 0], [500, 1], [700, 1]),
    p2DrawProgress: keys([0, 0], [460, 1], [700, 1]),
    name: keys([0, 0], [240, 0], [500, 1]),
    role: keys([0, 0], [300, 0], [560, 1]),
  },
  out: {
    durationMs: 420,
    p0EdgeDrain: keys([0, 0], [320, 1], [420, 1]),
    p1ParticleOpacity: keys([0, 1], [420, 0]),
    p2Opacity: keys([160, 1], [420, 0]),
    name: keys([0, 1], [140, 0], [420, 0]),
    role: keys([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    durationMs: 600,
    emitterPathBoundsMorph: keys([0, 0], [360, 1], [600, 1]),
    toP2DrawProgress: keys([40, 0], [440, 1], [600, 1]),
    fromWords: keys([0, 1], [300, 1], [600, 0]),
    toWords: keys([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    durationMs: 12000,
    p0PathProgress: keys([0, 0], [6000, 1], [12000, 0]),
    p1ParticleOpacity: keys([0, 0.08], [6000, 0.18], [12000, 0.08]),
  },
} as const;

/** The item's calm rule, verbatim. */
export const GOLD_SPARKS_CALM_29 = {
  handoverMs: 250,
  inMs: 250,
  outMs: 180,
  maxOrnamentOpacity: 0.1,
  loopPeriodMs: 24000,
} as const;

// ---- Values the JSON does not give (owner's look) ----
/** "six trailing points" (JSON prose). */
export const GOLD_SPARKS_TRAIL_COUNT_29 = 6;
/**
 * Each trail point is the trail head this many ms earlier (bold; calm's slower loop stretches it). Six lags
 * (96 ms) end before in/out/takeover end, so each phase lands with the whole trail on its final key.
 */
export const GOLD_SPARKS_TRAIL_LAG_MS_29 = 16;
/** Trail radius as a fraction of the emitter's, nearest and deepest point. */
export const GOLD_SPARKS_TRAIL_NEAR_RADIUS_29 = 0.75;
export const GOLD_SPARKS_TRAIL_FAR_RADIUS_29 = 0.35;
/** Opacity of the deepest trail point relative to the nearest. */
export const GOLD_SPARKS_TRAIL_FAR_OPACITY_29 = 0.35;
/** The emitter's opacity where no track gives one (in, takeover, landed). */
export const GOLD_SPARKS_EMITTER_OPACITY_29 = 1;
/** The native reading ground's landed opacity (the reviewed item's own panel, 0.9). */
export const GOLD_SPARKS_PANEL_OPACITY_29 = 0.9;
/** Fixed seed for the trail's depth offsets. */
export const GOLD_SPARKS_SEED_29 = 29;
/** GPU volumes are static data: authored on this reference band (scene px), origin at its centre, y up. */
export const GOLD_SPARKS_GPU_BAND_29 = { width: 1280, height: 216, unitPx: 100 } as const;
export const GOLD_SPARKS_GPU_Z_29 = 0;
export const GOLD_SPARKS_GPU_MATERIAL_29 = {
  roughness: 0.42,
  metalness: 0.35,
  colourRole: 'accent',
} as const;
export const GOLD_SPARKS_GPU_SEGMENTS_29 = 24;

const P0 = GOLD_SPARKS_PARTS_29.p0;
const P1 = GOLD_SPARKS_PARTS_29.p1;
const P2 = GOLD_SPARKS_PARTS_29.p2;
const T = GOLD_SPARKS_TRACKS_29;
const CALM = GOLD_SPARKS_CALM_29;
const N = GOLD_SPARKS_TRAIL_COUNT_29;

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
/** Where in the p1 band (0 top .. 1 bottom) each trail point recedes to. Fixed seed, computed once. */
const DEPTH = (() => {
  const next = seeded(GOLD_SPARKS_SEED_29);
  return Array.from({ length: N }, () => next());
})();

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const round = (n: number) => {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
};

interface Size {
  readonly width: number;
  readonly height: number;
}
/** The part geometry of one band, in band pixels. */
interface Bounds {
  readonly ex0: number;
  readonly ex1: number;
  readonly ey: number;
  readonly r: number;
  readonly px0: number;
  readonly px1: number;
  readonly py: number;
  readonly ty0: number;
  readonly ty1: number;
}
const boundsOf = (box: Size): Bounds => ({
  ex0: P0.x * box.width,
  ex1: (P0.x + P0.width) * box.width,
  ey: (P0.y + P0.height / 2) * box.height,
  r: (P0.height * box.height) / 2,
  px0: P2.x * box.width,
  px1: (P2.x + P2.width) * box.width,
  py: (P2.y + P2.height / 2) * box.height,
  ty0: P1.y * box.height,
  ty1: (P1.y + P1.height) * box.height,
});
const mix = (a: Bounds, b: Bounds, t: number): Bounds => ({
  ex0: lerp(a.ex0, b.ex0, t),
  ex1: lerp(a.ex1, b.ex1, t),
  ey: lerp(a.ey, b.ey, t),
  r: lerp(a.r, b.r, t),
  px0: lerp(a.px0, b.px0, t),
  px1: lerp(a.px1, b.px1, t),
  py: lerp(a.py, b.py, t),
  ty0: lerp(a.ty0, b.ty0, t),
  ty1: lerp(a.ty1, b.ty1, t),
});

interface Dot {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly op: number;
}
interface State {
  readonly emitter: Dot;
  readonly trail: readonly Dot[];
  readonly path: { readonly b: Bounds; readonly draw: number; readonly op: number };
}
/** A head on the emitter's line at progress e, with the bounds it was measured on. */
interface Head {
  readonly b: Bounds;
  readonly e: number;
}
const at = (h: Head) => ({ x: lerp(h.b.ex0, h.b.ex1, h.e), y: h.b.ey });

function trailDot(head: Head, i: number, op: number): Dot {
  const d = (i + 1) / N;
  const p = at(head);
  const depthY = lerp(head.b.ty0, head.b.ty1, DEPTH[i] ?? 0.5);
  return {
    x: p.x,
    y: lerp(p.y, depthY, d),
    r: head.b.r * lerp(GOLD_SPARKS_TRAIL_NEAR_RADIUS_29, GOLD_SPARKS_TRAIL_FAR_RADIUS_29, d),
    op: op * lerp(1, GOLD_SPARKS_TRAIL_FAR_OPACITY_29, d),
  };
}
function trail(head: (ms: number) => Head, ms: number, lagMs: number, op: number): Dot[] {
  return Array.from({ length: N }, (_, i) => trailDot(head(ms - (i + 1) * lagMs), i, op));
}
const emitterDot = (h: Head, op: number): Dot => ({ ...at(h), r: h.b.r, op });

function inState(ms: number, box: Size): State {
  const b = boundsOf(box);
  return {
    emitter: emitterDot({ b, e: ltSample29(T.in.p0PathProgress, ms) }, GOLD_SPARKS_EMITTER_OPACITY_29),
    trail: trail(
      (m) => ({ b, e: ltSample29(T.in.p1TrailProgress, m) }),
      ms,
      GOLD_SPARKS_TRAIL_LAG_MS_29,
      ltSample29(T.in.p1TrailProgress, ms),
    ),
    path: { b, draw: ltSample29(T.in.p2DrawProgress, ms), op: 1 },
  };
}
const landedState = (box: Size) => inState(T.in.durationMs, box);

/** Out: the emitter crosses the completed line once, back to its start edge, while the trail drains with it. */
function outState(ms: number, box: Size): State {
  const b = boundsOf(box);
  const head = (m: number): Head => ({ b, e: 1 - ltSample29(T.out.p0EdgeDrain, m) });
  const particles = ltSample29(T.out.p1ParticleOpacity, ms);
  return {
    emitter: emitterDot(head(ms), particles),
    trail: trail(head, ms, GOLD_SPARKS_TRAIL_LAG_MS_29, particles),
    path: { b, draw: 1, op: ltSample29(T.out.p2Opacity, ms) },
  };
}

/** The on-air loop; calm runs the same keys on its own (longer) period. */
function loopState(ms: number, box: Size, periodMs: number): State {
  const b = boundsOf(box);
  const scale = T.loop.durationMs / periodMs;
  const sample = (k: readonly LtKey29[], m: number) => ltSample29(k, ltLoopMs29(m, periodMs) * scale);
  const head = (m: number): Head => ({ b, e: sample(T.loop.p0PathProgress, m) });
  const particles = sample(T.loop.p1ParticleOpacity, ms);
  return {
    emitter: emitterDot(head(ms), particles),
    trail: trail(head, ms, GOLD_SPARKS_TRAIL_LAG_MS_29 / scale, particles),
    path: { b, draw: 1, op: 1 },
  };
}

/** Takeover: the same emitter rides the underline while its bounds morph from the outgoing band to this one. */
function takeoverState(ms: number, box: Size, from: Size): State {
  const a = boundsOf(from);
  const z = boundsOf(box);
  const head = (m: number): Head => ({
    b: mix(a, z, ltSample29(T.takeover.emitterPathBoundsMorph, m)),
    e: ltSample29(T.takeover.toP2DrawProgress, m),
  });
  const now = head(ms);
  return {
    emitter: emitterDot(now, GOLD_SPARKS_EMITTER_OPACITY_29),
    trail: trail(head, ms, GOLD_SPARKS_TRAIL_LAG_MS_29, 1),
    path: { b: now.b, draw: now.e, op: 1 },
  };
}

const lineD = (b: Bounds) =>
  `M${String(round(b.px0))} ${String(round(b.py))} L${String(round(b.px1))} ${String(round(b.py))}`;

function paint(state: State, cap = 1, alpha = 1): LtNodeFrame29[] {
  const op = (o: number) => round(Math.min(cap, Math.max(0, o)) * alpha);
  const dot = (id: string, d: Dot): LtNodeFrame29 => ({
    id,
    cx: round(d.x),
    cy: round(d.y),
    r: round(Math.max(0, d.r)),
    opacity: op(d.op),
  });
  return [
    {
      id: 'p2',
      d: lineD(state.path.b),
      dashArray: '1 1',
      dashOffset: round(1 - state.path.draw),
      opacity: op(state.path.op),
    },
    ...state.trail.map((d, i) => dot(`p1-${String(i)}`, d)),
    dot('p0', state.emitter),
  ];
}

/** Words move only through native name/role; the reviewed sparks ornament (lottie) is replaced by p0..p2. */
function native(name: number, role: number, panel: number): ReviewedPoseFrame {
  return {
    panel: { op: round(panel) },
    accent: { op: 0 },
    flare: { op: 0 },
    name: { op: round(name) },
    role: { op: round(role) },
    lottie: 0,
  };
}
/** The reading ground follows its words (it never travels with the ornament). */
const words = (name: number, role: number) =>
  native(name, role, GOLD_SPARKS_PANEL_OPACITY_29 * Math.max(name, role));

/** Calm keeps no construction: it crossfades to and from the loop's own first frame, capped at 0.1. */
function calmFrame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const cap = CALM.maxOrnamentOpacity;
  const rest = loopState(0, ctx.box, CALM.loopPeriodMs);
  if (phase === 'still')
    return { native: words(1, 1), nodes: paint(loopState(ms, ctx.box, CALM.loopPeriodMs), cap) };
  const length = phase === 'in' ? CALM.inMs : phase === 'out' ? CALM.outMs : CALM.handoverMs;
  const up = ltSample29(keys([0, 0], [length, 1]), ms);
  if (phase === 'out') return { native: words(1 - up, 1 - up), nodes: paint(rest, cap, 1 - up) };
  if (phase === 'in') return { native: words(up, up), nodes: paint(rest, cap, up) };
  return {
    native: native(up, up, GOLD_SPARKS_PANEL_OPACITY_29),
    nodes: paint(rest, cap, up),
    fromWords: round(1 - up),
  };
}

/** Reduced: the landed frame, no loop; out and takeover are cuts. */
function reducedFrame(phase: LtMotionPhase29, ctx: LtMotionContext29): LtMotionFrame29 {
  const calm = ctx.movement === 'calm';
  const landed = calm ? loopState(0, ctx.box, CALM.loopPeriodMs) : landedState(ctx.box);
  const cap = calm ? CALM.maxOrnamentOpacity : 1;
  if (phase === 'out') return { native: words(0, 0), nodes: paint(landed, cap, 0) };
  if (phase === 'takeover')
    return { native: native(1, 1, GOLD_SPARKS_PANEL_OPACITY_29), nodes: paint(landed, cap), fromWords: 0 };
  return { native: words(1, 1), nodes: paint(landed, cap) };
}

export function goldSparksFrame29(
  phase: LtMotionPhase29,
  ms: number,
  ctx: LtMotionContext29,
): LtMotionFrame29 {
  if (ctx.reduced) return reducedFrame(phase, ctx);
  if (ctx.movement === 'calm') return calmFrame(phase, ms, ctx);
  switch (phase) {
    case 'in':
      return {
        native: words(ltSample29(T.in.name, ms), ltSample29(T.in.role, ms)),
        nodes: paint(inState(ms, ctx.box)),
      };
    case 'out':
      return {
        native: words(ltSample29(T.out.name, ms), ltSample29(T.out.role, ms)),
        nodes: paint(outState(ms, ctx.box)),
      };
    case 'still':
      return { native: words(1, 1), nodes: paint(loopState(ms, ctx.box, T.loop.durationMs)) };
    case 'takeover': {
      const incoming = ltSample29(T.takeover.toWords, ms);
      // The emitter and its trail start on the outgoing underline: their colour goes from the outgoing look's
      // with the bounds morph. The underline (p2) is this item's own, drawn again from nothing.
      const fromInk = Math.min(1, Math.max(0, 1 - ltSample29(T.takeover.emitterPathBoundsMorph, ms)));
      return {
        native: native(incoming, incoming, GOLD_SPARKS_PANEL_OPACITY_29),
        nodes: paint(takeoverState(ms, ctx.box, ctx.from ?? ctx.box)).map((node) =>
          node.id === 'p2' ? node : { ...node, fromInk },
        ),
        fromWords: round(ltSample29(T.takeover.fromWords, ms)),
      };
    }
  }
}

export function goldSparksScene29(ctx: LtMotionContext29): LtNode29[] {
  const rest = paint(landedState(ctx.box));
  const byId = new Map(rest.map(({ id, ...paintOf }) => [id, paintOf]));
  return [
    {
      id: 'p2',
      part: 'p2',
      kind: 'path',
      fill: 'none',
      stroke: 'accent',
      strokeWidth: round(P2.height * ctx.box.height),
      rest: byId.get('p2') ?? {},
    },
    ...Array.from({ length: N }, (_, i): LtNode29 => ({
      id: `p1-${String(i)}`,
      part: 'p1',
      kind: 'dot',
      fill: 'accent',
      rest: byId.get(`p1-${String(i)}`) ?? {},
    })),
    { id: 'p0', part: 'p0', kind: 'dot', fill: 'accent', rest: byId.get('p0') ?? {} },
  ];
}

// ---- GPU: the 3D parts the template volume type can express ----
const G = GOLD_SPARKS_GPU_BAND_29;
const unit = (scenePx: number) => round(scenePx / G.unitPx);
/** Phase-fraction keyframes from a verbatim track (held before its first key, as the sampler holds). */
function volumeKeys(
  track: readonly LtKey29[],
  durationMs: number,
  pose: (value: number) => Omit<VolumeKeyframe29, 'p' | 'z'>,
): VolumeKeyframe29[] {
  const first = track[0];
  const out: VolumeKeyframe29[] = [];
  if (first && first.atMs > 0) out.push({ p: 0, z: GOLD_SPARKS_GPU_Z_29, ...pose(first.value) });
  for (const k of track)
    out.push({ p: round(k.atMs / durationMs), z: GOLD_SPARKS_GPU_Z_29, ...pose(k.value) });
  return out;
}
const sweep = (value: number) => ({ scaleX: value, opacity: 1 });
const fade = (value: number) => ({ opacity: value });

/**
 * p2 (open-path) as a swept rounded rail along the underline. scaleX carries drawProgress (the sweep fraction
 * from path[0]); the point emitter (p0) and the trail field (p1) cannot be expressed as volumes (no x/y track,
 * no point geometry) and stay with the flat twin.
 */
export const GOLD_SPARKS_GPU_29: readonly TemplateVolume29[] = [
  {
    id: 'volume-p2',
    sourceNode: 'p2',
    geometry: 'swept-profile',
    profile: 'rounded-rail',
    position: [
      unit((P2.x + P2.width / 2 - 0.5) * G.width),
      unit((0.5 - (P2.y + P2.height / 2)) * G.height),
      GOLD_SPARKS_GPU_Z_29,
    ],
    path: [
      [unit((-P2.width / 2) * G.width), 0, 0],
      [unit((P2.width / 2) * G.width), 0, 0],
    ],
    depth: unit(P2.height * G.height),
    segmentsMax: GOLD_SPARKS_GPU_SEGMENTS_29,
    material: GOLD_SPARKS_GPU_MATERIAL_29,
    assembly: volumeKeys(T.in.p2DrawProgress, T.in.durationMs, sweep),
    exit: volumeKeys(T.out.p2Opacity, T.out.durationMs, fade),
    takeover: {
      kind: 'continuous-volume-anchor-remap',
      mechanism:
        'pathBoundsMorph: the same emitter bridges the two underline bounds before a fixed-word handover',
      from: 'previous-volume-anchors',
      keyframes: volumeKeys(T.takeover.toP2DrawProgress, T.takeover.durationMs, sweep),
    },
    liveLoop: {
      periodMs: T.loop.durationMs,
      activeFraction: 1,
      activePartOnly: false,
      wordsAffected: false,
      // p2 has no loop track: the rail holds its landed pose while the flat emitter follows it.
      keyframes: [
        { p: 0, z: GOLD_SPARKS_GPU_Z_29, scaleX: 1, opacity: 1 },
        { p: 1, z: GOLD_SPARKS_GPU_Z_29, scaleX: 1, opacity: 1 },
      ],
    },
  },
];

export const GOLD_SPARKS_MOTION_29: LtMotion29 = ltOutFromLoop29({
  id: GOLD_SPARKS_ID_29,
  kind: 'rework',
  sha256: GOLD_SPARKS_SHA256_29,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: T.in.durationMs,
  outMs: T.out.durationMs,
  takeoverMs: T.takeover.durationMs,
  loopMs: T.loop.durationMs,
  gpu: GOLD_SPARKS_GPU_29,
  scene: goldSparksScene29,
  frame: goldSparksFrame29,
});

registerLtMotion29(GOLD_SPARKS_MOTION_29);
