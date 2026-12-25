/**
 * glint-edge, "Dotted edge" (reviewed-48 rework): twelve top-edge points (p0-0..p0-11) feed twelve segmented fill
 * columns (p1-0..p1-11) that drain into the bottom rule (p2). Keyframes: LT_REWORK_GLINT_EDGE_29 (verbatim JSON).
 */
import { LT_REWORK_GLINT_EDGE_29 as design } from '../../rework/lt-rework-glint-edge';
import {
  drainToBottom29,
  relayChain29,
  relayTravel29,
  spacingMorph29,
  type Rect29,
} from '../../rework/lt-rework-painters';
import {
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from '../kit/contract';
import {
  rwAway29,
  rwCap29,
  rwClock29,
  rwNative29,
  rwPanelAway29,
  rwValue29,
  rwWords29,
  RW_HOME_29,
} from '../kit/rw2a-kit';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

/** The chain length (JSON target p0[*12], p1[*12]). */
export const GLINT_EDGE_COUNT_29 = 12;
const N = GLINT_EDGE_COUNT_29;
/** Not in the JSON: the columns scale from the top edge down ("top-to-bottom fill"). */
export const GLINT_EDGE_COLUMN_ORIGIN_29 = 'center top';

const part = (id: string) => {
  const p = design.parts.find((q) => q.id === id);
  if (!p) throw new Error(`glint-edge part ${id}`);
  return p;
};
const P0 = part('p0');
const P1 = part('p1');
const P2 = part('p2');
const ids = Array.from({ length: N }, (_, i) => String(i));

/**
 * Column boundaries (N + 1 x positions) of a band; the dots sit on the column centres. An outgoing band (ctx.from)
 * carries its place in x, so its boundaries stand where it is drawn.
 */
export function glintEdgeBoundaries29(box: LtBox29): readonly number[] {
  const x = box.x ?? 0;
  return Array.from({ length: N + 1 }, (_, i) => x + (P1.x + (i / N) * P1.width) * box.width);
}
const dotXs = (b: readonly number[]) => ids.map((_, i) => ((b[i] ?? 0) + (b[i + 1] ?? 0)) / 2);
const ruleRect = (box: LtBox29): Rect29 => ({
  x: P2.x * box.width,
  y: P2.y * box.height,
  width: P2.width * box.width,
  height: P2.height * box.height,
});
const columnRect = (box: LtBox29, i: number, b: readonly number[] = glintEdgeBoundaries29(box)): Rect29 => ({
  x: b[i] ?? 0,
  y: P1.y * box.height,
  width: (b[i + 1] ?? 0) - (b[i] ?? 0),
  height: P1.height * box.height,
});
const dotY = (box: LtBox29) => (P0.y + P0.height / 2) * box.height;
const dotR = (box: LtBox29) => (P0.height * box.height) / 2;

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const xs = dotXs(glintEdgeBoundaries29(box));
  const rule = ruleRect(box);
  return [
    ...ids.map((k, i): LtNode29 => ({
      id: `p1-${k}`,
      part: 'p1',
      kind: 'rect',
      fill: 'ground',
      rest: {
        ...columnRect(box, i),
        opacity: 1,
        transform: 'scaleY(1)',
        origin: GLINT_EDGE_COLUMN_ORIGIN_29,
      },
    })),
    {
      id: 'p2',
      part: 'p2',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: rule.height,
      rest: {
        x1: rule.x,
        y1: rule.y + rule.height / 2,
        x2: rule.x + rule.width,
        y2: rule.y + rule.height / 2,
        opacity: 1,
        transform: 'scaleX(1)',
        origin: 'left center',
      },
    },
    ...ids.map((k, i): LtNode29 => ({
      id: `p0-${k}`,
      part: 'p0',
      kind: 'dot',
      fill: 'accent',
      rest: { cx: xs[i] ?? 0, cy: dotY(box), r: dotR(box), opacity: 1 },
    })),
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29) {
  const clock = rwClock29(design, phase, ms, ctx);
  const { box } = ctx;
  const words = rwWords29(design, clock);
  const cap = (x: number) => rwCap29(clock, x);
  const v = (target: string, property: string) => rwValue29(design, clock.phase, target, property, clock.at);
  const to = glintEdgeBoundaries29(box);
  const rule = ruleRect(box);
  let boundaries = to;
  let dotOpacity: (i: number) => number = () => 1;
  let columnScale = 1;
  let drain = 0;
  let dotFromInk: number | undefined;
  let columnOpacity = 1;
  let ruleOpacity = 1;
  let ruleScale = 1;
  // Takeover: how far the parts (and the panel) still stand at the outgoing band's place.
  let away = RW_HOME_29;
  // The rule's and the dots' place, on each axis the outgoing band is drawn off this one's (ctx.from), is given in every
  // takeover frame, home once the spacing is through, and in the still: no frame leaves a part where an earlier one
  // put it, and nothing rests on the view's reset to rest (A188).
  const placed = (axis: 'x' | 'y') =>
    clock.phase === 'loop' || (clock.phase === 'takeover' && (ctx.from?.[axis] ?? 0) !== 0);

  if (clock.phase === 'in') {
    const progress = v('p0[*12]', 'relayProgress');
    dotOpacity = (i) => relayChain29(i, N, progress);
    columnScale = v('p1[*12]', 'scaleY');
    ruleScale = v('p2', 'scaleX');
  } else if (clock.phase === 'out') {
    const o = v('p0[*12]', 'opacity');
    dotOpacity = () => o;
    drain = v('p1[*12]', 'drainToBottom');
    ruleOpacity = v('p2', 'opacity');
    // Drained columns are the rule's ink: they fade with the rule instead of outliving it.
    columnOpacity = ruleOpacity;
  } else if (clock.phase === 'takeover') {
    const from = ctx.from ? glintEdgeBoundaries29(ctx.from) : to;
    const spacing = v('shared.points', 'spacingMorph');
    boundaries = spacingMorph29(from, to, spacing) ?? to;
    // The points start at the outgoing spacing: their colour goes from the outgoing look's accent with them.
    dotFromInk = Math.min(1, Math.max(0, 1 - spacing));
    // The columns, the dots' row, the rule (and the panel) start where the outgoing band is drawn (ctx.from x/y) and
    // move home with the points' spacing (the boundaries carry the outgoing x themselves).
    away = rwAway29(ctx, spacing);
    columnScale = v('to.p1[*12]', 'scaleY');
  } else if (!clock.noLoop) {
    const progress = rwValue29(design, 'loop', 'p0[*12]', 'relayProgress', clock.at);
    const max = rwValue29(design, 'loop', 'p0[*12]', 'maxOpacity', clock.at);
    dotOpacity = (i) => relayTravel29(i, N, progress, max);
  }

  const xs = dotXs(boundaries);
  const nodes: LtNodeFrame29[] = [
    ...ids.map((k, i): LtNodeFrame29 => {
      const r = drainToBottom29(columnRect(box, i, boundaries), rule, drain);
      return {
        id: `p1-${k}`,
        ...r,
        y: r.y + away.y,
        opacity: cap(columnOpacity),
        transform: `scaleY(${String(columnScale)})`,
        origin: GLINT_EDGE_COLUMN_ORIGIN_29,
      };
    }),
    {
      id: 'p2',
      ...(placed('x') && { x1: rule.x + away.x, x2: rule.x + rule.width + away.x }),
      ...(placed('y') && {
        y1: rule.y + rule.height / 2 + away.y,
        y2: rule.y + rule.height / 2 + away.y,
      }),
      opacity: cap(ruleOpacity),
      transform: `scaleX(${String(ruleScale)})`,
      origin: 'left center',
    },
    ...ids.map((k, i): LtNodeFrame29 => ({
      id: `p0-${k}`,
      cx: xs[i] ?? 0,
      ...(placed('y') && { cy: dotY(box) + away.y }),
      opacity: cap(dotOpacity(i)),
      ...(dotFromInk !== undefined && { fromInk: dotFromInk }),
    })),
  ];
  return {
    native: rwNative29(words, rwPanelAway29(design.id, ctx, away)),
    nodes,
    ...(clock.phase === 'takeover' ? { fromWords: words.from } : {}),
  };
}

export const GLINT_EDGE_MOTION_29: LtMotion29 = ltOutFromLoop29({
  id: design.id,
  kind: 'rework',
  sha256: design.sha256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: design.in.durationMs,
  outMs: design.out.durationMs,
  takeoverMs: design.takeover.durationMs,
  loopMs: design.loop.durationMs,
  scene,
  frame,
});
registerLtMotion29(GLINT_EDGE_MOTION_29);
