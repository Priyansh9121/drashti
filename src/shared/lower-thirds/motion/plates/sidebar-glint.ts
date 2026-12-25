/**
 * sidebar-glint ("Offset rule", reworks JSON, item sha 2aab5925...): a vertical stem, a detached cap above it and an
 * orthogonal join, with one reflected point travelling the contour on the loop. Parts only; words stay native.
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
  LT_CALM_IN_MS_29,
  LT_CALM_LOOP_MS_29,
  LT_CALM_OUT_MS_29,
  LT_CALM_TAKEOVER_MS_29,
  fromPanel,
  ornamentOp,
  partRect,
  phaseMs,
  type Part29,
} from '../kit/rw1b-geometry';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp, lerpRect } from '../../../lerp';

export const SIDEBAR_GLINT_ID = 'sidebar-glint';
export const SIDEBAR_GLINT_SHA256 = '2aab59251f899c1df63204ae9d3fbbd318d36fffc76befe65bee23830b42e269';

/** JSON parts (normalised to the band): p0 stem, p1 cap, p2 join. */
export const SIDEBAR_GLINT_PARTS = {
  p0: { x: 0.04, y: 0.22, width: 0.008, height: 0.7 },
  p1: { x: 0.01, y: 0.12, width: 0.12, height: 0.04 },
  p2: { x: 0.04, y: 0.2, width: 0.18, height: 0.008 },
} as const satisfies Record<string, Part29>;

const k = (...pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** JSON keyframes, verbatim. */
export const SIDEBAR_GLINT_KEYS = {
  in: {
    p0ScaleY: k([0, 0], [240, 1], [700, 1]),
    p1TranslateYpx: k([100, -20], [340, 0], [700, 0]),
    p2ScaleX: k([260, 0], [480, 1], [700, 1]),
    name: k([0, 0], [240, 0], [500, 1]),
    role: k([0, 0], [300, 0], [560, 1]),
  },
  out: {
    p2ScaleX: k([0, 1], [220, 0], [420, 0]),
    p1Opacity: k([80, 1], [320, 0]),
    p0Opacity: k([160, 1], [420, 0]),
    name: k([0, 1], [140, 0], [420, 0]),
    role: k([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    capBoundsMorph: k([0, 0], [200, 1], [600, 1]),
    toP0HeightMorph: k([0, 0], [320, 1], [600, 1]),
    toP2ScaleX: k([200, 0], [460, 1], [600, 1]),
    fromWords: k([0, 1], [300, 1], [600, 0]),
    toWords: k([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    contourPathProgress: k([0, 0], [6000, 1], [12000, 0]),
    contourPointOpacity: k([0, 0.1], [6000, 0.2], [12000, 0.1]),
  },
} as const;

export const SIDEBAR_GLINT_IN_MS = 700;
export const SIDEBAR_GLINT_OUT_MS = 420;
export const SIDEBAR_GLINT_TAKEOVER_MS = 600;
export const SIDEBAR_GLINT_LOOP_MS = 12000;

/** NOT IN THE JSON. The travelling point's radius, in 1080p px. */
export const SIDEBAR_GLINT_POINT_R_PX = 3;
/** NOT IN THE JSON. Where the stem grows from (scaleY): its bottom; and the join (scaleX): the stem side. */
export const SIDEBAR_GLINT_STEM_ORIGIN = '50% 100%';
export const SIDEBAR_GLINT_JOIN_ORIGIN = '0% 50%';
/** NOT IN THE JSON. The cap is hidden until its translate track starts (its first key, 100 ms); the JSON gives no
 *  opacity for it, and a cap sitting 20 px high from 0 ms would read as a stray mark. */
export const SIDEBAR_GLINT_CAP_APPEARS_MS = 100;

const NO_ACCENT_FLARE = { accent: { op: 0 }, flare: { op: 0 } } as const;
const words = (name: number, role: number) => ({
  name: { op: name },
  role: { op: role },
  ...NO_ACCENT_FLARE,
});

type Rect = ReturnType<typeof partRect>;
interface State {
  stem: Rect;
  cap: Rect;
  join: Rect;
  stemScaleY: number;
  capDy: number;
  capOp: number;
  stemOp: number;
  joinScaleX: number;
  point: { cx: number; cy: number; op: number };
  /** Takeover only: the outgoing look's share of the stem's and the cap's colour (they morph from the outgoing). */
  stemFromInk?: number;
  capFromInk?: number;
}

/**
 * The contour the point travels, by arc length; the loop's 0..1..0 progress makes it travel and reflect back. Its
 * three segments in the port's order: p0 bottom->top, p2 left->right, then p1 right->left (NOT IN THE JSON: it names
 * no order or direction). The cap is detached, so the point glides straight across each gap to the next segment's
 * start (the gaps count in the arc length): it never leaps. Running the cap left->right instead made it leap the
 * cap's whole span plus the join's (231 px on the 1100 px sample band) twice a pass.
 */
export function sidebarGlintContourAt(
  box: LtMotionContext29['box'],
  progress: number,
): { cx: number; cy: number } {
  const stem = partRect(SIDEBAR_GLINT_PARTS.p0, box);
  const join = partRect(SIDEBAR_GLINT_PARTS.p2, box);
  const cap = partRect(SIDEBAR_GLINT_PARTS.p1, box);
  const stemX = stem.x + stem.width / 2;
  const joinY = join.y + join.height / 2;
  const capY = cap.y + cap.height / 2;
  const path = [
    { x: stemX, y: stem.y + stem.height },
    { x: stemX, y: stem.y },
    { x: join.x, y: joinY },
    { x: join.x + join.width, y: joinY },
    { x: cap.x + cap.width, y: capY },
    { x: cap.x, y: capY },
  ];
  const lens = path.slice(1).map((b, i) => {
    const a = path[i] ?? b;
    return Math.hypot(b.x - a.x, b.y - a.y);
  });
  let d = Math.min(1, Math.max(0, progress)) * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    const a = path[i];
    const b = path[i + 1];
    const len = lens[i] ?? 0;
    if (!a || !b) continue;
    if (d <= len || i === lens.length - 1) {
      const u = len > 0 ? Math.min(1, d / len) : 0;
      return { cx: lerp(a.x, b.x, u), cy: lerp(a.y, b.y, u) };
    }
    d -= len;
  }
  return { cx: 0, cy: 0 };
}

function landed(ctx: LtMotionContext29): State {
  const p = SIDEBAR_GLINT_PARTS;
  return {
    stem: partRect(p.p0, ctx.box),
    cap: partRect(p.p1, ctx.box),
    join: partRect(p.p2, ctx.box),
    stemScaleY: 1,
    capDy: 0,
    capOp: 1,
    stemOp: 1,
    joinScaleX: 1,
    point: { ...sidebarGlintContourAt(ctx.box, 0), op: 0 },
  };
}

const r = (x: Rect) => ({ x: x.x, y: x.y, width: x.width, height: x.height });

function nodes(ctx: LtMotionContext29, s: State): LtNodeFrame29[] {
  return [
    {
      id: 'p0',
      ...r(s.stem),
      opacity: ornamentOp(ctx, s.stemOp),
      transform: `scale(1, ${String(s.stemScaleY)})`,
      origin: SIDEBAR_GLINT_STEM_ORIGIN,
      ...(s.stemFromInk !== undefined && { fromInk: s.stemFromInk }),
    },
    {
      id: 'p1',
      ...r(s.cap),
      opacity: ornamentOp(ctx, s.capOp),
      transform: `translate(0px, ${String(s.capDy)}px)`,
      ...(s.capFromInk !== undefined && { fromInk: s.capFromInk }),
    },
    {
      id: 'p2',
      ...r(s.join),
      opacity: ornamentOp(ctx, 1),
      transform: `scale(${String(s.joinScaleX)}, 1)`,
      origin: SIDEBAR_GLINT_JOIN_ORIGIN,
    },
    { id: 'contour', cx: s.point.cx, cy: s.point.cy, opacity: ornamentOp(ctx, s.point.op) },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const s = landed(ctx);
  if (phase === 'in') {
    if (ctx.reduced) return { native: words(1, 1), nodes: nodes(ctx, s) };
    const t = phaseMs(ctx, ms, SIDEBAR_GLINT_IN_MS, LT_CALM_IN_MS_29);
    const K = SIDEBAR_GLINT_KEYS.in;
    s.stemScaleY = ltSample29(K.p0ScaleY, t);
    s.capDy = ltSample29(K.p1TranslateYpx, t) * ctx.box.px;
    s.capOp = t < SIDEBAR_GLINT_CAP_APPEARS_MS ? 0 : 1;
    s.joinScaleX = ltSample29(K.p2ScaleX, t);
    return { native: words(ltSample29(K.name, t), ltSample29(K.role, t)), nodes: nodes(ctx, s) };
  }
  if (phase === 'out') {
    const t = phaseMs(ctx, ms, SIDEBAR_GLINT_OUT_MS, LT_CALM_OUT_MS_29);
    const K = SIDEBAR_GLINT_KEYS.out;
    s.joinScaleX = ltSample29(K.p2ScaleX, t);
    s.capOp = ltSample29(K.p1Opacity, t);
    s.stemOp = ltSample29(K.p0Opacity, t);
    return { native: words(ltSample29(K.name, t), ltSample29(K.role, t)), nodes: nodes(ctx, s) };
  }
  if (phase === 'takeover') {
    if (ctx.reduced) return { native: words(1, 1), nodes: nodes(ctx, s), fromWords: 0 };
    const t = phaseMs(ctx, ms, SIDEBAR_GLINT_TAKEOVER_MS, LT_CALM_TAKEOVER_MS_29);
    const K = SIDEBAR_GLINT_KEYS.takeover;
    const capMorph = ltSample29(K.capBoundsMorph, t);
    const m = ltSample29(K.toP0HeightMorph, t);
    // The cap and the stem start as the outgoing ones: their colour goes from the outgoing look's with them.
    s.capFromInk = Math.min(1, Math.max(0, 1 - capMorph));
    s.stemFromInk = Math.min(1, Math.max(0, 1 - m));
    if (ctx.from) {
      const from = ctx.from;
      s.cap = lerpRect(partRect(SIDEBAR_GLINT_PARTS.p1, from), s.cap, capMorph);
      const fromStem = partRect(SIDEBAR_GLINT_PARTS.p0, from);
      // The stem keeps its own width; it starts where the outgoing band is drawn (from x, y) and comes home with its
      // height. The join is this item's own, but it is drawn from the start: it stands with the stem it grows from.
      const fx = (from.x ?? 0) * (1 - m);
      s.stem = {
        ...s.stem,
        x: s.stem.x + fx,
        y: lerp(fromStem.y, s.stem.y, m),
        height: lerp(fromStem.height, s.stem.height, m),
      };
      s.join = { ...s.join, x: s.join.x + fx, y: s.join.y + (from.y ?? 0) * (1 - m) };
    }
    s.joinScaleX = ltSample29(K.toP2ScaleX, t);
    const w = ltSample29(K.toWords, t);
    // The native panel (its landed pose, drawn from the start) comes from the outgoing band's place with the stem.
    return {
      native: { ...words(w, w), ...fromPanel(SIDEBAR_GLINT_ID, ctx, m) },
      nodes: nodes(ctx, s),
      fromWords: ltSample29(K.fromWords, t),
    };
  }
  // still: the on-air loop, ornament only
  if (ctx.reduced) return { native: words(1, 1), nodes: nodes(ctx, s) };
  const loopT =
    ctx.movement === 'calm' ? ltLoopMs29(ms, LT_CALM_LOOP_MS_29) / 2 : ltLoopMs29(ms, SIDEBAR_GLINT_LOOP_MS);
  const K = SIDEBAR_GLINT_KEYS.loop;
  s.point = {
    ...sidebarGlintContourAt(ctx.box, ltSample29(K.contourPathProgress, loopT)),
    op: ltSample29(K.contourPointOpacity, loopT),
  };
  return { native: words(1, 1), nodes: nodes(ctx, s) };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const s = landed(ctx);
  const p = SIDEBAR_GLINT_PARTS;
  return [
    {
      id: 'p0',
      part: 'p0',
      kind: 'rect',
      fill: 'accent',
      rest: { ...r(s.stem), opacity: 1, transform: 'scale(1, 1)', origin: SIDEBAR_GLINT_STEM_ORIGIN },
    },
    {
      id: 'p1',
      part: 'p1',
      kind: 'rect',
      fill: 'accent',
      rest: { ...r(partRect(p.p1, ctx.box)), opacity: 1, transform: 'translate(0px, 0px)' },
    },
    {
      id: 'p2',
      part: 'p2',
      kind: 'rect',
      fill: 'accent',
      rest: { ...r(s.join), opacity: 1, transform: 'scale(1, 1)', origin: SIDEBAR_GLINT_JOIN_ORIGIN },
    },
    {
      id: 'contour',
      part: 'contour',
      kind: 'dot',
      fill: 'text',
      rest: { cx: s.point.cx, cy: s.point.cy, r: SIDEBAR_GLINT_POINT_R_PX * ctx.box.px, opacity: 0 },
    },
  ];
}

export const sidebarGlint: LtMotion29 = ltOutFromLoop29({
  id: SIDEBAR_GLINT_ID,
  kind: 'rework',
  sha256: SIDEBAR_GLINT_SHA256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: SIDEBAR_GLINT_IN_MS,
  outMs: SIDEBAR_GLINT_OUT_MS,
  takeoverMs: SIDEBAR_GLINT_TAKEOVER_MS,
  loopMs: SIDEBAR_GLINT_LOOP_MS,
  scene,
  frame,
});

registerLtMotion29(sidebarGlint);
