/**
 * ticker-in (LT-R29 "Split flap", rework): pairs of blank flat flaps open above and below a fixed midline under whole,
 * stationary role words. Only the empty flap planes rotate (rotateXdeg, drawn as projected polygon points); words
 * never move and are never drawn here.
 */
import { reviewedLowerThird, type ReviewedPoseFrame } from '../../lower-third';
import { paintHighlight29, morphRects29, type Rect29 } from '../../rework/lower-third-rework-painters-rw3';
import {
  ltLoopMs29,
  ltSample29,
  registerLtMotion29,
  type LtBox29,
  type LtKey29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from '../kit/contract';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

const k = (...pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

// Keyframes, verbatim from LT-ANIMATION-REWORKS-29.json (ticker-in).
export const TICKER_IN_KEYS = {
  in: {
    p0Rot: k([0, -70], [220, 0], [700, 0]),
    p1Rot: k([100, 70], [380, 0], [700, 0]),
    p2Op: k([0, 0], [300, 1], [700, 1]),
    name: k([0, 0], [240, 0], [500, 1]),
    role: k([0, 0], [300, 0], [560, 1]),
  },
  out: {
    p0ScaleY: k([80, 1], [300, 0], [420, 0]),
    p1TyPx: k([80, 0], [300, 10], [420, 10]),
    p2ScaleX: k([180, 1], [420, 0]),
    name: k([0, 1], [140, 0], [420, 0]),
    role: k([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    seams: k([0, 0], [300, 1], [600, 1]),
    p0Rot: k([0, -40], [240, 0], [600, 0]),
    p1Rot: k([80, 40], [340, 0], [600, 0]),
    from: k([0, 1], [300, 1], [600, 0]),
    to: k([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    highlight: k([0, 0], [6000, 1], [12000, 0]),
    opacity: k([0, 0.1], [6000, 0.2], [12000, 0.1]),
  },
} as const;
export const TICKER_IN_MS = { in: 700, out: 420, takeover: 600, loop: 12000 } as const;
export const TICKER_IN_CALM = {
  inMs: 250,
  outMs: 180,
  handoverMs: 250,
  maxOrnamentOpacity: 0.1,
  loopMs: 24000,
} as const;

// Authored part geometry (normalised to the band): p0 upper plane, p1 lower plane, p2 midline.
export const TICKER_IN_GEOMETRY = {
  upperY: 0.6,
  midY: 0.73,
  lowerEndY: 0.86,
  lineHeight: 0.008,
} as const;

// NOT in the JSON (named for the owner's look).
/** Perspective distance of the flap rotation, in 1080p px. */
export const TICKER_FLAP_PERSPECTIVE_PX = 900;
/** Resting opacity of a blank flap's accent tint (the JSON gives the flaps no opacity). */
export const TICKER_FLAP_OPACITY = 0.12;
/** Length of the travelling seam highlight, as a fraction of the seam. */
export const TICKER_HIGHLIGHT_LENGTH = 0.14;
/** Out: the lower flap's opacity follows 1 - translateY/10 so it clears as it slides. */
export const TICKER_OUT_TRAVEL_PX = 10;

const f = (n: number) => String(Math.round(n * 1000) / 1000);

/** One flap plane rotated about its hinge line and projected: 4 corners "x,y x,y x,y x,y". */
export function tickerFlapPoints(
  x0: number,
  x1: number,
  hingeY: number,
  farY: number,
  deg: number,
  perspective: number,
  scale = 1,
  dy = 0,
): string {
  const cx = (x0 + x1) / 2;
  const th = (deg * Math.PI) / 180;
  const c = Math.cos(th);
  const sn = Math.sin(th);
  const corner = (x: number, rel: number) => {
    const y = rel * scale;
    const z = y * sn;
    const s = perspective / (perspective - z);
    return `${f(cx + (x - cx) * s)},${f(hingeY + dy + y * c * s)}`;
  };
  const far = farY - hingeY;
  return [corner(x0, far), corner(x1, far), corner(x1, 0), corner(x0, 0)].join(' ');
}

function roleWords(box: LtBox29): readonly Rect29[] {
  const line = box.lines[1] ?? box.lines[0];
  if (!line) return [];
  return line.words.length > 0 ? line.words : [line.rect];
}

interface State {
  r0: number;
  r1: number;
  s0: number;
  ty: number;
  p2sx: number;
  p2op: number;
  seam: number;
  hl: number;
  hlOp: number;
}
const LANDED: State = { r0: 0, r1: 0, s0: 1, ty: 0, p2sx: 1, p2op: 1, seam: 1, hl: 0, hlOp: 0 };

function seamLine(box: LtBox29, sx: number) {
  const y = (TICKER_IN_GEOMETRY.midY + TICKER_IN_GEOMETRY.lineHeight / 2) * box.height;
  const half = (box.width / 2) * sx;
  return { x1: box.width / 2 - half, y1: y, x2: box.width / 2 + half, y2: y };
}
const lineWidth = (box: LtBox29) => Math.max(box.px, TICKER_IN_GEOMETRY.lineHeight * box.height);

export function tickerInScene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const p = box.px * TICKER_FLAP_PERSPECTIVE_PX;
  const nodes: LtNode29[] = [];
  roleWords(box).forEach((w, i) => {
    const up = TICKER_IN_GEOMETRY.upperY * box.height;
    const mid = TICKER_IN_GEOMETRY.midY * box.height;
    const low = TICKER_IN_GEOMETRY.lowerEndY * box.height;
    nodes.push(
      {
        id: `p0-${String(i)}`,
        part: 'p0',
        kind: 'polygon',
        fill: 'accent',
        rest: { points: tickerFlapPoints(w.x, w.x + w.width, mid, up, 0, p), opacity: TICKER_FLAP_OPACITY },
      },
      {
        id: `p1-${String(i)}`,
        part: 'p1',
        kind: 'polygon',
        fill: 'accent',
        rest: { points: tickerFlapPoints(w.x, w.x + w.width, mid, low, 0, p), opacity: TICKER_FLAP_OPACITY },
      },
    );
  });
  nodes.push(
    {
      id: 'p2',
      part: 'p2',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: lineWidth(box),
      rest: { ...seamLine(box, 1), dashArray: '1 1', dashOffset: 0, opacity: 1 },
    },
    {
      id: 'p2-h',
      part: 'p2',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: lineWidth(box),
      rest: { ...seamLine(box, 1), dashArray: `${f(TICKER_HIGHLIGHT_LENGTH)} 2`, dashOffset: 0, opacity: 0 },
    },
  );
  return nodes;
}

function paint(
  ctx: LtMotionContext29,
  st: State,
  name: number,
  role: number,
  opts: { calmGain?: number; fromWords?: number; shift?: { x: number; y: number } },
): LtMotionFrame29 {
  const { box } = ctx;
  const calm = ctx.movement === 'calm' && !ctx.reduced;
  const gain = opts.calmGain ?? 1;
  const op = (v: number) => (calm ? Math.min(v, TICKER_IN_CALM.maxOrnamentOpacity) * gain : v);
  const persp = box.px * TICKER_FLAP_PERSPECTIVE_PX;
  const toW = roleWords(box);
  const cells = ctx.from && st.seam < 1 ? morphRects29(st.seam, roleWords(ctx.from), toW) : toW;
  // Takeover: the flap rows and the midline start where the outgoing band is (ctx.from x, y) and ease home with the
  // seams. The cells' x already comes from ctx.from's words (translated by it), so the flaps take only the rows' y.
  const sx = opts.shift?.x ?? 0;
  const sy = opts.shift?.y ?? 0;
  const up = TICKER_IN_GEOMETRY.upperY * box.height + sy;
  const mid = TICKER_IN_GEOMETRY.midY * box.height + sy;
  const low = TICKER_IN_GEOMETRY.lowerEndY * box.height + sy;
  const nodes: LtNodeFrame29[] = [];
  toW.forEach((_, i) => {
    const c = cells[i] ?? toW[i];
    if (!c) return;
    nodes.push(
      {
        id: `p0-${String(i)}`,
        points: tickerFlapPoints(c.x, c.x + c.width, mid, up, st.r0, persp, st.s0),
        opacity: op(TICKER_FLAP_OPACITY),
      },
      {
        id: `p1-${String(i)}`,
        points: tickerFlapPoints(c.x, c.x + c.width, mid, low, st.r1, persp, 1, st.ty * box.px),
        opacity: op(TICKER_FLAP_OPACITY * (1 - st.ty / TICKER_OUT_TRAVEL_PX)),
      },
    );
  });
  const hl = paintHighlight29(st.hl);
  const seam = seamLine(box, st.p2sx);
  nodes.push(
    {
      id: 'p2',
      x1: seam.x1 + sx,
      y1: seam.y1 + sy,
      x2: seam.x2 + sx,
      y2: seam.y2 + sy,
      dashArray: '1 1',
      dashOffset: 0,
      opacity: op(st.p2op),
    },
    {
      id: 'p2-h',
      ...seamLine(box, 1),
      dashArray: `${f(TICKER_HIGHLIGHT_LENGTH)} 2`,
      dashOffset: hl.strokeDashoffset,
      opacity: op(st.hlOp),
    },
  );
  return {
    native: { name: { op: name }, role: { op: role }, accent: { op: 0 }, flare: { op: 0 } },
    nodes,
    ...(opts.fromWords === undefined ? {} : { fromWords: opts.fromWords }),
  };
}

/**
 * Takeover: the native plate (the reviewed entry's own, left landed) starts where the outgoing band is, `shift` band
 * px away (a native face's x/y are authored px). While nothing moves the faces are as they are, with no plate added.
 */
function plateFrom(
  native: ReviewedPoseFrame | undefined,
  shift: { x: number; y: number },
  px: number,
): ReviewedPoseFrame | undefined {
  const panel = reviewedLowerThird('ticker-in')?.pose(1).panel;
  const dx = shift.x / px;
  const dy = shift.y / px;
  if (!panel || (dx === 0 && dy === 0)) return native;
  return {
    ...native,
    panel: {
      ...panel,
      ...(dx !== 0 && { x: (panel.x ?? 0) + dx }),
      ...(dy !== 0 && { y: (panel.y ?? 0) + dy }),
    },
  };
}

const K = TICKER_IN_KEYS;
const S = ltSample29;
function landed(ctx: LtMotionContext29, name = 1, role = 1, extra: { calmGain?: number } = {}) {
  return paint(ctx, LANDED, name, role, extra);
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const calm = ctx.movement === 'calm' && !ctx.reduced;
  if (phase === 'in') {
    if (ctx.reduced) return landed(ctx);
    if (calm) {
      const p = S(k([0, 0], [TICKER_IN_CALM.inMs, 1]), ms);
      return landed(ctx, p, p, { calmGain: p });
    }
    const st = {
      ...LANDED,
      r0: S(K.in.p0Rot, ms),
      r1: S(K.in.p1Rot, ms),
      p2op: S(K.in.p2Op, ms),
    };
    return paint(ctx, st, S(K.in.name, ms), S(K.in.role, ms), {});
  }
  if (phase === 'out') {
    if (ctx.reduced) return landed(ctx, S(K.out.name, ms), S(K.out.role, ms));
    if (calm) {
      const p = S(k([0, 1], [TICKER_IN_CALM.outMs, 0]), ms);
      return landed(ctx, p, p, { calmGain: p });
    }
    const st = {
      ...LANDED,
      s0: S(K.out.p0ScaleY, ms),
      ty: S(K.out.p1TyPx, ms),
      p2sx: S(K.out.p2ScaleX, ms),
    };
    return paint(ctx, st, S(K.out.name, ms), S(K.out.role, ms), {});
  }
  if (phase === 'takeover') {
    if (ctx.reduced) return { ...landed(ctx), fromWords: 0 };
    if (calm) {
      const c = TICKER_IN_CALM.handoverMs;
      const to = S(k([0, 0], [c, 1]), ms);
      return { ...landed(ctx, to, to), fromWords: S(k([0, 1], [c, 0]), ms) };
    }
    const st = {
      ...LANDED,
      r0: S(K.takeover.p0Rot, ms),
      r1: S(K.takeover.p1Rot, ms),
      seam: S(K.takeover.seams, ms),
    };
    const to = S(K.takeover.to, ms);
    // How far the outgoing band (ctx.from x, y) still is from this one, eased out with the seams' morph.
    const shift = { x: (ctx.from?.x ?? 0) * (1 - st.seam), y: (ctx.from?.y ?? 0) * (1 - st.seam) };
    const painted = paint(ctx, st, to, to, { fromWords: S(K.takeover.from, ms), shift });
    // The flaps start on the outgoing role's cells: their colour goes from the outgoing look's accent with them.
    const fromInk = Math.min(1, Math.max(0, 1 - st.seam));
    const flap = /^p[01]-\d+$/u;
    return {
      ...painted,
      native: plateFrom(painted.native, shift, ctx.box.px),
      nodes: (painted.nodes ?? []).map((n) => (flap.test(n.id) ? { ...n, fromInk } : n)),
    };
  }
  // still: ornament loop only; Reduced and Calm-less-than-loop hold the landed frame.
  if (ctx.reduced) return landed(ctx);
  const t = calm
    ? ltLoopMs29(ms, TICKER_IN_CALM.loopMs) * (TICKER_IN_MS.loop / TICKER_IN_CALM.loopMs)
    : ltLoopMs29(ms, TICKER_IN_MS.loop);
  const st = { ...LANDED, hl: S(K.loop.highlight, t), hlOp: S(K.loop.opacity, t) };
  return paint(ctx, st, 1, 1, {});
}

export const tickerIn29: LtMotion29 = ltOutFromLoop29({
  id: 'ticker-in',
  kind: 'rework',
  sha256: 'd7a9032f79267f6f58124de446d0b77ff330cda27285145290f847e32b2f456e',
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: TICKER_IN_MS.in,
  outMs: TICKER_IN_MS.out,
  takeoverMs: TICKER_IN_MS.takeover,
  loopMs: TICKER_IN_MS.loop,
  scene: tickerInScene,
  frame,
});

registerLtMotion29(tickerIn29);
