/**
 * hairline-type "Cluster shuttle": a narrow shuttle lays whole grapheme cells along a ruled baseline.
 * Parts: p0 baseline, p1 one cell per grapheme of the name line (never a split cluster), p2 the shuttle.
 */
import {
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtNode29,
  type LtNodeFrame29,
  type LtRect29,
} from '../kit/contract';
import {
  clamp01,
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
  type Rw1aPhase,
  type Rw1aTime,
} from '../kit/rw1a-shared';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp, lerpRect } from '../../../lerp';

const ID = 'hairline-type';
/** The takeover track that eases the outgoing parts and the native panel from the outgoing band's place home. */
const MORPH = { target: 'shared.baseline', property: 'lengthMorph' } as const;
/** Not in the JSON: the share of the reveal timeline one cell's own reveal takes; cells start staggered left to right. */
export const HAIRLINE_CELL_WINDOW = 0.4;
/** Not in the JSON: accent outline of a cell (band px = this x box.px), so a cell reads above the native ground. */
export const HAIRLINE_CELL_STROKE_PX = 1;
/** Not in the JSON: 'out' has no p2 track, so the shuttle fades with the baseline's own dashErase (opacity = 1 - dashErase). */

const graphemes = (box: LtBox29): readonly LtRect29[] => box.lines[0]?.graphemes ?? [];
/**
 * A cell: the grapheme's own x and width; in y the authored p1 band, grown to cover the measured name line and the
 * grapheme itself (the font's full height, where the tops and tails of Gujarati vowel signs reach: 'ે', 'ુ', 'ૃ'),
 * but never into the role line's box. The authored band alone is the review's placeholder layout and can stop short
 * of the real line (a one-line band most of all).
 */
const cellRect = (g: LtRect29, box: LtBox29): LtRect29 => {
  const part = partRect(rw1aPart(ID, 'p1'), box);
  const line = box.lines[0]?.rect ?? g;
  const role = box.lines[1]?.rect;
  const lineFoot = line.y + line.height;
  const foot = Math.min(
    Math.max(lineFoot, g.y + g.height),
    role ? Math.max(lineFoot, role.y) : Number.POSITIVE_INFINITY,
  );
  const top = Math.min(part.y, line.y, g.y);
  const bottom = Math.max(part.y + part.height, foot);
  return { x: g.x, y: top, width: g.width, height: bottom - top };
};
const shuttleRect = (box: LtBox29): LtRect29 => partRect(rw1aPart(ID, 'p2'), box);

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const base = lineGeometry(rw1aPart(ID, 'p0'), box);
  const p2 = shuttleRect(box);
  const nodes: LtNode29[] = [
    {
      id: 'p0',
      part: 'p0',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: base.sw,
      rest: { x1: base.x1, y1: base.y, x2: base.x2, y2: base.y, dashArray: '1 1', dashOffset: 0, opacity: 1 },
    },
  ];
  graphemes(box).forEach((g, i) => {
    nodes.push({
      id: `p1-${String(i)}`,
      part: 'p1',
      kind: 'rect',
      fill: 'ground',
      stroke: 'accent',
      strokeWidth: HAIRLINE_CELL_STROKE_PX * box.px,
      rest: { ...rectPaint(cellRect(g, box)), opacity: 1 },
    });
  });
  nodes.push({
    id: 'p2',
    part: 'p2',
    kind: 'rect',
    fill: 'accent',
    rest: { ...rectPaint({ ...p2, x: box.width - p2.width }), rx: p2.height / 2, opacity: 1 },
  });
  return nodes;
}

/** One cell's own 0..1 reveal inside the shared cellReveal value (the shuttle lays cells left to right). */
const cellLocal = (reveal: number, i: number, n: number): number => {
  const start = (i / Math.max(1, n)) * (1 - HAIRLINE_CELL_WINDOW);
  return clamp01((reveal - start) / HAIRLINE_CELL_WINDOW);
};

function paint(phase: Rw1aPhase | 'landed', t: Rw1aTime, ctx: LtMotionContext29): readonly LtNodeFrame29[] {
  const { box } = ctx;
  const cap = (op: number) => rw1aCap(op, t.calm);
  const base = lineGeometry(rw1aPart(ID, 'p0'), box);
  const shuttle = shuttleRect(box);
  // text.maxTravelPx1080 from the JSON: a cell travels at most this far inside its own slot.
  const travel = rw1aItem(ID).text.maxTravelPx1080 * box.px;
  let scaleX = 1;
  let erase = 0;
  let baseEnd = base.x2;
  let sy = 1;
  let reveal = 1;
  let lm = 1;
  let p2x = box.width - shuttle.width;
  let p2op = 1;
  if (phase === 'in') {
    scaleX = rw1aValue(ID, 'in', 'p0', 'scaleX', t.ms);
    reveal = rw1aValue(ID, 'in', 'p1[*]', 'cellReveal', t.ms);
    p2x = rw1aValue(ID, 'in', 'p2', 'pathProgress', t.ms) * (box.width - shuttle.width);
  } else if (phase === 'out') {
    sy = rw1aValue(ID, 'out', 'p1[*]', 'scaleY', t.ms);
    erase = rw1aValue(ID, 'out', 'p0', 'dashErase', t.ms);
    p2op = 1 - erase;
  } else if (phase === 'takeover') {
    lm = rw1aValue(ID, 'takeover', MORPH.target, MORPH.property, t.ms);
    reveal = rw1aValue(ID, 'takeover', 'to.p1[*]', 'cellReveal', t.ms);
    baseEnd = lerp((ctx.from ?? box).width, box.width, lm);
  } else if (phase === 'loop') {
    p2x = rw1aValue(ID, 'loop', 'p2', 'pathProgress', t.ms) * (box.width - shuttle.width);
    p2op = rw1aValue(ID, 'loop', 'p2', 'opacity', t.ms);
  }
  // Takeover: the baseline and the cells that morph from the outgoing ones start as the outgoing parts; their colour
  // goes from the outgoing look's with them.
  const fromShare = Math.min(1, Math.max(0, 1 - lm));
  // The baseline and the shuttle start where the outgoing band is drawn (ctx.from x/y) and ease here with the morph;
  // the cells that morph from the outgoing ones are placed by its graphemes (already there).
  const lift = rw1aLift(phase, ctx, lm);
  const nodes: LtNodeFrame29[] = [
    {
      id: 'p0',
      x1: base.x1 + lift.x,
      y1: base.y + lift.y,
      x2: base.x1 + (baseEnd - base.x1) * scaleX + lift.x,
      y2: base.y + lift.y,
      dashArray: '1 1',
      dashOffset: -erase,
      opacity: cap(1),
      ...(phase === 'takeover' && { fromInk: fromShare }),
    },
  ];
  const own = graphemes(box);
  const outgoingBox = ctx.from ?? box;
  const outgoing = graphemes(outgoingBox);
  own.forEach((g, i) => {
    const to = cellRect(g, box);
    const fromG = outgoing[i];
    let r = to;
    let op = 1;
    let fromInk: number | undefined = phase === 'takeover' ? 0 : undefined;
    if (phase === 'takeover' && fromG) {
      r = lerpRect(cellRect(fromG, outgoingBox), to, lm);
      fromInk = fromShare;
    } else if (phase === 'in' || phase === 'takeover') {
      const local = cellLocal(reveal, i, own.length);
      r = { ...to, x: to.x - (1 - local) * travel };
      op = local;
    } else if (phase === 'out') {
      r = { ...to, y: to.y + to.height - to.height * sy, height: to.height * sy };
    }
    nodes.push({
      id: `p1-${String(i)}`,
      ...rectPaint(r),
      opacity: cap(op),
      ...(fromInk !== undefined && { fromInk }),
    });
  });
  nodes.push({
    id: 'p2',
    x: p2x + lift.x,
    y: shuttle.y + lift.y,
    width: shuttle.width,
    height: shuttle.height,
    rx: shuttle.height / 2,
    opacity: cap(p2op),
  });
  return nodes;
}

export const hairlineType29: LtMotion29 = ltOutFromLoop29({
  id: ID,
  kind: 'rework',
  // The item's own sha256 from the pinned JSON (rw1 data carries it as sourceSha256), not the whole file's.
  sha256: rw1aItem(ID).sourceSha256,
  owns: ['in', 'out', 'still', 'takeover'],
  ...rw1aLengths(ID),
  scene,
  frame: (phase, ms, ctx) => rw1aFrame(ID, phase, ms, ctx, paint, MORPH),
});

registerLtMotion29(hairlineType29);
