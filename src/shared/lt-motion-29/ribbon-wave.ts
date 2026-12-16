/**
 * ribbon-wave ("Corrugated sheet", Max): a broad shallow sheet uncorrugates behind the lower reading ground. Owns in,
 * out, still and takeover. scene()/frame() are the Pro flat twin; gpuFor(box) builds the same parts, the FULL design,
 * for the shared three kernel per measured band (ribbonWaveGpu29), and `gpu` is its sample-band snapshot. Structurally
 * unlike ribbon-gl: a broad two-dimensional sheet with bounded transverse folds (no torsion axis).
 *
 * Every keyframe is verbatim from LT-ANIMATION-REWORKS-29.json, item sha256 419ac38c…. Values the JSON does not give
 * are the named RIBBON_WAVE_* constants below (owner look). The sheet is real geometry, not a fade:
 * - p0 'mesh-sheet' is an inextensible chain of panels across the band (RIBBON_WAVE_SECTIONS transverse sections x
 *   RIBBON_WAVE_FOLDS_PER_SECTION folds x RIBBON_WAVE_PANELS_PER_FOLD panels). Each fold vertex has a depth z; a
 *   panel keeps its length, so a deeper fold makes it narrower on screen. Depth reaches the screen through an
 *   oblique view: the in's deepest fold fills p1's authored height (ribbonWaveOblique29). Panels are shaded by tilt.
 * - in: the sheet's folds (foldDepthPx) flatten section by section, left to right (unfoldProgress), while its upper
 *   edge (p1, an open path) draws on.
 * - out: the folds fold flat into a narrow horizontal stack (stackProgress: alternate panels turn 180 degrees about
 *   their hinges, a fan folding flat onto the first panel), which then dissolves whole (p0 opacity).
 * - still: a very low fold (foldDepthPx 1..2) whose phase advances across the sheet and back.
 * - takeover: the sheet's edge contours interpolate from the outgoing band's (ctx.from) to this one's while its
 *   shallow folds flatten under the incoming role ground.
 * p2 is the role's opaque reading ground (ground ink, never capped, never moved); it rises as the folds under it
 * flatten. Words move only through native.name/role; the reviewed lottie 'wave' is replaced (native.lottie 0).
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
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
  type LtNodePaint29,
} from './contract';
import {
  ceiling29,
  clamp29,
  fromPlace29,
  gpuKeys29,
  keys29,
  lerp29,
  num29,
  rad29,
  round3,
  round6,
  tri29,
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
export const RIBBON_WAVE_29 = {
  id: 'ribbon-wave',
  sha256: '419ac38ce7c5e865daad291148d0e40e9f395c274d2e573dd3b3ceba6cc33f77',
  parts: {
    p0: { kind: 'mesh-sheet', relation: 'background-depth', x: 0, y: 0.52, width: 1, height: 0.42 },
    p1: { kind: 'open-path', relation: 'sheet-upper-edge', x: 0, y: 0.52, width: 1, height: 0.05 },
    p2: { kind: 'rect', relation: 'role-ground', x: 0.02, y: 0.62, width: 0.96, height: 0.25 },
  },
  in: {
    durationMs: 700,
    p0UnfoldProgress: keys29([
      [0, 0],
      [440, 1],
      [700, 1],
    ]),
    p0FoldDepthPx: keys29([
      [0, 18],
      [440, 0],
      [700, 0],
    ]),
    p1DrawProgress: keys29([
      [80, 0],
      [480, 1],
      [700, 1],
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
    p0StackProgress: keys29([
      [0, 0],
      [260, 1],
      [420, 1],
    ]),
    p0Opacity: keys29([
      [220, 1],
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
    sharedSheetEdgeContourMorph: keys29([
      [0, 0],
      [340, 1],
      [600, 1],
    ]),
    toP0UnfoldProgress: keys29([
      [80, 0],
      [420, 1],
      [600, 1],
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
    p0FoldPhase: keys29([
      [0, 0],
      [6000, 1],
      [12000, 0],
    ]),
    p0FoldDepthPx: keys29([
      [0, 1],
      [6000, 2],
      [12000, 1],
    ]),
  },
  calm: { inMs: 250, outMs: 180, handoverMs: 250, maxOrnamentOpacity: 0.1, loopPeriodMs: 24000 },
  reduced: { construct: false, loop: false, handover: 'cut' },
} as const;

/** From the JSON's prose ("flattens in three transverse sections"): the sheet's transverse sections. */
export const RIBBON_WAVE_SECTIONS = 3;
/** Not in the JSON (owner look): bounded folds (ridge to ridge) in each section. */
export const RIBBON_WAVE_FOLDS_PER_SECTION = 3;
/** Not in the JSON (owner look): flat panels per fold (4: two up, two down, so a fold phase can travel). */
export const RIBBON_WAVE_PANELS_PER_FOLD = 4;
/** Not in the JSON (owner look): the key light's angle about the fold lines, degrees (shades panels by tilt). */
export const RIBBON_WAVE_LIGHT_DEG = 30;
/** Not in the JSON (owner look): a panel showing its back (while the out's fan folds it over), share of its front. */
export const RIBBON_WAVE_BACK_FACE = 0.45;
/** Not in the JSON (owner look): the upper edge's opacity (text ink: a lit edge on the accent sheet). */
export const RIBBON_WAVE_EDGE_OPACITY = 0.6;
/** Not in the JSON (owner look): the upper edge's stroke, 1080p px. */
export const RIBBON_WAVE_EDGE_STROKE_1080 = 2;
/** Not in the JSON (owner look): the takeover's incoming fold depth before it flattens (the in's first key, 18). */
export const RIBBON_WAVE_TAKEOVER_FOLD_PX = 18;
/** Not in the JSON (owner look): the reading ground (the reviewed panel) when landed, the reviewed item's own 0.9. */
export const RIBBON_WAVE_PANEL_OPACITY = 0.9;
/**
 * Rules the JSON does not state (owner look): the panel rises with the name's track and leaves with the role's; p2
 * (the role ground) rises with unfoldProgress in the in and the takeover and leaves with the stack (1 -
 * stackProgress); the upper edge is the sheet's own edge, so it dissolves with p0; sections flatten left to right;
 * the out's stack folds onto the first (left) panel.
 */
export const RIBBON_WAVE_RULES = {
  ground: 'panel in: name track; out: role track; takeover: landed',
  roleGround: 'p2 in: unfoldProgress; out: 1 - stackProgress; takeover: to.p0 unfoldProgress',
  edge: 'p1 opacity follows p0',
  sections: 'left-to-right',
  stack: 'fan-fold onto the first panel',
} as const;
/** Not in the JSON (owner look): the inks. Sheet: accent; its upper edge: text; the role ground: ground. */
export const RIBBON_WAVE_INKS = { sheet: 'accent', edge: 'text', p2: 'ground' } as const;

const A = RIBBON_WAVE_29;
const PANELS = RIBBON_WAVE_SECTIONS * RIBBON_WAVE_FOLDS_PER_SECTION * RIBBON_WAVE_PANELS_PER_FOLD;
const PER_SECTION = RIBBON_WAVE_FOLDS_PER_SECTION * RIBBON_WAVE_PANELS_PER_FOLD;
const at = (track: Parameters<typeof ltSample29>[0], ms: number) => ltSample29(track, ms);
/** The in's deepest fold, read from its own first key (18). */
const DEEPEST_PX = at(A.in.p0FoldDepthPx, 0);

/**
 * Screen pixels down per pixel of fold depth: the oblique view in which the in's deepest fold (18 authored px) just
 * fills p1's authored height (the upper edge's zigzag envelope). Derived from the JSON, not chosen.
 */
export function ribbonWaveOblique29(box: LtBox29): number {
  return (A.parts.p1.height * box.height) / Math.max(1e-6, DEEPEST_PX * box.px);
}

/** The sheet's contour on a band: its left anchor, rest width, top and bottom edges and oblique view. */
interface SheetGeometry {
  readonly x0: number;
  readonly width: number;
  readonly top: number;
  readonly bottom: number;
  readonly oblique: number;
}
function sheetGeometry(box: LtBox29): SheetGeometry {
  const { p0 } = A.parts;
  return {
    x0: p0.x * box.width,
    width: p0.width * box.width,
    top: p0.y * box.height,
    bottom: (p0.y + p0.height) * box.height,
    oblique: ribbonWaveOblique29(box),
  };
}
/**
 * The outgoing band's sheet where that band is drawn: ctx.from carries its top-left (x, y) in this band's pixels.
 * Flat twin only (the GPU sheet takes the band's place from its unit space).
 */
function placedSheet(from: LtBox29): SheetGeometry {
  const g = sheetGeometry(from);
  const dx = from.x ?? 0;
  const dy = from.y ?? 0;
  return { ...g, x0: g.x0 + dx, top: g.top + dy, bottom: g.bottom + dy };
}

/** One vertex of the chain on screen: x, its top-edge y and its bottom-edge y. */
type Vertex = readonly [number, number, number];
interface Chain {
  readonly vertices: readonly Vertex[];
  /** Each panel's tilt (radians) and whether its front faces the viewer. */
  readonly panels: readonly { readonly tilt: number; readonly front: boolean }[];
}

/**
 * A folded sheet from per-panel turns: panel j has its rest length, turned by angle[j] out of the band's plane
 * (z toward the viewer). Its run on screen is length * cos, its depth change length * sin. z0: the first hinge's depth.
 */
function chainOf(g: SheetGeometry, angle: (j: number) => number, z0 = 0): Chain {
  const length = g.width / PANELS;
  const vertices: Vertex[] = [];
  const panels: { tilt: number; front: boolean }[] = [];
  let x = g.x0;
  let z = z0;
  vertices.push([x, g.top + z * g.oblique, g.bottom + z * g.oblique]);
  for (let j = 0; j < PANELS; j++) {
    const a = angle(j);
    x += length * Math.cos(a);
    z += length * Math.sin(a);
    vertices.push([x, g.top + z * g.oblique, g.bottom + z * g.oblique]);
    panels.push({ tilt: a, front: Math.cos(a) >= 0 });
  }
  return { vertices, panels };
}

/** A sheet folded to depth z_j = depth(section) * tri(j / panelsPerFold + phase), its panels keeping their length. */
function profileChain(g: SheetGeometry, depthOf: (section: number) => number, phase: number): Chain {
  const length = g.width / PANELS;
  const z = (j: number) => {
    const section = Math.min(RIBBON_WAVE_SECTIONS - 1, Math.floor(j / PER_SECTION));
    return depthOf(section) * tri29(j / RIBBON_WAVE_PANELS_PER_FOLD + phase);
  };
  return chainOf(g, (j) => Math.asin(clamp29((z(j + 1) - z(j)) / Math.max(1e-6, length), -1, 1)), z(0));
}

/** The out's fan: alternate panels turn over their hinges (one above, the next below), folding flat at stack 1. */
function stackChain(g: SheetGeometry, stack: number): Chain {
  const turn = Math.PI * stack;
  return chainOf(g, (j) => (j % 2 === 0 ? 0 : j % 4 === 1 ? turn : -turn));
}

function mixChains(a: Chain, b: Chain, m: number): Chain {
  return {
    vertices: b.vertices.map((v, i) => {
      const u = a.vertices[i] ?? v;
      return [lerp29(u[0], v[0], m), lerp29(u[1], v[1], m), lerp29(u[2], v[2], m)] as const;
    }),
    panels: b.panels,
  };
}

interface SheetPaint {
  readonly cap: number;
  readonly sheet: number;
  readonly draw: number;
  readonly ground: number;
}

/** The sheet's paint: one polygon per panel, the upper edge path and the role ground. */
export function ribbonWaveSheet29(box: LtBox29, chain: Chain, paint: SheetPaint): LtNodeFrame29[] {
  const light = rad29(RIBBON_WAVE_LIGHT_DEG);
  // Each vertex written once (points29 / pathOf29's text, exactly): a panel shares its edges with its neighbours and
  // with the edge path. A chain has a vertex more than its panels (chainOf, mixChains). An out taken mid-loop asks
  // for 33 frames at once (out-from-loop.ts), so this is most of its first frame's cost (A059).
  const xs = chain.vertices.map((v) => num29(v[0]));
  const tops = chain.vertices.map((v) => num29(v[1]));
  const bottoms = chain.vertices.map((v) => num29(v[2]));
  const at = (list: readonly string[], i: number) => list[i] ?? '0';
  const nodes: LtNodeFrame29[] = chain.panels.map((panel, j) => {
    const shade = Math.min(1, Math.abs(Math.cos(panel.tilt + light)) / Math.cos(light));
    const opacity = paint.sheet * shade * (panel.front ? 1 : RIBBON_WAVE_BACK_FACE);
    const [a, b] = [at(xs, j), at(xs, j + 1)];
    return {
      id: `p0-${String(j)}`,
      points: `${a},${at(tops, j)} ${b},${at(tops, j + 1)} ${b},${at(bottoms, j + 1)} ${a},${at(bottoms, j)}`,
      opacity: round3(Math.min(paint.cap, opacity)),
    };
  });
  const draw = clamp29(paint.draw);
  nodes.push({
    id: 'p1',
    d: xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x} ${at(tops, i)}`).join(' '),
    opacity: round3(Math.min(paint.cap, RIBBON_WAVE_EDGE_OPACITY * paint.sheet)),
    dashArray: draw >= 1 ? 'none' : '1 1',
    dashOffset: draw >= 1 ? 0 : round3(1 - draw),
  });
  const { p2 } = A.parts;
  nodes.push({
    id: 'p2',
    x: round3(p2.x * box.width),
    y: round3(p2.y * box.height),
    width: round3(p2.width * box.width),
    height: round3(p2.height * box.height),
    opacity: round3(clamp29(paint.ground)),
  });
  return nodes;
}

/** The authored tracks at ms into a phase (still: ms into the loop), as the flat twin and the tests read them. */
export function ribbonWaveTracks29(phase: LtMotionPhase29, ms: number): Readonly<Record<string, number>> {
  if (phase === 'in')
    return {
      unfoldProgress: at(A.in.p0UnfoldProgress, ms),
      foldDepthPx: at(A.in.p0FoldDepthPx, ms),
      drawProgress: at(A.in.p1DrawProgress, ms),
      name: at(A.in.name, ms),
      role: at(A.in.role, ms),
    };
  if (phase === 'out')
    return {
      stackProgress: at(A.out.p0StackProgress, ms),
      opacity: at(A.out.p0Opacity, ms),
      name: at(A.out.name, ms),
      role: at(A.out.role, ms),
    };
  if (phase === 'takeover')
    return {
      edgeContourMorph: at(A.takeover.sharedSheetEdgeContourMorph, ms),
      unfoldProgress: at(A.takeover.toP0UnfoldProgress, ms),
      fromWords: at(A.takeover.fromWords, ms),
      toWords: at(A.takeover.toWords, ms),
    };
  return { foldPhase: at(A.loop.p0FoldPhase, ms), foldDepthPx: at(A.loop.p0FoldDepthPx, ms) };
}

/** Section k's share of its fold left at unfoldProgress u: sections flatten one after another, left to right. */
const folded = (u: number, section: number) => 1 - clamp29(RIBBON_WAVE_SECTIONS * u - section);

/** p0's landed opacity: the out's first opacity key (1). */
const SHEET = at(A.out.p0Opacity, 0);

/** The words and the reading ground; a takeover's ground starts where the outgoing band is (place, fromPlace29). */
const native = (
  name: number,
  role: number,
  ground: number,
  place: { readonly x?: number; readonly y?: number } = {},
): ReviewedPoseFrame => ({
  panel: { op: round3(ground * RIBBON_WAVE_PANEL_OPACITY), ...place },
  name: { op: round3(name) },
  role: { op: round3(role) },
  // The sheet replaces the reviewed vector 'wave': at 0 its stroke is undrawn.
  lottie: 0,
});

function landedNodes(ctx: LtMotionContext29): LtNodeFrame29[] {
  const g = sheetGeometry(ctx.box);
  return ribbonWaveSheet29(
    ctx.box,
    profileChain(g, () => 0, 0),
    { cap: ceiling29(ctx, A.calm.maxOrnamentOpacity), sheet: SHEET, draw: 1, ground: 1 },
  );
}

function landed(ctx: LtMotionContext29, words = 1, fromWords?: number): LtMotionFrame29 {
  return {
    native: native(words, words, 1),
    nodes: landedNodes(ctx),
    ...(fromWords === undefined ? {} : { fromWords: round3(fromWords) }),
  };
}

function outFrame(ctx: LtMotionContext29, ms: number): LtMotionFrame29 {
  const t = ribbonWaveTracks29('out', ms);
  const stack = t['stackProgress'] ?? 1;
  return {
    native: native(t['name'] ?? 0, t['role'] ?? 0, t['role'] ?? 0),
    nodes: ribbonWaveSheet29(ctx.box, stackChain(sheetGeometry(ctx.box), stack), {
      cap: ceiling29(ctx, A.calm.maxOrnamentOpacity),
      sheet: t['opacity'] ?? 0,
      draw: 1,
      ground: 1 - stack,
    }),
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
    const t = ribbonWaveTracks29('still', loopMs);
    const depth = (t['foldDepthPx'] ?? 0) * ctx.box.px;
    return {
      native: native(1, 1, 1),
      nodes: ribbonWaveSheet29(
        ctx.box,
        profileChain(sheetGeometry(ctx.box), () => depth, t['foldPhase'] ?? 0),
        { cap, sheet: SHEET, draw: 1, ground: 1 },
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
    const t = ribbonWaveTracks29('in', ms);
    const unfold = t['unfoldProgress'] ?? 1;
    const depth = (t['foldDepthPx'] ?? 0) * ctx.box.px;
    return {
      native: native(t['name'] ?? 0, t['role'] ?? 0, t['name'] ?? 0),
      nodes: ribbonWaveSheet29(
        ctx.box,
        profileChain(sheetGeometry(ctx.box), (k) => depth * folded(unfold, k), 0),
        { cap, sheet: SHEET, draw: t['drawProgress'] ?? 0, ground: unfold },
      ),
    };
  }
  if (phase === 'out') return outFrame(ctx, ms);
  // Takeover: the edge contours remap from the outgoing band's flat sheet while the incoming folds flatten.
  const t = ribbonWaveTracks29('takeover', ms);
  const unfold = t['unfoldProgress'] ?? 1;
  const depth = RIBBON_WAVE_TAKEOVER_FOLD_PX * ctx.box.px;
  const to = profileChain(sheetGeometry(ctx.box), (k) => depth * folded(unfold, k), 0);
  // The outgoing sheet starts where the outgoing band is drawn (ctx.from's place), as does the reading ground.
  const from = ctx.from ? profileChain(placedSheet(ctx.from), () => 0, 0) : to;
  const words = t['toWords'] ?? 0;
  const morph = t['edgeContourMorph'] ?? 1;
  // The sheet starts as the outgoing one: its panels' and edge's colour goes from the outgoing look's with the
  // contour morph. The role ground (p2) is the incoming's own, risen with its folds.
  const fromInk = clamp29(1 - morph);
  return {
    native: native(words, words, 1, fromPlace29(ctx, morph)),
    nodes: ribbonWaveSheet29(ctx.box, mixChains(from, to, morph), {
      cap,
      sheet: SHEET,
      draw: 1,
      ground: unfold,
    }).map((node) => (node.id === 'p2' ? node : { ...node, fromInk })),
    fromWords: round3(t['fromWords'] ?? 0),
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const rest = new Map<string, LtNodePaint29>(landedNodes(ctx).map(({ id, ...paint }) => [id, paint]));
  const paint = (id: string): LtNodePaint29 => rest.get(id) ?? {};
  const nodes: LtNode29[] = Array.from({ length: PANELS }, (_, j) => {
    const id = `p0-${String(j)}`;
    return { id, part: 'p0', kind: 'polygon' as const, fill: RIBBON_WAVE_INKS.sheet, rest: paint(id) };
  });
  nodes.push({
    id: 'p1',
    part: 'p1',
    kind: 'path',
    fill: 'none',
    stroke: RIBBON_WAVE_INKS.edge,
    strokeWidth: round3(RIBBON_WAVE_EDGE_STROKE_1080 * ctx.box.px),
    rest: paint('p1'),
  });
  nodes.push({ id: 'p2', part: 'p2', kind: 'rect', fill: RIBBON_WAVE_INKS.p2, rest: paint('p2') });
  return nodes;
}

/** Not in the JSON (owner look): the D5-B volumes' look, 1080p px. The sheet is a 2 px slab. */
export const RIBBON_WAVE_GPU_LOOK_1080 = { thickness: 2 } as const;
const GPU_MATERIAL = { roughness: 0.45, metalness: 0.3 } as const;

/**
 * The FULL design for the shared kernel (decision D5-B), in the band's ONE unit space (gpu.ts ltGpuSpace29: 100
 * authored px a unit, origin at the band's centre, y up), every channel keyed on its own authored keys:
 * - p0, the sheet: a flat ribbon as tall as p0 and RIBBON_WAVE_GPU_LOOK_1080.thickness thick, swept along the band
 *   from its left end, folded by the kernel as ribbon-wave's own chain (VolumeFold29: the flat twin's PANELS panels,
 *   RIBBON_WAVE_PANELS_PER_FOLD a fold, RIBBON_WAVE_SECTIONS sections, each panel keeping its length), seen through the
 *   flat twin's oblique view (ribbonWaveOblique29: depth drawn as height). in: fold = foldDepthPx and foldFlatten =
 *   unfoldProgress (sections flatten left to right). out: foldStack = stackProgress (the fan onto the first panel)
 *   and opacity = p0 opacity. still: fold = foldDepthPx and foldPhase. takeover: morph = edgeContourMorph (the
 *   outgoing band's flat sheet, paired by id) while the incoming fold (RIBBON_WAVE_TAKEOVER_FOLD_PX, carried by the
 *   same morph, as the flat twin blends its flat and folded contours) flattens with to.p0 unfoldProgress.
 * - p1, the upper edge: a rail of RIBBON_WAVE_EDGE_STROKE_1080 on the sheet's top edge, folded by the same chain, in
 *   the text ink at RIBBON_WAVE_EDGE_OPACITY of the sheet's; in: it draws on (sweep = drawProgress).
 * p2 is the role's reading ground, never a volume: the native panel grounds the words in front of all of it.
 */
export function ribbonWaveGpu29(box: LtBox29): readonly TemplateVolume29[] {
  const s = ltGpuSpace29(box);
  const { p0, p1 } = A.parts;
  const length = (p0.width * s.width) / LT_GPU_PX_PER_UNIT_29;
  const path = Array.from({ length: PANELS + 1 }, (_, j): Point3D29 => [round6((j / PANELS) * length), 0, 0]);
  const section = (px1080: number) => Math.max(LT_GPU_SECTION_MIN_29, round6(ltGpuLength29(px1080)));
  const fold = {
    panels: PANELS,
    panelsPerFold: RIBBON_WAVE_PANELS_PER_FOLD,
    sections: RIBBON_WAVE_SECTIONS,
  };
  // The flat twin's oblique (ribbonWaveOblique29: p1's authored height over the in's deepest fold), dimensionless,
  // read in authored px so a band and its hi-dpi twin build the same volumes.
  const view = { kind: 'oblique', perZ: [0, -(p1.height * s.height) / DEEPEST_PX] } as const;
  const remap = { kind: 'continuous-volume-anchor-remap', from: 'previous-volume-anchors' } as const;
  const loop = (keyframes: TemplateVolume29['liveLoop']['keyframes']): TemplateVolume29['liveLoop'] => ({
    periodMs: A.loop.durationMs,
    activeFraction: 1,
    activePartOnly: true,
    wordsAffected: false,
    keyframes,
  });
  const unfold = {
    fold: { keys: A.in.p0FoldDepthPx, map: ltGpuLength29 },
    foldFlatten: { keys: A.in.p0UnfoldProgress },
  };
  const stack = { foldStack: { keys: A.out.p0StackProgress } };
  const morph = A.takeover.sharedSheetEdgeContourMorph;
  const handover = {
    morph: { keys: morph },
    fold: { keys: morph, map: (m: number) => ltGpuLength29(RIBBON_WAVE_TAKEOVER_FOLD_PX) * m },
    foldFlatten: { keys: A.takeover.toP0UnfoldProgress },
  };
  const wave = {
    fold: { keys: A.loop.p0FoldDepthPx, map: ltGpuLength29 },
    foldPhase: { keys: A.loop.p0FoldPhase },
  };
  const edge = (sheet: number) => RIBBON_WAVE_EDGE_OPACITY * sheet;
  const [x0, centreY] = ltGpuFraction29(s, p0.x, p0.y + p0.height / 2);
  const sheet: TemplateVolume29 = {
    id: 'ribbon-wave-p0',
    sourceNode: 'p0',
    geometry: 'swept-profile',
    profile: 'flat-ribbon',
    position: [round6(x0), round6(centreY), 0],
    path,
    depth: section(p0.height * s.height),
    thickness: section(RIBBON_WAVE_GPU_LOOK_1080.thickness),
    segmentsMax: PANELS,
    material: { ...GPU_MATERIAL, colourRole: RIBBON_WAVE_INKS.sheet },
    fold,
    view,
    assembly: gpuKeys29(A.in.durationMs, { ...unfold, opacity: SHEET }),
    exit: gpuKeys29(A.out.durationMs, { ...stack, opacity: { keys: A.out.p0Opacity } }),
    takeover: {
      ...remap,
      mechanism:
        'edge-contour-morph: the outgoing flat sheet becomes this one (morph = edgeContourMorph) while its folds flatten',
      keyframes: gpuKeys29(A.takeover.durationMs, { ...handover, opacity: SHEET }),
    },
    liveLoop: loop(gpuKeys29(A.loop.durationMs, { ...wave, opacity: SHEET })),
  };
  const [ex, ey] = ltGpuFraction29(s, p1.x, p1.y);
  const rail: TemplateVolume29 = {
    id: 'ribbon-wave-p1',
    sourceNode: 'p1',
    geometry: 'swept-profile',
    profile: 'rounded-rail',
    position: [round6(ex), round6(ey), 0],
    path,
    depth: section(RIBBON_WAVE_EDGE_STROKE_1080),
    segmentsMax: PANELS,
    material: { ...GPU_MATERIAL, colourRole: RIBBON_WAVE_INKS.edge },
    fold,
    view,
    assembly: gpuKeys29(A.in.durationMs, {
      ...unfold,
      sweep: { keys: A.in.p1DrawProgress },
      opacity: edge(SHEET),
    }),
    exit: gpuKeys29(A.out.durationMs, { ...stack, opacity: { keys: A.out.p0Opacity, map: edge } }),
    takeover: {
      ...remap,
      mechanism: 'edge-contour-morph: the upper edge is the interpolating contour',
      keyframes: gpuKeys29(A.takeover.durationMs, { ...handover, opacity: edge(SHEET) }),
    },
    liveLoop: loop(gpuKeys29(A.loop.durationMs, { ...wave, opacity: edge(SHEET) })),
  };
  return [sheet, rail];
}

export const ribbonWave29: LtMotion29 = ltOutFromLoop29({
  id: A.id,
  kind: 'rework',
  sha256: A.sha256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: A.in.durationMs,
  outMs: A.out.durationMs,
  takeoverMs: A.takeover.durationMs,
  loopMs: A.loop.durationMs,
  gpu: ribbonWaveGpu29(sampleLtBox29()),
  gpuFor: ribbonWaveGpu29,
  scene,
  frame,
});

registerLtMotion29(ribbonWave29);
