/**
 * Shared frame machinery for the four m29-lcb lifecycles (sidebar-rise, corner-brackets, ribbon-left,
 * ribbon-unfold). Every lifecycle keeps its native 'in' and owns out / still / takeover. Each item supplies only
 * its geometry; this kit does the phase clocks (bold, calm, reduced), the word tracks and the hidden-node bookkeeping.
 * Every track goes through ltSample29; nothing here reads the DOM, a clock or Math.random.
 */
import type { ReviewedPose, ReviewedPoseFrame } from '../lower-third-29';
import { reviewedLowerThird } from '../lower-third-29';
import { WORD_CROSSFADE_29, type LifecycleTrack } from '../lower-third-lifecycle-core-29';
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
  type LtRect29,
} from './contract';

/** LT-ANIMATION-LIFECYCLES-29.json sha256 for the whole file (item hashes are on each item). */
export const LCB_JSON_SHA256 = '4814054aa40c917cbd6bb4fafea5f66968ea94febef63633b7781ca3e64f2f7e';

/** JSON wordCrossfade (identical in all four items): the outgoing and incoming word runs, opacity only. */
export const LCB_WORDS_FROM: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: 300, value: 1 },
  { atMs: 600, value: 0 },
];
export const LCB_WORDS_TO: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 300, value: 0 },
  { atMs: 560, value: 1 },
];
/** JSON calm: takeover crossfade 250 ms, loop period 24000 ms, loop opacity at most 0.1, no word tracks. */
export const LCB_CALM_TAKEOVER_MS = 250;
export const LCB_CALM_OUT_MS = 180;
export const LCB_CALM_LOOP_MS = 24000;
export const LCB_CALM_LOOP_OPACITY_MAX = 0.1;
export const LCB_BOLD_TAKEOVER_MS = 600;
export const LCB_BOLD_LOOP_MS = 12000;
/** JSON wordCrossfade.matraPaddingEm: the opaque word ground is padded by this many em. */
export const LCB_GROUND_PAD_EM = 0.35;

/** NOT AUTHORED: the outgoing words fade over the out's first key (189 ms); the JSON only says "opacity changes". */
export const LCB_OUT_WORD_FADE_MS = 189;
/**
 * NOT AUTHORED: peak opacity of the bold on-air loop highlight. Decision D1 (lead, under the owner's delegation,
 * 15 Dec): every lifecycle's bold loop peaks at the JSON's loopOpacityMax (0.1), the one shared core constant.
 */
export const LCB_LOOP_PEAK_BOLD = WORD_CROSSFADE_29.loopOpacityMax;
/** NOT AUTHORED: width of a loop highlight stroke in authored 1080p px. */
export const LCB_TRACE_PX = 3;

const OUT_WORDS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: LCB_OUT_WORD_FADE_MS, value: 0 },
];
const CALM_OUT: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: LCB_CALM_OUT_MS, value: 0 },
];

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const pct = (n: number) => `${(100 * n).toFixed(3)}%`;

/** A band-pixel offset from this band's own place. */
export interface LcbAt {
  readonly x: number;
  readonly y: number;
}
const HOME: LcbAt = { x: 0, y: 0 };
/**
 * Takeover (sc-ltv2, D3): how far the outgoing band (ctx.from: its top-left in this band's pixels, absent 0, 0) is
 * drawn off this band's own place, carried home as the takeover track goes 0 -> 1. An outgoing part placed from this
 * band's own geometry adds it, so the takeover starts where the outgoing band is. No outgoing band, or one at 0, 0:
 * exactly 0, 0.
 */
export function fromAt(ctx: LtMotionContext29, value: number): LcbAt {
  const k = 1 - clamp01(value);
  const x = ctx.from?.x ?? 0;
  const y = ctx.from?.y ?? 0;
  return k > 0 && (x !== 0 || y !== 0) ? { x: x * k, y: y * k } : HOME;
}

/** A rw5 spec track -> contract keys. */
export const keysOf = (track: LifecycleTrack): LtKey29[] =>
  track.keys.map(([atMs, value]) => ({ atMs, value }));

/** The opaque ground behind one text line, padded by the JSON's matra padding. */
export function lineGround(box: LtBox29, i: number): LtRect | null {
  const line = box.lines[i];
  if (!line) return null;
  const pad = LCB_GROUND_PAD_EM * line.rect.height;
  return {
    x: line.rect.x - pad,
    y: line.rect.y - pad,
    width: line.rect.width + 2 * pad,
    height: line.rect.height + 2 * pad,
  };
}
type LtRect = LtRect29;

/**
 * The part of `rect` that a ground scaled about the band's left edge (right edge at `panelRight`) no longer covers.
 * Used so an opaque word ground and the draining native panel never double up (no brightness pop).
 */
export function uncovered(rect: LtRect, panelRight: number): { x: number; width: number } {
  const x = Math.max(rect.x, panelRight);
  return { x, width: Math.max(0, rect.x + rect.width - x) };
}

export interface LcbGeom {
  readonly panel?: ReviewedPose;
  readonly accent?: ReviewedPose;
  readonly flare?: ReviewedPose;
  readonly nodes?: readonly LtNodeFrame29[];
  /** Takeover only: the native faces' share of the outgoing look's colour (LtMotionFrame29.nativeFromInk). */
  readonly inks?: LtMotionFrame29['nativeFromInk'];
}
export interface LcbDash {
  readonly id: string;
  /** Fractions of the node's path. */
  readonly from: number;
  readonly to: number;
}
export interface LcbDef {
  readonly id: string;
  readonly sha256: string;
  readonly out: readonly LtKey29[];
  readonly takeover: readonly LtKey29[];
  readonly loop: readonly LtKey29[];
  scene(ctx: LtMotionContext29): readonly LtNode29[];
  /** Bold out. value = the JSON out track; wordOp = the outgoing words' opacity. */
  outGeom(value: number, wordOp: number, ctx: LtMotionContext29, rest: ReviewedPoseFrame): LcbGeom;
  /** Bold takeover. value = the JSON takeover track. */
  takeoverGeom(value: number, ctx: LtMotionContext29, rest: ReviewedPoseFrame): LcbGeom;
  /** Loop dashes for the sampled loop value (0..1..0). */
  loopDashes(value: number, ctx: LtMotionContext29): readonly LcbDash[];
}

const restCache = new Map<string, ReviewedPoseFrame>();
/** The retained native entry's landed frame (its pose at progress 1). */
export function restFrame(id: string): ReviewedPoseFrame {
  const cached = restCache.get(id);
  if (cached) return cached;
  const item = reviewedLowerThird(id);
  if (!item) throw new Error(`No reviewed lower third: ${id}`);
  const full = item.pose(1);
  const rest: ReviewedPoseFrame = {
    ...(full.panel && { panel: full.panel }),
    ...(full.accent && { accent: full.accent }),
    ...(full.flare && { flare: full.flare }),
    ...(full.name && { name: full.name }),
    ...(full.role && { role: full.role }),
  };
  restCache.set(id, rest);
  return rest;
}
const withOp = (pose: ReviewedPose | undefined, op: number): ReviewedPose => ({ ...pose, op });

function native(rest: ReviewedPoseFrame, geom: LcbGeom, nameOp: number, roleOp: number): ReviewedPoseFrame {
  const merge = (a: ReviewedPose | undefined, b: ReviewedPose | undefined) =>
    a || b ? { ...a, ...b } : undefined;
  const panel = merge(rest.panel, geom.panel);
  const accent = merge(rest.accent, geom.accent);
  const flare = merge(rest.flare, geom.flare);
  return {
    ...(panel && { panel }),
    ...(accent && { accent }),
    ...(flare && { flare }),
    name: withOp(rest.name, nameOp),
    role: withOp(rest.role, roleOp),
  };
}

/**
 * The native panel, accent and flare moved by `at` band px (pose x/y are authored px: band px / px): in a takeover
 * they stand, at the first frame, for the outgoing band's. A zero move adds no key.
 */
function facesAt(frame: ReviewedPoseFrame, at: LcbAt, px: number): ReviewedPoseFrame {
  if (at.x === 0 && at.y === 0) return frame;
  const move = (pose: ReviewedPose | undefined): ReviewedPose | undefined =>
    pose && {
      ...pose,
      ...(at.x !== 0 && { x: (pose.x ?? 0) + at.x / px }),
      ...(at.y !== 0 && { y: (pose.y ?? 0) + at.y / px }),
    };
  const panel = move(frame.panel);
  const accent = move(frame.accent);
  const flare = move(frame.flare);
  return { ...frame, ...(panel && { panel }), ...(accent && { accent }), ...(flare && { flare }) };
}

/**
 * Scene ids per item, then per measured band. Per item first: the four items share this kit, and the view keeps
 * one band object while its measure is unchanged, so a band alone would hand one item another item's ids.
 */
const idCache = new WeakMap<LcbDef, WeakMap<LtBox29, readonly string[]>>();
function nodeFrames(def: LcbDef, ctx: LtMotionContext29, shown: readonly LtNodeFrame29[]): LtNodeFrame29[] {
  let byBox = idCache.get(def);
  if (!byBox) {
    byBox = new WeakMap();
    idCache.set(def, byBox);
  }
  let ids = byBox.get(ctx.box);
  if (!ids || ids.length === 0) {
    ids = def.scene(ctx).map((n) => n.id);
    byBox.set(ctx.box, ids);
  }
  const have = new Set(shown.map((n) => n.id));
  return [...shown, ...ids.filter((id) => !have.has(id)).map((id) => ({ id, opacity: 0 }))];
}

function landed(def: LcbDef, ctx: LtMotionContext29, fromWords?: number): LtMotionFrame29 {
  const rest = restFrame(def.id);
  return {
    native: native(rest, {}, 1, 1),
    nodes: nodeFrames(def, ctx, []),
    ...(fromWords !== undefined && { fromWords }),
  };
}

/** Calm and reduced out: nothing moves, the whole item fades (a cut is the instant version of this). */
function fadeOut(def: LcbDef, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const rest = restFrame(def.id);
  const f = ctx.reduced ? 0 : ltSample29(CALM_OUT, ms);
  const dim = (pose: ReviewedPose | undefined) => (pose ? { ...pose, op: (pose.op ?? 1) * f } : undefined);
  const panel = dim(rest.panel);
  const accent = dim(rest.accent);
  const flare = dim(rest.flare);
  return {
    native: {
      ...(panel && { panel }),
      ...(accent && { accent }),
      ...(flare && { flare }),
      name: withOp(rest.name, f),
      role: withOp(rest.role, f),
    },
    nodes: nodeFrames(def, ctx, []),
  };
}

export function lcbFrame(
  def: LcbDef,
  phase: LtMotionPhase29,
  ms: number,
  ctx: LtMotionContext29,
): LtMotionFrame29 {
  const rest = restFrame(def.id);
  const calm = ctx.movement === 'calm';
  if (phase === 'out') {
    if (calm || ctx.reduced) return fadeOut(def, ms, ctx);
    const wordOp = ltSample29(OUT_WORDS, ms);
    const geom = def.outGeom(ltSample29(def.out, ms), wordOp, ctx, rest);
    return {
      native: native(rest, geom, wordOp, wordOp),
      nodes: nodeFrames(def, ctx, geom.nodes ?? []),
    };
  }
  if (phase === 'takeover') {
    if (ctx.reduced) return landed(def, ctx, 0);
    if (calm) {
      // The item's own calm rule: a plain crossfade of the words over 250 ms; the ornament does not morph.
      const at = (ms * LCB_BOLD_TAKEOVER_MS) / LCB_CALM_TAKEOVER_MS;
      const to = ltSample29(LCB_WORDS_TO, at);
      return {
        native: native(rest, {}, to, to),
        nodes: nodeFrames(def, ctx, []),
        fromWords: ltSample29(LCB_WORDS_FROM, at),
      };
    }
    const value = ltSample29(def.takeover, ms);
    const geom = def.takeoverGeom(value, ctx, rest);
    const to = ltSample29(LCB_WORDS_TO, ms);
    return {
      // The native faces start where the outgoing band is drawn and are carried home with the takeover track.
      native: facesAt(native(rest, geom, to, to), fromAt(ctx, value), ctx.box.px > 0 ? ctx.box.px : 1),
      nodes: nodeFrames(def, ctx, geom.nodes ?? []),
      fromWords: ltSample29(LCB_WORDS_FROM, ms),
      ...(geom.inks && { nativeFromInk: geom.inks }),
    };
  }
  if (phase === 'still') {
    if (ctx.reduced) return landed(def, ctx);
    const period = calm ? LCB_CALM_LOOP_MS : LCB_BOLD_LOOP_MS;
    const peak = calm ? LCB_CALM_LOOP_OPACITY_MAX : LCB_LOOP_PEAK_BOLD;
    // calm doubles the period: the same authored track, stretched
    const t = (ltLoopMs29(ms, period) * LCB_BOLD_LOOP_MS) / period;
    const value = ltSample29(def.loop, t);
    // the highlight is lit on the way out (first half of the period) and returns unseen (JSON loop idea)
    const forward = t < (def.loop[1]?.atMs ?? 0);
    const opacity = forward ? peak * Math.min(1, value * 8, (1 - value) * 8) : 0;
    const dashes: LtNodeFrame29[] = def.loopDashes(value, ctx).map((d) => ({
      id: d.id,
      opacity,
      dashArray: `${(d.to - d.from).toFixed(5)} 2`,
      dashOffset: -d.from,
    }));
    return { native: native(rest, {}, 1, 1), nodes: nodeFrames(def, ctx, dashes) };
  }
  return {};
}

export function lcbMotion(def: LcbDef): LtMotion29 {
  const item = reviewedLowerThird(def.id);
  if (!item) throw new Error(`No reviewed lower third: ${def.id}`);
  return {
    id: def.id,
    kind: 'lifecycle',
    sha256: def.sha256,
    owns: ['out', 'still', 'takeover'],
    inMs: item.inMs,
    outMs: keyEnd(def.out),
    takeoverMs: keyEnd(def.takeover),
    loopMs: keyEnd(def.loop),
    scene: (ctx) => def.scene(ctx),
    frame: (phase, ms, ctx) => lcbFrame(def, phase, ms, ctx),
  };
}
const keyEnd = (keys: readonly LtKey29[]) => keys[keys.length - 1]?.atMs ?? 0;

export function registerLcb(def: LcbDef): LtMotion29 {
  const motion = lcbMotion(def);
  registerLtMotion29(motion);
  return motion;
}
