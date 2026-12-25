/**
 * swap-roll: lifecycle (keeps the native 'in'; owns out / still / takeover).
 * LT-ANIMATION-LIFECYCLES-29.json item swap-roll, sha256 20ffed19dca357109cfbdce1754394b2fa23939dbb0996919c55151e6d1b5d6e.
 *
 * The retained entry rolls the name up and the role down inside their own viewports (clipBox) over one plate. The
 * shared horizontal seam between those two viewports is the item's axis:
 * - out viewportSeamClose: the plate's upper and lower viewport edges travel into the seam while the ground closes
 *   about it; the closed seam then dissolves.
 * - takeover blankFrontExchange: blank plane leaves turn about the seam axis (projected points, no CSS 3D): the
 *   outgoing pair rolls away edge-on while the incoming pair rolls up flat, each incoming leaf carrying a front edge.
 * - still pairedSeamBreath: two thin highlights just above and below the seam breathe in opposite phases.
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
  lncFromPose,
  lncFromShift,
  lncLoopValue,
  lncOutMs,
  lncTakeoverWords,
  LNC_LOOP_OPACITY_MAX,
  LNC_OUT_WORD_KEYS,
  lncNodePaints,
  ltKeys29,
  n2,
} from '../kit/lifecycle-lnc-kit';
import { reviewedLowerThird } from '../../lower-third';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp } from '../../../lerp';

export const SWAP_ROLL_SHA256 = '20ffed19dca357109cfbdce1754394b2fa23939dbb0996919c55151e6d1b5d6e';
export const SWAP_ROLL_OUT_MS = 420;
export const SWAP_ROLL_TAKEOVER_MS = 600;
export const SWAP_ROLL_LOOP_MS = 12000;
/** out: nameMask+roleMask viewportSeamClose. */
export const SWAP_ROLL_OUT_KEYS = ltKeys29([
  [0, 0],
  [189, 0.8],
  [420, 1],
]);
/** takeover: shared.seam+to.blankFaces blankFrontExchange. */
export const SWAP_ROLL_TAKEOVER_KEYS = ltKeys29([
  [0, 0],
  [270, 0.78],
  [600, 1],
]);
/** loop: maskEdges pairedSeamBreath. */
export const SWAP_ROLL_LOOP_KEYS = ltKeys29([
  [0, 0],
  [6000, 1],
  [12000, 0],
]);

// NOT IN THE JSON (named for the owner's look):
/** Track value at which the two viewport edges meet in the seam (the out track's own 189 ms value); the closed
 * seam dissolves over the rest of the track. */
export const SWAP_ROLL_SEAM_MEET = 0.8;
/** Thickness of each viewport edge, authored 1080p px. */
export const SWAP_ROLL_EDGE_PX1080 = 2;
/** Thickness of each loop seam highlight and its distance from the seam, authored 1080p px. */
export const SWAP_ROLL_HIGHLIGHT_PX1080 = 2;
export const SWAP_ROLL_HIGHLIGHT_GAP_PX1080 = 3;
/** Perspective distance for the rolling leaves, authored 1080p px (the native rx uses perspective(1200px)). */
export const SWAP_ROLL_PERSPECTIVE_PX1080 = 1200;
/** Peak opacity of the text-ink shade on a leaf turned edge-on (a blank plane reads only by its turn). */
export const SWAP_ROLL_LEAF_SHADE_MAX = 0.14;
/** Peak opacity and stroke of an incoming leaf's front edge and of the shared seam line during takeover. */
export const SWAP_ROLL_FRONT_OPACITY = 0.9;
export const SWAP_ROLL_FRONT_PX1080 = 2;

/**
 * The shared horizontal seam: midway between the name viewport's foot and the role viewport's head. An outgoing band
 * (ctx.from) gives it at its own place: its measured lines already stand there, and its middle adds its y.
 */
export function swapRollSeamY(box: LtBox29): number {
  const name = box.lines[0]?.rect;
  const role = box.lines[1]?.rect;
  if (!name || !role) return (box.y ?? 0) + box.height / 2;
  return (name.y + name.height + role.y) / 2;
}

const NODE_IDS = [
  'from-ground',
  'leaf-out-up',
  'leaf-out-down',
  'leaf-in-up',
  'leaf-in-down',
  'front-up',
  'front-down',
  'seam',
  'edge-up',
  'edge-down',
  'hl-up',
  'hl-down',
] as const;
type NodeId = (typeof NODE_IDS)[number];

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const seam = swapRollSeamY(box);
  const edge = SWAP_ROLL_EDGE_PX1080 * box.px;
  const hl = SWAP_ROLL_HIGHLIGHT_PX1080 * box.px;
  const gap = SWAP_ROLL_HIGHLIGHT_GAP_PX1080 * box.px;
  const front = SWAP_ROLL_FRONT_PX1080 * box.px;
  const flat = `0,${n2(seam)} ${n2(box.width)},${n2(seam)} ${n2(box.width)},${n2(seam)} 0,${n2(seam)}`;
  // The outgoing pair's leaves are the outgoing lower third's: drawn in its look (fromText) in a takeover.
  const leaf = (id: NodeId, fill: 'text' | 'fromText' = 'text'): LtNode29 => ({
    id,
    part: 'blankFaces',
    kind: 'polygon',
    fill,
    rest: { opacity: 0, points: flat },
  });
  const line = (id: NodeId, part: string): LtNode29 => ({
    id,
    part,
    kind: 'line',
    stroke: 'accent',
    strokeWidth: front,
    rest: { opacity: 0, x1: 0, y1: seam, x2: box.width, y2: seam },
  });
  const bar = (id: NodeId, part: string, y: number, height: number): LtNode29 => ({
    id,
    part,
    kind: 'rect',
    fill: 'accent',
    rest: { opacity: 0, x: 0, y, width: box.width, height },
  });
  return [
    {
      id: 'from-ground',
      part: 'from.ground',
      kind: 'rect',
      // The outgoing plate, in the outgoing look's ground (M29-OWNER-LOOK D4).
      fill: 'fromGround',
      rest: { opacity: 0, x: 0, y: 0, width: box.width, height: box.height },
    },
    leaf('leaf-out-up', 'fromText'),
    leaf('leaf-out-down', 'fromText'),
    leaf('leaf-in-up'),
    leaf('leaf-in-down'),
    line('front-up', 'blankFaces.front'),
    line('front-down', 'blankFaces.front'),
    line('seam', 'shared.seam'),
    bar('edge-up', 'nameMask', 0, edge),
    bar('edge-down', 'roleMask', box.height - edge, edge),
    bar('hl-up', 'maskEdges', seam - gap - hl, hl),
    bar('hl-down', 'maskEdges', seam + gap, hl),
  ];
}

/**
 * viewportSeamClose(v): the upper edge (band top) and the lower edge (band foot) travel into the seam, reaching it
 * at SWAP_ROLL_SEAM_MEET; the native ground closes with them about the seam (scaleY, origin on the seam). Past the
 * meet the merged seam dissolves.
 */
export function swapRollSeamClose(box: LtBox29, v: number) {
  const seam = swapRollSeamY(box);
  const edge = SWAP_ROLL_EDGE_PX1080 * box.px;
  const close = clamp01(v / SWAP_ROLL_SEAM_MEET);
  const seamOpacity = clamp01((1 - v) / (1 - SWAP_ROLL_SEAM_MEET));
  return {
    seam,
    close,
    upperY: lerp(0, seam - edge / 2, close),
    lowerY: lerp(box.height - edge, seam - edge / 2, close),
    groundScaleY: 1 - close,
    seamOpacity,
  };
}

/**
 * One blank leaf hinged on the seam, turned theta (0 flat, pi/2 edge-on) away from the viewer, projected with
 * SWAP_ROLL_PERSPECTIVE_PX1080: its far edge rises (or drops) by d*cos(theta) and shrinks about the band's centre.
 * x is the band's left edge (a band drawn where the outgoing one is, ctx.from x).
 */
export function swapRollLeaf(
  width: number,
  seam: number,
  depth: number,
  sign: -1 | 1,
  theta: number,
  px: number,
  x = 0,
) {
  const p = SWAP_ROLL_PERSPECTIVE_PX1080 * px;
  const f = p / (p + depth * Math.sin(theta));
  const cx = x + width / 2;
  const farY = seam + sign * depth * Math.cos(theta) * f;
  const half = (width / 2) * f;
  const hinge = `${n2(x)},${n2(seam)} ${n2(x + width)},${n2(seam)}`;
  return {
    farY,
    x1: cx - half,
    x2: cx + half,
    points: `${hinge} ${n2(cx + half)},${n2(farY)} ${n2(cx - half)},${n2(farY)}`,
  };
}

export function swapRollValue(
  phase: 'out' | 'takeover' | 'still',
  ms: number,
  ctx: LtMotionContext29,
): number {
  if (phase === 'out') return ltSample29(SWAP_ROLL_OUT_KEYS, lncOutMs(ms, ctx, SWAP_ROLL_OUT_MS));
  if (phase === 'takeover') return ltSample29(SWAP_ROLL_TAKEOVER_KEYS, ms);
  return lncLoopValue(SWAP_ROLL_LOOP_KEYS, ms, ctx, SWAP_ROLL_LOOP_MS);
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (phase === 'in') return {};
  const { box } = ctx;
  const nodes = lncNodePaints(NODE_IDS);
  if (phase === 'out') {
    if (ctx.reduced)
      return { native: { panel: { op: 0 }, name: { op: 0 }, role: { op: 0 } }, nodes: nodes.list() };
    const at = lncOutMs(ms, ctx, SWAP_ROLL_OUT_MS);
    const g = swapRollSeamClose(box, swapRollValue('out', ms, ctx));
    const words = ltSample29(LNC_OUT_WORD_KEYS, at);
    nodes.set('edge-up', { opacity: g.seamOpacity, y: g.upperY });
    nodes.set('edge-down', { opacity: g.seamOpacity, y: g.lowerY });
    return {
      native: {
        panel: { op: 1, sy: g.groundScaleY, org: `50% ${n2((100 * g.seam) / box.height)}%` },
        name: { op: words },
        role: { op: words },
      },
      nodes: nodes.list(),
    };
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
    const v = swapRollValue('takeover', ms, ctx);
    const words = lncTakeoverWords(ms, ctx);
    const from = lncFromBox(ctx);
    // The outgoing band's place (ctx.from x, y): its seam already stands there (its measured lines do). The outgoing
    // pair rolls away in that place; the incoming pair, the seam and the native ground start there and come to this
    // band's own place with the morph.
    const fx = from.x ?? 0;
    const fy = from.y ?? 0;
    const shift = lncFromShift(ctx, v);
    const fromSeam = swapRollSeamY(from);
    const toSeam = swapRollSeamY(box);
    const away = (Math.PI / 2) * clamp01(v);
    const up = (Math.PI / 2) * (1 - clamp01(v));
    const outUp = swapRollLeaf(from.width, fromSeam, fromSeam - fy, -1, away, box.px, fx);
    const outDown = swapRollLeaf(from.width, fromSeam, from.height - (fromSeam - fy), 1, away, box.px, fx);
    const inUp = swapRollLeaf(box.width, toSeam + shift.y, toSeam, -1, up, box.px, shift.x);
    const inDown = swapRollLeaf(box.width, toSeam + shift.y, box.height - toSeam, 1, up, box.px, shift.x);
    const outShade = SWAP_ROLL_LEAF_SHADE_MAX * Math.sin(away);
    const inShade = SWAP_ROLL_LEAF_SHADE_MAX * Math.sin(up);
    const front = SWAP_ROLL_FRONT_OPACITY * Math.sin(2 * up);
    const seam = lerp(fromSeam, toSeam, v);
    nodes.set('from-ground', {
      opacity: words.from,
      ...lncFromPlace(from),
      width: from.width,
      height: from.height,
    });
    nodes.set('leaf-out-up', { opacity: outShade, points: outUp.points });
    nodes.set('leaf-out-down', { opacity: outShade, points: outDown.points });
    nodes.set('leaf-in-up', { opacity: inShade, points: inUp.points });
    nodes.set('leaf-in-down', { opacity: inShade, points: inDown.points });
    nodes.set('front-up', { opacity: front, x1: inUp.x1, x2: inUp.x2, y1: inUp.farY, y2: inUp.farY });
    nodes.set('front-down', {
      opacity: front,
      x1: inDown.x1,
      x2: inDown.x2,
      y1: inDown.farY,
      y2: inDown.farY,
    });
    nodes.set('seam', {
      opacity: SWAP_ROLL_FRONT_OPACITY * Math.sin(Math.PI * clamp01(v)),
      x1: lerp(fx, 0, v),
      x2: lerp(fx + from.width, box.width, v),
      y1: seam,
      y2: seam,
    });
    return {
      native: { panel: { op: 1, ...lncFromPose(ctx, v) }, name: { op: words.to }, role: { op: words.to } },
      nodes: nodes.list(),
      fromWords: words.from,
    };
  }
  // still: pairedSeamBreath. Reduced holds the landed frame with no loop.
  if (!ctx.reduced) {
    const v = swapRollValue('still', ms, ctx);
    nodes.set('hl-up', { opacity: LNC_LOOP_OPACITY_MAX * v });
    nodes.set('hl-down', { opacity: LNC_LOOP_OPACITY_MAX * (1 - v) });
  }
  return { native: { panel: { op: 1 }, name: { op: 1 }, role: { op: 1 } }, nodes: nodes.list() };
}

export const SWAP_ROLL_MOTION: LtMotion29 = ltOutFromLoop29({
  id: 'swap-roll',
  kind: 'lifecycle',
  sha256: SWAP_ROLL_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedLowerThird('swap-roll')?.inMs ?? 850,
  outMs: SWAP_ROLL_OUT_MS,
  takeoverMs: SWAP_ROLL_TAKEOVER_MS,
  loopMs: SWAP_ROLL_LOOP_MS,
  scene,
  frame,
});

registerLtMotion29(SWAP_ROLL_MOTION);
