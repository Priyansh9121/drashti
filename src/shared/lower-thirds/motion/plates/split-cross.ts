/**
 * split-cross lifecycle (LT-R29-LIFECYCLE-split-cross, sha256 d917e38d...). Owns in, out, still, takeover.
 * Its 'in' is the reviewed native 'in', unchanged (an in-frame gives no native slot, so the view draws the reviewed
 * item's own pose, at its own length): it owns the in only to fade the joint in over its last part, so the joint is on
 * at landing, as the still draws it, instead of appearing there whole (A024).
 * out: fourEdgeRelease. takeover: interlockMorph. loop: jointCornerTrace.
 */
import { ltSample29, registerLtMotion29 } from '../kit/contract';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
  LtNodeFrame29,
  LtRect29,
} from '../kit/contract';
import {
  SPLIT_CROSS_DASH_LENGTH,
  SPLIT_CROSS_EDGES,
  SPLIT_CROSS_LIFECYCLE,
  SPLIT_CROSS_PIECE_FADE,
  SPLIT_CROSS_PIECE_LENGTH,
  SPLIT_CROSS_RELEASE_END,
} from '../../lifecycle/lower-third-lifecycle-split-cross';
import {
  LCC_BOLD_LOOP_MS,
  LCC_BOLD_OUT_MS,
  LCC_BOLD_TAKEOVER_MS,
  LCC_WORDS_FROM,
  LCC_WORDS_TO,
  dashOpacity,
  lccClamp01,
  lccFixed,
  lccFromShift,
  lccKeys,
  lccLanded,
  lccLerp,
  lccOutWords,
  lccReviewedInMs,
  lccShiftPose,
  lccTakeoverValue,
  lccTime,
} from '../kit/lcc-shared';

const ID = 'split-cross';
const OUT = lccKeys(SPLIT_CROSS_LIFECYCLE.out.keys);
const TAKEOVER = lccKeys(SPLIT_CROSS_LIFECYCLE.takeover.keys);
const LOOP = lccKeys(SPLIT_CROSS_LIFECYCLE.loop.keys);
const OUT_WORDS_END_MS = OUT[1]?.atMs ?? 0;
/** The takeover key at which the incoming grounds are fully in (270 ms, value 0.78). */
const GROUNDS_IN_VALUE = TAKEOVER[1]?.value ?? 1;

/** NOT IN THE JSON: how far (1080p px) the name and role grounds extend past their text boxes; where they overlap is the joint. */
export const SPLIT_CROSS_GROUND_PAD_PX = 16;
/** NOT IN THE JSON: stroke widths (1080p px) of the released edge pieces and of the corner trace. */
export const SPLIT_CROSS_PIECE_STROKE_PX = 3;
export const SPLIT_CROSS_TRACE_STROKE_PX = 2;
/** NOT IN THE JSON: the joint is the accent surface at full opacity when landed. */
export const SPLIT_CROSS_JOINT_REST_OPACITY = 1;
/** Not in the JSON: the share of the in, at its end, over which the joint fades in from 0 (A024). */
export const SPLIT_CROSS_JOINT_IN_SHARE = 0.3;
/** The view's in in Calm (lower-third-live.ts, lowerThirdLiveLength): the joint fades in over its end there too. */
export const SPLIT_CROSS_CALM_IN_MS = 250;

interface Grounds {
  readonly name: LtRect29;
  readonly role: LtRect29;
  readonly joint: LtRect29;
}
const pad = (r: LtRect29, p: number): LtRect29 => ({
  x: r.x - p,
  y: r.y - p,
  width: r.width + 2 * p,
  height: r.height + 2 * p,
});

/** The name ground, role ground and their overlap joint, in band pixels. */
export function splitCrossGrounds(box: LtBox29): Grounds {
  const p = SPLIT_CROSS_GROUND_PAD_PX * box.px;
  // No measured line: the whole band, at its own place (ctx.from carries one in x, y; a measured box has none).
  const nameLine = box.lines[0]?.rect ?? {
    x: box.x ?? 0,
    y: box.y ?? 0,
    width: box.width,
    height: box.height,
  };
  const name = pad(nameLine, p);
  const roleLine = box.lines[1]?.rect;
  // One line: the joint is the strip along the name ground's lower edge.
  const role = roleLine ? pad(roleLine, p) : { ...name, y: name.y + name.height - p, height: p };
  const x0 = Math.max(name.x, role.x);
  const x1 = Math.min(name.x + name.width, role.x + role.width);
  const left = x1 > x0 ? x0 : Math.min(name.x, role.x);
  const right = x1 > x0 ? x1 : Math.max(name.x + name.width, role.x + role.width);
  let top = role.y;
  let bottom = name.y + name.height;
  if (bottom <= top) {
    const mid = (bottom + top) / 2;
    top = mid - p / 2;
    bottom = mid + p / 2;
  }
  return { name, role, joint: { x: left, y: top, width: right - left, height: bottom - top } };
}

const rectLerp = (a: LtRect29, b: LtRect29, t: number): LtRect29 => ({
  x: lccLerp(a.x, b.x, t),
  y: lccLerp(a.y, b.y, t),
  width: lccLerp(a.width, b.width, t),
  height: lccLerp(a.height, b.height, t),
});
const rectPaint = (r: LtRect29) => ({ x: r.x, y: r.y, width: r.width, height: r.height });
const contour = (r: LtRect29) =>
  `M ${String(lccFixed(r.x))} ${String(lccFixed(r.y))} h ${String(lccFixed(r.width))} v ${String(lccFixed(r.height))} h ${String(lccFixed(-r.width))} Z`;

/** One released edge piece: centred on its joint edge, `length` of the edge long, inset by half its stroke. */
function edgePiece(j: LtRect29, edge: (typeof SPLIT_CROSS_EDGES)[number], length: number, stroke: number) {
  const s = stroke / 2;
  const cx = j.x + j.width / 2;
  const cy = j.y + j.height / 2;
  const hw = (j.width * length) / 2;
  const hh = (j.height * length) / 2;
  if (edge === 'top') return { x1: cx - hw, y1: j.y + s, x2: cx + hw, y2: j.y + s };
  if (edge === 'bottom') return { x1: cx - hw, y1: j.y + j.height - s, x2: cx + hw, y2: j.y + j.height - s };
  if (edge === 'left') return { x1: j.x + s, y1: cy - hh, x2: j.x + s, y2: cy + hh };
  return { x1: j.x + j.width - s, y1: cy - hh, x2: j.x + j.width - s, y2: cy + hh };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const g = splitCrossGrounds(ctx.box);
  const stroke = SPLIT_CROSS_PIECE_STROKE_PX * ctx.box.px;
  return [
    { id: 'p0', part: 'p0', kind: 'rect', fill: 'ground', rest: { ...rectPaint(g.name), opacity: 0 } },
    { id: 'p1', part: 'p1', kind: 'rect', fill: 'ground', rest: { ...rectPaint(g.role), opacity: 0 } },
    {
      id: 'p2',
      part: 'p2',
      kind: 'rect',
      fill: 'accent',
      rest: { ...rectPaint(g.joint), opacity: SPLIT_CROSS_JOINT_REST_OPACITY },
    },
    ...SPLIT_CROSS_EDGES.map((edge, i): LtNode29 => ({
      id: `p3-${String(i)}`,
      part: 'p3',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: stroke,
      rest: { ...edgePiece(g.joint, edge, 1, stroke), opacity: 0 },
    })),
    {
      id: 'p4',
      part: 'p4',
      kind: 'path',
      stroke: 'text',
      strokeWidth: SPLIT_CROSS_TRACE_STROKE_PX * ctx.box.px,
      rest: {
        d: contour(g.joint),
        dashArray: `${String(SPLIT_CROSS_DASH_LENGTH)} ${String(1 - SPLIT_CROSS_DASH_LENGTH)}`,
        dashOffset: 0,
        opacity: 0,
      },
    },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const base = lccLanded(ID);
  const t = lccTime(phase, ms, ctx);
  const g = splitCrossGrounds(ctx.box);
  const stroke = SPLIT_CROSS_PIECE_STROKE_PX * ctx.box.px;
  const pieces = (length: number, op: (i: number) => number): LtNodeFrame29[] =>
    SPLIT_CROSS_EDGES.map((edge, i) => ({
      id: `p3-${String(i)}`,
      ...edgePiece(g.joint, edge, length, stroke),
      opacity: op(i),
    }));
  const noPieces = () => pieces(1, () => 0);

  if (phase === 'in') {
    // No native slot: the reviewed native 'in' plays exactly as before. Reduced: landed (the view draws no in).
    const length = ctx.movement === 'calm' ? SPLIT_CROSS_CALM_IN_MS : lccReviewedInMs(ID);
    const from = (1 - SPLIT_CROSS_JOINT_IN_SHARE) * length;
    const joint = ctx.reduced || length <= 0 ? 1 : lccClamp01((ms - from) / (length - from));
    return {
      nodes: [
        { id: 'p0', opacity: 0 },
        { id: 'p1', opacity: 0 },
        { id: 'p2', ...rectPaint(g.joint), opacity: SPLIT_CROSS_JOINT_REST_OPACITY * joint },
        ...noPieces(),
        { id: 'p4', opacity: 0 },
      ],
    };
  }

  if (phase === 'out') {
    const value = ltSample29(OUT, t);
    const release = lccClamp01(value / SPLIT_CROSS_RELEASE_END);
    const words = lccOutWords(t, OUT_WORDS_END_MS);
    return {
      native: { panel: base.panel, name: { ...base.name, op: words }, role: { ...base.role, op: words } },
      nodes: [
        { id: 'p0', opacity: 0 },
        { id: 'p1', opacity: 0 },
        { id: 'p2', opacity: SPLIT_CROSS_JOINT_REST_OPACITY * (1 - release) },
        ...pieces(lccLerp(1, SPLIT_CROSS_PIECE_LENGTH, release), (i) =>
          release > 0
            ? 1 -
              lccClamp01(
                (value - (SPLIT_CROSS_RELEASE_END + SPLIT_CROSS_PIECE_FADE * i)) / SPLIT_CROSS_PIECE_FADE,
              )
            : 0,
        ),
        { id: 'p4', opacity: 0 },
      ],
    };
  }

  if (phase === 'takeover') {
    const value = lccTakeoverValue(TAKEOVER, t, ctx);
    const from = ctx.from ? splitCrossGrounds(ctx.from) : g;
    const toWords = ltSample29(LCC_WORDS_TO, t);
    const grounds = lccClamp01(value / GROUNDS_IN_VALUE);
    // The native plate is drawn from the start: it starts where the outgoing band is (ctx.from x, y) and eases to
    // this band's place with the interlock morph (the grounds' own rects come from ctx.from's lines, already there).
    const panel = lccShiftPose(base.panel, lccFromShift(ctx, value), ctx.box.px);
    return {
      native: { panel, name: { ...base.name, op: toWords }, role: { ...base.role, op: toWords } },
      fromWords: ltSample29(LCC_WORDS_FROM, t),
      nodes: [
        { id: 'p0', ...rectPaint(rectLerp(from.name, g.name, value)), opacity: grounds },
        { id: 'p1', ...rectPaint(rectLerp(from.role, g.role, value)), opacity: grounds },
        {
          id: 'p2',
          ...rectPaint(rectLerp(from.joint, g.joint, value)),
          opacity: SPLIT_CROSS_JOINT_REST_OPACITY,
          // The joint starts as the outgoing one: its colour goes from the outgoing look's accent with it.
          fromInk: lccClamp01(1 - value),
        },
        ...noPieces(),
        { id: 'p4', opacity: 0 },
      ],
    };
  }

  const value = ctx.reduced ? 0 : ltSample29(LOOP, t);
  const half = SPLIT_CROSS_DASH_LENGTH / 2;
  const at = lccLerp(half, 1 - half, value);
  return {
    native: { panel: base.panel, name: base.name, role: base.role },
    nodes: [
      { id: 'p0', opacity: 0 },
      { id: 'p1', opacity: 0 },
      { id: 'p2', ...rectPaint(g.joint), opacity: SPLIT_CROSS_JOINT_REST_OPACITY },
      ...noPieces(),
      { id: 'p4', dashOffset: -(at - half), opacity: ctx.reduced ? 0 : dashOpacity(value) },
    ],
  };
}

export const splitCrossMotion: LtMotion29 = {
  id: ID,
  kind: 'lifecycle',
  sha256: 'd917e38dde17cdefe016eabc264337b86cb558c42a0cc20eac94b92dfd6d7d95',
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: lccReviewedInMs(ID),
  outMs: LCC_BOLD_OUT_MS,
  takeoverMs: LCC_BOLD_TAKEOVER_MS,
  loopMs: LCC_BOLD_LOOP_MS,
  scene,
  frame,
};
registerLtMotion29(splitCrossMotion);
