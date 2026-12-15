/**
 * beam-gl, "Sheared volume" (Max, LT-ANIMATION-REWORKS-29.json item sha 09c6591c…): a shallow 3D volume carries
 * light along a skewed lower edge. scene()/frame() are the Pro flat twin: the volume (p0) is drawn as its projected
 * faces (front, top, light), the front edge (p1) as a line and the end face (p2) as a polygon, all projected from 3D
 * band points with one-point perspective (BEAM_GL_FOCAL_PX_1080 / BEAM_GL_DEPTH_PX_1080). `gpu` describes p0 as one
 * swept volume for the shared three kernel.
 */
import type { TemplateVolume29 } from '../lower-third-template-types-29';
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
} from './contract';
import {
  LT_MAXC_MATERIAL_29,
  LT_MAXC_NOMINAL_BOX_29,
  LT_MAXC_SEGMENTS_MAX_29,
  LT_MAXC_UNITS_PER_PX_29,
  clamp01,
  lerp,
  ltCalmFade29,
  ltDepthK29,
  ltKeys29,
  ltPath29,
  ltPerspective29,
  ltPhaseP29,
  ltPoints29,
  ltUnits29,
  type LtPoint29,
} from './maxc-shared';

export const BEAM_GL_ID_29 = 'beam-gl';
export const BEAM_GL_SHA256_29 = '09c6591c3551edb4128f6744ed0f929f2c22db535e7ff6bc3b9ed5777b6279cb';

/** Parts, verbatim (normalised band). */
export const BEAM_GL_PARTS_29 = {
  p0: { x: 0, y: 0.78, width: 1, height: 0.09 },
  p1: { x: 0, y: 0.81, width: 1, height: 0.008 },
  p2: { x: 0.96, y: 0.78, width: 0.04, height: 0.09 },
} as const;

/** Tracks, verbatim. */
export const BEAM_GL_TRACKS_29 = {
  in: {
    ms: 700,
    extrusionProgress: ltKeys29([0, 0], [420, 1], [700, 1]),
    advanceProgress: ltKeys29([0, 0], [420, 1], [700, 1]),
    shear: ltKeys29([0, 0.12], [460, 0.02], [700, 0.02]),
    name: ltKeys29([0, 0], [240, 0], [500, 1]),
    role: ltKeys29([0, 0], [300, 0], [560, 1]),
  },
  out: {
    ms: 420,
    depthScale: ltKeys29([0, 1], [240, 0], [420, 0]),
    lengthScale: ltKeys29([180, 1], [420, 0]),
    name: ltKeys29([0, 1], [140, 0], [420, 0]),
    role: ltKeys29([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    ms: 600,
    crossSectionMorph: ltKeys29([0, 0], [360, 1], [600, 1]),
    lightFront: ltKeys29([100, 0], [420, 1], [600, 1]),
    fromWords: ltKeys29([0, 1], [300, 1], [600, 0]),
    toWords: ltKeys29([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    ms: 12000,
    lightFront: ltKeys29([0, 0], [6000, 1], [12000, 0]),
    lightOpacity: ltKeys29([0, 0.08], [6000, 0.2], [12000, 0.08]),
  },
} as const;

/** Calm, verbatim. */
export const BEAM_GL_CALM_29 = {
  inMs: 250,
  outMs: 180,
  handoverMs: 250,
  maxOrnamentOpacity: 0.1,
  loopPeriodMs: 24000,
} as const;

// ---- Values the JSON does not give (owner's look) ----
/** The volume's depth (thickness into the screen), authored 1080p px. Also the GPU volume depth. */
export const BEAM_GL_DEPTH_PX_1080 = 18;
/** The flat twin's perspective focal length, authored 1080p px (back face scale = focal / (focal + depth)). */
export const BEAM_GL_FOCAL_PX_1080 = 600;
/** Face shading, as opacity of the accent fill. */
export const BEAM_GL_FACE_OPACITY_29 = { front: 0.9, top: 0.6, end: 0.75 } as const;
/** The lit front edge (p1), drawn in the text ink. */
export const BEAM_GL_EDGE_OPACITY_29 = 0.55;
/** Width of the shallow light front, as a fraction of the volume's length. */
export const BEAM_GL_LIGHT_WIDTH_29 = 0.08;
/** The light's opacity while the takeover's light front crosses (the loop's peak lightOpacity). */
export const BEAM_GL_TAKEOVER_LIGHT_OPACITY_29 = 0.2;

/** The landed volume in band px, derived from the JSON parts and the two named depth constants. */
interface BeamLayout {
  /** Front face: left/right x, top (front edge) and bottom y. */
  readonly x0: number;
  readonly x1: number;
  readonly yF: number;
  readonly yB: number;
  /** The front edge line's centre y and stroke width (p1). */
  readonly yLine: number;
  readonly line: number;
  /** Vanishing point, chosen so the landed back face reaches the JSON's top (p0.y) and right (p2 right) edges. */
  readonly vx: number;
  readonly vy: number;
  readonly depth: number;
  readonly focal: number;
  /** Normalised-band shear factor -> px: dx = shear * (yB - y) * aspect. */
  readonly aspect: number;
}

function layout(box: LtBox29): BeamLayout {
  const { width: W, height: H, px } = box;
  const { p0, p1, p2 } = BEAM_GL_PARTS_29;
  const x0 = p0.x * W;
  const x1 = p2.x * W;
  const yF = p1.y * H;
  const yB = (p0.y + p0.height) * H;
  const depth = BEAM_GL_DEPTH_PX_1080 * px;
  const focal = BEAM_GL_FOCAL_PX_1080 * px;
  const k = ltDepthK29(focal, depth);
  const backRight = (p2.x + p2.width) * W;
  const backTop = p0.y * H;
  return {
    x0,
    x1,
    yF,
    yB,
    yLine: (p1.y + p1.height / 2) * H,
    line: Math.max(1, p1.height * H),
    vx: (backRight - x1 * k) / (1 - k),
    vy: (backTop - yF * k) / (1 - k),
    depth,
    focal,
    aspect: H > 0 ? W / H : 1,
  };
}

function mixLayout(a: BeamLayout, b: BeamLayout, t: number): BeamLayout {
  const m = (key: keyof BeamLayout) => lerp(a[key], b[key], t);
  return {
    x0: m('x0'),
    x1: m('x1'),
    yF: m('yF'),
    yB: m('yB'),
    yLine: m('yLine'),
    line: m('line'),
    vx: m('vx'),
    vy: m('vy'),
    depth: m('depth'),
    focal: m('focal'),
    aspect: m('aspect'),
  };
}

/** Every track value one frame needs. */
export interface BeamGlState29 {
  readonly extrusion: number;
  readonly advance: number;
  readonly shear: number;
  readonly depthScale: number;
  readonly lengthScale: number;
  readonly morph: number;
  readonly lightFront: number;
  readonly lightOpacity: number;
  /** Ornament presence 0..1 (the Calm crossfade; 0 for the Reduced out cut). */
  readonly ornament: number;
  /** Ornament opacity cap: 1, or Calm's maxOrnamentOpacity. */
  readonly cap: number;
  readonly name: number;
  readonly role: number;
  readonly fromWords?: number;
}

const LANDED = {
  extrusion: 1,
  advance: 1,
  shear: 0.02,
  depthScale: 1,
  lengthScale: 1,
  morph: 1,
  lightFront: BEAM_GL_TRACKS_29.loop.lightFront[0]?.value ?? 0,
  lightOpacity: BEAM_GL_TRACKS_29.loop.lightOpacity[0]?.value ?? 0,
  ornament: 1,
  cap: 1,
  name: 1,
  role: 1,
} as const satisfies BeamGlState29;

/** The track values for a phase at ms, honouring Calm and Reduced (pure). */
export function beamGlState29(
  phase: LtMotionPhase29,
  ms: number,
  ctx: Pick<LtMotionContext29, 'movement' | 'reduced'>,
): BeamGlState29 {
  const T = BEAM_GL_TRACKS_29;
  const calm = ctx.movement === 'calm';
  const cap = BEAM_GL_CALM_29.maxOrnamentOpacity;
  if (ctx.reduced) {
    // Reduced: landed frame, no construction, no loop; takeover and out are cuts.
    if (phase === 'out') return { ...LANDED, ornament: 0, name: 0, role: 0 };
    if (phase === 'takeover') return { ...LANDED, fromWords: 0 };
    return LANDED;
  }
  if (calm) {
    if (phase === 'in') {
      const f = ltCalmFade29(ms, BEAM_GL_CALM_29.inMs);
      return {
        ...LANDED,
        cap,
        lightOpacity: Math.min(cap, LANDED.lightOpacity),
        ornament: f,
        name: f,
        role: f,
      };
    }
    if (phase === 'out') {
      const f = 1 - ltCalmFade29(ms, BEAM_GL_CALM_29.outMs);
      return {
        ...LANDED,
        cap,
        lightOpacity: Math.min(cap, LANDED.lightOpacity),
        ornament: f,
        name: f,
        role: f,
      };
    }
    if (phase === 'takeover') {
      const f = ltCalmFade29(ms, BEAM_GL_CALM_29.handoverMs);
      return {
        ...LANDED,
        cap,
        lightOpacity: Math.min(cap, LANDED.lightOpacity),
        name: f,
        role: f,
        fromWords: 1 - f,
      };
    }
    // Calm loop: the same keys stretched to the Calm period, light capped.
    const at = ltLoopMs29(ms, BEAM_GL_CALM_29.loopPeriodMs) * (T.loop.ms / BEAM_GL_CALM_29.loopPeriodMs);
    return {
      ...LANDED,
      cap,
      lightFront: ltSample29(T.loop.lightFront, at),
      lightOpacity: Math.min(cap, ltSample29(T.loop.lightOpacity, at)),
    };
  }
  if (phase === 'in') {
    const extrusion = ltSample29(T.in.extrusionProgress, ms);
    return {
      ...LANDED,
      extrusion,
      advance: ltSample29(T.in.advanceProgress, ms),
      shear: ltSample29(T.in.shear, ms),
      // The loop's resting light rides the volume as it is built, so the landed frame is the loop's first frame.
      lightOpacity: LANDED.lightOpacity * extrusion,
      name: ltSample29(T.in.name, ms),
      role: ltSample29(T.in.role, ms),
    };
  }
  if (phase === 'out')
    return {
      ...LANDED,
      depthScale: ltSample29(T.out.depthScale, ms),
      lengthScale: ltSample29(T.out.lengthScale, ms),
      name: ltSample29(T.out.name, ms),
      role: ltSample29(T.out.role, ms),
    };
  if (phase === 'takeover') {
    const words = ltSample29(T.takeover.toWords, ms);
    return {
      ...LANDED,
      morph: ltSample29(T.takeover.crossSectionMorph, ms),
      lightFront: ltSample29(T.takeover.lightFront, ms),
      lightOpacity: BEAM_GL_TAKEOVER_LIGHT_OPACITY_29,
      name: words,
      role: words,
      fromWords: ltSample29(T.takeover.fromWords, ms),
    };
  }
  const at = ltLoopMs29(ms, T.loop.ms);
  return {
    ...LANDED,
    lightFront: ltSample29(T.loop.lightFront, at),
    lightOpacity: ltSample29(T.loop.lightOpacity, at),
  };
}

/** The projected geometry for a state (band px). */
export interface BeamGlGeometry29 {
  readonly front: readonly LtPoint29[];
  readonly top: readonly LtPoint29[];
  readonly end: readonly LtPoint29[];
  readonly light: readonly (readonly LtPoint29[])[];
  readonly edge: readonly [LtPoint29, LtPoint29];
  readonly edgeWidth: number;
}

export function beamGlGeometry29(
  state: BeamGlState29,
  box: LtBox29,
  from: LtBox29 | undefined,
): BeamGlGeometry29 {
  const own = layout(box);
  const L = state.morph < 1 ? mixLayout(layout(from ?? box), own, clamp01(state.morph)) : own;
  const span = L.x1 - L.x0;
  // The volume extrudes from its left end; out shortens it back to the same anchor after its depth collapses.
  const xa = L.x0;
  const xb = L.x0 + span * clamp01(state.extrusion) * clamp01(state.lengthScale);
  const xe = L.x0 + span * clamp01(state.advance) * clamp01(state.lengthScale);
  const k = ltDepthK29(L.focal, L.depth * clamp01(state.depthScale));
  const vanish: LtPoint29 = [L.vx, L.vy];
  // Shear in the normalised band (the JSON's space): dx/W = shear * (yB - y)/H, the bottom edge fixed.
  const front = (x: number, y: number): LtPoint29 => [x + state.shear * (L.yB - y) * L.aspect, y];
  const back = (x: number, y: number): LtPoint29 => ltPerspective29(front(x, y), vanish, k);
  const lightSpan = BEAM_GL_LIGHT_WIDTH_29 * span;
  const centre = xa + (xb - xa) * clamp01(state.lightFront);
  const la = Math.max(xa, centre - lightSpan / 2);
  const lb = Math.min(xb, centre + lightSpan / 2);
  const light =
    lb > la
      ? [
          [front(la, L.yF), front(lb, L.yF), front(lb, L.yB), front(la, L.yB)],
          [front(la, L.yF), front(lb, L.yF), back(lb, L.yF), back(la, L.yF)],
        ]
      : [];
  return {
    front: [front(xa, L.yF), front(xb, L.yF), front(xb, L.yB), front(xa, L.yB)],
    top: [front(xa, L.yF), front(xb, L.yF), back(xb, L.yF), back(xa, L.yF)],
    end: [front(xe, L.yF), front(xe, L.yB), back(xe, L.yB), back(xe, L.yF)],
    light,
    edge: [front(xa, L.yLine), front(xb, L.yLine)],
    edgeWidth: L.line,
  };
}

function paint(state: BeamGlState29, ctx: LtMotionContext29): LtNodeFrame29[] {
  const g = beamGlGeometry29(state, ctx.box, ctx.from);
  const o = state.ornament * state.cap;
  const F = BEAM_GL_FACE_OPACITY_29;
  return [
    { id: 'p0-top', points: ltPoints29(g.top), opacity: F.top * o },
    { id: 'p0-front', points: ltPoints29(g.front), opacity: F.front * o },
    { id: 'p0-light', d: ltPath29(g.light), opacity: state.lightOpacity * state.ornament },
    {
      id: 'p1',
      x1: g.edge[0][0],
      y1: g.edge[0][1],
      x2: g.edge[1][0],
      y2: g.edge[1][1],
      opacity: BEAM_GL_EDGE_OPACITY_29 * o,
    },
    { id: 'p2', points: ltPoints29(g.end), opacity: F.end * o },
  ];
}

const strip = ({ id: _id, ...rest }: LtNodeFrame29) => rest;

function scene(ctx: LtMotionContext29): LtNode29[] {
  const landed = paint(LANDED, { ...ctx, from: undefined });
  const rest = (id: string) => strip(landed.find((node) => node.id === id) ?? { id });
  const width = layout(ctx.box).line;
  return [
    { id: 'p0-top', part: 'p0', kind: 'polygon', fill: 'accent', rest: rest('p0-top') },
    { id: 'p0-front', part: 'p0', kind: 'polygon', fill: 'accent', rest: rest('p0-front') },
    { id: 'p0-light', part: 'p0', kind: 'path', fill: 'text', rest: rest('p0-light') },
    { id: 'p1', part: 'p1', kind: 'line', stroke: 'text', strokeWidth: width, rest: rest('p1') },
    { id: 'p2', part: 'p2', kind: 'polygon', fill: 'accent', rest: rest('p2') },
  ];
}

/** The volume's faces and edge: the takeover remaps them from the outgoing band's cross-section. */
const BEAM_GL_RETAINED = new Set(['p0-top', 'p0-front', 'p1', 'p2']);

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const state = beamGlState29(phase, ms, ctx);
  const nodes = paint(state, ctx);
  // Takeover: the volume starts as the outgoing one, so its colour goes from the outgoing look's with the remap.
  const fromInk = 1 - clamp01(state.morph);
  return {
    native: {
      name: { op: state.name },
      role: { op: state.role },
      // The volume replaces the reviewed lt-beam shader: progress 0 draws nothing.
      gl: { p: 0 },
    },
    nodes:
      phase === 'takeover'
        ? nodes.map((node) => (BEAM_GL_RETAINED.has(node.id) ? { ...node, fromInk } : node))
        : nodes,
    ...(phase === 'takeover' && state.fromWords !== undefined ? { fromWords: state.fromWords } : {}),
  };
}

/** p0 as one swept volume (the sheared cross-section swept along the band), for a measured band. */
export function beamGlGpu29(box: LtBox29): TemplateVolume29[] {
  const L = layout(box);
  const u = LT_MAXC_UNITS_PER_PX_29 / box.px;
  const [ax, ay] = ltUnits29(box, L.x0, (L.yF + L.yB) / 2);
  const length = (L.x1 - L.x0) * u;
  const T = BEAM_GL_TRACKS_29;
  const p = (atMs: number, ms: number) => ltPhaseP29(atMs, ms);
  return [
    {
      id: 'beam-gl-p0',
      sourceNode: 'p0',
      geometry: 'swept-profile',
      profile: `sheared-cross-section: height ${String(Math.round((L.yB - L.yF) * u * 1e4) / 1e4)}, landed shear 0.02 (normalised band)`,
      // Anchored at the volume's left end, so scaleX extrudes (in) and shortens (out) from that end.
      position: [ax, ay, 0],
      path: [
        [0, 0, 0],
        [length, 0, 0],
      ],
      depth: BEAM_GL_DEPTH_PX_1080 * LT_MAXC_UNITS_PER_PX_29,
      segmentsMax: LT_MAXC_SEGMENTS_MAX_29,
      material: LT_MAXC_MATERIAL_29,
      // extrusionProgress -> scaleX (its own keys).
      assembly: T.in.extrusionProgress.map((k) => ({
        p: p(k.atMs, T.in.ms),
        z: 0,
        scaleX: k.value,
        opacity: 1,
      })),
      // depthScale -> scaleZ and lengthScale -> scaleX, each only at its own key times.
      exit: [
        { p: 0, z: 0, scaleZ: 1, opacity: 1 },
        { p: p(180, T.out.ms), z: 0, scaleX: 1, opacity: 1 },
        { p: p(240, T.out.ms), z: 0, scaleZ: 0, opacity: 1 },
        { p: 1, z: 0, scaleX: 0, scaleZ: 0, opacity: 1 },
      ],
      takeover: {
        kind: 'continuous-volume-anchor-remap',
        mechanism:
          'crossSectionMorph: the shared volume cross-section remaps to the destination lower edge (0 at 0 ms, 1 at 360 ms of 600)',
        from: 'previous-volume-anchors',
        keyframes: T.takeover.crossSectionMorph.map((k) => ({
          p: p(k.atMs, T.takeover.ms),
          z: 0,
          opacity: 1,
        })),
      },
      liveLoop: {
        periodMs: T.loop.ms,
        activeFraction: 1,
        activePartOnly: true,
        wordsAffected: false,
        // The light front crosses without moving the bounds: the volume itself is still.
        keyframes: T.loop.lightFront.map((k) => ({ p: p(k.atMs, T.loop.ms), z: 0, opacity: 1 })),
      },
    },
  ];
}

export const beamGl29: LtMotion29 = {
  id: BEAM_GL_ID_29,
  kind: 'rework',
  sha256: BEAM_GL_SHA256_29,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: BEAM_GL_TRACKS_29.in.ms,
  outMs: BEAM_GL_TRACKS_29.out.ms,
  takeoverMs: BEAM_GL_TRACKS_29.takeover.ms,
  loopMs: BEAM_GL_TRACKS_29.loop.ms,
  gpu: beamGlGpu29(LT_MAXC_NOMINAL_BOX_29),
  scene,
  frame,
};

registerLtMotion29(beamGl29);
