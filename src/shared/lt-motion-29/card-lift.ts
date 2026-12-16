/**
 * card-lift (lifecycle): keeps its approved native 'in'; owns out / still / takeover.
 * LT-ANIMATION-LIFECYCLES-29.json item card-lift, sha256 1ecf51eb…; ops lowerEdgeFold / elevationLineMorph /
 * elevationEdgeHighlight. Words stay native and only change opacity; the overlay draws edges, the fold's accent,
 * the foot, the elevation line, the reflection and the words' independent grounds.
 */
import { reviewedLowerThird, type ReviewedPoseFrame } from '../lower-third-29';
import {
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
import {
  LND_CALM_OUT_KEYS,
  LND_LOOP_OPACITY_MAX,
  LND_WORDS_FROM_KEYS,
  LND_WORDS_TO_KEYS,
  calmKeys,
  clamp01,
  lerp,
  loopTrackMs,
  nameRect,
  outgoing,
  polygon,
  roleRect,
  wordGround,
} from './lifecycle-lnd-29';
import { ltOutFromLoop29 } from './out-from-loop';

const ID = 'card-lift';
const reviewed = reviewedLowerThird(ID);
if (!reviewed) throw new Error(`card-lift: no reviewed entry`);

export const CARD_LIFT_SHA256 = '1ecf51ebd21847f597458aad53f3c967b43a62fdb8a1e7a50a106d2c3c1fded6';
export const CARD_LIFT_OPS = {
  out: 'lowerEdgeFold',
  takeover: 'elevationLineMorph',
  loop: 'elevationEdgeHighlight',
} as const;
/** out.tracks[0] (accent+panel.lowerEdge, lowerEdgeFold), verbatim. */
export const CARD_LIFT_OUT_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.76 },
  { atMs: 420, value: 1 },
];
/** takeover.tracks[0] (shared.lowerEdge+to.panel, elevationLineMorph), verbatim. */
export const CARD_LIFT_TAKEOVER_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 270, value: 0.8 },
  { atMs: 600, value: 1 },
];
/** loop.tracks[0] (panel.lowerEdge, elevationEdgeHighlight), verbatim. */
export const CARD_LIFT_LOOP_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 6000, value: 1 },
  { atMs: 12000, value: 0 },
];
export const CARD_LIFT_OUT_MS = 420;
export const CARD_LIFT_TAKEOVER_MS = 600;
export const CARD_LIFT_LOOP_MS = 12000;

/** The fold is flat at the out track's middle key value (0.76 at 189 ms); the rest of the track dissolves the foot. */
export const CARD_LIFT_FOLD_FLAT_VALUE = 0.76;
/** The incoming line is full length, and the incoming ground opaque, at the takeover's middle key (0.8 at 270 ms). */
export const CARD_LIFT_LINE_FULL_VALUE = 0.8;
/** takeover idea: "the new ground rises no more than12px" (1080p px; the native y is in 1080p px). */
export const CARD_LIFT_GROUND_RISE_PX1080 = 12;

// ---- Values NOT in the JSON (owner's look) ----
/** Flat = the card lies on its lower edge: a quarter turn back about that edge. */
export const CARD_LIFT_FOLD_MAX_DEG = 90;
/**
 * Perspective distance of the fold, in band px: the reviewed hinge's own perspective(1200px)
 * (lower-third-29-frame.ts reviewedPose rx), so the native panel's rx fold and the projected overlay agree.
 */
export const CARD_LIFT_PERSPECTIVE_PX = 1200;
/** Height of the flat foot (the card's lower edge face once it lies flat), 1080p px. */
export const CARD_LIFT_FOOT_PX1080 = 6;
/** Thickness of the lower elevation line, 1080p px: the 'under' accent's own 5px (lower-third-29.css). */
export const CARD_LIFT_EDGE_PX1080 = 5;
/** The native 'under' accent's height (lower-third-29.css [data-lt29-kind^='under']), 1080p px. */
export const CARD_LIFT_ACCENT_PX1080 = 5;
/** Length of the travelling reflection, as a share of the lower edge. */
export const CARD_LIFT_REFLECTION_SHARE = 0.12;
/** Slant of the reflection streak: its top edge leads its bottom edge by this many edge thicknesses. */
export const CARD_LIFT_REFLECTION_SLANT = 1;
/** out: the words clear (opacity only) by the fold's flat key; "the foot dissolves" after. Times from the out track. */
export const CARD_LIFT_OUT_WORD_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: 189, value: 0 },
];

const landed: ReviewedPoseFrame = reviewed.pose(1);
type NativeSlot = 'panel' | 'accent' | 'flare' | 'name' | 'role';

/** The native 'under' accent: under the name line, across its box, 5px tall (lower-third-29.css). */
function accentRect(box: LtBox29): LtRect29 {
  const name = nameRect(box);
  return {
    x: name.x,
    y: name.y + name.height,
    width: name.width,
    height: CARD_LIFT_ACCENT_PX1080 * box.px,
  };
}

/** A band point folded back by `rad` about the band's lower edge, seen through CSS perspective (origin 50% 100%). */
function fold(box: LtBox29, x: number, y: number, rad: number): readonly [number, number] {
  const cx = box.width / 2;
  const up = box.height - y;
  const w = 1 + (up * Math.sin(rad)) / CARD_LIFT_PERSPECTIVE_PX;
  return [cx + (x - cx) / w, box.height - (up * Math.cos(rad)) / w];
}
function foldedRect(box: LtBox29, r: LtRect29, rad: number): string {
  const r1 = r.x + r.width;
  const b = r.y + r.height;
  return polygon([
    fold(box, r.x, r.y, rad),
    fold(box, r1, r.y, rad),
    fold(box, r1, b, rad),
    fold(box, r.x, b, rad),
  ]);
}
function foot(box: LtBox29, height: number): string {
  const top = box.height - height;
  return polygon([
    [0, top],
    [box.width, top],
    [box.width, box.height],
    [0, box.height],
  ]);
}
/** A slanted reflection streak centred at `at` (0..1) along the lower edge band, kept inside the band. */
function reflection(box: LtBox29, at: number): string {
  const t = CARD_LIFT_EDGE_PX1080 * box.px;
  const length = CARD_LIFT_REFLECTION_SHARE * box.width;
  const slant = (CARD_LIFT_REFLECTION_SLANT * t) / 2;
  const half = length / 2;
  const c = lerp(half + slant, box.width - half - slant, at);
  const top = box.height - t;
  return polygon([
    [c - half + slant, top],
    [c + half + slant, top],
    [c + half - slant, box.height],
    [c - half - slant, box.height],
  ]);
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const role = roleRect(box);
  const ground = (id: string, line: LtRect29): LtNode29 => {
    const g = wordGround(line, box);
    return {
      id,
      part: 'words.ground',
      kind: 'rect',
      fill: 'ground',
      rest: { opacity: 0, x: g.x, y: g.y, width: g.width, height: g.height },
    };
  };
  const edge = CARD_LIFT_EDGE_PX1080 * box.px;
  return [
    ground('ground-name', nameRect(box)),
    ...(role ? [ground('ground-role', role)] : []),
    {
      id: 'accent-fold',
      part: 'accent',
      kind: 'polygon',
      fill: 'accent',
      rest: { opacity: 0, points: foldedRect(box, accentRect(box), 0) },
    },
    {
      id: 'foot',
      part: 'panel.lowerEdge',
      kind: 'polygon',
      fill: 'accent',
      rest: { opacity: 0, points: foot(box, 0) },
    },
    {
      id: 'elevation',
      part: 'shared.lowerEdge',
      kind: 'rect',
      fill: 'accent',
      rest: { opacity: 0, x: 0, y: box.height - edge, width: box.width, height: edge },
    },
    {
      id: 'reflection',
      part: 'panel.lowerEdge',
      kind: 'polygon',
      fill: 'text',
      rest: { opacity: 0, points: reflection(box, 0) },
    },
  ];
}

/** Every scene node at its rest paint, then the given overrides. */
function paint(ctx: LtMotionContext29, more: Readonly<Record<string, LtNodeFrame29>> = {}): LtNodeFrame29[] {
  return scene(ctx).map((node) => more[node.id] ?? { id: node.id, ...node.rest });
}
/** The landed native faces with these opacities (and any extra pose fields). */
function native(op: Partial<Record<NativeSlot, number>>, extra: ReviewedPoseFrame = {}): ReviewedPoseFrame {
  const pose = (slot: NativeSlot) => ({
    ...landed[slot],
    ...extra[slot],
    op: op[slot] ?? (slot === 'flare' ? 0 : 1),
  });
  return {
    panel: pose('panel'),
    accent: pose('accent'),
    flare: pose('flare'),
    name: pose('name'),
    role: pose('role'),
  };
}

/** lowerEdgeFold: words clear on their own grounds while the card folds back flat onto its lower edge; the foot dissolves. */
function out(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced) return { native: native({ panel: 0, accent: 0, name: 0, role: 0 }), nodes: paint(ctx) };
  if (ctx.movement === 'calm') {
    const a = ltSample29(LND_CALM_OUT_KEYS, ms);
    return { native: native({ panel: a, accent: a, name: a, role: a }), nodes: paint(ctx) };
  }
  const { box } = ctx;
  const f = ltSample29(CARD_LIFT_OUT_KEYS, ms);
  const folded = clamp01(f / CARD_LIFT_FOLD_FLAT_VALUE);
  const dissolve = clamp01((f - CARD_LIFT_FOLD_FLAT_VALUE) / (1 - CARD_LIFT_FOLD_FLAT_VALUE));
  const deg = CARD_LIFT_FOLD_MAX_DEG * folded;
  const rad = (deg * Math.PI) / 180;
  const words = ltSample29(CARD_LIFT_OUT_WORD_KEYS, ms);
  const left = 1 - dissolve;
  const ground = (id: string): LtNodeFrame29 => ({ id, opacity: words });
  return {
    native: native(
      { panel: left, accent: 0, name: words, role: words },
      { panel: { rx: deg, org: '50% 100%' } },
    ),
    nodes: paint(ctx, {
      'ground-name': ground('ground-name'),
      'ground-role': ground('ground-role'),
      'accent-fold': { id: 'accent-fold', opacity: left, points: foldedRect(box, accentRect(box), rad) },
      foot: {
        id: 'foot',
        opacity: left,
        points: foot(box, CARD_LIFT_FOOT_PX1080 * box.px * Math.sin(rad)),
      },
    }),
  };
}

/**
 * elevationLineMorph: the lower edge both bands stand on keeps one elevation line, which lengthens from the
 * outgoing band's width to this one's (done at the 0.8 key) and then thins into the settled card's edge; the new
 * ground rises at most 12px onto it and is opaque before its words start (300 ms). Word faces never move.
 */
function takeover(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced) return { native: native({}), nodes: paint(ctx), fromWords: 0 };
  if (ctx.movement === 'calm') {
    const to = ltSample29(calmKeys(LND_WORDS_TO_KEYS), ms);
    return {
      native: native({ panel: to, accent: to, name: to, role: to }),
      nodes: paint(ctx),
      fromWords: ltSample29(calmKeys(LND_WORDS_FROM_KEYS), ms),
    };
  }
  const { box } = ctx;
  const v = ltSample29(CARD_LIFT_TAKEOVER_KEYS, ms);
  const grow = clamp01(v / CARD_LIFT_LINE_FULL_VALUE);
  const settle = clamp01((v - CARD_LIFT_LINE_FULL_VALUE) / (1 - CARD_LIFT_LINE_FULL_VALUE));
  const to = ltSample29(LND_WORDS_TO_KEYS, ms);
  const rise = CARD_LIFT_GROUND_RISE_PX1080 * (1 - v);
  const edge = CARD_LIFT_EDGE_PX1080 * box.px * (1 - settle);
  // The line starts on the outgoing band's own lower edge, where that band is drawn (ctx.from's place, D3).
  const from = outgoing(ctx).band;
  const length = lerp(from.width, box.width, grow);
  return {
    native: native(
      { panel: grow, accent: grow, name: to, role: to },
      { panel: { y: rise }, accent: { y: rise } },
    ),
    nodes: paint(ctx, {
      // The line starts as the outgoing band's: its colour goes from the outgoing look's accent as it lengthens.
      elevation: {
        id: 'elevation',
        opacity: settle < 1 ? 1 : 0,
        fromInk: 1 - grow,
        x: lerp(from.x, 0, grow),
        y: lerp(from.y + from.height, box.height, grow) - edge,
        width: length,
        height: edge,
      },
    }),
    fromWords: ltSample29(LND_WORDS_FROM_KEYS, ms),
  };
}

/** elevationEdgeHighlight: one dim slanted reflection travels along the lower edge and back; no shadow or filter. */
function still(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced) return { nodes: paint(ctx) };
  const v = ltSample29(CARD_LIFT_LOOP_KEYS, loopTrackMs(ms, ctx, CARD_LIFT_LOOP_MS));
  return {
    nodes: paint(ctx, {
      reflection: { id: 'reflection', opacity: LND_LOOP_OPACITY_MAX, points: reflection(ctx.box, v) },
    }),
  };
}

export const cardLift29: LtMotion29 = ltOutFromLoop29({
  id: ID,
  kind: 'lifecycle',
  sha256: CARD_LIFT_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewed.inMs,
  outMs: CARD_LIFT_OUT_MS,
  takeoverMs: CARD_LIFT_TAKEOVER_MS,
  loopMs: CARD_LIFT_LOOP_MS,
  scene,
  frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
    if (phase === 'out') return out(ms, ctx);
    if (phase === 'takeover') return takeover(ms, ctx);
    if (phase === 'still') return still(ms, ctx);
    return { nodes: paint(ctx) };
  },
});
registerLtMotion29(cardLift29);
