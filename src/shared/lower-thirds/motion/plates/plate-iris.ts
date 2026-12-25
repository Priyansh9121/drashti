/**
 * plate-iris: lifecycle (keeps the native 'in'; owns out / still / takeover).
 * LT-ANIMATION-LIFECYCLES-29.json item plate-iris, sha256 b944063f6b85788a860d30f15ad1e2c5ce55c27eb049509678a204fe1e9e4400.
 *
 * The retained entry opens the plate as a circular iris centred at 6% 50% of the plate. Here:
 * - out perimeterWedgeRelease: the plate becomes a fan of wedges from that iris centre to its edge; each wedge's apex
 *   travels out to the middle of its own edge segment, so the wedges part, grow shallow and flatten onto the
 *   perimeter (outward, never closing back into the circle).
 * - takeover arcToContourMorph: one open edge (gap on the iris side) is the old plate's contour, swells through a
 *   circle and settles on the new plate's contour; the destination ground turns opaque under the still words.
 * - still openArcHighlight: a short arc of light runs along the open perimeter to its end and reflects back.
 */
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
} from '../kit/contract';
import { ltSample29, registerLtMotion29 } from '../kit/contract';
import {
  clamp01,
  lncFromBox,
  lncFromPlace,
  lncLoopValue,
  lncNodePaints,
  lncOutMs,
  lncTakeoverWords,
  LNC_LOOP_OPACITY_MAX,
  LNC_OUT_WORD_KEYS,
  ltKeys29,
  n2,
} from '../kit/lifecycle-lnc-kit';
import { reviewedLowerThird } from '../../lower-third';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp } from '../../../lerp';

export const PLATE_IRIS_SHA256 = 'b944063f6b85788a860d30f15ad1e2c5ce55c27eb049509678a204fe1e9e4400';
export const PLATE_IRIS_OUT_MS = 420;
export const PLATE_IRIS_TAKEOVER_MS = 600;
export const PLATE_IRIS_LOOP_MS = 12000;
/** out: panel.wedges perimeterWedgeRelease. */
export const PLATE_IRIS_OUT_KEYS = ltKeys29([
  [0, 0],
  [189, 0.74],
  [420, 1],
]);
/** takeover: shared.openArc+to.panel arcToContourMorph. */
export const PLATE_IRIS_TAKEOVER_KEYS = ltKeys29([
  [0, 0],
  [270, 0.8],
  [600, 1],
]);
/** loop: panel.openArc openArcHighlight. */
export const PLATE_IRIS_LOOP_KEYS = ltKeys29([
  [0, 0],
  [6000, 1],
  [12000, 0],
]);

/** The native entry's iris centre, circle(… at 6% 50%), as fractions of the plate. */
export const PLATE_IRIS_CENTRE = { x: 0.06, y: 0.5 } as const;

// NOT IN THE JSON (named for the owner's look):
/** Wedges per plate side (top, right, bottom, left), clockwise from the top-left corner. */
export const PLATE_IRIS_WEDGES = { top: 6, right: 2, bottom: 6, left: 2 } as const;
/** Each wedge's base runs this far past its ends along its side, so neighbours overlap (no anti-alias seams). */
export const PLATE_IRIS_WEDGE_OVERLAP_PX1080 = 0.75;
/** The open edge: samples, the gap (radians, centred on the iris side) and its stroke. */
export const PLATE_IRIS_ARC_SAMPLES = 72;
export const PLATE_IRIS_ARC_GAP_RAD = 0.6;
export const PLATE_IRIS_ARC_PX1080 = 2;
/** Peak opacity of the open edge during takeover (0 at both ends: sin(pi v)). */
export const PLATE_IRIS_ARC_OPACITY = 0.9;
/** The loop: perimeter corner radius, gap half-length on the iris side, highlight stroke and arc length (of 1). */
export const PLATE_IRIS_CORNER_PX1080 = 8;
export const PLATE_IRIS_LOOP_GAP_PX1080 = 18;
export const PLATE_IRIS_HIGHLIGHT_PX1080 = 2;
export const PLATE_IRIS_HIGHLIGHT_LENGTH = 0.06;

interface Pt {
  x: number;
  y: number;
}
interface Wedge {
  a: Pt;
  b: Pt;
  mid: Pt;
}

/** The wedge bases around the plate (the band), clockwise; each base lies on one side. */
export function plateIrisWedges(box: LtBox29): readonly Wedge[] {
  const { width: w, height: h } = box;
  const eps = PLATE_IRIS_WEDGE_OVERLAP_PX1080 * box.px;
  const sides: readonly [Pt, Pt, number][] = [
    [{ x: 0, y: 0 }, { x: w, y: 0 }, PLATE_IRIS_WEDGES.top],
    [{ x: w, y: 0 }, { x: w, y: h }, PLATE_IRIS_WEDGES.right],
    [{ x: w, y: h }, { x: 0, y: h }, PLATE_IRIS_WEDGES.bottom],
    [{ x: 0, y: h }, { x: 0, y: 0 }, PLATE_IRIS_WEDGES.left],
  ];
  const out: Wedge[] = [];
  for (const [p, q, count] of sides) {
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const ux = (q.x - p.x) / len;
    const uy = (q.y - p.y) / len;
    for (let i = 0; i < count; i++) {
      const t0 = i / count;
      const t1 = (i + 1) / count;
      const a = { x: lerp(p.x, q.x, t0) - ux * eps, y: lerp(p.y, q.y, t0) - uy * eps };
      const b = { x: lerp(p.x, q.x, t1) + ux * eps, y: lerp(p.y, q.y, t1) + uy * eps };
      out.push({ a, b, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } });
    }
  }
  return out;
}

/** perimeterWedgeRelease(v): every apex leaves the iris centre for its own base's middle (v 1: flat on the edge). */
export function plateIrisWedgePoints(box: LtBox29, v: number): readonly { apex: Pt; points: string }[] {
  const c = { x: PLATE_IRIS_CENTRE.x * box.width, y: PLATE_IRIS_CENTRE.y * box.height };
  return plateIrisWedges(box).map(({ a, b, mid }) => {
    const apex = { x: lerp(c.x, mid.x, v), y: lerp(c.y, mid.y, v) };
    return { apex, points: `${n2(apex.x)},${n2(apex.y)} ${n2(a.x)},${n2(a.y)} ${n2(b.x)},${n2(b.y)}` };
  });
}

/** Distance from a box's centre to its rectangle along angle a. */
function radial(box: LtBox29, a: number): number {
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  const hw = box.width / 2;
  const hh = box.height / 2;
  return Math.min(c > 1e-9 ? hw / c : Number.POSITIVE_INFINITY, s > 1e-9 ? hh / s : Number.POSITIVE_INFINITY);
}

/**
 * arcToContourMorph(v): one open edge around the plate centre, its gap facing the iris side. Its radius along each
 * angle is a quadratic blend old contour -> circle -> new contour, (1-v)^2 rFrom + 2v(1-v) R + v^2 rTo, with R half
 * the taller plate: v 0 lies exactly on the old contour, v 1 exactly on the new one, and between it swells round.
 * Its centre goes from the old plate's (at the outgoing band's place, ctx.from x, y) to the new one's.
 */
export function plateIrisArcPath(from: LtBox29, to: LtBox29, v: number): string {
  const half = PLATE_IRIS_ARC_GAP_RAD / 2;
  const start = -Math.PI + half;
  const end = Math.PI - half;
  const angles = new Set<number>();
  for (let i = 0; i <= PLATE_IRIS_ARC_SAMPLES; i++)
    angles.add(start + ((end - start) * i) / PLATE_IRIS_ARC_SAMPLES);
  for (const box of [from, to]) {
    const k = Math.atan2(box.height, box.width);
    for (const a of [-Math.PI + k, -k, k, Math.PI - k]) if (a > start && a < end) angles.add(a);
  }
  const r = Math.max(from.height, to.height) / 2;
  const cx = lerp((from.x ?? 0) + from.width / 2, (to.x ?? 0) + to.width / 2, v);
  const cy = lerp((from.y ?? 0) + from.height / 2, (to.y ?? 0) + to.height / 2, v);
  const u = 1 - v;
  return [...angles]
    .sort((p, q) => p - q)
    .map((a, i) => {
      const rho = u * u * radial(from, a) + 2 * v * u * r + v * v * radial(to, a);
      return `${i === 0 ? 'M' : 'L'}${n2(cx + rho * Math.cos(a))} ${n2(cy + rho * Math.sin(a))}`;
    })
    .join(' ');
}

/** The open perimeter the loop highlight runs on: the plate's rounded edge, opened on the iris side. */
export function plateIrisPerimeterPath(box: LtBox29): string {
  const inset = (PLATE_IRIS_HIGHLIGHT_PX1080 * box.px) / 2;
  const l = inset;
  const t = inset;
  const rgt = box.width - inset;
  const btm = box.height - inset;
  const r = Math.min(PLATE_IRIS_CORNER_PX1080 * box.px, (btm - t) / 2, (rgt - l) / 2);
  const cy = PLATE_IRIS_CENTRE.y * box.height;
  const g = Math.min(PLATE_IRIS_LOOP_GAP_PX1080 * box.px, Math.max(0, cy - t - r));
  const arc = (x: number, y: number) => `A${n2(r)} ${n2(r)} 0 0 1 ${n2(x)} ${n2(y)}`;
  return [
    `M${n2(l)} ${n2(cy - g)}`,
    `L${n2(l)} ${n2(t + r)}`,
    arc(l + r, t),
    `L${n2(rgt - r)} ${n2(t)}`,
    arc(rgt, t + r),
    `L${n2(rgt)} ${n2(btm - r)}`,
    arc(rgt - r, btm),
    `L${n2(l + r)} ${n2(btm)}`,
    arc(l, btm - r),
    `L${n2(l)} ${n2(cy + g)}`,
  ].join(' ');
}

/** openArcHighlight(v): the short arc's start along the open perimeter (pathLength 1), reflected by the track. */
export const plateIrisHighlightStart = (v: number) => clamp01(v) * (1 - PLATE_IRIS_HIGHLIGHT_LENGTH);

export function plateIrisValue(
  phase: 'out' | 'takeover' | 'still',
  ms: number,
  ctx: LtMotionContext29,
): number {
  if (phase === 'out') return ltSample29(PLATE_IRIS_OUT_KEYS, lncOutMs(ms, ctx, PLATE_IRIS_OUT_MS));
  if (phase === 'takeover') return ltSample29(PLATE_IRIS_TAKEOVER_KEYS, ms);
  return lncLoopValue(PLATE_IRIS_LOOP_KEYS, ms, ctx, PLATE_IRIS_LOOP_MS);
}

const wedgeIds = (box: LtBox29) => plateIrisWedges(box).map((_, i) => `wedge-${String(i)}`);

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const wedges: LtNode29[] = plateIrisWedgePoints(box, 0).map(({ points }, i) => ({
    id: `wedge-${String(i)}`,
    part: 'panel.wedges',
    kind: 'polygon',
    fill: 'ground',
    rest: { opacity: 0, points },
  }));
  return [
    {
      id: 'from-ground',
      part: 'from.ground',
      kind: 'rect',
      // The outgoing plate, in the outgoing look's ground (M29-OWNER-LOOK D4).
      fill: 'fromGround',
      rest: { opacity: 0, x: 0, y: 0, width: box.width, height: box.height },
    },
    ...wedges,
    {
      id: 'arc',
      part: 'shared.openArc',
      kind: 'path',
      fill: 'none',
      stroke: 'accent',
      strokeWidth: PLATE_IRIS_ARC_PX1080 * box.px,
      rest: { opacity: 0, d: plateIrisArcPath(box, box, 1) },
    },
    {
      id: 'highlight',
      part: 'panel.openArc',
      kind: 'path',
      fill: 'none',
      stroke: 'accent',
      strokeWidth: PLATE_IRIS_HIGHLIGHT_PX1080 * box.px,
      rest: {
        opacity: 0,
        d: plateIrisPerimeterPath(box),
        dashArray: `${n2(PLATE_IRIS_HIGHLIGHT_LENGTH)} 2`,
        dashOffset: 0,
      },
    },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (phase === 'in') return {};
  const { box } = ctx;
  const nodes = lncNodePaints(['from-ground', ...wedgeIds(box), 'arc', 'highlight']);
  if (phase === 'out') {
    if (ctx.reduced)
      return { native: { panel: { op: 0 }, name: { op: 0 }, role: { op: 0 } }, nodes: nodes.list() };
    const v = plateIrisValue('out', ms, ctx);
    const words = ltSample29(LNC_OUT_WORD_KEYS, lncOutMs(ms, ctx, PLATE_IRIS_OUT_MS));
    plateIrisWedgePoints(box, v).forEach(({ points }, i) => {
      nodes.set(`wedge-${String(i)}`, { opacity: 1, points });
    });
    // The wedges are the plate now: the native ground hands over to them at the first frame.
    return { native: { panel: { op: 0 }, name: { op: words }, role: { op: words } }, nodes: nodes.list() };
  }
  if (phase === 'takeover') {
    if (ctx.reduced || ctx.movement === 'calm') {
      const words = ctx.reduced ? { from: 0, to: 1 } : lncTakeoverWords(ms, ctx);
      return {
        native: { panel: { op: 1 }, name: { op: words.to }, role: { op: words.to } },
        nodes: nodes.list(),
        fromWords: words.from,
      };
    }
    const v = plateIrisValue('takeover', ms, ctx);
    const words = lncTakeoverWords(ms, ctx);
    const from = lncFromBox(ctx);
    // The outgoing plate stands where the outgoing band is drawn (ctx.from x, y) while it fades.
    nodes.set('from-ground', {
      opacity: words.from,
      ...lncFromPlace(from),
      width: from.width,
      height: from.height,
    });
    nodes.set('arc', {
      opacity: PLATE_IRIS_ARC_OPACITY * Math.sin(Math.PI * clamp01(v)),
      d: plateIrisArcPath(from, box, v),
    });
    // to.panel: the destination ground turns opaque under the incoming words with the morph.
    return {
      native: { panel: { op: clamp01(v) }, name: { op: words.to }, role: { op: words.to } },
      nodes: nodes.list(),
      fromWords: words.from,
    };
  }
  if (!ctx.reduced) {
    const v = plateIrisValue('still', ms, ctx);
    nodes.set('highlight', { opacity: LNC_LOOP_OPACITY_MAX, dashOffset: 0 - plateIrisHighlightStart(v) });
  }
  return { native: { panel: { op: 1 }, name: { op: 1 }, role: { op: 1 } }, nodes: nodes.list() };
}

export const PLATE_IRIS_MOTION: LtMotion29 = ltOutFromLoop29({
  id: 'plate-iris',
  kind: 'lifecycle',
  sha256: PLATE_IRIS_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedLowerThird('plate-iris')?.inMs ?? 900,
  outMs: PLATE_IRIS_OUT_MS,
  takeoverMs: PLATE_IRIS_TAKEOVER_MS,
  loopMs: PLATE_IRIS_LOOP_MS,
  scene,
  frame,
});

registerLtMotion29(PLATE_IRIS_MOTION);
