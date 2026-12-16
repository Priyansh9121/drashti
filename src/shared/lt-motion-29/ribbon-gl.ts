/**
 * ribbon-gl ("Twisted strip", Max): a narrow ruled strip untwists along a shallow curve below the name. Owns in,
 * out, still and takeover. scene()/frame() are the Pro flat twin; gpuFor(box) builds the same parts, the FULL design,
 * for the shared three kernel per measured band (ribbonGlGpu29), and `gpu` is its sample-band snapshot.
 *
 * Every keyframe is verbatim from LT-ANIMATION-REWORKS-29.json, item sha256 1ce447fd…. Values the JSON does not give
 * are the named RIBBON_GL_* constants below (owner look). The strip is real geometry, not a fade:
 * - p0 'mesh-strip' is RIBBON_GL_SEGMENTS quads along its centreline. Each cross-section is turned about the
 *   centreline by the local torsion (degrees) and projected to points through RIBBON_GL_PERSPECTIVE_1080; the strip
 *   bows RIBBON_GL_CURVE_DEPTH_1080 toward the viewer at its middle (the "shallow curve"), so the authored straight
 *   centreline (p1, a 'line') stays straight on screen. A quad turned past 90 degrees shows its darker back face.
 * - in: the strip extends from its near (left) end with one controlled twist (a helicoid: no twist at the anchored
 *   end, torsionDeg at the leading end) that unwinds as it lies flat.
 * - out: a torsion pulse (RIBBON_GL_EXIT_TWIST_DEG) travels off the far end, then the strip contracts along its
 *   centreline toward its near end.
 * - still: a low torsion pulse (RIBBON_GL_LOOP_TWIST_DEG) passes along the strip and back; its light rises and falls.
 * - takeover: the strip's spline (ends, axis, breadth, bow) morphs from the outgoing band's (ctx.from) to this one's
 *   as one continuous surface, while a shallow helicoid twist settles.
 * Words move only through native.name/role; the reviewed panel stays the reading ground; the reviewed lt-ribbon
 * shader is replaced (native.gl p 0).
 */
import type { ReviewedPoseFrame } from '../lower-third-29';
import type { Point3D29, TemplateVolume29 } from '../lower-third-template-types-29';
import { sampleLtBox29 } from './conformance';
import {
  ltEase29,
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
  type LtNodePaint29,
} from './contract';
import {
  bump29,
  ceiling29,
  fromPlace29,
  gpuKeys29,
  keys29,
  lerp29,
  num29,
  project29,
  pulseCentre29,
  rad29,
  round3,
  round6,
  type GpuTrack29,
  type Persp29,
} from './maxb-ribbon-kit';
import {
  LT_GPU_PX_PER_UNIT_29,
  LT_GPU_SECTION_MIN_29,
  ltGpuFraction29,
  ltGpuLength29,
  ltGpuSpace29,
} from './gpu';
import { ltOutFromLoop29 } from './out-from-loop';

/** The authored item, verbatim (normalised band space; times in ms). */
export const RIBBON_GL_29 = {
  id: 'ribbon-gl',
  sha256: '1ce447fdcd09018130d91699ce8ef027bfc81ab38630c6f2ca0ef671d9f7bb81',
  parts: {
    p0: { kind: 'mesh-strip', relation: 'below-words', x: 0, y: 0.56, width: 1, height: 0.2 },
    p1: { kind: 'line', relation: 'strip-centreline', x: 0, y: 0.65, width: 1, height: 0.008 },
    p2: { kind: 'rect', relation: 'background-depth', x: 0.02, y: 0.67, width: 0.96, height: 0.025 },
  },
  in: {
    durationMs: 700,
    p0ExtensionProgress: keys29([
      [0, 0],
      [440, 1],
      [700, 1],
    ]),
    p0TorsionDeg: keys29([
      [0, 140],
      [460, 0],
      [700, 0],
    ]),
    p2Opacity: keys29([
      [80, 0],
      [420, 0.15],
      [700, 0.15],
    ]),
    name: keys29([
      [0, 0],
      [240, 0],
      [500, 1],
    ]),
    role: keys29([
      [0, 0],
      [300, 0],
      [560, 1],
    ]),
  },
  out: {
    durationMs: 420,
    p0TorsionExit: keys29([
      [0, 0],
      [280, 1],
      [420, 1],
    ]),
    p0LengthScale: keys29([
      [140, 1],
      [420, 0],
    ]),
    name: keys29([
      [0, 1],
      [140, 0],
      [420, 0],
    ]),
    role: keys29([
      [0, 1],
      [160, 0],
      [420, 0],
    ]),
  },
  takeover: {
    durationMs: 600,
    sharedStripSplineMorph: keys29([
      [0, 0],
      [400, 1],
      [600, 1],
    ]),
    toP0TorsionDeg: keys29([
      [0, 30],
      [360, 0],
      [600, 0],
    ]),
    fromWords: keys29([
      [0, 1],
      [300, 1],
      [600, 0],
    ]),
    toWords: keys29([
      [0, 0],
      [300, 0],
      [560, 1],
    ]),
  },
  loop: {
    durationMs: 12000,
    p0TorsionPhase: keys29([
      [0, 0],
      [6000, 1],
      [12000, 0],
    ]),
    p0LightOpacity: keys29([
      [0, 0.08],
      [6000, 0.18],
      [12000, 0.08],
    ]),
  },
  calm: { inMs: 250, outMs: 180, handoverMs: 250, maxOrnamentOpacity: 0.1, loopPeriodMs: 24000 },
  reduced: { construct: false, loop: false, handover: 'cut' },
} as const;

/** Not in the JSON (owner look): the flat twin's perspective, authored 1080p px (the existing hinge's 1200px). */
export const RIBBON_GL_PERSPECTIVE_1080 = 1200;
/** Not in the JSON (owner look): how far the strip's middle bows toward the viewer (the "shallow curve"), 1080p px. */
export const RIBBON_GL_CURVE_DEPTH_1080 = 60;
/** Not in the JSON (owner look): quads along the strip (the flat twin's mesh). */
export const RIBBON_GL_SEGMENTS = 24;
/** Not in the JSON (owner look): the strip's landed front-face opacity. */
export const RIBBON_GL_STRIP_OPACITY = 1;
/** Not in the JSON (owner look): the darker back face, as a share of the front face's opacity. */
export const RIBBON_GL_BACK_FACE = 0.45;
/** Not in the JSON (owner look): an edge-on quad's share of its face-on opacity (the shading floor). */
export const RIBBON_GL_AMBIENT = 0.55;
/** Not in the JSON (owner look): the key light's angle about the strip's axis, degrees. */
export const RIBBON_GL_LIGHT_DEG = 30;
/** Not in the JSON (owner look): the torsion pulse that travels off the far end on the way out (the in's 140). */
export const RIBBON_GL_EXIT_TWIST_DEG = 140;
/** Not in the JSON (owner look): that pulse's half-width, as a share of the strip's length. */
export const RIBBON_GL_EXIT_PULSE = 0.2;
/** Not in the JSON (owner look): the on-air torsion wave's low amplitude, degrees. */
export const RIBBON_GL_LOOP_TWIST_DEG = 14;
/** Not in the JSON (owner look): the on-air wave's half-width, as a share of the strip's length. */
export const RIBBON_GL_LOOP_PULSE = 0.25;
/** Not in the JSON (owner look): the ruled centreline's opacity. */
export const RIBBON_GL_CENTRELINE_OPACITY = 0.6;
/** Not in the JSON (owner look): the reading ground (the reviewed panel) when landed, the reviewed item's own 0.85. */
export const RIBBON_GL_PANEL_OPACITY = 0.85;
/**
 * Rules the JSON does not state (owner look): the panel rises with the name's track and leaves with the role's (so
 * the ground is never thinner than the words on it); the light holds the loop's first value through in/out/takeover
 * (so landing is exactly the first loop frame); p2, the strip's depth shadow, spans the strip's current extent; the
 * strip contracts toward its near (anchored) end.
 */
export const RIBBON_GL_RULES = {
  ground: 'in: name track; out: role track; takeover: landed',
  light: 'loop first value outside the loop',
  depth: 'p2 spans the strip extent',
  contractToward: 'near-end',
} as const;
/** Not in the JSON (owner look): the inks. Strip and depth shadow are the accent, the light is the text colour. */
export const RIBBON_GL_INKS = { face: 'accent', light: 'text', p1: 'ground', p2: 'accent' } as const;

const A = RIBBON_GL_29;
const N = RIBBON_GL_SEGMENTS;
const at = (track: Parameters<typeof ltSample29>[0], ms: number) => ltSample29(track, ms);

/** The strip's spline on a band: ends, axis, breadth, bow and perspective, plus its depth shadow's rect. */
export interface RibbonGlGeometry29 {
  readonly x0: number;
  readonly x1: number;
  readonly axisY: number;
  readonly breadth: number;
  readonly bow: number;
  readonly persp: Persp29;
  readonly shadow: { readonly x0: number; readonly x1: number; readonly y: number; readonly height: number };
}

export function ribbonGlGeometry29(box: LtBox29): RibbonGlGeometry29 {
  const { width: w, height: h, px } = box;
  const { p0, p1, p2 } = A.parts;
  const axisY = (p1.y + p1.height / 2) * h;
  return {
    x0: p0.x * w,
    x1: (p0.x + p0.width) * w,
    axisY,
    breadth: p0.height * h,
    bow: RIBBON_GL_CURVE_DEPTH_1080 * px,
    persp: { cx: w / 2, cy: axisY, d: RIBBON_GL_PERSPECTIVE_1080 * px },
    shadow: { x0: p2.x * w, x1: (p2.x + p2.width) * w, y: p2.y * h, height: p2.height * h },
  };
}

function mixGeometry(a: RibbonGlGeometry29, b: RibbonGlGeometry29, m: number): RibbonGlGeometry29 {
  const l = (x: number, y: number) => lerp29(x, y, m);
  return {
    x0: l(a.x0, b.x0),
    x1: l(a.x1, b.x1),
    axisY: l(a.axisY, b.axisY),
    breadth: l(a.breadth, b.breadth),
    bow: l(a.bow, b.bow),
    persp: { cx: l(a.persp.cx, b.persp.cx), cy: l(a.persp.cy, b.persp.cy), d: l(a.persp.d, b.persp.d) },
    shadow: {
      x0: l(a.shadow.x0, b.shadow.x0),
      x1: l(a.shadow.x1, b.shadow.x1),
      y: l(a.shadow.y, b.shadow.y),
      height: l(a.shadow.height, b.shadow.height),
    },
  };
}

/**
 * The outgoing band's strip where that band is drawn: ctx.from carries its top-left (x, y) in this band's pixels.
 * Flat twin only (the GPU strip takes the band's place from its unit space).
 */
function placedGeometry(g: RibbonGlGeometry29, from: LtBox29): RibbonGlGeometry29 {
  const dx = from.x ?? 0;
  const dy = from.y ?? 0;
  return {
    ...g,
    x0: g.x0 + dx,
    x1: g.x1 + dx,
    axisY: g.axisY + dy,
    persp: { ...g.persp, cx: g.persp.cx + dx, cy: g.persp.cy + dy },
    shadow: { ...g.shadow, x0: g.shadow.x0 + dx, x1: g.shadow.x1 + dx, y: g.shadow.y + dy },
  };
}

/** Which stretch of the full strip is drawn (0..1 of its length) and its torsion (degrees) along that stretch. */
interface StripPose {
  readonly from: number;
  readonly to: number;
  readonly twistDeg: (t: number) => number;
}
interface StripPaint {
  readonly cap: number;
  readonly light: number;
  readonly depth: number;
}

const FLAT: StripPose = { from: 0, to: 1, twistDeg: () => 0 };

/** The strip's paint: one quad per segment (and its light), the centreline and the depth shadow. */
export function ribbonGlStrip29(g: RibbonGlGeometry29, pose: StripPose, paint: StripPaint): LtNodeFrame29[] {
  const half = g.breadth / 2;
  const tops: (readonly [number, number])[] = [];
  const bottoms: (readonly [number, number])[] = [];
  const centres: (readonly [number, number])[] = [];
  const turns: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const u = lerp29(pose.from, pose.to, t);
    const x = lerp29(g.x0, g.x1, u);
    const zc = g.bow * Math.sin(Math.PI * u);
    const turn = rad29(pose.twistDeg(t));
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    tops.push(project29(g.persp, x, g.axisY - half * c, zc - half * s));
    bottoms.push(project29(g.persp, x, g.axisY + half * c, zc + half * s));
    centres.push(project29(g.persp, x, g.axisY, zc));
    turns.push(turn);
  }
  const nodes: LtNodeFrame29[] = [];
  const light = rad29(RIBBON_GL_LIGHT_DEG);
  // Each edge point written once (points29's text, exactly): a segment shares its ends with its neighbours. An out
  // taken mid-loop asks for 33 frames at once (out-from-loop.ts), so this is most of its first frame's cost (A059).
  const written = (list: readonly (readonly [number, number])[]) =>
    list.map(([x, y]) => `${num29(x)},${num29(y)}`);
  const top = written(tops);
  const bottom = written(bottoms);
  for (let i = 0; i < N; i++) {
    const turn = ((turns[i] ?? 0) + (turns[i + 1] ?? 0)) / 2;
    const facing = Math.cos(turn);
    const shade = RIBBON_GL_AMBIENT + (1 - RIBBON_GL_AMBIENT) * Math.abs(facing);
    const face = RIBBON_GL_STRIP_OPACITY * (facing >= 0 ? 1 : RIBBON_GL_BACK_FACE) * shade;
    const lit = facing > 0 ? (paint.light * Math.max(0, Math.cos(turn - light))) / Math.cos(light) : 0;
    const pts = `${top[i] ?? '0,0'} ${top[i + 1] ?? '0,0'} ${bottom[i + 1] ?? '0,0'} ${bottom[i] ?? '0,0'}`;
    nodes.push({ id: `p0-${String(i)}`, points: pts, opacity: round3(Math.min(paint.cap, face)) });
    nodes.push({ id: `p0-light-${String(i)}`, points: pts, opacity: round3(Math.min(paint.cap, lit)) });
  }
  const start = centres[0] ?? [0, 0];
  const end = centres[N] ?? start;
  nodes.push({
    id: 'p1',
    x1: round3(start[0]),
    y1: round3(start[1]),
    x2: round3(end[0]),
    y2: round3(end[1]),
    opacity: round3(Math.min(paint.cap, RIBBON_GL_CENTRELINE_OPACITY)),
  });
  const left = Math.max(g.shadow.x0, Math.min(start[0], end[0]));
  const right = Math.min(g.shadow.x1, Math.max(start[0], end[0]));
  nodes.push({
    id: 'p2',
    x: round3(left),
    y: round3(g.shadow.y),
    width: round3(Math.max(0, right - left)),
    height: round3(g.shadow.height),
    opacity: round3(Math.min(paint.cap, paint.depth)),
  });
  return nodes;
}

/** The authored tracks at ms into a phase (still: ms into the loop), as the flat twin and the tests read them. */
export function ribbonGlTracks29(phase: LtMotionPhase29, ms: number): Readonly<Record<string, number>> {
  if (phase === 'in')
    return {
      extensionProgress: at(A.in.p0ExtensionProgress, ms),
      torsionDeg: at(A.in.p0TorsionDeg, ms),
      p2Opacity: at(A.in.p2Opacity, ms),
      name: at(A.in.name, ms),
      role: at(A.in.role, ms),
    };
  if (phase === 'out')
    return {
      torsionExit: at(A.out.p0TorsionExit, ms),
      lengthScale: at(A.out.p0LengthScale, ms),
      name: at(A.out.name, ms),
      role: at(A.out.role, ms),
    };
  if (phase === 'takeover')
    return {
      splineMorph: at(A.takeover.sharedStripSplineMorph, ms),
      torsionDeg: at(A.takeover.toP0TorsionDeg, ms),
      fromWords: at(A.takeover.fromWords, ms),
      toWords: at(A.takeover.toWords, ms),
    };
  return {
    torsionPhase: at(A.loop.p0TorsionPhase, ms),
    lightOpacity: at(A.loop.p0LightOpacity, ms),
  };
}

const LANDED_DEPTH = at(A.in.p2Opacity, A.in.durationMs);
const FIRST_LIGHT = at(A.loop.p0LightOpacity, 0);

/** The words and the reading ground; a takeover's ground starts where the outgoing band is (place, fromPlace29). */
const native = (
  name: number,
  role: number,
  ground: number,
  place: { readonly x?: number; readonly y?: number } = {},
): ReviewedPoseFrame => ({
  panel: { op: round3(ground * RIBBON_GL_PANEL_OPACITY), ...place },
  name: { op: round3(name) },
  role: { op: round3(role) },
  // The strip replaces the reviewed lt-ribbon shader: at p 0 it draws nothing.
  gl: { p: 0 },
});

function landedNodes(ctx: LtMotionContext29): LtNodeFrame29[] {
  return ribbonGlStrip29(ribbonGlGeometry29(ctx.box), FLAT, {
    cap: ceiling29(ctx, A.calm.maxOrnamentOpacity),
    light: FIRST_LIGHT,
    depth: LANDED_DEPTH,
  });
}

function landed(ctx: LtMotionContext29, words = 1, fromWords?: number): LtMotionFrame29 {
  return {
    native: native(words, words, 1),
    nodes: landedNodes(ctx),
    ...(fromWords === undefined ? {} : { fromWords: round3(fromWords) }),
  };
}

function outFrame(ctx: LtMotionContext29, ms: number): LtMotionFrame29 {
  const t = ribbonGlTracks29('out', ms);
  const c = pulseCentre29(t['torsionExit'] ?? 0, RIBBON_GL_EXIT_PULSE);
  const length = t['lengthScale'] ?? 0;
  return {
    native: native(t['name'] ?? 0, t['role'] ?? 0, t['role'] ?? 0),
    nodes: ribbonGlStrip29(
      ribbonGlGeometry29(ctx.box),
      {
        from: 0,
        to: length,
        twistDeg: (s) => RIBBON_GL_EXIT_TWIST_DEG * bump29((s - c) / RIBBON_GL_EXIT_PULSE),
      },
      { cap: ceiling29(ctx, A.calm.maxOrnamentOpacity), light: FIRST_LIGHT, depth: LANDED_DEPTH },
    ),
  };
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const calm = ctx.movement === 'calm';
  const cap = ceiling29(ctx, A.calm.maxOrnamentOpacity);
  if (ctx.reduced) {
    // Reduced: nothing is constructed and nothing loops; a takeover cuts; an out is its end.
    if (phase === 'out') return outFrame(ctx, A.out.durationMs);
    return landed(ctx, 1, phase === 'takeover' ? 0 : undefined);
  }
  if (phase === 'still') {
    // ms since landing. Calm runs the same loop over its own longer period.
    const period = calm ? A.calm.loopPeriodMs : A.loop.durationMs;
    const loopMs = (ltLoopMs29(ms, period) * A.loop.durationMs) / period;
    const t = ribbonGlTracks29('still', loopMs);
    const c = pulseCentre29(t['torsionPhase'] ?? 0, RIBBON_GL_LOOP_PULSE);
    return {
      native: native(1, 1, 1),
      nodes: ribbonGlStrip29(
        ribbonGlGeometry29(ctx.box),
        {
          from: 0,
          to: 1,
          twistDeg: (s) => RIBBON_GL_LOOP_TWIST_DEG * bump29((s - c) / RIBBON_GL_LOOP_PULSE),
        },
        { cap, light: t['lightOpacity'] ?? FIRST_LIGHT, depth: LANDED_DEPTH },
      ),
    };
  }
  if (calm) {
    // Calm: the view fades the whole lower third (250 in / 180 out); a takeover is a 250ms word crossfade.
    if (phase === 'takeover') {
      const p = ltEase29(ms / A.calm.handoverMs);
      return landed(ctx, p, 1 - p);
    }
    return landed(ctx);
  }
  if (phase === 'in') {
    const t = ribbonGlTracks29('in', ms);
    const torsion = t['torsionDeg'] ?? 0;
    return {
      native: native(t['name'] ?? 0, t['role'] ?? 0, t['name'] ?? 0),
      nodes: ribbonGlStrip29(
        ribbonGlGeometry29(ctx.box),
        { from: 0, to: t['extensionProgress'] ?? 0, twistDeg: (s) => torsion * s },
        { cap, light: FIRST_LIGHT, depth: t['p2Opacity'] ?? 0 },
      ),
    };
  }
  if (phase === 'out') return outFrame(ctx, ms);
  // Takeover: one continuous strip whose spline remaps from the outgoing band's to this band's.
  const t = ribbonGlTracks29('takeover', ms);
  const to = ribbonGlGeometry29(ctx.box);
  // The outgoing strip starts where the outgoing band is drawn (ctx.from's place), as does the reading ground.
  const from = ctx.from ? placedGeometry(ribbonGlGeometry29(ctx.from), ctx.from) : to;
  const torsion = t['torsionDeg'] ?? 0;
  const words = t['toWords'] ?? 0;
  const morph = t['splineMorph'] ?? 1;
  // The strip starts as the outgoing one: every part's colour goes from the outgoing look's with the remap.
  const fromInk = Math.min(1, Math.max(0, 1 - morph));
  return {
    native: native(words, words, 1, fromPlace29(ctx, morph)),
    nodes: ribbonGlStrip29(
      mixGeometry(from, to, morph),
      { from: 0, to: 1, twistDeg: (s) => torsion * s },
      { cap, light: FIRST_LIGHT, depth: LANDED_DEPTH },
    ).map((node) => ({ ...node, fromInk })),
    fromWords: round3(t['fromWords'] ?? 0),
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const rest = new Map<string, LtNodePaint29>(landedNodes(ctx).map(({ id, ...paint }) => [id, paint]));
  const paint = (id: string): LtNodePaint29 => rest.get(id) ?? {};
  const nodes: LtNode29[] = [
    { id: 'p2', part: 'p2', kind: 'rect', fill: RIBBON_GL_INKS.p2, rest: paint('p2') },
  ];
  for (let i = 0; i < N; i++) {
    const face = `p0-${String(i)}`;
    const light = `p0-light-${String(i)}`;
    nodes.push({ id: face, part: 'p0', kind: 'polygon', fill: RIBBON_GL_INKS.face, rest: paint(face) });
    nodes.push({ id: light, part: 'p0', kind: 'polygon', fill: RIBBON_GL_INKS.light, rest: paint(light) });
  }
  nodes.push({
    id: 'p1',
    part: 'p1',
    kind: 'line',
    stroke: RIBBON_GL_INKS.p1,
    strokeWidth: round3(A.parts.p1.height * ctx.box.height),
    rest: paint('p1'),
  });
  return nodes;
}

/** Not in the JSON (owner look): points along the GPU strip's centreline (the kernel's most: a smooth twist). */
export const RIBBON_GL_GPU_POINTS = 64;
/** Not in the JSON (owner look): the D5-B volumes' look, 1080p px. The strip and shadow are 2 px slabs. */
export const RIBBON_GL_GPU_LOOK_1080 = { thickness: 2, depthShadowZ: -12 } as const;
const GPU_MATERIAL = { roughness: 0.42, metalness: 0.35 } as const;

/** The point at `fraction` of a polyline's arc length from its first point (the kernel's places along a path). */
function alongArc29(path: readonly Point3D29[], fraction: number): Point3D29 {
  const lengths = [0];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1] ?? [0, 0, 0], path[i] ?? [0, 0, 0]];
    lengths.push((lengths[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const goal = fraction * (lengths[lengths.length - 1] ?? 0);
  let i = 1;
  while (i < path.length - 1 && (lengths[i] ?? 0) < goal) i++;
  const [a, b] = [path[i - 1] ?? [0, 0, 0], path[i] ?? [0, 0, 0]];
  const span = (lengths[i] ?? 0) - (lengths[i - 1] ?? 0);
  const u = span > 0 ? (goal - (lengths[i - 1] ?? 0)) / span : 0;
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

const centre = (track: readonly LtKey29[], hw: number): GpuTrack29 => ({
  keys: track,
  map: (progress) => pulseCentre29(progress, hw),
});

/**
 * The FULL design for the shared kernel (decision D5-B), in the band's ONE unit space (gpu.ts ltGpuSpace29: 100
 * authored px a unit, origin at the band's centre, y up), every channel keyed on its own authored keys:
 * - p0, the strip: a flat ribbon swept along its bowed centreline (RIBBON_GL_CURVE_DEPTH_1080 toward the viewer), as
 *   broad as p0 and RIBBON_GL_GPU_LOOK_1080.thickness thick, seen through the flat twin's own perspective
 *   (RIBBON_GL_PERSPECTIVE_1080 about the band's centre on the axis). in: sweep = extensionProgress from the near end
 *   and a helicoid twist = torsionDeg. out: a travelling twist pulse (RIBBON_GL_EXIT_TWIST_DEG, half-width
 *   RIBBON_GL_EXIT_PULSE, its centre pulseCentre29(torsionExit), an affine map) and sweep = lengthScale (contracting
 *   toward the near end). still: the low pulse (RIBBON_GL_LOOP_TWIST_DEG, RIBBON_GL_LOOP_PULSE) at
 *   pulseCentre29(torsionPhase). takeover: morph = splineMorph (the outgoing band's strip, paired by id) and a
 *   helicoid twist = toP0TorsionDeg. Its lit faces: light in the text ink at lightOpacity (the loop's own track; its
 *   first value outside the loop), weighted by facing RIBBON_GL_LIGHT_DEG, as the flat twin's quads are.
 * - p1, the ruled centreline: a rail of p1's authored height on the same path and view, resting on the strip's front
 *   face, in the ground ink at RIBBON_GL_CENTRELINE_OPACITY; it draws and contracts with the strip.
 * - p2, the depth shadow: a slab as tall as p2 at p2's height, RIBBON_GL_GPU_LOOK_1080.depthShadowZ behind the strip,
 *   under p2's own stretch of it (its contour: the strip's arc fractions p2 covers), spread by the perspective's ratio
 *   at each point so that, drawn, it lies where the strip is drawn (the flat twin paints p2 under the strip, clipped to
 *   the strip's drawn extent). Its drawn part ends at the strip's head: a gap from the head (in: extensionProgress,
 *   out: lengthScale) to the contour's end, both of its channels affine in that track. At its authored opacity.
 * Words are never a volume; the reviewed panel stays the reading ground in front of all of it.
 */
export function ribbonGlGpu29(box: LtBox29): readonly TemplateVolume29[] {
  const s = ltGpuSpace29(box);
  const { p0, p1, p2 } = A.parts;
  const axis = p1.y + p1.height / 2;
  const [x0, axisY] = ltGpuFraction29(s, p0.x, axis);
  const length = (p0.width * s.width) / LT_GPU_PX_PER_UNIT_29;
  const bow = ltGpuLength29(RIBBON_GL_CURVE_DEPTH_1080);
  const path = Array.from({ length: RIBBON_GL_GPU_POINTS }, (_, i): Point3D29 => {
    const u = i / (RIBBON_GL_GPU_POINTS - 1);
    return [round6(u * length), 0, round6(bow * Math.sin(Math.PI * u))];
  });
  const section = (px1080: number) => Math.max(LT_GPU_SECTION_MIN_29, round6(ltGpuLength29(px1080)));
  const thickness = section(RIBBON_GL_GPU_LOOK_1080.thickness);
  const rail = section(p1.height * s.height);
  const view = {
    kind: 'perspective',
    focal: ltGpuLength29(RIBBON_GL_PERSPECTIVE_1080),
    vanish: [0, round6(axisY)],
  } as const;
  const restLight = FIRST_LIGHT;
  const remap = {
    kind: 'continuous-volume-anchor-remap',
    from: 'previous-volume-anchors',
  } as const;
  const loop = (keyframes: TemplateVolume29['liveLoop']['keyframes']): TemplateVolume29['liveLoop'] => ({
    periodMs: A.loop.durationMs,
    activeFraction: 1,
    activePartOnly: true,
    wordsAffected: false,
    keyframes,
  });
  const extension = { keys: A.in.p0ExtensionProgress };
  const contraction = { keys: A.out.p0LengthScale };
  const morph = { keys: A.takeover.sharedStripSplineMorph };
  const strip: TemplateVolume29 = {
    id: 'ribbon-gl-p0',
    sourceNode: 'p0',
    geometry: 'swept-profile',
    profile: 'flat-ribbon',
    position: [round6(x0), round6(axisY), 0],
    path,
    depth: section(p0.height * s.height),
    thickness,
    segmentsMax: RIBBON_GL_GPU_POINTS,
    material: { ...GPU_MATERIAL, colourRole: RIBBON_GL_INKS.face },
    light: { colourRole: RIBBON_GL_INKS.light, edge: 'hard', facing: RIBBON_GL_LIGHT_DEG },
    view,
    assembly: gpuKeys29(A.in.durationMs, {
      sweep: extension,
      twist: { keys: A.in.p0TorsionDeg },
      lightOpacity: restLight,
    }),
    exit: gpuKeys29(A.out.durationMs, {
      sweep: contraction,
      twist: RIBBON_GL_EXIT_TWIST_DEG,
      twistWidth: RIBBON_GL_EXIT_PULSE,
      twistAt: centre(A.out.p0TorsionExit, RIBBON_GL_EXIT_PULSE),
      lightOpacity: restLight,
    }),
    takeover: {
      ...remap,
      mechanism:
        'spline-morph: the outgoing strip becomes this one as one continuous surface (morph = splineMorph)',
      keyframes: gpuKeys29(A.takeover.durationMs, {
        morph,
        twist: { keys: A.takeover.toP0TorsionDeg },
        lightOpacity: restLight,
      }),
    },
    liveLoop: loop(
      gpuKeys29(A.loop.durationMs, {
        twist: RIBBON_GL_LOOP_TWIST_DEG,
        twistWidth: RIBBON_GL_LOOP_PULSE,
        twistAt: centre(A.loop.p0TorsionPhase, RIBBON_GL_LOOP_PULSE),
        lightOpacity: { keys: A.loop.p0LightOpacity },
      }),
    ),
  };
  const centreline: TemplateVolume29 = {
    id: 'ribbon-gl-p1',
    sourceNode: 'p1',
    geometry: 'swept-profile',
    profile: 'rounded-rail',
    // On the strip's front face, not buried in its slab: the flat twin paints the line over the quads.
    position: [round6(x0), round6(axisY), round6((thickness + rail) / 2)],
    path,
    depth: rail,
    segmentsMax: RIBBON_GL_GPU_POINTS,
    material: { ...GPU_MATERIAL, colourRole: RIBBON_GL_INKS.p1 },
    view,
    assembly: gpuKeys29(A.in.durationMs, { sweep: extension, opacity: RIBBON_GL_CENTRELINE_OPACITY }),
    exit: gpuKeys29(A.out.durationMs, { sweep: contraction, opacity: RIBBON_GL_CENTRELINE_OPACITY }),
    takeover: {
      ...remap,
      mechanism: 'spline-morph: the centreline follows the shared strip spline',
      keyframes: gpuKeys29(A.takeover.durationMs, { morph, opacity: RIBBON_GL_CENTRELINE_OPACITY }),
    },
    liveLoop: loop(gpuKeys29(A.loop.durationMs, { opacity: RIBBON_GL_CENTRELINE_OPACITY })),
  };
  const [, shadowY] = ltGpuFraction29(s, p2.x, p2.y + p2.height / 2);
  const behind = -ltGpuLength29(RIBBON_GL_GPU_LOOK_1080.depthShadowZ);
  // A point `behind` the strip's point (x, z) draws where that point does when its x from the vanishing point (x = 0)
  // grows by (focal - z + behind) / (focal - z).
  const spread = (x: number, z: number) => ((x0 + x) * (view.focal - z + behind)) / (view.focal - z);
  // p2's stretch of the strip, in the strip's contour (its arc fractions), sampled evenly along that arc.
  const p2Span = [round6((p2.x - p0.x) / p0.width), round6((p2.x + p2.width - p0.x) / p0.width)] as const;
  const stretch = Array.from({ length: RIBBON_GL_GPU_POINTS }, (_, i) =>
    alongArc29(path, p2Span[0] + ((p2Span[1] - p2Span[0]) * i) / (RIBBON_GL_GPU_POINTS - 1)),
  );
  const [first] = stretch;
  const shadowX0 = first ? round6(spread(first[0], first[2])) : 0;
  // The strip's drawn part is [0, head] of its contour: the shadow's gap runs from the head to the contour's end.
  const toHead = (keys: readonly LtKey29[]) => ({
    gapAt: { keys, map: (head: number) => (1 + head) / 2 },
    gapLength: { keys, map: (head: number) => 1 - head },
  });
  const shadow: TemplateVolume29 = {
    id: 'ribbon-gl-p2',
    sourceNode: 'p2',
    geometry: 'swept-profile',
    profile: 'flat-ribbon',
    position: [shadowX0, round6(shadowY), -behind],
    path: stretch.map(([x, , z]): Point3D29 => [round6(spread(x, z) - shadowX0), 0, round6(z)]),
    depth: section(p2.height * s.height),
    thickness,
    segmentsMax: RIBBON_GL_GPU_POINTS,
    material: { ...GPU_MATERIAL, colourRole: RIBBON_GL_INKS.p2 },
    contour: { span: p2Span, closed: false },
    view,
    assembly: gpuKeys29(A.in.durationMs, {
      ...toHead(A.in.p0ExtensionProgress),
      opacity: { keys: A.in.p2Opacity },
    }),
    exit: gpuKeys29(A.out.durationMs, { ...toHead(A.out.p0LengthScale), opacity: LANDED_DEPTH }),
    takeover: {
      ...remap,
      mechanism: 'spline-morph: the depth shadow follows the shared strip spline',
      keyframes: gpuKeys29(A.takeover.durationMs, { morph, opacity: LANDED_DEPTH }),
    },
    liveLoop: loop(gpuKeys29(A.loop.durationMs, { opacity: LANDED_DEPTH })),
  };
  return [strip, centreline, shadow];
}

export const ribbonGl29: LtMotion29 = ltOutFromLoop29({
  id: A.id,
  kind: 'rework',
  sha256: A.sha256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: A.in.durationMs,
  outMs: A.out.durationMs,
  takeoverMs: A.takeover.durationMs,
  loopMs: A.loop.durationMs,
  gpu: ribbonGlGpu29(sampleLtBox29()),
  gpuFor: ribbonGlGpu29,
  scene,
  frame,
});

registerLtMotion29(ribbonGl29);
