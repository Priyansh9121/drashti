/**
 * ribbon-gl ("Twisted strip", Max): a narrow ruled strip untwists along a shallow curve below the name. Owns in,
 * out, still and takeover. scene()/frame() are the Pro flat twin; `gpu` describes the same parts for the shared
 * three kernel.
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
import type { TemplateVolume29 } from '../lower-third-template-types-29';
import {
  ltEase29,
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
  type LtNodePaint29,
} from './contract';
import {
  bump29,
  ceiling29,
  gpuZ29,
  keys29,
  lerp29,
  points29,
  project29,
  pulseCentre29,
  rad29,
  round3,
  round6,
  volumeKeys29,
  type Persp29,
} from './maxb-ribbon-kit';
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
/** Not in the JSON (owner look): quads along the strip (the flat twin's mesh; the GPU volume's segmentsMax). */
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
/** Not in the JSON (owner look): GPU volume thicknesses and the depth shadow's distance behind, 1080p px. */
export const RIBBON_GL_GPU_1080 = { stripThickness: 2, railThickness: 2, depthShadowZ: -12 } as const;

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
  for (let i = 0; i < N; i++) {
    const a = tops[i] ?? [0, 0];
    const b = tops[i + 1] ?? a;
    const c = bottoms[i + 1] ?? b;
    const d = bottoms[i] ?? c;
    const turn = ((turns[i] ?? 0) + (turns[i + 1] ?? 0)) / 2;
    const facing = Math.cos(turn);
    const shade = RIBBON_GL_AMBIENT + (1 - RIBBON_GL_AMBIENT) * Math.abs(facing);
    const face = RIBBON_GL_STRIP_OPACITY * (facing >= 0 ? 1 : RIBBON_GL_BACK_FACE) * shade;
    const lit = facing > 0 ? (paint.light * Math.max(0, Math.cos(turn - light))) / Math.cos(light) : 0;
    const pts = points29([a, b, c, d]);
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

const native = (name: number, role: number, ground: number): ReviewedPoseFrame => ({
  panel: { op: round3(ground * RIBBON_GL_PANEL_OPACITY) },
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
  const from = ctx.from ? ribbonGlGeometry29(ctx.from) : to;
  const torsion = t['torsionDeg'] ?? 0;
  const words = t['toWords'] ?? 0;
  const morph = t['splineMorph'] ?? 1;
  // The strip starts as the outgoing one: every part's colour goes from the outgoing look's with the remap.
  const fromInk = Math.min(1, Math.max(0, 1 - morph));
  return {
    native: native(words, words, 1),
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

/** The centreline's landed path in GPU space (MAXB_GPU_SPACE_29), relative to the near-end anchor. */
function gpuCentreline(dy: number): readonly (readonly [number, number, number])[] {
  return Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    return [round6(u), round6(dy), gpuZ29(RIBBON_GL_CURVE_DEPTH_1080 * Math.sin(Math.PI * u))] as const;
  });
}

const AXIS_Y = 0.5 - (A.parts.p1.y + A.parts.p1.height / 2);
const HALF_BREADTH = A.parts.p0.height / 2;

/**
 * The 3D parts for the shared three kernel (drawn behind every reading ground). TemplateVolume29 moves a whole
 * volume per keyframe, so: extensionProgress and lengthScale are scaleX about the near-end anchor (verbatim keys);
 * torsionDeg is the strip's whole-body roll about its own axis (rotateX), the nearest the kernel can draw to a
 * torsion profile; the travelling torsionExit/torsionPhase pulses, lightOpacity and splineMorph's timing have no
 * channel (the flat twin draws them; the takeover kind is the kernel's own anchor remap).
 */
export const RIBBON_GL_GPU_29: readonly TemplateVolume29[] = [
  {
    id: 'ribbon-gl-p0',
    sourceNode: 'p0',
    geometry: 'chamfered-solid',
    profile: 'flat-ribbon',
    position: [-0.5, round6(AXIS_Y), 0],
    path: [...gpuCentreline(HALF_BREADTH), ...gpuCentreline(-HALF_BREADTH).slice().reverse()],
    depth: gpuZ29(RIBBON_GL_GPU_1080.stripThickness),
    segmentsMax: RIBBON_GL_SEGMENTS,
    material: { roughness: 0.42, metalness: 0.35, colourRole: 'accent' },
    assembly: volumeKeys29(A.in.durationMs, 0, {
      scaleX: { keys: A.in.p0ExtensionProgress },
      rotateX: { keys: A.in.p0TorsionDeg },
    }),
    exit: volumeKeys29(A.out.durationMs, 0, { scaleX: { keys: A.out.p0LengthScale } }, A.out.p0TorsionExit),
    takeover: {
      kind: 'continuous-volume-anchor-remap',
      mechanism:
        'spline-morph: old and new strip splines share one continuous surface (splineMorph 0@0 1@400 1@600)',
      from: 'previous-volume-anchors',
      keyframes: volumeKeys29(
        A.takeover.durationMs,
        0,
        { rotateX: { keys: A.takeover.toP0TorsionDeg } },
        A.takeover.sharedStripSplineMorph,
      ),
    },
    liveLoop: {
      periodMs: A.loop.durationMs,
      activeFraction: 1,
      activePartOnly: true,
      wordsAffected: false,
      keyframes: volumeKeys29(A.loop.durationMs, 0, {}, A.loop.p0TorsionPhase),
    },
  },
  {
    id: 'ribbon-gl-p1',
    sourceNode: 'p1',
    geometry: 'swept-profile',
    profile: 'rounded-rail',
    position: [-0.5, round6(AXIS_Y), 0],
    path: gpuCentreline(0),
    depth: gpuZ29(RIBBON_GL_GPU_1080.railThickness),
    segmentsMax: RIBBON_GL_SEGMENTS,
    material: { roughness: 0.42, metalness: 0.35, colourRole: 'accent' },
    assembly: volumeKeys29(A.in.durationMs, 0, { scaleX: { keys: A.in.p0ExtensionProgress } }),
    exit: volumeKeys29(A.out.durationMs, 0, { scaleX: { keys: A.out.p0LengthScale } }),
    takeover: {
      kind: 'continuous-volume-anchor-remap',
      mechanism: 'spline-morph: the centreline follows the shared strip spline',
      from: 'previous-volume-anchors',
      keyframes: volumeKeys29(A.takeover.durationMs, 0, {}, A.takeover.sharedStripSplineMorph),
    },
    liveLoop: {
      periodMs: A.loop.durationMs,
      activeFraction: 1,
      activePartOnly: true,
      wordsAffected: false,
      keyframes: volumeKeys29(A.loop.durationMs, 0, {}, A.loop.p0TorsionPhase),
    },
  },
  {
    id: 'ribbon-gl-p2',
    sourceNode: 'p2',
    geometry: 'chamfered-solid',
    profile: 'flat-ribbon',
    position: [
      round6(A.parts.p2.x - 0.5),
      round6(0.5 - (A.parts.p2.y + A.parts.p2.height / 2)),
      gpuZ29(RIBBON_GL_GPU_1080.depthShadowZ),
    ],
    path: [
      [0, round6(A.parts.p2.height / 2), 0],
      [round6(A.parts.p2.width), round6(A.parts.p2.height / 2), 0],
      [round6(A.parts.p2.width), round6(-A.parts.p2.height / 2), 0],
      [0, round6(-A.parts.p2.height / 2), 0],
    ],
    depth: gpuZ29(RIBBON_GL_GPU_1080.stripThickness),
    segmentsMax: 1,
    material: { roughness: 0.42, metalness: 0.35, colourRole: 'accent' },
    assembly: volumeKeys29(A.in.durationMs, gpuZ29(RIBBON_GL_GPU_1080.depthShadowZ), {
      scaleX: { keys: A.in.p0ExtensionProgress },
      opacity: { keys: A.in.p2Opacity },
    }),
    exit: volumeKeys29(A.out.durationMs, gpuZ29(RIBBON_GL_GPU_1080.depthShadowZ), {
      scaleX: { keys: A.out.p0LengthScale },
      opacity: LANDED_DEPTH,
    }),
    takeover: {
      kind: 'continuous-volume-anchor-remap',
      mechanism: 'spline-morph: the depth shadow follows the shared strip spline',
      from: 'previous-volume-anchors',
      keyframes: volumeKeys29(
        A.takeover.durationMs,
        gpuZ29(RIBBON_GL_GPU_1080.depthShadowZ),
        { opacity: LANDED_DEPTH },
        A.takeover.sharedStripSplineMorph,
      ),
    },
    liveLoop: {
      periodMs: A.loop.durationMs,
      activeFraction: 1,
      activePartOnly: true,
      wordsAffected: false,
      keyframes: volumeKeys29(
        A.loop.durationMs,
        gpuZ29(RIBBON_GL_GPU_1080.depthShadowZ),
        { opacity: LANDED_DEPTH },
        A.loop.p0TorsionPhase,
      ),
    },
  },
];

export const ribbonGl29: LtMotion29 = ltOutFromLoop29({
  id: A.id,
  kind: 'rework',
  sha256: A.sha256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: A.in.durationMs,
  outMs: A.out.durationMs,
  takeoverMs: A.takeover.durationMs,
  loopMs: A.loop.durationMs,
  gpu: RIBBON_GL_GPU_29,
  scene,
  frame,
});

registerLtMotion29(ribbonGl29);
