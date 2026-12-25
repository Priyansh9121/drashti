/**
 * glint-twice (Orbital sheen), reworks, owns in / out / still / takeover.
 * p0 cropped ellipse about the lower-right corner (arc 180..270 deg), p1 the plate ground, p2 a top-edge dash.
 * Keyframes: the rw2 data file (transcribed verbatim, sha256 66d396c4...), sampled through ltSample29.
 * Painters: arcPath29 / radiusScale29 / centreMorph29 from lt-rework-painters-29.
 */
import { arcPath29, centreMorph29, radiusScale29 } from '../../rework/lt-rework-painters';
import { LT_REWORK_GLINT_TWICE_29 as design } from '../../rework/lt-rework-glint-twice';
import type { ReviewedPoseFrame } from '../../lower-third';
import {
  registerLtMotion29,
  type LtBox29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNode29,
  type LtNodeFrame29,
} from '../kit/contract';
import { rw2bAway, rw2bClock, rw2bFromPlace, rw2bNum, rw2bOrnament, rw2bValue } from '../kit/rw2b-common';

/** Not in the JSON: the arc's resting opacity after 'in' and during takeover (the loop's own ceiling, 0.18). */
export const GLINT_TWICE_LANDED_OPACITY = 0.18;
/** Not in the JSON: the arc stroke, 1080p px. */
export const GLINT_TWICE_STROKE_PX = 2;
/** Not in the JSON: the plate corner radius, 1080p px (rw2 scene value). */
export const GLINT_TWICE_PLATE_RX_PX = 8;
/** The quadrant the cropped ellipse shows (rw2 scene geometry): 180 to 270 degrees about the lower-right corner. */
export const GLINT_TWICE_ARC = { startDeg: 180, sweepDeg: 90 } as const;

const part = (id: string) => {
  const p = design.parts.find((q) => q.id === id);
  if (!p) throw new Error(`glint-twice has no part ${id}`);
  return p;
};
const [P0, P1, P2] = [part('p0'), part('p1'), part('p2')];

/** The ellipse about the lower-right corner, in band pixels (an outgoing band, ctx.from, carries its place in x, y). */
function ellipseOf(box: LtBox29) {
  return {
    cx: (box.x ?? 0) + (P0.x + P0.width) * box.width,
    cy: (box.y ?? 0) + (P0.y + P0.height) * box.height,
    rx: P0.width * box.width,
    ry: P0.height * box.height,
  };
}
const arcD = (e: ReturnType<typeof ellipseOf>, progress: number) =>
  arcPath29(e, GLINT_TWICE_ARC.startDeg, GLINT_TWICE_ARC.sweepDeg, progress);
const arcNode = (e: ReturnType<typeof ellipseOf>, progress: number, opacity: number): LtNodeFrame29 => ({
  id: 'p0',
  d: arcD(e, progress),
  opacity: rw2bNum(opacity),
});
const dashNode = (shown: number, ctx: LtMotionContext29): LtNodeFrame29 => ({
  id: 'p2',
  opacity: rw2bOrnament(1, ctx),
  transform: `scale(${String(rw2bNum(shown))},1)`,
  origin: shown < 1 ? 'right center' : 'left center',
});

/** The native faces; panelAt places the panel (a takeover's, at the outgoing band's place: rw2bFromPlace). */
function native(
  panel: number,
  name: number,
  role: number,
  panelAt: { x?: number; y?: number } = {},
): ReviewedPoseFrame {
  return {
    panel: { op: rw2bNum(panel), ...panelAt },
    accent: { op: 0 },
    flare: { op: 0 },
    name: { op: rw2bNum(name) },
    role: { op: rw2bNum(role) },
  };
}

function landed(ctx: LtMotionContext29) {
  const e = ellipseOf(ctx.box);
  return {
    native: native(1, 1, 1),
    nodes: [
      { id: 'p1', opacity: 1 },
      arcNode(e, 1, rw2bOrnament(GLINT_TWICE_LANDED_OPACITY, ctx)),
      dashNode(1, ctx),
    ],
  };
}

/**
 * An out taken mid-loop (the contract's loopMsAtOut) shrinks the arc the loop had drawn, not the landed full arc: the
 * loop's arc progress and opacity there. An arc's end cannot carry as numbers (it would cut across the ellipse), so the
 * item carries its progress itself, not ltOutFromLoop29. At the loop's wrap the arc is empty: the out draws none.
 */
function loopArc(ctx: LtMotionContext29): { progress: number; opacity: number } | undefined {
  if (ctx.loopMsAtOut === undefined || ctx.reduced) return undefined;
  const at = rw2bClock(design, 'still', ctx.loopMsAtOut, ctx);
  return {
    progress: rw2bValue(design, 'still', 'p0', 'arcProgress', at),
    opacity: rw2bOrnament(rw2bValue(design, 'still', 'p0', 'opacity', at), ctx),
  };
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const e = ellipseOf(ctx.box);
  const v = (target: string, property: string, at: number) => rw2bValue(design, phase, target, property, at);
  const t = rw2bClock(design, phase, ms, ctx);
  if (phase === 'takeover' && ctx.reduced) return { ...landed(ctx), fromWords: 0 };
  if (ctx.reduced) return landed(ctx);
  const arcOpacity = rw2bOrnament(GLINT_TWICE_LANDED_OPACITY, ctx);
  if (phase === 'in') {
    const plate = v('p1', 'opacity', t);
    return {
      native: native(plate, v('name', 'opacity', t), v('role', 'opacity', t)),
      nodes: [
        { id: 'p1', opacity: rw2bNum(plate) },
        arcNode(e, v('p0', 'arcProgress', t), arcOpacity),
        dashNode(v('p2', 'scaleX', t), ctx),
      ],
    };
  }
  if (phase === 'out') {
    const plate = v('p1', 'opacity', t);
    const r = radiusScale29(e.rx, e.ry, v('p0', 'radiusScale', t));
    const scaled = r.rx > 0 && r.ry > 0;
    const loop = loopArc(ctx);
    // From mid-loop, the arc fades from the loop's opacity to its own as it shrinks (1 - t/out, as ltOutFromLoop29).
    const w = loop ? 1 - Math.min(1, Math.max(0, t / design.out.durationMs)) : 0;
    const opacity = loop ? arcOpacity + (loop.opacity - arcOpacity) * w : arcOpacity;
    return {
      native: native(plate, v('name', 'opacity', t), v('role', 'opacity', t)),
      nodes: [
        { id: 'p1', opacity: rw2bNum(plate) },
        {
          id: 'p0',
          d: scaled ? arcD({ cx: e.cx, cy: e.cy, rx: r.rx, ry: r.ry }, loop?.progress ?? 1) : '',
          opacity: rw2bNum(opacity),
        },
        dashNode(1 - v('p2', 'eraseProgress', t), ctx),
      ],
    };
  }
  if (phase === 'still') {
    return {
      native: native(1, 1, 1),
      nodes: [
        { id: 'p1', opacity: 1 },
        arcNode(e, v('p0', 'arcProgress', t), rw2bOrnament(v('p0', 'opacity', t), ctx)),
        dashNode(1, ctx),
      ],
    };
  }
  // takeover: the shared ellipse's centre (and radii) move from the outgoing ellipse to this one.
  const m = v('shared.ellipse', 'centreMorph', t);
  const old = ctx.from ? ellipseOf(ctx.from) : e;
  const [cx, cy] = centreMorph29([old.cx, old.cy], [e.cx, e.cy], m);
  const shared = {
    cx,
    cy,
    rx: old.rx + (e.rx - old.rx) * m,
    ry: old.ry + (e.ry - old.ry) * m,
  };
  // With an outgoing ellipse the shared arc is already landed and travels; without one, it is drawn in.
  const progress = ctx.from ? 1 : v('to.p0', 'arcProgress', t);
  const to = v('to.words', 'opacity', t);
  // The panel, the plate and the dash start where the outgoing band is drawn (ctx.from x/y) and move home with the
  // ellipse.
  const away = rw2bAway(ctx, m);
  // On each axis the outgoing band is drawn off this one's place, every frame gives the plate's and the dash's place,
  // home once the ellipse is: none leaves them where an earlier frame put them (A188). From 0, 0: no key, as before.
  const placed = (at: { x: number; y: number }) => ({
    ...((ctx.from?.x ?? 0) !== 0 && { x: at.x + away.x }),
    ...((ctx.from?.y ?? 0) !== 0 && { y: at.y + away.y }),
  });
  const { box } = ctx;
  return {
    native: native(1, to, to, rw2bFromPlace(ctx, m)),
    fromWords: rw2bNum(v('from.words', 'opacity', t)),
    nodes: [
      { id: 'p1', opacity: 1, ...placed({ x: P1.x * box.width, y: P1.y * box.height }) },
      // The arc starts on the outgoing ellipse: its colour goes from the outgoing look's accent with it.
      { ...arcNode(shared, progress, arcOpacity), fromInk: rw2bNum(Math.min(1, Math.max(0, 1 - m))) },
      { ...dashNode(1, ctx), ...placed({ x: P2.x * box.width, y: P2.y * box.height }) },
    ],
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const e = ellipseOf(box);
  return [
    {
      id: 'p1',
      part: 'p1',
      kind: 'rect',
      fill: 'ground',
      rest: {
        x: P1.x * box.width,
        y: P1.y * box.height,
        width: P1.width * box.width,
        height: P1.height * box.height,
        rx: GLINT_TWICE_PLATE_RX_PX * box.px,
        opacity: 1,
      },
    },
    {
      id: 'p0',
      part: 'p0',
      kind: 'path',
      stroke: 'accent',
      strokeWidth: GLINT_TWICE_STROKE_PX * box.px,
      rest: { d: arcD(e, 1), opacity: GLINT_TWICE_LANDED_OPACITY },
    },
    {
      id: 'p2',
      part: 'p2',
      kind: 'rect',
      fill: 'accent',
      rest: {
        x: P2.x * box.width,
        y: P2.y * box.height,
        width: P2.width * box.width,
        height: Math.max(P2.height * box.height, box.px),
        opacity: 1,
      },
    },
  ];
}

export const glintTwice29: LtMotion29 = {
  id: 'glint-twice',
  kind: 'rework',
  sha256: design.sha256,
  owns: ['in', 'out', 'still', 'takeover'],
  inMs: design.in.durationMs,
  outMs: design.out.durationMs,
  takeoverMs: design.takeover.durationMs,
  loopMs: design.loop.durationMs,
  scene,
  frame,
};
registerLtMotion29(glintTwice29);
