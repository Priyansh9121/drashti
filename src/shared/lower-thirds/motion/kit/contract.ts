/**
 * alpha.29 lower thirds: the ONE contract for the 48 reviewed motions (25 reworks + 23 lifecycles).
 *
 * Every item is one LtMotion29, registered once under its reviewed-48 id. The view (the seam) does the rest:
 * - at commit it measures the band (LtBox29) and draws scene(ctx) once, as an <svg> layered ABOVE the native
 *   reading grounds (the reviewed panel) and BELOW the words and the user logo (BASICS point 12);
 * - every engine frame, inside the EXISTING frame loop (no second rAF or scheduler), it calls
 *   frame(phase, ms, ctx) and writes only paint (attributes and styles) to the retained nodes and native faces.
 *
 * Rules for an item:
 * - frame() is a pure seek: same inputs, same output. It never reads the DOM, a clock or Math.random.
 * - Units are band pixels (box.width x box.height). box.px is one authored 1080p pixel in band pixels, so an
 *   authored "8px" is 8 * box.px.
 * - Keyframes come verbatim from the pinned JSON. Values the JSON does not give are named exported constants,
 *   listed in the item's report for the owner's look. Never invent a keyframe.
 * - Words are never drawn here: they stay native text. An item moves them only through native.name / native.role.
 * - Takeover morphs read their "from" geometry from ctx.from (measured by the view), never from the DOM.
 */
import type { Movement } from '../../../controls/looks';
import type { ReviewedPoseFrame } from '../../lower-third';
import type { TemplateVolume29 } from '../../templates/lower-third-template-types';

export type LtMotionPhase29 = 'in' | 'out' | 'still' | 'takeover';
export const LT_MOTION_PHASES_29 = [
  'in',
  'out',
  'still',
  'takeover',
] as const satisfies readonly LtMotionPhase29[];

export interface LtRect29 {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * One measured text line, in band pixels. Its words and graphemes are INK BOXES (E119, ink-box.ts), not line boxes:
 * each holds the real ink of its glyphs, whatever face draws them (a Gujarati name in Montserrat is drawn by a fallback
 * whose vowel signs hang past Montserrat's height). The rule: every glyph's ink lies inside the ink box of its
 * cluster, or of the cluster on its row whose column it reaches into. So a ground laid under a run of them holds the
 * ink, and grounds need not stop at the other line's box to keep off it: where they pass it, ink is there.
 */
export interface LtLineBox29 {
  /** The line's text box (its layout box: line-height, not ink). */
  readonly rect: LtRect29;
  /** Whole words (Intl.Segmenter 'word', word-like segments only), left to right: their ink boxes. */
  readonly words: readonly LtRect29[];
  /**
   * Whole grapheme clusters (Gujarati keeps its clusters whole: સાં|જ|ની|સ|ભા), no spaces, left to right: their ink
   * boxes. A cluster keeps its advance in x (touching clusters keep touching), grown only into a gap or past a row's
   * end by its own ink; the clusters of one row share one span in y, every advance and ink of the row.
   */
  readonly graphemes: readonly LtRect29[];
}

/** The band as measured at commit. */
export interface LtBox29 {
  /**
   * ctx.from only: the outgoing band's top-left in the incoming band's pixels (its line, word and grapheme rects are
   * already translated by it). Absent (every measured ctx.box): 0, 0.
   */
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
  /** One authored 1080p pixel, in band pixels (canvas height / 1080). */
  readonly px: number;
  /** [name, role]. A one-line lower third has only the name. */
  readonly lines: readonly LtLineBox29[];
}

export interface LtMotionContext29 {
  readonly box: LtBox29;
  readonly movement: Movement;
  /** Reduced motion: an item returns its landed frame for in/still, cuts takeover, and runs no loop. */
  readonly reduced: boolean;
  /** Takeover only: the outgoing lower third's measured band. Absent: morph from this item's own geometry. */
  readonly from?: LtBox29;
  /**
   * Out only: the 'still' ms the out began at (ltOutContext29), when it began during the on-air loop. An item whose
   * loop moves its ornaments starts its out from frame('still', loopMsAtOut) there, not from its landed pose, so an
   * out taken mid-loop does not snap the loop's lights back. Absent (an out from the in, a test, reduced motion):
   * the out starts from the landed pose, as before.
   */
  readonly loopMsAtOut?: number;
}

/**
 * Colours come from the look, never from an item: accent, the reading ground, the text colour, or nothing.
 * fromGround, fromAccent and fromText are the OUTGOING look's ground, accent and text colour during a takeover (the
 * view sets them from the outgoing lower third's look), for the parts of a takeover that stand for the outgoing
 * picture (its plate, its word grounds, its accent pieces). Outside a takeover they equal ground, accent and text.
 * A part that morphs from the outgoing picture's into this item's own (in any colour ink) says how much of it is still
 * the outgoing one each frame (LtNodePaint29.fromInk), so its colour follows its shape and never steps.
 */
export type LtInk29 = 'accent' | 'ground' | 'text' | 'none' | 'fromGround' | 'fromAccent' | 'fromText';
export const LT_INKS_29 = [
  'accent',
  'ground',
  'text',
  'none',
  'fromGround',
  'fromAccent',
  'fromText',
] as const satisfies readonly LtInk29[];
/** The inks that stand for the outgoing lower third: only a takeover draws with them. */
export const LT_FROM_INKS_29 = ['fromGround', 'fromAccent', 'fromText'] as const satisfies readonly LtInk29[];

/** Paint for one overlay node. Only the fields a frame changes need be present. Geometry is in band pixels. */
export interface LtNodePaint29 {
  readonly opacity?: number;
  /** A CSS 2D transform in band pixels, applied with transform-box: fill-box. 3D: project to points instead. */
  readonly transform?: string;
  /** CSS transform-origin; default 'center'. */
  readonly origin?: string;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly rx?: number;
  readonly x1?: number;
  readonly y1?: number;
  readonly x2?: number;
  readonly y2?: number;
  readonly cx?: number;
  readonly cy?: number;
  readonly r?: number;
  readonly ry?: number;
  readonly d?: string;
  /** SVG polygon points, "x,y x,y ...". */
  readonly points?: string;
  /** Strokes are drawn with pathLength=1, so these are fractions of the stroke. */
  readonly dashArray?: string;
  readonly dashOffset?: number;
  readonly clipPath?: string;
  /**
   * Takeover only: how much of the node's colour is the outgoing look's, 0..1. Each of its colour inks is drawn as
   * that share of the outgoing look's same ink mixed with this look's (ground with fromGround, and so on), whichever
   * of the two its scene names. A part that morphs from the outgoing picture's into this item's own eases it 1 -> 0
   * with its shape, so a takeover never steps in colour and ends in this item's own. Absent: the colour keeps its
   * last paint (at rest a from ink is wholly the outgoing look's, any other ink wholly this look's).
   */
  readonly fromInk?: number;
}

/** One node of an item's scene: an ornament part (or one instance of it), drawn as one SVG element. */
export interface LtNode29 {
  /** Unique in the scene: 'p0', 'p1-3' (instance 3 of p1), 'contour'. */
  readonly id: string;
  /** The authored part it draws (p0..p3), as in the JSON. */
  readonly part: string;
  readonly kind: 'rect' | 'line' | 'path' | 'ellipse' | 'polygon' | 'dot';
  readonly fill?: LtInk29;
  readonly stroke?: LtInk29;
  /** Band pixels. */
  readonly strokeWidth?: number;
  /**
   * How a stroke's ends (and its dashes' ends) are drawn; default 'butt'. A copy of a native vector's stroke takes the
   * native stroke's cap, so the copy and the vector it stands for end alike (sweep A114).
   */
  readonly linecap?: 'butt' | 'round' | 'square';
  /** Geometry and paint when landed (the end of 'in'). */
  readonly rest: LtNodePaint29;
}

export interface LtNodeFrame29 extends LtNodePaint29 {
  readonly id: string;
}

export interface LtMotionFrame29 {
  /** Poses for the native faces (panel, accent, flare, name, role). An absent slot keeps the reviewed item's own. */
  readonly native?: ReviewedPoseFrame;
  /** Paint for scene nodes. An absent node keeps its last paint. */
  readonly nodes?: readonly LtNodeFrame29[];
  /** Takeover only: the outgoing words' opacity. */
  readonly fromWords?: number;
  /**
   * Takeover only: how much of each native face's colour is the outgoing look's, 0..1, as a node's fromInk is. A native
   * panel, accent or flare that stands for the outgoing band's part is drawn in the outgoing look's ground or accent,
   * easing to this look's with its shape (sweep B107). Absent (or 0): this look's own.
   */
  readonly nativeFromInk?: { readonly panel?: number; readonly accent?: number; readonly flare?: number };
}

export interface LtMotion29 {
  /** The reviewed-48 id. */
  readonly id: string;
  readonly kind: 'rework' | 'lifecycle';
  /** The item's own sha256 from the pinned JSON (reworks f3513cf1…, lifecycles 4814054a…). */
  readonly sha256: string;
  /** The phases this item draws. Others fall back to the reviewed item's own pose (a lifecycle keeps its 'in'). */
  readonly owns: readonly LtMotionPhase29[];
  /** Bold lengths in ms. Calm uses the approved 250/180 and the item's calm rule. */
  readonly inMs: number;
  readonly outMs: number;
  readonly takeoverMs: number;
  /** The on-air loop period ('still' wraps on it). 0 = no loop. */
  readonly loopMs: number;
  /**
   * Max only: the 3D scene graph, drawn by the ONE shared three kernel (trans-b's max-ornament) BEHIND all reading
   * grounds. Absent, or no GPU: scene()/frame() are the automatic Pro flat twin, which every Max item must have.
   * With gpuFor, this is gpuFor(sampleLtBox29()): a snapshot for tests and docs, never what a screen draws.
   */
  readonly gpu?: readonly TemplateVolume29[];
  /**
   * Max only: the scene graph built for a measured band, in that band's ONE unit space (ltGpuSpace29(box), gpu.ts:
   * 100 authored px a unit, origin at the band's centre, y up). Pure, like scene(). The view builds it once at commit
   * from ctx.box and hands it to the kernel; a takeover's previous volumes are the outgoing item's gpuFor(ctx.from).
   */
  gpuFor?(box: LtBox29): readonly TemplateVolume29[];
  scene(ctx: LtMotionContext29): readonly LtNode29[];
  frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29;
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** The alpha28 --ease-out, the ONE easing for every alpha.29 lower-third track (a test pins it to lowerThirdFadeEase). */
export function ltEase29(x: number): number {
  if (x <= 0 || x >= 1) return clamp(x);
  const X = (t: number) => ((0.73 * t - 0.42) * t + 0.69) * t;
  const dX = (t: number) => (2.19 * t - 0.84) * t + 0.69;
  let t = x;
  for (let i = 0; i < 6; i++) t -= (X(t) - x) / dX(t);
  return 1 - (1 - clamp(t)) ** 3;
}

export interface LtKey29 {
  readonly atMs: number;
  readonly value: number;
}

/**
 * The ONE track sampler: holds before the first key and after the last, returns the authored value exactly at a
 * key, and eases (ltEase29) inside each segment.
 */
export function ltSample29(
  keys: readonly LtKey29[],
  ms: number,
  ease: (x: number) => number = ltEase29,
): number {
  const first = keys[0];
  if (!first) return Number.NaN;
  if (ms <= first.atMs) return first.value;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    const a = keys[i - 1];
    if (!a || !b) continue;
    if (ms === b.atMs) return b.value;
    if (ms < b.atMs) {
      const span = b.atMs - a.atMs;
      if (span <= 0) return b.value;
      return a.value + (b.value - a.value) * ease((ms - a.atMs) / span);
    }
  }
  return keys[keys.length - 1]?.value ?? first.value;
}

/**
 * The context for an out that began `stillMs` after landing (the 'still' ms its last still frame drew): ctx with
 * loopMsAtOut, or ctx itself when the out began before landing (during the in) or the time is unknown.
 */
export function ltOutContext29(ctx: LtMotionContext29, stillMs: number): LtMotionContext29 {
  return Number.isFinite(stillMs) && stillMs >= 0 ? { ...ctx, loopMsAtOut: stillMs } : ctx;
}

/** ms since landing -> ms into the loop. */
export function ltLoopMs29(ms: number, periodMs: number): number {
  if (!(periodMs > 0)) return 0;
  const m = ms % periodMs;
  return m < 0 ? m + periodMs : m;
}

const REGISTRY = new Map<string, LtMotion29>();

export function registerLtMotion29(motion: LtMotion29): void {
  if (REGISTRY.has(motion.id)) throw new Error(`Lower-third motion already registered: ${motion.id}`);
  if (motion.owns.length === 0) throw new Error(`Lower-third motion owns no phase: ${motion.id}`);
  for (const ms of [motion.inMs, motion.outMs, motion.takeoverMs, motion.loopMs])
    if (!Number.isFinite(ms) || ms < 0) throw new Error(`Lower-third motion has a bad length: ${motion.id}`);
  REGISTRY.set(motion.id, motion);
}
export function ltMotion29(id: string): LtMotion29 | undefined {
  return REGISTRY.get(id);
}
export function ltMotionIds29(): readonly string[] {
  return [...REGISTRY.keys()].sort();
}
/** Test seam only. */
export function unregisterLtMotion29(id: string): void {
  REGISTRY.delete(id);
}
