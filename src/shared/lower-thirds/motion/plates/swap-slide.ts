/**
 * swap-slide (LT-R29 "Crossing weave", rework): a vertical and a horizontal open rule cross at an off-centre flat
 * joint under two stationary word grounds. The words fade where the rules cross; nothing here draws words.
 */
import { reviewedLowerThird, type ReviewedPoseFrame } from '../../lower-third';
import {
  morphRect29,
  paintBranch29,
  paintJointSplit29,
  type Rect29,
} from '../../rework/lower-third-rework-painters-rw3';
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

// Keyframes, verbatim from LT-ANIMATION-REWORKS-29.json (swap-slide).
export const SWAP_SLIDE_KEYS = {
  in: {
    p0ScaleY: k([0, 0], [240, 1], [700, 1]),
    p1ScaleX: k([120, 0], [420, 1], [700, 1]),
    p2Op: k([200, 0], [460, 1], [700, 1]),
    name: k([0, 0], [240, 0], [500, 1]),
    role: k([0, 0], [300, 0], [560, 1]),
  },
  out: {
    jointSplit: k([0, 0], [220, 1], [420, 1]),
    p0Erase: k([100, 0], [340, 1], [420, 1]),
    p1Erase: k([180, 0], [420, 1]),
    name: k([0, 1], [140, 0], [420, 0]),
    role: k([0, 1], [160, 0], [420, 0]),
  },
  takeover: {
    joint: k([0, 0], [280, 1], [600, 1]),
    draw: k([100, 0], [420, 1], [600, 1]),
    from: k([0, 1], [300, 1], [600, 0]),
    to: k([0, 0], [300, 0], [560, 1]),
  },
  loop: {
    branch: k([0, 0], [6000, 1], [12000, 0]),
    opacity: k([0, 0.1], [6000, 0.18], [12000, 0.1]),
  },
} as const;
export const SWAP_SLIDE_MS = { in: 700, out: 420, takeover: 600, loop: 12000 } as const;
export const SWAP_SLIDE_CALM = {
  inMs: 250,
  outMs: 180,
  handoverMs: 250,
  maxOrnamentOpacity: 0.1,
  loopMs: 24000,
} as const;

// Authored part geometry, normalised to the band (p0 vertical rule, p1 horizontal rule, p2 joint).
export const SWAP_SLIDE_GEOMETRY = {
  p0: { x: 0.22, y: 0.02, width: 0.008, height: 0.94 },
  p1: { x: 0.02, y: 0.55, width: 0.96, height: 0.008 },
  p2: { x: 0.16, y: 0.47, width: 0.13, height: 0.16 },
} as const;
/** text.maxTravelPx1080 from the JSON: the split dashes travel at most this far (1080p px). */
export const SWAP_SLIDE_MAX_TRAVEL_PX = 24;

// NOT in the JSON (named for the owner's look).
/** Both rules are as thick as the horizontal rule's authored 0.008 of the band height. */
export const SWAP_SLIDE_RULE_THICKNESS = 0.008;
/** Each split dash is this fraction of the joint's width long. */
export const SWAP_SLIDE_DASH_OF_JOINT = 0.5;
/** Length of the branch highlight dash, as a fraction of its rule (the painter's own 0.86 travel keeps it on the rule). */
export const SWAP_SLIDE_BRANCH_LENGTH = 0.14;

const f = (n: number) => String(Math.round(n * 1000) / 1000);
const SOLID = '1 1';

interface Geo {
  v: { x1: number; y1: number; x2: number; y2: number };
  h: { x1: number; y1: number; x2: number; y2: number };
  joint: Rect29;
  stroke: number;
}
/** The parts in this band's pixels (an outgoing band, ctx.from, carries its offset in x, y). */
function geoOf(box: LtBox29): Geo {
  const { p0, p1, p2 } = SWAP_SLIDE_GEOMETRY;
  const ox = box.x ?? 0;
  const oy = box.y ?? 0;
  const vx = ox + (p0.x + p0.width / 2) * box.width;
  const hy = oy + (p1.y + p1.height / 2) * box.height;
  return {
    v: { x1: vx, y1: oy + p0.y * box.height, x2: vx, y2: oy + (p0.y + p0.height) * box.height },
    h: { x1: ox + p1.x * box.width, y1: hy, x2: ox + (p1.x + p1.width) * box.width, y2: hy },
    joint: {
      x: ox + p2.x * box.width,
      y: oy + p2.y * box.height,
      width: p2.width * box.width,
      height: p2.height * box.height,
    },
    stroke: Math.max(box.px, SWAP_SLIDE_RULE_THICKNESS * box.height),
  };
}

export function swapSlideScene(ctx: LtMotionContext29): readonly LtNode29[] {
  const g = geoOf(ctx.box);
  const hl = `${f(SWAP_SLIDE_BRANCH_LENGTH)} 2`;
  return [
    {
      id: 'p0',
      part: 'p0',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: g.stroke,
      rest: { ...g.v, dashArray: SOLID, dashOffset: 0, opacity: 1 },
    },
    {
      id: 'p1',
      part: 'p1',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: g.stroke,
      rest: { ...g.h, dashArray: SOLID, dashOffset: 0, opacity: 1 },
    },
    {
      id: 'p2',
      part: 'p2',
      kind: 'rect',
      stroke: 'accent',
      strokeWidth: g.stroke,
      rest: { ...g.joint, opacity: 1 },
    },
    { id: 'p2-glow', part: 'p2', kind: 'rect', fill: 'accent', rest: { ...g.joint, opacity: 0 } },
    {
      id: 'p2-d0',
      part: 'p2',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: g.stroke,
      rest: { x1: 0, y1: 0, x2: 0, y2: 0, opacity: 0 },
    },
    {
      id: 'p2-d1',
      part: 'p2',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: g.stroke,
      rest: { x1: 0, y1: 0, x2: 0, y2: 0, opacity: 0 },
    },
    {
      id: 'p0-b',
      part: 'p0',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: g.stroke,
      rest: { ...g.v, dashArray: hl, dashOffset: 0, opacity: 0 },
    },
    {
      id: 'p1-b',
      part: 'p1',
      kind: 'line',
      stroke: 'accent',
      strokeWidth: g.stroke,
      rest: { ...g.h, dashArray: hl, dashOffset: 0, opacity: 0 },
    },
  ];
}

interface State {
  grow0: number; // p0 length fraction
  grow1: number; // p1 length fraction
  draw: number; // takeover drawProgress (both rules), 1 when not drawing
  erase0: number;
  erase1: number;
  p2op: number;
  split: number;
  joint: number; // takeover boundsMorph
  branch: number;
  glow: number;
}
const LANDED: State = {
  grow0: 1,
  grow1: 1,
  draw: 1,
  erase0: 0,
  erase1: 0,
  p2op: 1,
  split: 0,
  joint: 1,
  branch: 0,
  glow: 0,
};

function paint(
  ctx: LtMotionContext29,
  st: State,
  name: number,
  role: number,
  opts: { calmGain?: number; fromWords?: number; shift?: { x: number; y: number } },
): LtMotionFrame29 {
  const calm = ctx.movement === 'calm' && !ctx.reduced;
  const gain = opts.calmGain ?? 1;
  const op = (v: number) => (calm ? Math.min(v, SWAP_SLIDE_CALM.maxOrnamentOpacity) * gain : v);
  const g = geoOf(ctx.box);
  const fromJoint = ctx.from ? geoOf(ctx.from).joint : g.joint;
  const joint = morphRect29(st.joint, fromJoint, g.joint);
  // Takeover: the rules cross at the joint, so they start where the outgoing band is and ride its morph home.
  const sx = opts.shift?.x ?? 0;
  const sy = opts.shift?.y ?? 0;
  const v = {
    x1: g.v.x1 + sx,
    y1: g.v.y1 + sy,
    x2: g.v.x2 + sx,
    y2: g.v.y1 + sy + (g.v.y2 - g.v.y1) * st.grow0,
  };
  const h = {
    x1: g.h.x1 + sx,
    y1: g.h.y1 + sy,
    x2: g.h.x1 + sx + (g.h.x2 - g.h.x1) * st.grow1,
    y2: g.h.y2 + sy,
  };
  const drawn = st.draw < 1;
  const e0 = st.erase0;
  const e1 = st.erase1;
  const gone = (e: number) => (e >= 1 ? 0 : 1);
  const centre = { x: g.joint.x + g.joint.width / 2, y: g.joint.y + g.joint.height / 2 };
  const [d0, d1] = paintJointSplit29(
    st.split,
    centre,
    g.joint.width * SWAP_SLIDE_DASH_OF_JOINT,
    SWAP_SLIDE_MAX_TRAVEL_PX * ctx.box.px,
  );
  const dashOp = st.split * (1 - e1);
  const br = paintBranch29(st.branch);
  const hl = `${f(SWAP_SLIDE_BRANCH_LENGTH)} 2`;
  const nodes: LtNodeFrame29[] = [
    { id: 'p0', ...v, dashArray: SOLID, dashOffset: drawn ? 1 - st.draw : 0 - e0, opacity: op(gone(e0)) },
    { id: 'p1', ...h, dashArray: SOLID, dashOffset: drawn ? 1 - st.draw : 0 - e1, opacity: op(gone(e1)) },
    { id: 'p2', ...joint, opacity: op(st.p2op * (1 - st.split)) },
    { id: 'p2-glow', ...joint, opacity: op(st.glow) },
    { id: 'p2-d0', ...d0, opacity: op(dashOp) },
    { id: 'p2-d1', ...d1, opacity: op(dashOp) },
    { id: 'p0-b', ...g.v, dashArray: hl, dashOffset: br.a.strokeDashoffset, opacity: op(br.a.opacity) },
    { id: 'p1-b', ...g.h, dashArray: hl, dashOffset: br.b.strokeDashoffset, opacity: op(br.b.opacity) },
  ];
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
  const panel = reviewedLowerThird('swap-slide')?.pose(1).panel;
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

const K = SWAP_SLIDE_KEYS;
const S = ltSample29;
const landed = (ctx: LtMotionContext29, name = 1, role = 1, extra: { calmGain?: number } = {}) =>
  paint(ctx, LANDED, name, role, extra);

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const calm = ctx.movement === 'calm' && !ctx.reduced;
  if (phase === 'in') {
    if (ctx.reduced) return landed(ctx);
    if (calm) {
      const p = S(k([0, 0], [SWAP_SLIDE_CALM.inMs, 1]), ms);
      return landed(ctx, p, p, { calmGain: p });
    }
    const st = {
      ...LANDED,
      grow0: S(K.in.p0ScaleY, ms),
      grow1: S(K.in.p1ScaleX, ms),
      p2op: S(K.in.p2Op, ms),
    };
    return paint(ctx, st, S(K.in.name, ms), S(K.in.role, ms), {});
  }
  if (phase === 'out') {
    if (ctx.reduced) return landed(ctx, S(K.out.name, ms), S(K.out.role, ms));
    if (calm) {
      const p = S(k([0, 1], [SWAP_SLIDE_CALM.outMs, 0]), ms);
      return landed(ctx, p, p, { calmGain: p });
    }
    const st = {
      ...LANDED,
      split: S(K.out.jointSplit, ms),
      erase0: S(K.out.p0Erase, ms),
      erase1: S(K.out.p1Erase, ms),
    };
    return paint(ctx, st, S(K.out.name, ms), S(K.out.role, ms), {});
  }
  if (phase === 'takeover') {
    if (ctx.reduced) return { ...landed(ctx), fromWords: 0 };
    if (calm) {
      const c = SWAP_SLIDE_CALM.handoverMs;
      const to = S(k([0, 0], [c, 1]), ms);
      return { ...landed(ctx, to, to), fromWords: S(k([0, 1], [c, 0]), ms) };
    }
    const st = { ...LANDED, joint: S(K.takeover.joint, ms), draw: S(K.takeover.draw, ms) };
    const to = S(K.takeover.to, ms);
    // How far the outgoing band (ctx.from x, y) still is from this one, eased out with the joint's morph.
    const shift = { x: (ctx.from?.x ?? 0) * (1 - st.joint), y: (ctx.from?.y ?? 0) * (1 - st.joint) };
    const painted = paint(ctx, st, to, to, { fromWords: S(K.takeover.from, ms), shift });
    // The joint starts as the outgoing one: its colour goes from the outgoing look's accent with it.
    const fromInk = Math.min(1, Math.max(0, 1 - st.joint));
    return {
      ...painted,
      native: plateFrom(painted.native, shift, ctx.box.px),
      nodes: (painted.nodes ?? []).map((n) => (n.id === 'p2' ? { ...n, fromInk } : n)),
    };
  }
  if (ctx.reduced) return landed(ctx);
  const t = calm
    ? ltLoopMs29(ms, SWAP_SLIDE_CALM.loopMs) * (SWAP_SLIDE_MS.loop / SWAP_SLIDE_CALM.loopMs)
    : ltLoopMs29(ms, SWAP_SLIDE_MS.loop);
  return paint(ctx, { ...LANDED, branch: S(K.loop.branch, t), glow: S(K.loop.opacity, t) }, 1, 1, {});
}

export const swapSlide29: LtMotion29 = ltOutFromLoop29({
  id: 'swap-slide',
  kind: 'rework',
  sha256: 'b25325dcaaf0e0dd891735397c4087224641ce751413cce4a9c6a0d7464495cd',
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: SWAP_SLIDE_MS.in,
  outMs: SWAP_SLIDE_MS.out,
  takeoverMs: SWAP_SLIDE_MS.takeover,
  loopMs: SWAP_SLIDE_MS.loop,
  scene: swapSlideScene,
  frame,
});

registerLtMotion29(swapSlide29);
