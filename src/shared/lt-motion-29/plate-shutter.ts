/**
 * plate-shutter ("Top seam"), the reference LtMotion29 (contract.ts): one blank plane opens about its top seam,
 * carrying a narrow line of light. Owns in, out, still and takeover.
 *
 * Every keyframe is verbatim from LT-ANIMATION-REWORKS-29.json, item sha256 a8d03095…. Values the JSON does not
 * give are the named PLATE_SHUTTER_* constants below (owner look). One SVG node per authored part, plus the seam's
 * light as an instance of p1 ('p1-light'):
 * - p0 'blank-plane' is the plate itself (ground ink). It replaces the native panel (native.panel op 0), so the
 *   plane that swings open is the reading ground; words never move with it.
 * - rotateXdeg is drawn as projected polygon points (a perspective about the band centre), never CSS 3D on SVG.
 * - p1's segmentErase is dash paint on a pathLength=1 stroke.
 */
import type { ReviewedPoseFrame } from '../lower-third-29';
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
import { ltOutFromLoop29 } from './out-from-loop';

const keys = (pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** The authored item, verbatim (normalised band space; times in ms). */
export const PLATE_SHUTTER_29 = {
  id: 'plate-shutter',
  sha256: 'a8d030955d5ee7e8cedcc65a1c15d58515b2133f6d5c23b539b423a59a1358ff',
  parts: {
    p0: { kind: 'blank-plane', relation: 'on-plate', x: 0, y: 0.04, width: 1, height: 0.92 },
    p1: { kind: 'line', relation: 'top-edge', x: 0, y: 0.04, width: 1, height: 0.01 },
    p2: { kind: 'rect', relation: 'background-depth', x: 0, y: 0.04, width: 1, height: 0.035 },
  },
  in: {
    durationMs: 700,
    p0RotateXdeg: keys([
      [0, -65],
      [400, 0],
      [700, 0],
    ]),
    p1Opacity: keys([
      [0, 0],
      [180, 1],
      [700, 1],
    ]),
    p2Opacity: keys([
      [0, 0.4],
      [420, 0.08],
      [700, 0.08],
    ]),
    name: keys([
      [0, 0],
      [240, 0],
      [500, 1],
    ]),
    role: keys([
      [0, 0],
      [300, 0],
      [560, 1],
    ]),
  },
  out: {
    durationMs: 420,
    p0ScaleY: keys([
      [120, 1],
      [320, 0.03],
      [420, 0],
    ]),
    p1SegmentErase: keys([
      [100, 0],
      [420, 1],
    ]),
    name: keys([
      [0, 1],
      [140, 0],
      [420, 0],
    ]),
    role: keys([
      [0, 1],
      [160, 0],
      [420, 0],
    ]),
  },
  takeover: {
    durationMs: 600,
    seamBoundsMorph: keys([
      [0, 0],
      [260, 1],
      [600, 1],
    ]),
    p0RotateXdeg: keys([
      [0, -30],
      [340, 0],
      [600, 0],
    ]),
    fromWords: keys([
      [0, 1],
      [300, 1],
      [600, 0],
    ]),
    toWords: keys([
      [0, 0],
      [300, 0],
      [560, 1],
    ]),
  },
  loop: {
    durationMs: 12000,
    p1HighlightProgress: keys([
      [0, 0],
      [6000, 1],
      [12000, 0],
    ]),
    p1Opacity: keys([
      [0, 0.1],
      [6000, 0.2],
      [12000, 0.1],
    ]),
  },
  calm: { inMs: 250, outMs: 180, handoverMs: 250, maxOrnamentOpacity: 0.1, loopPeriodMs: 24000 },
  reduced: { construct: false, loop: false, handover: 'cut' },
} as const;

/** Not in the JSON (owner look): the plane's perspective, in authored 1080p pixels (the existing hinge's 1200px). */
export const PLATE_SHUTTER_PERSPECTIVE_1080 = 1200;
/** Not in the JSON (owner look): the short segments the seam breaks into on its way out. */
export const PLATE_SHUTTER_ERASE_SEGMENTS = 8;
/** Not in the JSON (owner look): the drifting seam light's length, as a share of the band's width. */
export const PLATE_SHUTTER_LIGHT_SPAN = 0.16;
/**
 * Not in the JSON (owner look): the inks. The plane is the reading ground; the seam and the depth strip under it
 * are the look's accent; the drifting light is the text colour.
 */
export const PLATE_SHUTTER_INKS = { p0: 'ground', p1: 'accent', p2: 'accent', light: 'text' } as const;
/**
 * Reading of the loop (owner look): its p1 opacity track (0.1 -> 0.2 -> 0.1) is the "dim seam light" that drifts
 * across the top edge (p1-light), so the landed seam itself keeps its full opacity on air.
 */
export const PLATE_SHUTTER_LOOP_LIGHT_ONLY = true;

const A = PLATE_SHUTTER_29;
const r = (n: number) => {
  const v = Math.round(n * 1000) / 1000;
  return Object.is(v, -0) ? 0 : v;
};
const at = (track: readonly LtKey29[], ms: number) => ltSample29(track, ms);

/** p0's polygon: hinged on its top seam, tilted by rotateXdeg, thinned toward its bottom edge by scaleY. */
export function plateShutterPlane29(box: LtBox29, rotateXdeg: number, scaleY = 1): string {
  const { width: w, height: h, px } = box;
  const top = A.parts.p0.y * h;
  const bottom = (A.parts.p0.y + A.parts.p0.height) * h;
  const hinge = bottom - (bottom - top) * scaleY;
  const depth = bottom - hinge;
  const angle = (rotateXdeg * Math.PI) / 180;
  // CSS axes: y down, z toward the viewer; rotateX(a) takes (0, d, 0) to (0, d cos a, d sin a).
  const y = hinge + depth * Math.cos(angle);
  const z = depth * Math.sin(angle);
  const perspective = PLATE_SHUTTER_PERSPECTIVE_1080 * px;
  const s = perspective / Math.max(1e-6, perspective - z);
  const cx = w / 2;
  const cy = h / 2;
  const px2 = (x: number) => cx + (x - cx) * s;
  const py = cy + (y - cy) * s;
  return [
    [0, hinge],
    [w, hinge],
    [px2(w), py],
    [px2(0), py],
  ]
    .map(([x, yy]) => `${String(r(x ?? 0))},${String(r(yy ?? 0))}`)
    .join(' ');
}

interface Seam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
/** The seam's line in this band's pixels (an outgoing band, ctx.from, carries its offset in x, y). */
const seamOf = (box: LtBox29): Seam => {
  const x = box.x ?? 0;
  const y = (box.y ?? 0) + (A.parts.p1.y + A.parts.p1.height / 2) * box.height;
  return {
    x1: x + A.parts.p1.x * box.width,
    y1: y,
    x2: x + (A.parts.p1.x + A.parts.p1.width) * box.width,
    y2: y,
  };
};

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const seam = seamOf(box);
  const p2 = A.parts.p2;
  const p1 = A.parts.p1;
  const landed = landedNodes(ctx);
  // A node's rest is its landed paint (the end of 'in'), without its id.
  const paint = (id: string): LtNodePaint29 => {
    const node = landed.find((n) => n.id === id);
    if (!node) return {};
    const { id: _id, ...own } = node;
    return own;
  };
  return [
    { id: 'p0', part: 'p0', kind: 'polygon', fill: PLATE_SHUTTER_INKS.p0, rest: paint('p0') },
    {
      id: 'p2',
      part: 'p2',
      kind: 'rect',
      fill: PLATE_SHUTTER_INKS.p2,
      rest: {
        x: p2.x * box.width,
        y: p2.y * box.height,
        width: p2.width * box.width,
        height: p2.height * box.height,
        ...paint('p2'),
      },
    },
    {
      id: 'p1',
      part: 'p1',
      kind: 'line',
      stroke: PLATE_SHUTTER_INKS.p1,
      strokeWidth: r(p1.height * box.height),
      rest: { ...seam, ...paint('p1') },
    },
    {
      id: 'p1-light',
      part: 'p1',
      kind: 'rect',
      fill: PLATE_SHUTTER_INKS.light,
      rest: {
        y: p1.y * box.height,
        width: r(PLATE_SHUTTER_LIGHT_SPAN * box.width),
        height: r(p1.height * box.height),
        ...paint('p1-light'),
      },
    },
  ];
}

/** The ornament's ceiling: 1 in Bold, the authored Calm maximum in Calm. The plane is the ground: never capped. */
const ceiling = (ctx: LtMotionContext29) => (ctx.movement === 'calm' ? A.calm.maxOrnamentOpacity : 1);

/** The seam light at loop time ms (wrapped), and its share of the travel; `dx` moves it along (a takeover's seam). */
function light(ctx: LtMotionContext29, loopMs: number, scale = 1, dx = 0): LtNodeFrame29 {
  const travel = ctx.box.width * (1 - PLATE_SHUTTER_LIGHT_SPAN);
  return {
    id: 'p1-light',
    x: r(at(A.loop.p1HighlightProgress, loopMs) * travel + dx),
    opacity: r(Math.min(ceiling(ctx), at(A.loop.p1Opacity, loopMs) * scale)),
  };
}

/** A polygon's points moved by (dx, dy); the very same string when nothing moves. */
function movedPoints(points: string, dx: number, dy: number): string {
  if (dx === 0 && dy === 0) return points;
  return points
    .split(' ')
    .map((pair) => {
      const [x = 0, y = 0] = pair.split(',').map(Number);
      return `${String(r(x + dx))},${String(r(y + dy))}`;
    })
    .join(' ');
}

/** The end of 'in' (= the first loop frame): the plate flat, the seam whole, the depth strip dim. */
function landedNodes(ctx: LtMotionContext29): LtNodeFrame29[] {
  const cap = ceiling(ctx);
  const seam = seamOf(ctx.box);
  return [
    { id: 'p0', points: plateShutterPlane29(ctx.box, 0), opacity: 1 },
    { id: 'p2', opacity: r(Math.min(cap, at(A.in.p2Opacity, A.in.durationMs))) },
    {
      id: 'p1',
      ...seam,
      opacity: r(Math.min(cap, at(A.in.p1Opacity, A.in.durationMs))),
      dashArray: 'none',
      dashOffset: 0,
    },
    light(ctx, 0),
  ];
}

/** The native faces: the plane replaces the panel, the seam replaces the accent line; no flare. */
const native = (name: number, role: number): ReviewedPoseFrame => ({
  panel: { op: 0 },
  accent: { op: 0 },
  flare: { op: 0 },
  name: { op: r(name) },
  role: { op: r(role) },
});

function landed(ctx: LtMotionContext29, words = 1, fromWords?: number): LtMotionFrame29 {
  return {
    native: native(words, words),
    nodes: landedNodes(ctx),
    ...(fromWords === undefined ? {} : { fromWords: r(fromWords) }),
  };
}

function outFrame(ctx: LtMotionContext29, ms: number): LtMotionFrame29 {
  const cap = ceiling(ctx);
  const erase = at(A.out.p1SegmentErase, ms);
  const n = PLATE_SHUTTER_ERASE_SEGMENTS;
  const dash = (1 - erase) / n;
  return {
    native: native(at(A.out.name, ms), at(A.out.role, ms)),
    nodes: [
      { id: 'p0', points: plateShutterPlane29(ctx.box, 0, at(A.out.p0ScaleY, ms)), opacity: 1 },
      { id: 'p2', opacity: r(Math.min(cap, at(A.in.p2Opacity, A.in.durationMs))) },
      {
        id: 'p1',
        ...seamOf(ctx.box),
        opacity: r(Math.min(cap, 1)),
        dashArray: erase <= 0 ? 'none' : `${String(r(dash))} ${String(r(1 / n - dash))}`,
        dashOffset: 0,
      },
      light(ctx, 0, 1 - erase),
    ],
  };
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const calm = ctx.movement === 'calm';
  if (ctx.reduced) {
    // Reduced: no construction and no loop; a takeover cuts; an out is its end.
    if (phase === 'out') return outFrame(ctx, A.out.durationMs);
    return landed(ctx, 1, phase === 'takeover' ? 0 : undefined);
  }
  if (phase === 'still') {
    // ms since landing; Calm runs the authored loop over its own longer period.
    const period = calm ? A.calm.loopPeriodMs : A.loop.durationMs;
    const loopMs = (ltLoopMs29(ms, period) * A.loop.durationMs) / period;
    const nodes = landedNodes(ctx).map((n) => (n.id === 'p1-light' ? light(ctx, loopMs) : n));
    return { native: native(1, 1), nodes };
  }
  if (calm) {
    // Calm: the view fades the whole lower third (250/180); a takeover is a plain word crossfade.
    if (phase === 'takeover') {
      const p = ltEase29(ms / A.calm.handoverMs);
      return landed(ctx, p, 1 - p);
    }
    return landed(ctx);
  }
  if (phase === 'in') {
    const seam = at(A.in.p1Opacity, ms);
    return {
      native: native(at(A.in.name, ms), at(A.in.role, ms)),
      nodes: [
        { id: 'p0', points: plateShutterPlane29(ctx.box, at(A.in.p0RotateXdeg, ms)), opacity: 1 },
        { id: 'p2', opacity: r(at(A.in.p2Opacity, ms)) },
        { id: 'p1', ...seamOf(ctx.box), opacity: r(seam), dashArray: 'none', dashOffset: 0 },
        light(ctx, 0, seam),
      ],
    };
  }
  if (phase === 'out') return outFrame(ctx, ms);
  // Takeover: the seam morphs from the outgoing band's seam (ctx.from) and stays continuous; a new plane opens
  // beneath it; then the words exchange in place.
  const to = seamOf(ctx.box);
  const from = ctx.from ? seamOf(ctx.from) : to;
  const m = at(A.takeover.seamBoundsMorph, ms);
  const lerp = (a: number, b: number) => r(a + (b - a) * m);
  const words = at(A.takeover.toWords, ms);
  // The plane hangs from the seam: it opens where the outgoing band is (ctx.from x, y) and eases to this band's place
  // with the seam's morph, the seam light riding along at the seam's left end.
  const dx = (ctx.from?.x ?? 0) * (1 - m);
  const dy = (ctx.from?.y ?? 0) * (1 - m);
  const plane = movedPoints(plateShutterPlane29(ctx.box, at(A.takeover.p0RotateXdeg, ms)), dx, dy);
  // The depth strip's place and the light's row live in the scene's rest: a takeover from a band at this one's place
  // gives none; from one drawn elsewhere, every frame gives them on that axis, home once the seam is, so none leaves
  // them where an earlier frame put them (A188).
  const { p1, p2 } = A.parts;
  const movesX = (ctx.from?.x ?? 0) !== 0;
  const movesY = (ctx.from?.y ?? 0) !== 0;
  // Home is the rest's own value, not a rounding of it.
  const placed = (rest: number, by: number) => (by === 0 ? rest : r(rest + by));
  return {
    native: native(words, words),
    nodes: [
      { id: 'p0', points: plane, opacity: 1 },
      {
        id: 'p2',
        ...(movesX && { x: placed(p2.x * ctx.box.width, dx) }),
        ...(movesY && { y: placed(p2.y * ctx.box.height, dy) }),
        opacity: r(at(A.in.p2Opacity, A.in.durationMs)),
      },
      {
        id: 'p1',
        x1: lerp(from.x1, to.x1),
        y1: lerp(from.y1, to.y1),
        x2: lerp(from.x2, to.x2),
        y2: lerp(from.y2, to.y2),
        opacity: 1,
        dashArray: 'none',
        dashOffset: 0,
        // The seam starts as the outgoing one: its colour goes from the outgoing look's with the morph.
        fromInk: Math.min(1, Math.max(0, 1 - m)),
      },
      { ...light(ctx, 0, 1, dx), ...(movesY && { y: placed(p1.y * ctx.box.height, dy) }) },
    ],
    fromWords: r(at(A.takeover.fromWords, ms)),
  };
}

export const plateShutter29: LtMotion29 = ltOutFromLoop29({
  id: A.id,
  kind: 'rework',
  sha256: A.sha256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: A.in.durationMs,
  outMs: A.out.durationMs,
  takeoverMs: A.takeover.durationMs,
  loopMs: A.loop.durationMs,
  scene,
  frame,
});

registerLtMotion29(plateShutter29);
