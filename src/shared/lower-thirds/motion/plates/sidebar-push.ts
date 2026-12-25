/**
 * sidebar-push ("Hinged plane", reworks JSON, item sha 68b04dce...): a blank plane turns around a narrow fixed
 * vertical edge and lies level before the words appear. Parts only: the reading ground is the native panel and the
 * words are native, so nothing here draws a ground or text.
 */
import {
  ltLoopMs29,
  ltSample29,
  registerLtMotion29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from '../kit/contract';
import {
  clipToBand,
  fromPanel,
  hingedPlane,
  LT_CALM_IN_MS_29,
  LT_CALM_LOOP_MS_29,
  LT_CALM_OUT_MS_29,
  LT_CALM_TAKEOVER_MS_29,
  ornamentOp,
  partRect,
  phaseMs,
  pointsAttr,
  type Part29,
} from '../kit/rw1b-geometry';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerpRect } from '../../../lerp';

export const SIDEBAR_PUSH_ID = 'sidebar-push';
export const SIDEBAR_PUSH_SHA256 = '68b04dce4687b90966be0b7a07a2170dac2c8397abd036f46750d77cd7cb072d';

/** JSON parts (normalised to the band). */
export const SIDEBAR_PUSH_PARTS = {
  p0: { x: 0.02, y: 0.04, width: 0.008, height: 0.92 },
  p1: { x: 0.04, y: 0.04, width: 0.96, height: 0.92 },
  p2: { x: 0.035, y: 0.04, width: 0.02, height: 0.92 },
} as const satisfies Record<string, Part29>;

const k = (...pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** JSON keyframes, verbatim. */
export const SIDEBAR_PUSH_KEYS = {
  in: {
    p1RotateYdeg: k([0, -58], [380, 0], [700, 0]),
    p2Opacity: k([0, 0.4], [380, 0], [700, 0]),
    p0ScaleY: k([0, 0], [200, 1], [700, 1]),
    name: k([0, 0], [240, 0], [500, 1]),
    role: k([0, 0], [300, 0], [560, 1]),
  },
  out: {
    p1ScaleX: k([100, 1], [320, 0.04], [420, 0]),
    p0Opacity: k([240, 1], [420, 0]),
    name: k([0, 1], [140, 0], [420, 0]),
    role: k([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    edgeBoundsMorph: k([0, 0], [300, 1], [600, 1]),
    toP1RotateYdeg: k([0, -30], [320, 0], [600, 0]),
    fromWords: k([0, 1], [300, 1], [600, 0]),
    toWords: k([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    p0HighlightProgress: k([0, 0], [6000, 1], [12000, 0]),
    p0Opacity: k([0, 0.8], [6000, 1], [12000, 0.8]),
  },
} as const;

export const SIDEBAR_PUSH_IN_MS = 700;
export const SIDEBAR_PUSH_OUT_MS = 420;
export const SIDEBAR_PUSH_TAKEOVER_MS = 600;
export const SIDEBAR_PUSH_LOOP_MS = 12000;

/** NOT IN THE JSON. rw1's 900px perspective was authored against its 564px-wide plane (1280x720 scene); the ratio is
 *  kept so the projected turn looks the same at any band width (a fixed 900 px would pass through the plane). */
export const SIDEBAR_PUSH_PERSPECTIVE_PX = 900;
export const SIDEBAR_PUSH_PERSPECTIVE_PLANE_PX = 564;
/** NOT IN THE JSON. The loop's "low-opacity sheen" along the fixed edge: its length (fraction of the edge) and peak
 *  opacity; it fades with sin(pi * progress) so the loop returns exactly to its first frame. */
export const SIDEBAR_PUSH_SHEEN_LEN = 0.2;
export const SIDEBAR_PUSH_SHEEN_OP = 0.35;
/** NOT IN THE JSON. Where scaleY grows the edge from: its centre. */
export const SIDEBAR_PUSH_EDGE_ORIGIN = '50% 50%';

const NO_ACCENT_FLARE = { accent: { op: 0 }, flare: { op: 0 } } as const;

function words(name: number, role: number) {
  return { name: { op: name }, role: { op: role }, ...NO_ACCENT_FLARE };
}

interface State {
  p0Rect: ReturnType<typeof partRect>;
  p1Rect: ReturnType<typeof partRect>;
  p0Op: number;
  p0ScaleY: number;
  p1Deg: number;
  p1ScaleX: number;
  p2Op: number;
  sheenProgress: number;
  sheenOp: number;
  /** Takeover only: the outgoing look's share of the fixed edge's colour (it morphs from the outgoing edge). */
  p0FromInk?: number;
  /** Takeover only: how far the plane still stands toward the outgoing band's place (ctx.from x, y), band px. */
  p1Off?: readonly [number, number];
}

const planePoints = (ctx: LtMotionContext29, s: State): string => {
  const full = partRect(SIDEBAR_PUSH_PARTS.p1, ctx.box);
  const rect = { ...s.p1Rect, x: full.x + full.width * (1 - s.p1ScaleX), width: full.width * s.p1ScaleX };
  const perspective = (full.width * SIDEBAR_PUSH_PERSPECTIVE_PX) / SIDEBAR_PUSH_PERSPECTIVE_PLANE_PX;
  const plane = clipToBand(hingedPlane(rect, s.p1Deg, perspective), ctx.box);
  // Takeover: the plane, clipped as at home, moves whole with its hinge from where the outgoing band is drawn.
  const off = s.p1Off;
  return pointsAttr(off ? plane.map(([x, y]) => [x + off[0], y + off[1]] as const) : plane);
};

function landed(ctx: LtMotionContext29): State {
  return {
    p0Rect: partRect(SIDEBAR_PUSH_PARTS.p0, ctx.box),
    p1Rect: partRect(SIDEBAR_PUSH_PARTS.p1, ctx.box),
    p0Op: 1,
    p0ScaleY: 1,
    p1Deg: 0,
    p1ScaleX: 1,
    p2Op: 0,
    sheenProgress: 0,
    sheenOp: 0,
  };
}

function nodes(ctx: LtMotionContext29, s: State): LtNodeFrame29[] {
  const sheenLen = s.p0Rect.height * SIDEBAR_PUSH_SHEEN_LEN;
  return [
    { id: 'p2', opacity: ornamentOp(ctx, s.p2Op) },
    { id: 'p1', points: planePoints(ctx, s), opacity: ornamentOp(ctx, 1) },
    {
      id: 'p0',
      x: s.p0Rect.x,
      y: s.p0Rect.y,
      width: s.p0Rect.width,
      height: s.p0Rect.height,
      opacity: ornamentOp(ctx, s.p0Op),
      transform: `scale(1, ${String(s.p0ScaleY)})`,
      origin: SIDEBAR_PUSH_EDGE_ORIGIN,
      ...(s.p0FromInk !== undefined && { fromInk: s.p0FromInk }),
    },
    {
      id: 'p0-sheen',
      x: s.p0Rect.x,
      y: s.p0Rect.y + s.sheenProgress * (s.p0Rect.height - sheenLen),
      width: s.p0Rect.width,
      height: sheenLen,
      opacity: ornamentOp(ctx, s.sheenOp),
    },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const s = landed(ctx);
  if (phase === 'in') {
    if (ctx.reduced) return { native: words(1, 1), nodes: nodes(ctx, s) };
    const t = phaseMs(ctx, ms, SIDEBAR_PUSH_IN_MS, LT_CALM_IN_MS_29);
    const K = SIDEBAR_PUSH_KEYS.in;
    s.p1Deg = ltSample29(K.p1RotateYdeg, t);
    s.p2Op = ltSample29(K.p2Opacity, t);
    s.p0ScaleY = ltSample29(K.p0ScaleY, t);
    return {
      native: words(ltSample29(K.name, t), ltSample29(K.role, t)),
      nodes: nodes(ctx, s),
    };
  }
  if (phase === 'out') {
    const t = phaseMs(ctx, ms, SIDEBAR_PUSH_OUT_MS, LT_CALM_OUT_MS_29);
    const K = SIDEBAR_PUSH_KEYS.out;
    s.p1ScaleX = ltSample29(K.p1ScaleX, t);
    s.p0Op = ltSample29(K.p0Opacity, t);
    return {
      native: words(ltSample29(K.name, t), ltSample29(K.role, t)),
      nodes: nodes(ctx, s),
    };
  }
  if (phase === 'takeover') {
    if (ctx.reduced) return { native: words(1, 1), nodes: nodes(ctx, s), fromWords: 0 };
    const t = phaseMs(ctx, ms, SIDEBAR_PUSH_TAKEOVER_MS, LT_CALM_TAKEOVER_MS_29);
    const K = SIDEBAR_PUSH_KEYS.takeover;
    s.p1Deg = ltSample29(K.toP1RotateYdeg, t);
    // The fixed edge hands over: it morphs from the outgoing edge to this one (absent: it is already here), its colour
    // from the outgoing look's with it.
    const edge = ltSample29(K.edgeBoundsMorph, t);
    s.p0FromInk = Math.min(1, Math.max(0, 1 - edge));
    if (ctx.from) {
      s.p0Rect = lerpRect(partRect(SIDEBAR_PUSH_PARTS.p0, ctx.from), s.p0Rect, edge);
      // The plane is this item's own, but it is drawn from the start: it turns on the edge, so it comes with it.
      s.p1Off = [(ctx.from.x ?? 0) * (1 - edge), (ctx.from.y ?? 0) * (1 - edge)];
    }
    const w = ltSample29(K.toWords, t);
    // The native panel (its landed pose, drawn from the start) comes from the outgoing band's place with the edge.
    return {
      native: { ...words(w, w), ...fromPanel(SIDEBAR_PUSH_ID, ctx, edge) },
      nodes: nodes(ctx, s),
      fromWords: ltSample29(K.fromWords, t),
    };
  }
  // still: the on-air loop, ornament only
  if (ctx.reduced) return { native: words(1, 1), nodes: nodes(ctx, s) };
  const loopT =
    ctx.movement === 'calm' ? ltLoopMs29(ms, LT_CALM_LOOP_MS_29) / 2 : ltLoopMs29(ms, SIDEBAR_PUSH_LOOP_MS);
  const K = SIDEBAR_PUSH_KEYS.loop;
  s.p0Op = ltSample29(K.p0Opacity, loopT);
  s.sheenProgress = ltSample29(K.p0HighlightProgress, loopT);
  s.sheenOp = SIDEBAR_PUSH_SHEEN_OP * Math.sin(Math.PI * s.sheenProgress);
  return { native: words(1, 1), nodes: nodes(ctx, s) };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const s = landed(ctx);
  const rect = (r: ReturnType<typeof partRect>) => ({ x: r.x, y: r.y, width: r.width, height: r.height });
  return [
    {
      id: 'p2',
      part: 'p2',
      kind: 'rect',
      fill: 'accent',
      rest: { ...rect(partRect(SIDEBAR_PUSH_PARTS.p2, ctx.box)), opacity: 0 },
    },
    {
      id: 'p1',
      part: 'p1',
      kind: 'polygon',
      fill: 'ground',
      rest: { points: planePoints(ctx, s), opacity: 1 },
    },
    {
      id: 'p0',
      part: 'p0',
      kind: 'rect',
      fill: 'accent',
      rest: { ...rect(s.p0Rect), opacity: 1, transform: 'scale(1, 1)', origin: SIDEBAR_PUSH_EDGE_ORIGIN },
    },
    {
      id: 'p0-sheen',
      part: 'p0',
      kind: 'rect',
      fill: 'text',
      rest: {
        x: s.p0Rect.x,
        y: s.p0Rect.y,
        width: s.p0Rect.width,
        height: s.p0Rect.height * SIDEBAR_PUSH_SHEEN_LEN,
        opacity: 0,
      },
    },
  ];
}

export const sidebarPush: LtMotion29 = ltOutFromLoop29({
  id: SIDEBAR_PUSH_ID,
  kind: 'rework',
  sha256: SIDEBAR_PUSH_SHA256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: SIDEBAR_PUSH_IN_MS,
  outMs: SIDEBAR_PUSH_OUT_MS,
  takeoverMs: SIDEBAR_PUSH_TAKEOVER_MS,
  loopMs: SIDEBAR_PUSH_LOOP_MS,
  scene,
  frame,
});

registerLtMotion29(sidebarPush);
