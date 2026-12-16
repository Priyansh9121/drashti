/**
 * Shared plumbing for the four lifecycle motions of builder m29-lca (hairline-centre, double-hairline,
 * tab-pop-slide, split-meet). Each item supplies its geometry; this file owns phases, calm, reduced, the word
 * tracks and the node bookkeeping. Pure: no DOM, clock or Math.random.
 */
import { reviewedLowerThird, type ReviewedPose, type ReviewedPoseFrame } from '../lower-third-29';
import { WORD_CROSSFADE_29 } from '../lower-third-lifecycle-core-29';
import {
  ltLoopMs29,
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtNode29,
  type LtNodeFrame29,
  type LtNodePaint29,
  type LtRect29,
} from './contract';

export const LCA_SHA_29 = '4814054aa40c917c';
/** Bold lengths (the JSON's out / takeover durations and loop period). */
export const LCA_OUT_MS = 420;
export const LCA_TAKEOVER_MS = 600;
export const LCA_LOOP_MS = 12000;
/** Calm lengths: approved 180 out, the JSON's calm takeoverMs 250 and calm loopPeriodMs 24000. */
export const LCA_CALM_OUT_MS = 180;
export const LCA_CALM_TAKEOVER_MS = 250;
export const LCA_CALM_LOOP_MS = 24000;
/** The JSON's calm.loopOpacityMax. */
export const LCA_CALM_LOOP_OPACITY = 0.1;
/**
 * NOT IN THE JSON: bold loop highlights are "dim" only. Decision D1 (lead, under the owner's delegation, 15 Dec):
 * every lifecycle's bold loop peaks at the JSON's loopOpacityMax (0.1), the one shared core constant.
 */
export const LCA_BOLD_LOOP_OPACITY = WORD_CROSSFADE_29.loopOpacityMax;
/**
 * NOT IN THE JSON: out has no word track. Decision D2 (lead, under the owner's delegation, 15 Dec): the bold words
 * fade 1 -> 0 over the out track's first key (189 ms in all four items), as in every other lifecycle kit, so the
 * words clear first and the ornament finishes the exit alone.
 */
export const LCA_OUT_WORD_FADE_MS = 189;
export const LCA_OUT_WORD_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: LCA_OUT_WORD_FADE_MS, value: 0 },
];
/**
 * NOT IN THE JSON: calm (the bold out squeezed into 180 ms) and reduced keep the whole-out fade as built, so calm words
 * clear across the whole 180 ms like every other lifecycle's calm out, and reduced fades words and grounds together.
 */
export const LCA_OUT_FADE_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: LCA_OUT_MS, value: 0 },
];
/** NOT IN THE JSON: an out ground that is not on air at rest eases in over this many ms (no pop). */
export const LCA_GROUND_IN_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 60, value: 1 },
];
/** The JSON's shared word crossfade (identical in all four items). */
export const LCA_WORDS_FROM: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: 300, value: 1 },
  { atMs: 600, value: 0 },
];
export const LCA_WORDS_TO: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 300, value: 0 },
  { atMs: 560, value: 1 },
];
/** The reviewed 'line' ornament's own 3 px (lower-third-29.css). */
export const LCA_LINE_PX = 3;

export const keys = (pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));
const fin = (n: number, fallback = 0) => (Number.isFinite(n) ? n : fallback);
export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Band-pixel geometry of one measured band, derived only from LtBox29. */
export interface LcaGeo {
  /**
   * The band's top-left in the incoming band's pixels: 0, 0 for this item's own band; an outgoing band (ctx.from)
   * carries its x, y here (its line rects already do), so a size taken from a rect subtracts it.
   */
  readonly ox: number;
  readonly oy: number;
  readonly W: number;
  readonly H: number;
  readonly px: number;
  readonly nameR: LtRect29;
  readonly roleR: LtRect29;
  /** The reviewed 'line' kind follows the name line: left, right, top = name bottom, 3 px tall. */
  readonly lineX0: number;
  readonly lineX1: number;
  readonly lineY: number;
  readonly t: number;
  /** Centre of the line. */
  readonly lineYc: number;
  /** Horizontal seam between the name row and the role row. */
  readonly split: number;
  readonly nameW: number;
  readonly roleW: number;
}
export function lcaGeo(box: LtBox29): LcaGeo {
  const W = Math.max(1, fin(box.width, 1));
  const H = Math.max(1, fin(box.height, 1));
  const px = box.px > 0 ? box.px : H / 1080;
  const ox = box.x ?? 0;
  const oy = box.y ?? 0;
  const fallback: LtRect29 = { x: ox, y: oy, width: W, height: H / 2 };
  const nameR = box.lines[0]?.rect ?? fallback;
  const roleR = box.lines[1]?.rect ?? nameR;
  const t = LCA_LINE_PX * px;
  const lineY = nameR.y + nameR.height;
  const split = box.lines[1] ? (nameR.y + nameR.height + roleR.y) / 2 : oy + H / 2;
  // The grounds' widths are measured from the band's own left edge (an outgoing band's rects carry its ox).
  const pad = Math.max(0, nameR.x - ox);
  return {
    ox,
    oy,
    W,
    H,
    px,
    nameR,
    roleR,
    lineX0: nameR.x,
    lineX1: nameR.x + nameR.width,
    lineY,
    t,
    lineYc: lineY + t / 2,
    split,
    nameW: Math.min(W, nameR.x - ox + nameR.width + pad),
    roleW: Math.min(W, roleR.x - ox + roleR.width + pad),
  };
}

/** A band-pixel offset from this band's own place. */
export interface LcaAt {
  readonly x: number;
  readonly y: number;
}
export const LCA_HOME: LcaAt = { x: 0, y: 0 };
/**
 * Takeover (sc-ltv2, D3): how far the outgoing band (ctx.from) is drawn off this band's own place, carried home as
 * the morph value v goes 0 -> 1. An outgoing part placed from this band's own geometry adds it, so the takeover
 * starts where the outgoing band is; a part built from the outgoing band's rects already stands there. No outgoing
 * band, or one at 0, 0: exactly 0, 0.
 */
export function lcaFromAt(from: LcaGeo | undefined, v: number): LcaAt {
  const k = 1 - clamp01(v);
  return from && k > 0 && (from.ox !== 0 || from.oy !== 0) ? { x: from.ox * k, y: from.oy * k } : LCA_HOME;
}

/** A native pose moved by `at` band px (pose x/y are authored px: band px / px); a zero move adds no key. */
export function lcaPoseAt(pose: ReviewedPose, at: LcaAt, px: number): ReviewedPose {
  return {
    ...pose,
    ...(at.x !== 0 && { x: (pose.x ?? 0) + at.x / px }),
    ...(at.y !== 0 && { y: (pose.y ?? 0) + at.y / px }),
  };
}

/**
 * Takeover (D3): a native panel, accent or flare that the item's takeover leaves out is the reviewed item's own landed
 * pose, and stands at the first frame for the outgoing band's; while the outgoing band is drawn off this band's own
 * place it is given as that pose moved by `at`. Home (or a face that is not on air): the piece as it is.
 */
function lcaLandedFacesAt(id: string, piece: LcaPiece, at: LcaAt, px: number): LcaPiece {
  if (at.x === 0 && at.y === 0) return piece;
  const own = reviewedLowerThird(id)?.pose(1, null);
  const moved: ReviewedPoseFrame = {};
  for (const face of ['panel', 'accent', 'flare'] as const) {
    const pose = own?.[face];
    if (pose && !piece.native?.[face] && (pose.op ?? 1) > 0) moved[face] = lcaPoseAt(pose, at, px);
  }
  return Object.keys(moved).length > 0 ? { ...piece, native: { ...moved, ...piece.native } } : piece;
}

/** The reviewed item's own landed opacities (panel/accent/flare), so an out never pops a ground that is not on air. */
export function lcaLanded(id: string): {
  readonly panel: number;
  readonly accent: number;
  readonly flare: number;
} {
  const pose: ReviewedPoseFrame | undefined = reviewedLowerThird(id)?.pose(1, null);
  return { panel: pose?.panel?.op ?? 1, accent: pose?.accent?.op ?? 1, flare: pose?.flare?.op ?? 1 };
}

/**
 * Native line pose that carries the outgoing line onto this one: authored px (the pose multiplies by px), scaling
 * about the left edge. No outgoing band: identity.
 */
export function lcaLineMorph(
  g: LcaGeo,
  from: LcaGeo | undefined,
  v: number,
): { x: number; y: number; sx: number; org: string } {
  if (!from) return { x: 0, y: 0, sx: 1, org: '0% 50%' };
  const k = 1 - v;
  const own = Math.max(1e-6, g.lineX1 - g.lineX0);
  const was = Math.max(1e-6, from.lineX1 - from.lineX0);
  return {
    x: ((from.lineX0 - g.lineX0) * k) / g.px,
    y: ((from.lineYc - g.lineYc) * k) / g.px,
    sx: lerp(was / own, 1, v),
    org: '0% 50%',
  };
}

/** A stroked part's dash: from/to are fractions of the stroke (pathLength = 1). */
export function lcaDash(from: number, to: number, opacity: number): LtNodePaint29 {
  return { dashArray: `${fin(Math.max(0, to - from)).toFixed(5)} 2`, dashOffset: -from, opacity };
}
/** The dim triangular fade of a loop highlight (0 at both ends of its travel). */
export const lcaDashFade = (v: number, max: number) => max * Math.min(1, v * 8, (1 - v) * 8);

/** What one phase of an item paints. */
export interface LcaPiece {
  readonly native?: ReviewedPoseFrame;
  readonly nodes?: readonly LtNodeFrame29[];
  /** Takeover only: the native faces' share of the outgoing look's colour (LtMotionFrame29.nativeFromInk). */
  readonly inks?: LtMotionFrame29['nativeFromInk'];
}
export interface LcaTakeover {
  /** Geometry progress (the JSON track), 1 for a calm crossfade or a reduced cut. */
  readonly v: number;
  /** Incoming-ground opacity: 1, or the incoming word track for a calm crossfade. */
  readonly fade: number;
  /** A cut (reduced): the landed frame, nothing animates. */
  readonly cut: boolean;
}
export interface LcaItem {
  readonly id: string;
  readonly outKeys: readonly LtKey29[];
  readonly takeoverKeys: readonly LtKey29[];
  readonly loopKeys: readonly LtKey29[];
  scene(g: LcaGeo, ctx: LtMotionContext29): readonly LtNode29[];
  /** v = out track, t = ms into the bold-length out, wo = word opacity. */
  out(v: number, t: number, wo: number, g: LcaGeo, landed: ReturnType<typeof lcaLanded>): LcaPiece;
  takeover(
    tk: LcaTakeover,
    g: LcaGeo,
    from: LcaGeo | undefined,
    landed: ReturnType<typeof lcaLanded>,
  ): LcaPiece;
  /** v = the loop track (0 -> 1 -> 0), dim = the loop peak opacity. */
  loop(v: number, dim: number, g: LcaGeo): LcaPiece;
}

export function makeLcaMotion(item: LcaItem, sha256: string): LtMotion29 {
  const ids = (ctx: LtMotionContext29) => item.scene(lcaGeo(ctx.box), ctx).map((n) => n.id);
  const finish = (ctx: LtMotionContext29, piece: LcaPiece, words: ReviewedPoseFrame) => {
    const painted = new Map((piece.nodes ?? []).map((n) => [n.id, n] as const));
    const nodes = ids(ctx).map((id) => painted.get(id) ?? { id, opacity: 0 });
    return { native: { ...piece.native, ...words }, nodes };
  };
  const motion: LtMotion29 = {
    id: item.id,
    kind: 'lifecycle',
    sha256,
    owns: ['out', 'still', 'takeover'],
    inMs: reviewedLowerThird(item.id)?.inMs ?? 0,
    outMs: LCA_OUT_MS,
    takeoverMs: LCA_TAKEOVER_MS,
    loopMs: LCA_LOOP_MS,
    scene: (ctx) => item.scene(lcaGeo(ctx.box), ctx),
    frame: (phase, ms, ctx) => {
      const g = lcaGeo(ctx.box);
      const calm = ctx.movement === 'calm';
      const landed = lcaLanded(item.id);
      if (phase === 'out') {
        const t = calm ? (ms * LCA_OUT_MS) / LCA_CALM_OUT_MS : ms;
        const wo = ltSample29(calm || ctx.reduced ? LCA_OUT_FADE_KEYS : LCA_OUT_WORD_KEYS, t);
        if (ctx.reduced) {
          // Reduced: landed frame, then the words and grounds simply fade; no geometry.
          const faded = (op: number): ReviewedPose => ({ op: op * wo });
          return finish(
            ctx,
            {
              native: {
                panel: faded(landed.panel),
                accent: faded(landed.accent),
                flare: faded(landed.flare),
              },
            },
            { name: { op: wo }, role: { op: wo } },
          );
        }
        const piece = item.out(ltSample29(item.outKeys, t), t, wo, g, landed);
        return finish(ctx, piece, { name: { op: wo }, role: { op: wo } });
      }
      if (phase === 'takeover') {
        const t = calm ? (ms * LCA_TAKEOVER_MS) / LCA_CALM_TAKEOVER_MS : ms;
        const to = ctx.reduced ? 1 : ltSample29(LCA_WORDS_TO, t);
        const out = ctx.reduced ? 0 : ltSample29(LCA_WORDS_FROM, t);
        const from = ctx.from ? lcaGeo(ctx.from) : undefined;
        const cut = ctx.reduced;
        const v = cut || calm ? 1 : ltSample29(item.takeoverKeys, t);
        const fade = calm && !cut ? to : 1;
        const piece = lcaLandedFacesAt(
          item.id,
          item.takeover({ v, fade, cut }, g, from, landed),
          lcaFromAt(from, v),
          g.px,
        );
        return {
          ...finish(ctx, piece, { name: { op: to }, role: { op: to } }),
          fromWords: out,
          ...(piece.inks && !cut && !calm && { nativeFromInk: piece.inks }),
        };
      }
      if (phase === 'still') {
        if (ctx.reduced) return finish(ctx, {}, {});
        const period = calm ? LCA_CALM_LOOP_MS : LCA_LOOP_MS;
        const at = (ltLoopMs29(ms, period) * LCA_LOOP_MS) / period;
        const v = ltSample29(item.loopKeys, at);
        return finish(ctx, item.loop(v, calm ? LCA_CALM_LOOP_OPACITY : LCA_BOLD_LOOP_OPACITY, g), {});
      }
      return {};
    },
  };
  return motion;
}

export function registerLca(item: LcaItem, sha256: string): LtMotion29 {
  const motion = makeLcaMotion(item, sha256);
  registerLtMotion29(motion);
  return motion;
}
