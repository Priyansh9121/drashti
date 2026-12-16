/**
 * name-first (lifecycle): keeps its approved native 'in' (the name alone, then the plate grows round it); owns
 * out / still / takeover. LT-ANIMATION-LIFECYCLES-29.json item name-first, sha256 ce4b15cb…; ops
 * nameContourRelease / nameExtentContourMorph / outerMarginHighlight. Words stay native and only change opacity;
 * the native panel is the reading ground; the overlay draws the name contour, the margin light and the role's
 * independent ground.
 */
import { reviewedLowerThird, type ReviewedPose, type ReviewedPoseFrame } from '../lower-third-29';
import { ltDashNum29 } from '../lt-dash-29';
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
import { ltGroundCut29 } from './ground-handover';
import {
  LND_CALM_OUT_KEYS,
  LND_LOOP_OPACITY_MAX,
  LND_WORDS_FROM_KEYS,
  LND_WORDS_TO_KEYS,
  bandRect,
  calmKeys,
  clamp01,
  lerpRect,
  loopTrackMs,
  nameRect,
  outgoing,
  rect,
  rectPath,
  roleRect,
  wordGround,
} from './lifecycle-lnd-29';
import { ltOutFromLoop29 } from './out-from-loop';

const ID = 'name-first';
const reviewed = reviewedLowerThird(ID);
if (!reviewed) throw new Error(`name-first: no reviewed entry`);

export const NAME_FIRST_SHA256 = 'ce4b15cb1b6ed9c514c4a066cfa8dc46032c704da9048d74fe7234bb2ca6aeca';
export const NAME_FIRST_OPS = {
  out: 'nameContourRelease',
  takeover: 'nameExtentContourMorph',
  loop: 'outerMarginHighlight',
} as const;
/** out.tracks[0] (panel+accent, nameContourRelease), verbatim. */
export const NAME_FIRST_OUT_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.75 },
  { atMs: 420, value: 1 },
];
/** takeover.tracks[0] (shared.nameContour, nameExtentContourMorph), verbatim. */
export const NAME_FIRST_TAKEOVER_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 270, value: 0.8 },
  { atMs: 600, value: 1 },
];
/** loop.tracks[0] (panel.margin, outerMarginHighlight), verbatim. */
export const NAME_FIRST_LOOP_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 6000, value: 1 },
  { atMs: 12000, value: 0 },
];
export const NAME_FIRST_OUT_MS = 420;
export const NAME_FIRST_TAKEOVER_MS = 600;
export const NAME_FIRST_LOOP_MS = 12000;

/** out: the ground has contracted onto the name extent at the middle key value (0.75 at 189 ms). */
export const NAME_FIRST_CONTRACTED_VALUE = 0.75;
/** takeover: the contour has remapped onto the incoming name extent at the middle key value (0.8 at 270 ms). */
export const NAME_FIRST_REMAPPED_VALUE = 0.8;

// ---- Values NOT in the JSON (owner's look) ----
/** The contour's stroke, 1080p px: the native 'line' accent's own 3px (lower-third-29.css), which it lands on. */
export const NAME_FIRST_CONTOUR_PX1080 = 3;
/** The margin light's stroke, 1080p px. */
export const NAME_FIRST_MARGIN_LIGHT_PX1080 = 2;
/** The margin light's length, as a share of the margin path (pathLength 1). */
export const NAME_FIRST_MARGIN_LIGHT_SHARE = 0.08;
/** Where the margin path runs between the words' grounds (0) and the band edge (1). */
export const NAME_FIRST_MARGIN_MIDLINE = 0.5;
/**
 * out word opacity (times from the out track): the role clears while the ground contracts past it; the name stays
 * whole through the contraction and "clears last", across the release segment.
 */
export const NAME_FIRST_OUT_ROLE_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: 189, value: 0 },
];
export const NAME_FIRST_OUT_NAME_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: 189, value: 1 },
  { atMs: 420, value: 0 },
];

const landed: ReviewedPoseFrame = reviewed.pose(1);
type NativeSlot = 'panel' | 'accent' | 'flare' | 'name' | 'role';

/** The name's extent: its line box with its independent ground's matra padding (which also holds the accent). */
const nameExtent = (box: LtBox29): LtRect29 => wordGround(nameRect(box), box);
/** The native 'line' accent under the name, as a zero-height contour on its centre line. */
function accentLine(box: LtBox29): LtRect29 {
  const name = nameRect(box);
  const half = (NAME_FIRST_CONTOUR_PX1080 * box.px) / 2;
  return rect(name.x, name.y + name.height + half, name.width, 0);
}
/** The native panel posed onto band rectangle `r` (origin top-left; native x/y are 1080p px). */
function groundPose(box: LtBox29, r: LtRect29): ReviewedPose {
  return {
    x: r.x / box.px,
    y: r.y / box.px,
    sx: r.width / box.width,
    sy: r.height / box.height,
    org: '0% 0%',
  };
}
/**
 * The role's own ground, cut away where the native ground (posed onto `on`) already grounds it at full opacity: one
 * reading ground, never laid twice (sweep A108). Written on every frame that shows it, so no cut outlasts its frame.
 */
function roleCut(box: LtBox29, on: LtRect29, op: number): { clipPath?: string } {
  const role = roleRect(box);
  if (!role) return {};
  return { clipPath: op >= 1 ? ltGroundCut29(wordGround(role, box), [on]) : '' };
}
/** The margin path: midway between the union of both word rectangles and the band edge. */
function marginRect(box: LtBox29): LtRect29 {
  const role = roleRect(box);
  const lines = [nameRect(box), ...(role ? [role] : [])];
  const x0 = Math.min(...lines.map((l) => l.x));
  const y0 = Math.min(...lines.map((l) => l.y));
  const x1 = Math.max(...lines.map((l) => l.x + l.width));
  const y1 = Math.max(...lines.map((l) => l.y + l.height));
  const t = NAME_FIRST_MARGIN_MIDLINE;
  const left = x0 * (1 - t);
  const top = y0 * (1 - t);
  const right = x1 + (box.width - x1) * t;
  const bottom = y1 + (box.height - y1) * t;
  return rect(left, top, right - left, bottom - top);
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const role = roleRect(box);
  const g = role ? wordGround(role, box) : undefined;
  return [
    ...(g
      ? [
          {
            id: 'ground-role',
            part: 'words.ground',
            kind: 'rect' as const,
            fill: 'ground' as const,
            rest: { opacity: 0, x: g.x, y: g.y, width: g.width, height: g.height },
          },
        ]
      : []),
    {
      id: 'contour',
      part: 'shared.nameContour',
      kind: 'path',
      fill: 'none',
      stroke: 'accent',
      strokeWidth: NAME_FIRST_CONTOUR_PX1080 * box.px,
      rest: { opacity: 0, d: rectPath(nameExtent(box)), dashArray: '1 0' },
    },
    {
      id: 'margin-light',
      part: 'panel.margin',
      kind: 'path',
      fill: 'none',
      stroke: 'text',
      strokeWidth: NAME_FIRST_MARGIN_LIGHT_PX1080 * box.px,
      rest: {
        opacity: 0,
        d: rectPath(marginRect(box)),
        dashArray: `${String(NAME_FIRST_MARGIN_LIGHT_SHARE)} ${String(1 - NAME_FIRST_MARGIN_LIGHT_SHARE)}`,
        dashOffset: 0,
      },
    },
  ];
}

function paint(ctx: LtMotionContext29, more: Readonly<Record<string, LtNodeFrame29>> = {}): LtNodeFrame29[] {
  return scene(ctx).map((node) => more[node.id] ?? { id: node.id, ...node.rest });
}
/** The landed native faces with these opacities (and any extra pose fields). */
function native(
  op: Partial<Record<NativeSlot, number>>,
  extra: Partial<Record<NativeSlot, ReviewedPose>> = {},
): ReviewedPoseFrame {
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

/**
 * nameContourRelease: the ground contracts from the band onto the fixed name's extent while the role clears on its
 * own ground and the accent contour gathers round the ground's edge; then the name and its ground clear last as
 * the contour releases (un-draws from its open end back to the accent under the name).
 */
function out(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced) return { native: native({ panel: 0, accent: 0, name: 0, role: 0 }), nodes: paint(ctx) };
  if (ctx.movement === 'calm') {
    const a = ltSample29(LND_CALM_OUT_KEYS, ms);
    return { native: native({ panel: a, accent: a, name: a, role: a }), nodes: paint(ctx) };
  }
  const { box } = ctx;
  const v = ltSample29(NAME_FIRST_OUT_KEYS, ms);
  const contract = clamp01(v / NAME_FIRST_CONTRACTED_VALUE);
  const release = clamp01((v - NAME_FIRST_CONTRACTED_VALUE) / (1 - NAME_FIRST_CONTRACTED_VALUE));
  const ground = lerpRect(bandRect(box), nameExtent(box), contract);
  const name = ltSample29(NAME_FIRST_OUT_NAME_KEYS, ms);
  const role = ltSample29(NAME_FIRST_OUT_ROLE_KEYS, ms);
  return {
    native: native({ panel: name, accent: name, name, role }, { panel: groundPose(box, ground) }),
    nodes: paint(ctx, {
      'ground-role': { id: 'ground-role', opacity: role, ...roleCut(box, ground, name) },
      contour: {
        id: 'contour',
        opacity: contract,
        d: rectPath(ground),
        dashArray: `${ltDashNum29(1 - release)} 1`,
      },
    }),
  };
}

/**
 * nameExtentContourMorph: the accent contour leaves the outgoing name's extent and remaps onto the incoming name's
 * (done at 0.8) while the ground pinches from the outgoing band onto that extent; then the ground grows round the
 * name to this band and the contour settles flat into the accent line under the name. Words: the JSON crossfade.
 */
function takeover(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced) return { native: native({}), nodes: paint(ctx), fromWords: 0 };
  const to = (keys: readonly LtKey29[]) => ltSample29(keys, ms);
  if (ctx.movement === 'calm') {
    const words = to(calmKeys(LND_WORDS_TO_KEYS));
    return {
      native: native({ panel: words, accent: words, name: words, role: words }),
      nodes: paint(ctx),
      fromWords: to(calmKeys(LND_WORDS_FROM_KEYS)),
    };
  }
  const { box } = ctx;
  const v = to(NAME_FIRST_TAKEOVER_KEYS);
  const remap = clamp01(v / NAME_FIRST_REMAPPED_VALUE);
  const grow = clamp01((v - NAME_FIRST_REMAPPED_VALUE) / (1 - NAME_FIRST_REMAPPED_VALUE));
  const from = outgoing(ctx);
  const own = nameExtent(from.box);
  const fromExtent = rect(own.x + from.band.x, own.y + from.band.y, own.width, own.height);
  const target = nameExtent(box);
  const ground = grow > 0 ? lerpRect(target, bandRect(box), grow) : lerpRect(from.band, target, remap);
  const contour = grow > 0 ? lerpRect(target, accentLine(box), grow) : lerpRect(fromExtent, target, remap);
  const words = to(LND_WORDS_TO_KEYS);
  const settled = v >= 1;
  return {
    native: native({ accent: settled ? 1 : 0, name: words, role: words }, { panel: groundPose(box, ground) }),
    nodes: paint(ctx, {
      // The native ground is whole all through (op 1): the role's ground shows only where it is not under it yet.
      'ground-role': { id: 'ground-role', opacity: words, ...roleCut(box, ground, 1) },
      // The contour starts on the outgoing name: its colour goes from the outgoing look's accent as it remaps.
      contour: {
        id: 'contour',
        opacity: settled ? 0 : 1,
        d: rectPath(contour),
        dashArray: '1 0',
        fromInk: 1 - remap,
      },
    }),
    fromWords: to(LND_WORDS_FROM_KEYS),
  };
}

/** outerMarginHighlight: one dim light segment runs round the margin path outside both word grounds, and back. */
function still(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced) return { nodes: paint(ctx) };
  const v = ltSample29(NAME_FIRST_LOOP_KEYS, loopTrackMs(ms, ctx, NAME_FIRST_LOOP_MS));
  return {
    nodes: paint(ctx, {
      'margin-light': { id: 'margin-light', opacity: LND_LOOP_OPACITY_MAX, dashOffset: 0 - v },
    }),
  };
}

export const nameFirst29: LtMotion29 = ltOutFromLoop29({
  id: ID,
  kind: 'lifecycle',
  sha256: NAME_FIRST_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewed.inMs,
  outMs: NAME_FIRST_OUT_MS,
  takeoverMs: NAME_FIRST_TAKEOVER_MS,
  loopMs: NAME_FIRST_LOOP_MS,
  scene,
  frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
    if (phase === 'out') return out(ms, ctx);
    if (phase === 'takeover') return takeover(ms, ctx);
    if (phase === 'still') return still(ms, ctx);
    return { nodes: paint(ctx) };
  },
});
registerLtMotion29(nameFirst29);
