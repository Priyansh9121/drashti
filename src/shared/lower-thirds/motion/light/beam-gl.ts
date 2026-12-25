/**
 * beam-gl, "Sheared volume" (Max, LT-ANIMATION-REWORKS-29.json item sha 09c6591c…): a shallow 3D volume carries
 * light along a skewed lower edge. scene()/frame() are the Pro flat twin: the volume (p0) is drawn as its projected
 * faces (front, top, light), the front edge (p1) as a line and the end face (p2) as a polygon, all projected from 3D
 * band points with one-point perspective (BEAM_GL_FOCAL_PX_1080 / BEAM_GL_DEPTH_PX_1080). `gpuFor(box)` is the whole
 * design for the shared three kernel (beamGlGpu29: the volume, its front edge and its end face, in the same
 * perspective, with its sweep, shear, depth, light front and takeover morph); `gpu` is the sample band's copy.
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
  ltMapKeys29,
  ltPath29,
  ltPerspective29,
  ltPoints29,
  type LtPoint29,
} from './maxc-shared';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp } from '../../../lerp';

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
/** GPU only: how far the end face's plate (p2) runs past the volume's head, units (the kernel's thinnest section). */
export const BEAM_GL_END_PLATE_29 = LT_GPU_SECTION_MIN_29;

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

/**
 * The outgoing band's volume where that band is drawn: ctx.from carries its top-left (x, y) in this band's pixels.
 * Flat twin only: the GPU volumes keep layout() (they take the band's place from its unit space).
 */
function fromLayout(from: LtBox29): BeamLayout {
  const L = layout(from);
  const dx = from.x ?? 0;
  const dy = from.y ?? 0;
  return {
    ...L,
    x0: L.x0 + dx,
    x1: L.x1 + dx,
    yF: L.yF + dy,
    yB: L.yB + dy,
    yLine: L.yLine + dy,
    vx: L.vx + dx,
    vy: L.vy + dy,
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
  // A takeover starts on the outgoing volume where it is drawn, and eases to this band's with the morph.
  const L = state.morph < 1 ? mixLayout(from ? fromLayout(from) : own, own, clamp01(state.morph)) : own;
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
      // Takeover: the reading ground starts where the outgoing band is and eases home with the remap.
      ...(phase === 'takeover' ? ltFromPanel29(BEAM_GL_ID_29, ctx, state.morph) : {}),
    },
    nodes:
      phase === 'takeover'
        ? nodes.map((node) => (BEAM_GL_RETAINED.has(node.id) ? { ...node, fromInk } : node))
        : nodes,
    ...(phase === 'takeover' && state.fromWords !== undefined ? { fromWords: state.fromWords } : {}),
  };
}

/**
 * The full design as three swept volumes on a measured band, in its ONE unit space (gpu.ts), drawn in one-point
 * perspective from the flat twin's own vanishing point and focal length, so the landed volume projects onto the JSON
 * parts as the flat twin does:
 * - p0, the volume: a flat-ribbon section as tall as the front face and BEAM_GL_DEPTH_PX_1080 thick, its front face at
 *   z 0 (it reaches back to z -depth). Anchored at its left end on its bottom edge, so skewX (shear * W / H) leans it
 *   with that edge fixed and scaleZ (depthScale) collapses its depth onto the front face. sweep draws it on from its
 *   left end (extrusionProgress in, lengthScale out). The light front is a hard lit slice in the text ink
 *   (lightFront at lightAt, BEAM_GL_LIGHT_WIDTH_29 wide, lightOpacity).
 * - p1, the front edge: a text-ink ribbon BEAM_GL_EDGE_OPACITY_29 strong lying on the front face at the line's height,
 *   swept, sheared and morphed with the volume.
 * - p2, the end face: a plate of p0's section just past p0's head, BEAM_GL_END_PLATE_29 long. It shares p0's anchor,
 *   section and shear; its own sweep and gap keep only its last stretch drawn, so it rides the head exactly
 *   (advanceProgress in, lengthScale out).
 * Takeover: every volume morphs from the outgoing band's (crossSectionMorph) while the light front crosses.
 */
export function beamGlGpu29(box: LtBox29): TemplateVolume29[] {
  const L = layout(box);
  const s = ltGpuSpace29(box);
  const T = BEAM_GL_TRACKS_29;
  const units = (px: number) => px / s.bandPxPerUnit;
  const at = (x: number, y: number) => ltGpuPoint29(s, (box.x ?? 0) + x, (box.y ?? 0) + y);
  const [ax, ay] = at(L.x0, L.yB);
  const span = units(L.x1 - L.x0);
  const height = units(L.yB - L.yF);
  const thickness = ltGpuLength29(BEAM_GL_DEPTH_PX_1080);
  const plate = BEAM_GL_END_PLATE_29;
  const view = {
    kind: 'perspective',
    focal: ltGpuLength29(BEAM_GL_FOCAL_PX_1080),
    vanish: at(L.vx, L.vy),
  } as const;
  // The JSON's shear is in the normalised band (dx / W = shear * dy / H); in units it is shear * W / H.
  const skew = (shear: number) => Math.min(4, Math.max(-4, shear * L.aspect));
  const skewX = { in: ltMapKeys29(T.in.shear, skew), landed: skew(LANDED.shear) };
  // The lit slice rides the drawn part: its centre is lightFront of the way along it (the flat twin's), which is
  // lightFront of the whole path whenever the light moves (the volume is whole then).
  const light = { lightAt: LANDED.lightFront, lightWidth: BEAM_GL_LIGHT_WIDTH_29 };
  const morph = { morph: T.takeover.crossSectionMorph };
  const takeover = (keyframes: VolumeKeyframe29[]) => ({
    kind: 'continuous-volume-anchor-remap' as const,
    mechanism:
      'crossSectionMorph: the shared volume cross-section morphs from the outgoing band to the destination lower edge (0 at 0 ms, 1 at 360 ms of 600) while the light front crosses',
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
  const base = {
    geometry: 'swept-profile' as const,
    profile: 'flat-ribbon',
    position: [ax, ay, 0] as const,
    segmentsMax: LT_MAXC_SEGMENTS_MAX_29,
    view,
  };
  // p2 runs past p0's head by its own length: drawn [0, (a * span + plate) / length], its gap cuts [0, a * span].
  const length2 = span + plate;
  const head = (a: number) => (a * span + plate) / length2;
  const cut = (a: number) => (a * span) / length2 - 0.5;
  return [
    {
      ...base,
      id: 'beam-gl-p0',
      sourceNode: 'p0',
      path: [
        [0, height / 2, -thickness / 2],
        [span, height / 2, -thickness / 2],
      ],
      depth: height,
      thickness,
      material: LT_MAXC_MATERIAL_29,
      light: { colourRole: 'text', edge: 'hard' },
      assembly: ltGpuKeys29(T.in.ms, {
        sweep: T.in.extrusionProgress,
        skewX: skewX.in,
        // The loop's resting light rides the volume as it is built (the flat twin's).
        lightOpacity: ltMapKeys29(T.in.extrusionProgress, (v) => v * LANDED.lightOpacity),
        ...light,
      }),
      exit: ltGpuKeys29(T.out.ms, {
        sweep: T.out.lengthScale,
        scaleZ: T.out.depthScale,
        skewX: skewX.landed,
        lightOpacity: LANDED.lightOpacity,
        ...light,
      }),
      takeover: takeover(
        ltGpuKeys29(T.takeover.ms, {
          ...morph,
          skewX: skewX.landed,
          ...light,
          lightAt: T.takeover.lightFront,
          lightOpacity: BEAM_GL_TAKEOVER_LIGHT_OPACITY_29,
        }),
      ),
      liveLoop: liveLoop(
        true,
        ltGpuKeys29(T.loop.ms, {
          skewX: skewX.landed,
          ...light,
          lightAt: T.loop.lightFront,
          lightOpacity: T.loop.lightOpacity,
        }),
      ),
    },
    {
      ...base,
      id: 'beam-gl-p1',
      sourceNode: 'p1',
      path: [
        [0, units(L.yB - L.yLine), LT_GPU_SECTION_MIN_29 / 2],
        [span, units(L.yB - L.yLine), LT_GPU_SECTION_MIN_29 / 2],
      ],
      depth: Math.max(LT_GPU_SECTION_MIN_29, units(L.line)),
      thickness: LT_GPU_SECTION_MIN_29,
      material: { ...LT_MAXC_MATERIAL_29, colourRole: 'text' },
      assembly: ltGpuKeys29(T.in.ms, {
        opacity: BEAM_GL_EDGE_OPACITY_29,
        sweep: T.in.extrusionProgress,
        skewX: skewX.in,
      }),
      exit: ltGpuKeys29(T.out.ms, {
        opacity: BEAM_GL_EDGE_OPACITY_29,
        sweep: T.out.lengthScale,
        skewX: skewX.landed,
      }),
      takeover: takeover(
        ltGpuKeys29(T.takeover.ms, { opacity: BEAM_GL_EDGE_OPACITY_29, ...morph, skewX: skewX.landed }),
      ),
      liveLoop: liveLoop(
        false,
        ltGpuKeys29(T.loop.ms, { opacity: BEAM_GL_EDGE_OPACITY_29, skewX: skewX.landed }),
      ),
    },
    {
      ...base,
      id: 'beam-gl-p2',
      sourceNode: 'p2',
      path: [
        [0, height / 2, -thickness / 2],
        [length2, height / 2, -thickness / 2],
      ],
      depth: height,
      thickness,
      material: LT_MAXC_MATERIAL_29,
      assembly: ltGpuKeys29(T.in.ms, {
        sweep: ltMapKeys29(T.in.advanceProgress, head),
        gapAt: ltMapKeys29(T.in.advanceProgress, cut),
        gapLength: 1,
        skewX: skewX.in,
      }),
      exit: ltGpuKeys29(T.out.ms, {
        sweep: ltMapKeys29(T.out.lengthScale, head),
        gapAt: ltMapKeys29(T.out.lengthScale, cut),
        gapLength: 1,
        scaleZ: T.out.depthScale,
        skewX: skewX.landed,
      }),
      takeover: takeover(
        ltGpuKeys29(T.takeover.ms, {
          ...morph,
          sweep: head(1),
          gapAt: cut(1),
          gapLength: 1,
          skewX: skewX.landed,
        }),
      ),
      liveLoop: liveLoop(
        false,
        ltGpuKeys29(T.loop.ms, { sweep: head(1), gapAt: cut(1), gapLength: 1, skewX: skewX.landed }),
      ),
    },
  ];
}

export const beamGl29: LtMotion29 = ltOutFromLoop29({
  id: BEAM_GL_ID_29,
  kind: 'rework',
  sha256: BEAM_GL_SHA256_29,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: BEAM_GL_TRACKS_29.in.ms,
  outMs: BEAM_GL_TRACKS_29.out.ms,
  takeoverMs: BEAM_GL_TRACKS_29.takeover.ms,
  loopMs: BEAM_GL_TRACKS_29.loop.ms,
  gpu: beamGlGpu29(sampleLtBox29()),
  gpuFor: beamGlGpu29,
  scene,
  frame,
});

registerLtMotion29(beamGl29);
