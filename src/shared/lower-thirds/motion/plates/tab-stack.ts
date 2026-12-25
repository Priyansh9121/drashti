/**
 * tab-stack "Edge drawer": a narrow recessed slot (p0, top edge) releases a vertical flat strip (p1) that stops
 * on a lower line (p2). Not a pop and not a reversed stack: the strip descends from the slot and retracts into it.
 */
import {
  registerLtMotion29,
  type LtMotion29,
  type LtMotionContext29,
  type LtNode29,
  type LtNodeFrame29,
  type LtRect29,
} from '../kit/contract';
import {
  liftRect,
  lineGeometry,
  partRect,
  rectPaint,
  rw1aCap,
  rw1aFrame,
  rw1aItem,
  rw1aLengths,
  rw1aLift,
  rw1aPart,
  rw1aValue,
  scaleYRect,
  type Rw1aPhase,
  type Rw1aTime,
} from '../kit/rw1a-shared';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerpRect } from '../../../lerp';

const ID = 'tab-stack';
/** The takeover track that eases the outgoing parts and the native panel from the outgoing band's place home. */
const MORPH = { target: 'shared.slot', property: 'boundsMorph' } as const;
/** Not in the JSON: the strip's edge outline (band px = this x box.px) so the ground-ink plane reads above the native ground. */
export const TAB_STACK_EDGE_PX = 1;
/** Not in the JSON: the fine loop highlight's stroke (x box.px) and its length as a fraction of the strip edge. */
export const TAB_STACK_HIGHLIGHT_PX = 1.5;
export const TAB_STACK_HIGHLIGHT_LENGTH = 0.2;
/** Not in the JSON: 'out' has no p0 track; the top-edge slot fades with the lower stop (the p2 opacity track). */

const slot = (ctx: LtMotionContext29): LtRect29 => partRect(rw1aPart(ID, 'p0'), ctx.box);
const strip = (ctx: LtMotionContext29): LtRect29 => partRect(rw1aPart(ID, 'p1'), ctx.box);

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const stop = lineGeometry(rw1aPart(ID, 'p2'), box);
  const s = strip(ctx);
  return [
    { id: 'p0', part: 'p0', kind: 'rect', fill: 'accent', rest: { ...rectPaint(slot(ctx)), opacity: 1 } },
    {
      id: 'p1',
      part: 'p1',
      kind: 'rect',
      fill: 'ground',
      stroke: 'accent',
      strokeWidth: TAB_STACK_EDGE_PX * box.px,
      rest: { ...rectPaint(s), opacity: 1 },
    },
    {
      id: 'p1-edge',
      part: 'p1',
      kind: 'line',
      stroke: 'text',
      strokeWidth: TAB_STACK_HIGHLIGHT_PX * box.px,
      rest: { x1: s.x, y1: s.y, x2: s.x, y2: s.y + s.height * TAB_STACK_HIGHLIGHT_LENGTH, opacity: 0 },
    },
    {
      id: 'p2',
      part: 'p2',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: stop.sw,
      rest: { x1: stop.x1, y1: stop.y, x2: stop.x2, y2: stop.y, opacity: 1 },
    },
  ];
}

function paint(phase: Rw1aPhase | 'landed', t: Rw1aTime, ctx: LtMotionContext29): readonly LtNodeFrame29[] {
  const { box } = ctx;
  const cap = (op: number) => rw1aCap(op, t.calm);
  const own = slot(ctx);
  const s = strip(ctx);
  const stop = lineGeometry(rw1aPart(ID, 'p2'), box);
  let slotRect = own;
  let slotOp = 1;
  let strip_ = s;
  let stopX2 = stop.x2;
  let stopOp = 1;
  let edgeProg = 0;
  let edgeOp = 0;
  let slotFromInk: number | undefined;
  let morph = 1;
  if (phase === 'in') {
    slotOp = rw1aValue(ID, 'in', 'p0', 'opacity', t.ms);
    strip_ = scaleYRect(s, rw1aValue(ID, 'in', 'p1', 'scaleY', t.ms), 0);
    stopX2 = stop.x1 + (stop.x2 - stop.x1) * rw1aValue(ID, 'in', 'p2', 'scaleX', t.ms);
  } else if (phase === 'out') {
    const ty = rw1aValue(ID, 'out', 'p1', 'translateYpx', t.ms) * box.px;
    const clip = rw1aValue(ID, 'out', 'p1', 'clipBottom', t.ms);
    // The strip retracts through its slot: its top is hidden behind the slot's lower lip (the strip's own top edge).
    const top = Math.max(s.y, s.y + ty);
    const bottom = s.y + ty + s.height * (1 - clip);
    strip_ = { x: s.x, y: top, width: s.width, height: Math.max(0, bottom - top) };
    stopOp = rw1aValue(ID, 'out', 'p2', 'opacity', t.ms);
    slotOp = stopOp;
  } else if (phase === 'takeover') {
    morph = rw1aValue(ID, 'takeover', MORPH.target, MORPH.property, t.ms);
    const outgoing = ctx.from ?? box;
    // partRect places the outgoing slot where the outgoing band is drawn (ctx.from x/y).
    slotRect = lerpRect(partRect(rw1aPart(ID, 'p0'), outgoing), own, morph);
    // The slot starts as the outgoing one: its colour goes from the outgoing look's accent with it.
    slotFromInk = Math.min(1, Math.max(0, 1 - morph));
    strip_ = scaleYRect(s, rw1aValue(ID, 'takeover', 'to.p1', 'scaleY', t.ms), 0);
  } else if (phase === 'loop') {
    edgeProg = rw1aValue(ID, 'loop', 'p1.edge', 'highlightProgress', t.ms);
    edgeOp = rw1aValue(ID, 'loop', 'p1.edge', 'opacity', t.ms);
  }
  const seg = s.height * TAB_STACK_HIGHLIGHT_LENGTH;
  const y1 = s.y + edgeProg * (s.height - seg);
  // Takeover: the strip (hanging from the slot) and the lower stop are drawn from its first frame, so they start
  // where the outgoing band is drawn (ctx.from x/y) and ease here with the slot's morph.
  const lift = rw1aLift(phase, ctx, morph);
  return [
    {
      id: 'p0',
      ...rectPaint(slotRect),
      opacity: cap(slotOp),
      ...(slotFromInk !== undefined && { fromInk: slotFromInk }),
    },
    { id: 'p1', ...rectPaint(liftRect(strip_, lift)), opacity: cap(1) },
    { id: 'p1-edge', x1: s.x, y1, x2: s.x, y2: y1 + seg, opacity: cap(edgeOp) },
    {
      id: 'p2',
      x1: stop.x1 + lift.x,
      y1: stop.y + lift.y,
      x2: stopX2 + lift.x,
      y2: stop.y + lift.y,
      opacity: cap(stopOp),
    },
  ];
}

export const tabStack29: LtMotion29 = ltOutFromLoop29({
  id: ID,
  kind: 'rework',
  // The item's own sha256 from the pinned JSON (rw1 data carries it as sourceSha256), not the whole file's.
  sha256: rw1aItem(ID).sourceSha256,
  owns: ['in', 'out', 'still', 'takeover'],
  ...rw1aLengths(ID),
  scene,
  frame: (phase, ms, ctx) => rw1aFrame(ID, phase, ms, ctx, paint, MORPH),
});

registerLtMotion29(tabStack29);
