/**
 * type-caret (lifecycle, Pro): keeps its native 'in' (the name typed with a caret, then the role); owns out,
 * still and takeover. LT-ANIMATION-LIFECYCLES-29.json item sha256 830a5f7f…
 *
 * - out blankCollectingEdge: the caret stays gone (it already cleared at landing) and whole words fade in place.
 *   Up to the authored 0.65 key the edge forms on the ground's start edge (a vertical accent bar growing from the
 *   middle to the full ground height); after it the edge crosses the blank ground to its end edge, the ground
 *   behind it is removed (clip) and collected into the edge, which thickens as it collects and then dissolves.
 * - takeover endpointSeamMorph: the outgoing caret's end point (just past the outgoing name's measured end, caret
 *   sized) becomes a seam that relocates to the incoming name's line start, resizing to its caret height, by the
 *   authored 0.76 key; then it stretches onto the incoming ground's start edge and dissolves there. Whole words
 *   crossfade above it; nothing is erased or retyped.
 * - loop endEdgeHighlight: a dim non-text line on the ground's final (end) edge extends from the edge's middle
 *   towards both corners and retracts. No cursor, no blinking word.
 */
import {
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
} from '../kit/contract';
import type { LtMotionFrame29, LtMotionPhase29, LtNode29, LtNodeFrame29, LtRect29 } from '../kit/contract';
import {
  calmOrReduced,
  emOf,
  fromPlacePose,
  keys29,
  landedNative,
  lerp,
  LNB_LOOP_OPACITY_MAX,
  loopValue,
  nameRect,
  outFade,
  outWords,
  pct,
  reviewedInMs,
  stage,
  takeoverWords,
} from '../kit/lnb-kit';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

export const TYPE_CARET_ID = 'type-caret';
export const TYPE_CARET_SHA256 = '830a5f7fc58bcd15b9e90814883a1793dc5ee747e7a78305cadc083ede2df5b5';
/** JSON out: caret+panel.edge blankCollectingEdge. */
export const TYPE_CARET_OUT_KEYS = keys29([0, 0], [189, 0.65], [420, 1]);
/** JSON takeover: shared.endPoint+to.edge endpointSeamMorph. */
export const TYPE_CARET_TAKEOVER_KEYS = keys29([0, 0], [270, 0.76], [600, 1]);
/** JSON loop: panel.edge endEdgeHighlight (period 12000, continuous). */
export const TYPE_CARET_LOOP_KEYS = keys29([0, 0], [6000, 1], [12000, 0]);
export const TYPE_CARET_OUT_MS = 420;
export const TYPE_CARET_TAKEOVER_MS = 600;
export const TYPE_CARET_LOOP_MS = 12000;
/** The out track's 0.65 key (189 ms): the edge has formed; it crosses the blank ground after it. */
export const TYPE_CARET_EDGE_FORMED = 0.65;
/** The takeover track's 0.76 key (270 ms): the seam has reached the new line start; it then joins the edge. */
export const TYPE_CARET_SEAM_AT_START = 0.76;

/** The native caret (LowerThirdView data-lt-reviewed-caret): width 0.075em, 0.06em past the end, inset 10% 0. */
export const TYPE_CARET_WIDTH_EM = 0.075;
export const TYPE_CARET_MARGIN_EM = 0.06;
export const TYPE_CARET_INSET = 0.1;
/** NOT IN THE JSON (owner's look): the collecting edge's width as it forms, 1080p px. */
export const TYPE_CARET_EDGE_PX = 3;
/** NOT IN THE JSON: the edge's width once it has collected the whole ground, 1080p px. */
export const TYPE_CARET_EDGE_COLLECTED_PX = 12;
/** NOT IN THE JSON: fraction of the crossing after which the collecting edge dissolves. */
export const TYPE_CARET_EDGE_DISSOLVE_FROM = 0.75;
/** NOT IN THE JSON: the end-edge highlight's line width, 1080p px. */
export const TYPE_CARET_HIGHLIGHT_PX = 2;

/** A caret-sized vertical mark (centre x, centre y, height) for a measured name line. */
export interface TypeCaretMark {
  readonly cx: number;
  readonly cy: number;
  readonly height: number;
  readonly width: number;
}
/** The caret's end point: just past the measured name end, caret sized (the native caret at left 100%). */
export function typeCaretEndPoint(box: LtBox29): TypeCaretMark {
  const name = nameRect(box);
  const em = emOf(name);
  const width = TYPE_CARET_WIDTH_EM * em;
  return {
    cx: name.x + name.width + TYPE_CARET_MARGIN_EM * em + width / 2,
    cy: name.y + name.height / 2,
    height: name.height * (1 - 2 * TYPE_CARET_INSET),
    width,
  };
}
/** The line start: the caret's place before the first grapheme of the measured name. */
export function typeCaretLineStart(box: LtBox29): TypeCaretMark {
  const end = typeCaretEndPoint(box);
  const name = nameRect(box);
  return { ...end, cx: name.x - TYPE_CARET_MARGIN_EM * emOf(name) - end.width / 2 };
}
const markRect = (m: TypeCaretMark): LtRect29 => ({
  x: m.cx - m.width / 2,
  y: m.cy - m.height / 2,
  width: m.width,
  height: m.height,
});

/** blankCollectingEdge at an out value: the edge's rect and opacity and the ground's clip. */
export function typeCaretOutGeometry(box: LtBox29, value: number) {
  const form = stage(value, 0, TYPE_CARET_EDGE_FORMED);
  const cross = stage(value, TYPE_CARET_EDGE_FORMED, 1);
  const width = lerp(TYPE_CARET_EDGE_PX, TYPE_CARET_EDGE_COLLECTED_PX, cross) * box.px;
  const height = box.height * form;
  const x = lerp(0, box.width - width, cross);
  const dissolve = 1 - stage(cross, TYPE_CARET_EDGE_DISSOLVE_FROM, 1);
  return {
    form,
    cross,
    edge: {
      x,
      y: (box.height - height) / 2,
      width,
      height,
      opacity: form * dissolve,
    },
    /** The ground left of the edge is gone (collected into it). */
    clip: `inset(0 0 0 ${pct(x / Math.max(1, box.width))})`,
    /** The collected ground under the edge dissolves with it: no strip of ground outlives the edge. */
    panelOpacity: dissolve,
  };
}

/** endpointSeamMorph at a takeover value: from the outgoing end point to the incoming line start, then the edge. */
export function typeCaretSeam(box: LtBox29, from: LtBox29 | undefined, value: number) {
  const a = typeCaretEndPoint(from ?? box);
  const b = typeCaretLineStart(box);
  const move = stage(value, 0, TYPE_CARET_SEAM_AT_START);
  const join = stage(value, TYPE_CARET_SEAM_AT_START, 1);
  const at: TypeCaretMark = {
    cx: lerp(a.cx, b.cx, move),
    cy: lerp(a.cy, b.cy, move),
    height: lerp(a.height, b.height, move),
    width: lerp(a.width, b.width, move),
  };
  // The incoming ground's start edge: full height at the band's left edge.
  const edge: TypeCaretMark = { cx: at.width / 2, cy: box.height / 2, height: box.height, width: at.width };
  const seam: TypeCaretMark = {
    cx: lerp(at.cx, edge.cx, join),
    cy: lerp(at.cy, edge.cy, join),
    height: lerp(at.height, edge.height, join),
    width: at.width,
  };
  return { rect: markRect(seam), opacity: 1 - join, move, join };
}

/** endEdgeHighlight at a loop value: a dim line on the end edge, extended about its middle. */
export function typeCaretHighlight(box: LtBox29, value: number) {
  const x = box.width - (TYPE_CARET_HIGHLIGHT_PX * box.px) / 2;
  const half = (box.height / 2) * Math.min(1, Math.max(0, value));
  return { x1: x, y1: box.height / 2 - half, x2: x, y2: box.height / 2 + half };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const box = ctx.box;
  return [
    {
      id: 'p0',
      part: 'p0',
      kind: 'rect',
      fill: 'accent',
      rest: { x: 0, y: 0, width: TYPE_CARET_EDGE_PX * box.px, height: 0, opacity: 0 },
    },
    {
      id: 'p1',
      part: 'p1',
      kind: 'rect',
      fill: 'accent',
      rest: { ...markRect(typeCaretEndPoint(box)), opacity: 0 },
    },
    {
      id: 'p2',
      part: 'p2',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: TYPE_CARET_HIGHLIGHT_PX * box.px,
      rest: { ...typeCaretHighlight(box, 0), opacity: 0 },
    },
  ];
}

const NATIVE = landedNative(TYPE_CARET_ID);
/** The caret stays cleared (it disappeared at landing, before any edge starts). */
const NO_CARET = { left: 100, op: 0 };
const HIDE_EDGE: LtNodeFrame29 = { id: 'p0', opacity: 0 };
const HIDE_SEAM: LtNodeFrame29 = { id: 'p1', opacity: 0 };
const HIDE_HIGHLIGHT: LtNodeFrame29 = { id: 'p2', opacity: 0 };
const HIDDEN: readonly LtNodeFrame29[] = [HIDE_EDGE, HIDE_SEAM, HIDE_HIGHLIGHT];

function out(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (calmOrReduced(ctx)) {
    const op = outFade(ms);
    return {
      native: { ...NATIVE, caret: NO_CARET, panel: { op }, name: { op }, role: { op } },
      nodes: HIDDEN,
    };
  }
  const g = typeCaretOutGeometry(ctx.box, ltSample29(TYPE_CARET_OUT_KEYS, ms));
  const words = outWords(ms);
  return {
    native: {
      ...NATIVE,
      caret: NO_CARET,
      panel: { op: g.panelOpacity, cl: g.clip },
      name: { op: words },
      role: { op: words },
    },
    nodes: [{ id: 'p0', ...g.edge }, HIDE_SEAM, HIDE_HIGHLIGHT],
  };
}

function takeover(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const words = takeoverWords(ms, ctx);
  const native = {
    ...NATIVE,
    caret: NO_CARET,
    panel: { op: 1 },
    name: { op: words.to },
    role: { op: words.to },
  };
  if (calmOrReduced(ctx)) return { native, nodes: HIDDEN, fromWords: words.from };
  const seam = typeCaretSeam(ctx.box, ctx.from, ltSample29(TYPE_CARET_TAKEOVER_KEYS, ms));
  return {
    // The ground is shared by both bands: it starts where the outgoing band is drawn (ctx.from x, y) and moves to its
    // own place with the seam, so the seam joins its start edge there.
    native: { ...native, panel: { op: 1, ...fromPlacePose(ctx, seam.move) } },
    nodes: [
      HIDE_EDGE,
      // The seam starts as the outgoing caret: its colour goes from the outgoing look's accent as it moves to this
      // line's start (said while it is on screen).
      { id: 'p1', ...seam.rect, opacity: seam.opacity, ...(seam.opacity > 0 && { fromInk: 1 - seam.move }) },
      HIDE_HIGHLIGHT,
    ],
    fromWords: words.from,
  };
}

function still(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (ctx.reduced) return { native: NATIVE, nodes: HIDDEN };
  const value = loopValue(TYPE_CARET_LOOP_KEYS, TYPE_CARET_LOOP_MS, ms, ctx);
  return {
    native: NATIVE,
    nodes: [
      HIDE_EDGE,
      HIDE_SEAM,
      { id: 'p2', ...typeCaretHighlight(ctx.box, value), opacity: LNB_LOOP_OPACITY_MAX },
    ],
  };
}

export const TYPE_CARET_MOTION: LtMotion29 = ltOutFromLoop29({
  id: TYPE_CARET_ID,
  kind: 'lifecycle',
  sha256: TYPE_CARET_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedInMs(TYPE_CARET_ID),
  outMs: TYPE_CARET_OUT_MS,
  takeoverMs: TYPE_CARET_TAKEOVER_MS,
  loopMs: TYPE_CARET_LOOP_MS,
  scene,
  frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
    if (phase === 'out') return out(ms, ctx);
    if (phase === 'takeover') return takeover(ms, ctx);
    if (phase === 'still') return still(ms, ctx);
    return {};
  },
});
registerLtMotion29(TYPE_CARET_MOTION);
