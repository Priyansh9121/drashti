/**
 * letter-spread (lifecycle, Pro): keeps its native 'in' (letters gather in from wide spacing); owns out, still
 * and takeover. LT-ANIMATION-LIFECYCLES-29.json item sha256 f41f0cb8…
 *
 * Its ornament is a pair of extent guides per text line: a hairline connector from each band edge to a small node
 * just outside the line's measured text extent (left and right of the words, at the line's middle height).
 * - out connectorShorten: the outer reading ground contracts (clip) to the union text extent while each
 *   connector's outer end follows it in, so the connectors shorten to their nodes; graphemes fade in place.
 *   Past the authored 0.74 key the contracted ground and the nodes clear.
 * - takeover textExtentConnectorMorph: each node moves from the outgoing line's measured extent end to the
 *   incoming one's (and each outer end from the outgoing band edge to the incoming one), so the connectors
 *   lengthen or shorten between the two extents while the whole words crossfade above.
 * - loop extentGuideTravel: a fine point runs along the name's left connector from its edge node into its
 *   extent node, passes the measured extent unseen and runs out along the right connector to the right edge
 *   node, then returns. Nothing moves inside the word bounds.
 */
import {
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
} from '../kit/contract';
import type { LtMotionFrame29, LtMotionPhase29, LtNode29, LtNodeFrame29 } from '../kit/contract';
import {
  calmOrReduced,
  clamp01,
  fromPlacePose,
  keys29,
  landedNative,
  lerp,
  LNB_LOOP_OPACITY_MAX,
  loopValue,
  outFade,
  outWords,
  pct,
  reviewedInMs,
  stage,
  takeoverWords,
} from '../kit/lnb-kit';

export const LETTER_SPREAD_ID = 'letter-spread';
export const LETTER_SPREAD_SHA256 = 'f41f0cb8db7cf6fe59bef3d2b44046fa6ffb1371697eb77ca405e7cd4e5dd4ea';
/** JSON out: outerGround+guides connectorShorten. */
export const LETTER_SPREAD_OUT_KEYS = keys29([0, 0], [189, 0.74], [420, 1]);
/** JSON takeover: shared.guides textExtentConnectorMorph. */
export const LETTER_SPREAD_TAKEOVER_KEYS = keys29([0, 0], [270, 0.8], [600, 1]);
/** JSON loop: guideNodes extentGuideTravel (period 12000, continuous). */
export const LETTER_SPREAD_LOOP_KEYS = keys29([0, 0], [6000, 1], [12000, 0]);
export const LETTER_SPREAD_OUT_MS = 420;
export const LETTER_SPREAD_TAKEOVER_MS = 600;
export const LETTER_SPREAD_LOOP_MS = 12000;
/** The out track's 0.74 key (189 ms) ends the contraction; the contracted ground and nodes clear after it. */
export const LETTER_SPREAD_CONTRACT_END = 0.74;

/** NOT IN THE JSON (owner's look): gap between a line's text extent and its guide node, 1080p px. */
export const LETTER_SPREAD_GUIDE_GAP_PX = 10;
/** NOT IN THE JSON: inset of a connector's outer end (edge node) from the band edge, 1080p px. */
export const LETTER_SPREAD_EDGE_INSET_PX = 14;
/** NOT IN THE JSON: connector hairline width, 1080p px. */
export const LETTER_SPREAD_GUIDE_STROKE_PX = 1.5;
/** NOT IN THE JSON: guide node radius, 1080p px. */
export const LETTER_SPREAD_NODE_R_PX = 2.5;
/** NOT IN THE JSON: the travelling point's radius, 1080p px. */
export const LETTER_SPREAD_POINT_R_PX = 3;
/** NOT IN THE JSON: on-air guide opacity (held at the JSON loopOpacityMax so the guides stay dims). */
export const LETTER_SPREAD_GUIDE_OPACITY = LNB_LOOP_OPACITY_MAX;
/** NOT IN THE JSON: fraction of the travel over which the point fades at each node it reaches. */
export const LETTER_SPREAD_POINT_FADE = 0.125;

/** One line's guides in band pixels: edge node, extent node (left), extent node, edge node (right). */
export interface LetterSpreadGuide {
  readonly y: number;
  readonly outerL: number;
  readonly innerL: number;
  readonly innerR: number;
  readonly outerR: number;
}

/**
 * An outgoing band (ctx.from) gives its guides at its own place: its measured lines already stand there, and its band
 * edges are at its x (left) and x + width (right).
 */
export function letterSpreadGuides(box: LtBox29): LetterSpreadGuide[] {
  const gap = LETTER_SPREAD_GUIDE_GAP_PX * box.px;
  const edge = LETTER_SPREAD_EDGE_INSET_PX * box.px;
  const left = box.x ?? 0;
  const right = left + box.width;
  return box.lines.slice(0, 2).map(({ rect }) => {
    const innerL = Math.max(left, rect.x - gap);
    const innerR = Math.min(right, rect.x + rect.width + gap);
    return {
      y: rect.y + rect.height / 2,
      outerL: Math.min(left + edge, innerL),
      innerL,
      innerR,
      outerR: Math.max(right - edge, innerR),
    };
  });
}

const lerpGuide = (a: LetterSpreadGuide, b: LetterSpreadGuide, t: number): LetterSpreadGuide => ({
  y: lerp(a.y, b.y, t),
  outerL: lerp(a.outerL, b.outerL, t),
  innerL: lerp(a.innerL, b.innerL, t),
  innerR: lerp(a.innerR, b.innerR, t),
  outerR: lerp(a.outerR, b.outerR, t),
});

/** Connector outer ends drawn at `shorten` of the way from their edge nodes to their extent nodes. */
function guidePaint(g: LetterSpreadGuide, line: number, shorten: number, opacity: number): LtNodeFrame29[] {
  return [
    {
      id: `p0-${String(line)}-l`,
      x1: lerp(g.outerL, g.innerL, shorten),
      y1: g.y,
      x2: g.innerL,
      y2: g.y,
      opacity,
    },
    {
      id: `p0-${String(line)}-r`,
      x1: g.innerR,
      y1: g.y,
      x2: lerp(g.outerR, g.innerR, shorten),
      y2: g.y,
      opacity,
    },
    { id: `p1-${String(line)}-l`, cx: g.innerL, cy: g.y, opacity },
    { id: `p1-${String(line)}-r`, cx: g.innerR, cy: g.y, opacity },
  ];
}

/** extentGuideTravel: where the point is along the name's guides at a loop value, and how dim. */
export function letterSpreadPoint(g: LetterSpreadGuide, value: number) {
  const u = clamp01(value);
  const cx = u <= 0.5 ? lerp(g.outerL, g.innerL, u / 0.5) : lerp(g.innerR, g.outerR, (u - 0.5) / 0.5);
  const fade = Math.min(1, u / LETTER_SPREAD_POINT_FADE, (1 - u) / LETTER_SPREAD_POINT_FADE);
  const across = Math.abs(u - 0.5) / LETTER_SPREAD_POINT_FADE;
  return { cx, cy: g.y, opacity: LNB_LOOP_OPACITY_MAX * Math.min(fade, across, 1) };
}

/** connectorShorten geometry at an out value: the ground's clip and the connectors' shortening. */
export function letterSpreadOutGeometry(box: LtBox29, value: number) {
  const guides = letterSpreadGuides(box);
  const contract = stage(value, 0, LETTER_SPREAD_CONTRACT_END);
  const clear = stage(value, LETTER_SPREAD_CONTRACT_END, 1);
  const left = guides.length ? Math.min(...guides.map((g) => g.innerL)) : 0;
  const right = guides.length ? Math.max(...guides.map((g) => g.innerR)) : box.width;
  const w = Math.max(1, box.width);
  return {
    guides,
    contract,
    clear,
    clip: `inset(0 ${pct((contract * (box.width - right)) / w)} 0 ${pct((contract * left) / w)})`,
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const px = ctx.box.px;
  const nodes: LtNode29[] = [];
  letterSpreadGuides(ctx.box).forEach((g, line) => {
    for (const paint of guidePaint(g, line, 0, LETTER_SPREAD_GUIDE_OPACITY)) {
      const { id, ...rest } = paint;
      const connector = id.startsWith('p0');
      nodes.push(
        connector
          ? {
              id,
              part: 'p0',
              kind: 'line',
              stroke: 'accent',
              strokeWidth: LETTER_SPREAD_GUIDE_STROKE_PX * px,
              rest,
            }
          : {
              id,
              part: 'p1',
              kind: 'dot',
              fill: 'accent',
              rest: { ...rest, r: LETTER_SPREAD_NODE_R_PX * px },
            },
      );
    }
  });
  const first = letterSpreadGuides(ctx.box)[0];
  nodes.push({
    id: 'p2',
    part: 'p2',
    kind: 'dot',
    fill: 'accent',
    rest: { cx: first?.outerL ?? 0, cy: first?.y ?? 0, r: LETTER_SPREAD_POINT_R_PX * px, opacity: 0 },
  });
  return nodes;
}

const NATIVE = landedNative(LETTER_SPREAD_ID);

function landedNodes(ctx: LtMotionContext29, opacity: number): LtNodeFrame29[] {
  return letterSpreadGuides(ctx.box).flatMap((g, line) => guidePaint(g, line, 0, opacity));
}

function out(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  if (calmOrReduced(ctx)) {
    const op = outFade(ms);
    return {
      native: { ...NATIVE, panel: { op }, name: { op }, role: { op } },
      nodes: [...landedNodes(ctx, LETTER_SPREAD_GUIDE_OPACITY * op), { id: 'p2', opacity: 0 }],
    };
  }
  const value = ltSample29(LETTER_SPREAD_OUT_KEYS, ms);
  const geometry = letterSpreadOutGeometry(ctx.box, value);
  const words = outWords(ms);
  const opacity = LETTER_SPREAD_GUIDE_OPACITY * (1 - geometry.clear);
  return {
    native: {
      ...NATIVE,
      panel: { op: 1 - geometry.clear, cl: geometry.clip },
      name: { op: words },
      role: { op: words },
    },
    nodes: [
      ...geometry.guides.flatMap((g, line) => guidePaint(g, line, geometry.contract, opacity)),
      { id: 'p2', opacity: 0 },
    ],
  };
}

function takeover(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const words = takeoverWords(ms, ctx);
  const value = calmOrReduced(ctx) ? 1 : ltSample29(LETTER_SPREAD_TAKEOVER_KEYS, ms);
  const to = letterSpreadGuides(ctx.box);
  const from = ctx.from ? letterSpreadGuides(ctx.from) : to;
  // A line the outgoing band has no guides for starts as this one's, at the outgoing band's place (ctx.from x, y).
  const fx = ctx.from?.x ?? 0;
  const fy = ctx.from?.y ?? 0;
  const placed = (g: LetterSpreadGuide): LetterSpreadGuide => ({
    y: g.y + fy,
    outerL: g.outerL + fx,
    innerL: g.innerL + fx,
    innerR: g.innerR + fx,
    outerR: g.outerR + fx,
  });
  // The guides start on the outgoing extents: their colour goes from the outgoing look's with them.
  const fromInk = Math.min(1, Math.max(0, 1 - value));
  return {
    // The ground starts where the outgoing band is drawn and comes to its own place with the guides.
    native: {
      ...NATIVE,
      panel: { op: 1, ...fromPlacePose(ctx, value) },
      name: { op: words.to },
      role: { op: words.to },
    },
    nodes: [
      ...to.flatMap((g, line) =>
        guidePaint(lerpGuide(from[line] ?? placed(g), g, value), line, 0, LETTER_SPREAD_GUIDE_OPACITY).map(
          (n) => ({
            ...n,
            fromInk,
          }),
        ),
      ),
      { id: 'p2', opacity: 0 },
    ],
    fromWords: words.from,
  };
}

function still(ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const guides = landedNodes(ctx, LETTER_SPREAD_GUIDE_OPACITY);
  const first = letterSpreadGuides(ctx.box)[0];
  if (ctx.reduced || !first) return { native: NATIVE, nodes: [...guides, { id: 'p2', opacity: 0 }] };
  const point = letterSpreadPoint(first, loopValue(LETTER_SPREAD_LOOP_KEYS, LETTER_SPREAD_LOOP_MS, ms, ctx));
  return { native: NATIVE, nodes: [...guides, { id: 'p2', ...point }] };
}

export const LETTER_SPREAD_MOTION: LtMotion29 = {
  id: LETTER_SPREAD_ID,
  kind: 'lifecycle',
  sha256: LETTER_SPREAD_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedInMs(LETTER_SPREAD_ID),
  outMs: LETTER_SPREAD_OUT_MS,
  takeoverMs: LETTER_SPREAD_TAKEOVER_MS,
  loopMs: LETTER_SPREAD_LOOP_MS,
  scene,
  frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
    if (phase === 'out') return out(ms, ctx);
    if (phase === 'takeover') return takeover(ms, ctx);
    if (phase === 'still') return still(ms, ctx);
    return {};
  },
};
registerLtMotion29(LETTER_SPREAD_MOTION);
