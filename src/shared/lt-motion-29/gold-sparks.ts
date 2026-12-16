/**
 * gold-sparks "Trace emitter" (Max rework, LT-ANIMATION-REWORKS-29.json item sha 27f0128b…).
 *
 * One light point (p0, point-emitter) writes an open underline (p2, open-path) and leaves six trailing points
 * that recede in depth (p1, point-field). scene()/frame() are the automatic Pro flat twin: the emitter and the
 * trail are fixed-seed dots, the underline is one stroked open path. Max draws the same design on the GPU:
 * gpuFor(box) gives the underline as a swept rail and the emitter and its trail as point fields (see GPU below).
 *
 * Trail mechanism: trail point i sits where the trail head was i * GOLD_SPARKS_TRAIL_LAG_MS_29 earlier on the
 * same track, so the six points are always behind the emitter in its direction of travel (also when the loop
 * turns round), and recede into the p1 band with depth (smaller, dimmer, further from the line).
 */
import type { ReviewedPoseFrame } from '../lower-third-29';
import type {
  Point3D29,
  TemplateVolume29,
  VolumeKeyframe29,
  VolumePoint29,
  VolumePointState29,
  VolumeTrail29,
} from '../lower-third-template-types-29';
import { sampleLtBox29 } from './conformance';
import {
  ltLoopMs29,
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from './contract';
import {
  LT_GPU_PX_PER_UNIT_29,
  LT_GPU_SECTION_MIN_29,
  ltGpuFraction29,
  ltGpuLength29,
  ltGpuSpace29,
} from './gpu';
import {
  ltGpuFieldBox29,
  ltGpuKeys29,
  ltGpuRound29,
  ltGpuState29,
  ltGpuTimeOf29,
  ltGpuTrack29,
} from './gpu-points';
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
/**
 * GPU only: how far the deepest trail point recedes behind the emitter, authored px (its share d of it). The flat twin
 * shows that depth as size, opacity and the drop into the p1 band only.
 */
export const GOLD_SPARKS_TRAIL_DEPTH_PX_29 = 24;
/**
 * GPU only: states per out track: the particles' fade sampled along the edge drain, 64 straight pieces (near the
 * landing the fade is steep against the drain).
 */
export const GOLD_SPARKS_GPU_OUT_STATES_29 = 65;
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
/** A band with its place: ctx.from carries its top-left (x, y) in this band's pixels (ctx.box has none: 0, 0). */
interface Placed extends Size {
  readonly x?: number;
  readonly y?: number;
}
/** The outgoing band's parts where that band is drawn (flat twin only: the GPU takes it from its unit space). */
const placedBoundsOf = (box: Placed): Bounds => {
  const b = boundsOf(box);
  const dx = box.x ?? 0;
  const dy = box.y ?? 0;
  return {
    ...b,
    ex0: b.ex0 + dx,
    ex1: b.ex1 + dx,
    ey: b.ey + dy,
    px0: b.px0 + dx,
    px1: b.px1 + dx,
    py: b.py + dy,
    ty0: b.ty0 + dy,
    ty1: b.ty1 + dy,
  };
};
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

/**
 * Takeover: the same emitter rides the underline while its bounds morph from the outgoing band, where that band is
 * drawn (its place), to this one.
 */
function takeoverState(ms: number, box: Size, from: Placed): State {
  const a = placedBoundsOf(from);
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

/**
 * Words move only through native name/role; the reviewed sparks ornament (lottie) is replaced by p0..p2. A takeover's
 * reading ground starts where the outgoing band is (place, fromPlace).
 */
function native(
  name: number,
  role: number,
  panel: number,
  place: { readonly x?: number; readonly y?: number } = {},
): ReviewedPoseFrame {
  return {
    panel: { op: round(panel), ...place },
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
/**
 * Where a takeover's reading ground stands, in authored px (band px / px): at morph 0 the outgoing band's place
 * (ctx.from's top-left), easing to its own (no offset) at 1. Only the keys that are not 0, so a takeover from this
 * band's own place keeps the panel exactly as it was.
 */
function fromPlace(ctx: LtMotionContext29, morph: number): { readonly x?: number; readonly y?: number } {
  const px = ctx.box.px > 0 ? ctx.box.px : 1;
  const away = 1 - Math.min(1, Math.max(0, morph));
  const x = round(((ctx.from?.x ?? 0) / px) * away);
  const y = round(((ctx.from?.y ?? 0) / px) * away);
  return { ...(x === 0 ? {} : { x }), ...(y === 0 ? {} : { y }) };
}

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
      // with the bounds morph. The underline (p2) is this item's own, drawn again from nothing. The reading ground
      // starts where the outgoing band is and eases to its own place with the same morph.
      const morph = ltSample29(T.takeover.emitterPathBoundsMorph, ms);
      const fromInk = Math.min(1, Math.max(0, 1 - morph));
      return {
        native: native(incoming, incoming, GOLD_SPARKS_PANEL_OPACITY_29, fromPlace(ctx, morph)),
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

// ---- GPU: the whole design as volumes, per measured band (gpu.ts's ONE unit space) ----
/** The emitter's line (band fraction, y down): p0's centre line. */
const EY = P0.y + P0.height / 2;
/** When the edge drain lands (its first key at its last value): 320 ms. */
const DRAIN_LANDS_MS =
  T.out.p0EdgeDrain.find((key) => key.value === T.out.p0EdgeDrain[T.out.p0EdgeDrain.length - 1]?.value)
    ?.atMs ?? T.out.durationMs;
/**
 * Out's volume opacity: 1 while the emitter drains, then the fade's last share (0.2 % at 320 ms) to 0 at the end.
 * Keyed at the drain's own times, so it never bends the drain's curve.
 */
const OUT_OPACITY: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: DRAIN_LANDS_MS, value: 1 },
  { atMs: T.out.durationMs, value: 0 },
];

/**
 * The volumes for one measured band, in its ONE unit space (ltGpuSpace29(box)):
 * - volume-p2, the open underline: a swept rounded rail, drawn on from its start edge by `sweep` (drawProgress);
 * - volume-p1, the depth trail: a field of one head, not drawn, that leads six trail points
 *   (lagMs GOLD_SPARKS_TRAIL_LAG_MS_29), each receding toward its seeded depth in the p1 band (and in z);
 * - volume-p0, the emitter: a one-point field on the line.
 * Each `points` channel is an authored progress track, verbatim (in: pathProgress / trailProgress; takeover:
 * to.p2 drawProgress, with pathBoundsMorph as `morph`; loop: pathProgress, with particleOpacity as the volume's
 * opacity; out: edgeDrain). Out's particle fade rides on each state, read at the moment the drain reaches it; once
 * the drain lands, its last 0.2 % is the volume's opacity (OUT_OPACITY), so both out tracks are drawn as authored.
 */
export function goldSparksGpuFor29(box: LtBox29): readonly TemplateVolume29[] {
  const space = ltGpuSpace29(box);
  const W = space.width / LT_GPU_PX_PER_UNIT_29;
  const H = space.height / LT_GPU_PX_PER_UNIT_29;
  const Z = GOLD_SPARKS_GPU_Z_29;
  const line = ltGpuFraction29(space, P0.x + P0.width / 2, EY);
  // A state on the line at progress e (0 its start edge, 1 its end), relative to the line's centre.
  const on = (e: number, opacity: number): VolumePointState29 => [(e - 0.5) * P0.width * W, 0, 0, 1, opacity];
  const across = (opacity: (e: number) => number) => ltGpuTrack29(2, (e) => on(e, opacity(e)));
  const out = ltGpuTrack29(GOLD_SPARKS_GPU_OUT_STATES_29, (d) =>
    on(1 - d, ltSample29(T.out.p1ParticleOpacity, ltGpuTimeOf29(T.out.p0EdgeDrain, d))),
  );
  const emitter: VolumePoint29 = {
    rest: ltGpuState29(on(1, GOLD_SPARKS_EMITTER_OPACITY_29)),
    assembly: across(() => GOLD_SPARKS_EMITTER_OPACITY_29),
    exit: out,
    takeover: across(() => GOLD_SPARKS_EMITTER_OPACITY_29),
    // The loop's dim opacity is the volume's own (particleOpacity on its keys).
    liveLoop: across(() => 1),
  };
  const head: VolumePoint29 = {
    rest: ltGpuState29(on(1, 1)),
    // In, the trail's opacity is its own progress (as the flat twin).
    assembly: across((e) => e),
    exit: out,
    takeover: across(() => 1),
    liveLoop: across(() => 1),
  };
  const trail: VolumeTrail29 = {
    lagMs: GOLD_SPARKS_TRAIL_LAG_MS_29,
    points: Array.from({ length: N }, (_, i) => {
      const d = (i + 1) / N;
      const depthY = lerp(P1.y, P1.y + P1.height, DEPTH[i] ?? 0.5);
      return {
        offset: [
          0,
          ltGpuRound29(-(depthY - EY) * d * H),
          ltGpuRound29(-d * ltGpuLength29(GOLD_SPARKS_TRAIL_DEPTH_PX_29)),
        ] as const,
        size: ltGpuRound29(lerp(GOLD_SPARKS_TRAIL_NEAR_RADIUS_29, GOLD_SPARKS_TRAIL_FAR_RADIUS_29, d)),
        opacity: ltGpuRound29(lerp(1, GOLD_SPARKS_TRAIL_FAR_OPACITY_29, d)),
      };
    }),
  };
  const bead = ltGpuRound29(Math.max(LT_GPU_SECTION_MIN_29, P0.height * H));
  const anchor: Point3D29 = [ltGpuRound29(line[0]), ltGpuRound29(line[1]), Z];
  const takeover = (keyframes: readonly VolumeKeyframe29[]) => ({
    kind: 'continuous-volume-anchor-remap' as const,
    mechanism:
      'pathBoundsMorph: the same emitter bridges the two underline bounds before a fixed-word handover',
    from: 'previous-volume-anchors' as const,
    keyframes,
  });
  // A part that moves on air loops (activePartOnly); one with no loop track holds its first key.
  const loop = (keyframes: readonly VolumeKeyframe29[], moves = false) => ({
    periodMs: T.loop.durationMs,
    activeFraction: 1,
    activePartOnly: moves,
    wordsAffected: false as const,
    keyframes,
  });
  const fieldKeys = (inProgress: readonly LtKey29[]) => ({
    assembly: ltGpuKeys29(T.in.durationMs, { z: Z, points: inProgress }),
    exit: ltGpuKeys29(T.out.durationMs, { z: Z, points: T.out.p0EdgeDrain, opacity: OUT_OPACITY }),
    takeover: takeover(
      ltGpuKeys29(T.takeover.durationMs, {
        z: Z,
        points: T.takeover.toP2DrawProgress,
        morph: T.takeover.emitterPathBoundsMorph,
      }),
    ),
    liveLoop: loop(
      ltGpuKeys29(T.loop.durationMs, {
        z: Z,
        points: T.loop.p0PathProgress,
        opacity: T.loop.p1ParticleOpacity,
      }),
      true,
    ),
  });
  const centre = ltGpuFraction29(space, P2.x + P2.width / 2, P2.y + P2.height / 2);
  const half = ltGpuRound29((P2.width / 2) * W);
  return [
    {
      id: 'volume-p2',
      sourceNode: 'p2',
      geometry: 'swept-profile',
      profile: 'rounded-rail',
      position: [ltGpuRound29(centre[0]), ltGpuRound29(centre[1]), Z],
      path: [
        [-half, 0, 0],
        [half, 0, 0],
      ],
      depth: ltGpuRound29(Math.max(LT_GPU_SECTION_MIN_29, P2.height * H)),
      segmentsMax: GOLD_SPARKS_GPU_SEGMENTS_29,
      material: GOLD_SPARKS_GPU_MATERIAL_29,
      assembly: ltGpuKeys29(T.in.durationMs, { z: Z, sweep: T.in.p2DrawProgress }),
      exit: ltGpuKeys29(T.out.durationMs, { z: Z, opacity: T.out.p2Opacity }),
      takeover: takeover(
        ltGpuKeys29(T.takeover.durationMs, {
          z: Z,
          sweep: T.takeover.toP2DrawProgress,
          morph: T.takeover.emitterPathBoundsMorph,
        }),
      ),
      // p2 has no loop track: the rail holds its landed pose while the emitter follows it.
      liveLoop: loop(
        ltGpuKeys29(T.loop.durationMs, {
          z: Z,
          sweep: [
            { atMs: 0, value: 1 },
            { atMs: T.loop.durationMs, value: 1 },
          ],
        }),
      ),
    },
    {
      id: 'volume-p1',
      sourceNode: 'p1',
      geometry: 'point-field',
      profile: 'rounded-rail',
      position: anchor,
      path: ltGpuFieldBox29([head], trail),
      depth: bead,
      segmentsMax: N,
      material: GOLD_SPARKS_GPU_MATERIAL_29,
      points: { points: [head], drawPoints: false, trail },
      ...fieldKeys(T.in.p1TrailProgress),
    },
    {
      id: 'volume-p0',
      sourceNode: 'p0',
      geometry: 'point-field',
      profile: 'rounded-rail',
      position: anchor,
      path: ltGpuFieldBox29([emitter], undefined),
      depth: bead,
      segmentsMax: 1,
      material: GOLD_SPARKS_GPU_MATERIAL_29,
      points: { points: [emitter], drawPoints: true },
      ...fieldKeys(T.in.p0PathProgress),
    },
  ];
}

/** The sample band's volumes (a snapshot for tests and docs; a screen draws gpuFor(its own band)). */
export const GOLD_SPARKS_GPU_29: readonly TemplateVolume29[] = goldSparksGpuFor29(sampleLtBox29());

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
  gpuFor: goldSparksGpuFor29,
  scene: goldSparksScene29,
  frame: goldSparksFrame29,
});

registerLtMotion29(GOLD_SPARKS_MOTION_29);
