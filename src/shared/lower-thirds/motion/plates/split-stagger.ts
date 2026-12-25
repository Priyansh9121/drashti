/**
 * split-stagger "Offset press": two independent grounds (p0 name, p1 role) are pressed whole, one after the other,
 * with a shallow edge face (p2, the offset joint). No horizontal wipe.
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

const ID = 'split-stagger';
/** The takeover track that eases the outgoing parts and the native panel from the outgoing band's place home. */
const MORPH = { target: 'shared.overlap', property: 'edgeProgress' } as const;
/** Not in the JSON: corner radius of the two round-rect grounds (x box.px) and their edge outline (x box.px). */
export const SPLIT_STAGGER_GROUND_RX_PX = 8;
export const SPLIT_STAGGER_GROUND_EDGE_PX = 1;
/** Not in the JSON: the loop's light line (x box.px wide, as a fraction of the joint's length; ink 'text'). */
export const SPLIT_STAGGER_LIGHT_PX = 1.5;
export const SPLIT_STAGGER_LIGHT_LENGTH = 0.12;
/** Not in the JSON: 'out' has no p1 track; the role ground fades with the name ground's own p0 opacity track. */

const rect = (id: string, ctx: LtMotionContext29): LtRect29 => partRect(rw1aPart(ID, id), ctx.box);

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const joint = rect('p2', ctx);
  const ground = (id: 'p0' | 'p1'): LtNode29 => ({
    id,
    part: id,
    kind: 'rect',
    fill: 'ground',
    stroke: 'accent',
    strokeWidth: SPLIT_STAGGER_GROUND_EDGE_PX * box.px,
    rest: { ...rectPaint(rect(id, ctx)), rx: SPLIT_STAGGER_GROUND_RX_PX * box.px, opacity: 1 },
  });
  return [
    ground('p0'),
    ground('p1'),
    { id: 'p2', part: 'p2', kind: 'rect', fill: 'accent', rest: { ...rectPaint(joint), opacity: 1 } },
    {
      id: 'p2-light',
      part: 'p2',
      kind: 'line',
      stroke: 'text',
      strokeWidth: SPLIT_STAGGER_LIGHT_PX * box.px,
      rest: {
        x1: joint.x,
        y1: joint.y + joint.height / 2,
        x2: joint.x + joint.width * SPLIT_STAGGER_LIGHT_LENGTH,
        y2: joint.y + joint.height / 2,
        opacity: 0,
      },
    },
  ];
}

function paint(phase: Rw1aPhase | 'landed', t: Rw1aTime, ctx: LtMotionContext29): readonly LtNodeFrame29[] {
  const { box } = ctx;
  const cap = (op: number) => rw1aCap(op, t.calm);
  const p0 = rect('p0', ctx);
  const p1 = rect('p1', ctx);
  const joint = rect('p2', ctx);
  let sy0 = 1;
  let sy1 = 1;
  let op0 = 1;
  let op1 = 1;
  let jointRect = joint;
  let jointOp = 1;
  let lightProg = 0;
  let lightOp = 0;
  let jointFromInk: number | undefined;
  let edge = 1;
  if (phase === 'in') {
    sy0 = rw1aValue(ID, 'in', 'p0', 'scaleY', t.ms);
    sy1 = rw1aValue(ID, 'in', 'p1', 'scaleY', t.ms);
    jointOp = rw1aValue(ID, 'in', 'p2', 'opacity', t.ms);
  } else if (phase === 'out') {
    jointRect = { ...joint, x: joint.x + rw1aValue(ID, 'out', 'p2', 'translateXpx', t.ms) * box.px };
    jointOp = rw1aValue(ID, 'out', 'p2', 'opacity', t.ms);
    op0 = rw1aValue(ID, 'out', 'p0', 'opacity', t.ms);
    op1 = op0;
  } else if (phase === 'takeover') {
    edge = rw1aValue(ID, 'takeover', MORPH.target, MORPH.property, t.ms);
    // partRect places the outgoing joint where the outgoing band is drawn (ctx.from x/y).
    jointRect = lerpRect(partRect(rw1aPart(ID, 'p2'), ctx.from ?? box), joint, edge);
    // The joint starts as the outgoing one: its colour goes from the outgoing look's accent with it.
    jointFromInk = Math.min(1, Math.max(0, 1 - edge));
    sy0 = rw1aValue(ID, 'takeover', 'to.p0', 'scaleY', t.ms);
    sy1 = rw1aValue(ID, 'takeover', 'to.p1', 'scaleY', t.ms);
  } else if (phase === 'loop') {
    lightProg = rw1aValue(ID, 'loop', 'p2', 'highlightProgress', t.ms);
    lightOp = rw1aValue(ID, 'loop', 'p2', 'opacity', t.ms);
  }
  const len = joint.width * SPLIT_STAGGER_LIGHT_LENGTH;
  const lx = joint.x + lightProg * (joint.width - len);
  const ly = joint.y + joint.height / 2;
  // Takeover: the grounds are drawn from its first frame, so they are pressed where the outgoing band is drawn
  // (ctx.from x/y) and ease here with the joint's exchange.
  const lift = rw1aLift(phase, ctx, edge);
  return [
    { id: 'p0', ...rectPaint(liftRect(scaleYRect(p0, sy0, 0.5), lift)), opacity: cap(op0) },
    { id: 'p1', ...rectPaint(liftRect(scaleYRect(p1, sy1, 0.5), lift)), opacity: cap(op1) },
    {
      id: 'p2',
      ...rectPaint(jointRect),
      opacity: cap(jointOp),
      ...(jointFromInk !== undefined && { fromInk: jointFromInk }),
    },
    { id: 'p2-light', x1: lx, y1: ly, x2: lx + len, y2: ly, opacity: cap(lightOp) },
  ];
}

export const splitStagger29: LtMotion29 = ltOutFromLoop29({
  id: ID,
  kind: 'rework',
  // The item's own sha256 from the pinned JSON (rw1 data carries it as sourceSha256), not the whole file's.
  sha256: rw1aItem(ID).sourceSha256,
  owns: ['in', 'out', 'still', 'takeover'],
  ...rw1aLengths(ID),
  scene,
  frame: (phase, ms, ctx) => rw1aFrame(ID, phase, ms, ctx, paint, MORPH),
});

registerLtMotion29(splitStagger29);
