/**
 * corner-close, "Dual aperture" (reviewed-48 rework): two opaque outer-edge planes fold away from a nested open
 * rectangle. Keyframes: LT_REWORK_CORNER_CLOSE_29 (verbatim JSON). Parts: p0 left plane, p1 right plane, p2 the open
 * contour (open at the top-right corner), plus 'p2-hl', the loop's small highlight riding the same contour.
 */
import { LT_REWORK_CORNER_CLOSE_29 as design } from '../../rework/lt-rework-corner-close';
import { dashPaint29, pathMorph29, type Pt29 } from '../../rework/lt-rework-painters';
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
  rwCap29,
  rwClock29,
  rwDraw29,
  rwErase29,
  rwAway29,
  rwHas29,
  rwMoved29,
  rwNative29,
  rwPanelAway29,
  rwPathText29,
  rwValue29,
  rwWords29,
  RW_HOME_29,
} from '../kit/rw2a-kit';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

/** Not in the JSON: contour stroke width in 1080p px (the earlier builder's 3). */
export const CORNER_CLOSE_STROKE_PX_29 = 3;
/** Not in the JSON: the open corner's gap, as a fraction of the contour height (the earlier builder's 0.25). */
export const CORNER_CLOSE_GAP_29 = 0.25;
/** Not in the JSON: the planes' scale while 'out' fades them in place (they are the closed apertures). */
export const CORNER_CLOSE_OUT_PLANE_SCALE_29 = 1;
/** Not in the JSON: the planes' opacity during takeover and still (opaque planes). */
export const CORNER_CLOSE_PLANE_OPACITY_29 = 1;

const part = (id: string) => {
  const p = design.parts.find((q) => q.id === id);
  if (!p) throw new Error(`corner-close part ${id}`);
  return p;
};
const P0 = part('p0');
const P1 = part('p1');
const P2 = part('p2');

/**
 * The open contour, in band pixels: starts and ends at the open top-right corner. An outgoing band (ctx.from) carries
 * its place in x, y, so its contour stands where it is drawn.
 */
export function cornerCloseContour29(box: LtBox29): readonly Pt29[] {
  const x = box.x ?? 0;
  const y = box.y ?? 0;
  const L = x + P2.x * box.width;
  const T = y + P2.y * box.height;
  const R = x + (P2.x + P2.width) * box.width;
  const B = y + (P2.y + P2.height) * box.height;
  return [
    [R, T],
    [L, T],
    [L, B],
    [R, B],
    [R, B - CORNER_CLOSE_GAP_29 * (B - T)],
  ];
}

const planeRect = (box: LtBox29, p: typeof P0) => ({
  x: p.x * box.width,
  y: p.y * box.height,
  width: p.width * box.width,
  height: p.height * box.height,
});

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const d = rwPathText29(cornerCloseContour29(box));
  const stroke = CORNER_CLOSE_STROKE_PX_29 * box.px;
  return [
    {
      id: 'p0',
      part: 'p0',
      kind: 'rect',
      fill: 'accent',
      rest: { ...planeRect(box, P0), opacity: 0, transform: 'scaleX(0)', origin: 'left center' },
    },
    {
      id: 'p1',
      part: 'p1',
      kind: 'rect',
      fill: 'accent',
      rest: { ...planeRect(box, P1), opacity: 0, transform: 'scaleX(0)', origin: 'right center' },
    },
    {
      id: 'p2',
      part: 'p2',
      kind: 'path',
      stroke: 'accent',
      strokeWidth: stroke,
      rest: { d, opacity: 1, dashArray: '1 1', dashOffset: 0 },
    },
    {
      id: 'p2-hl',
      part: 'p2',
      kind: 'path',
      stroke: 'text',
      strokeWidth: stroke,
      rest: { d, opacity: 0, ...{ dashArray: '0.14 1', dashOffset: 0 } },
    },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29) {
  const clock = rwClock29(design, phase, ms, ctx);
  const { box } = ctx;
  const to = cornerCloseContour29(box);
  const rest = rwPathText29(to);
  const words = rwWords29(design, clock);
  const cap = (v: number) => rwCap29(clock, v);
  const v = (target: string, property: string) => rwValue29(design, clock.phase, target, property, clock.at);
  const plane = (id: 'p0' | 'p1', scale: number, opacity: number): LtNodeFrame29 => ({
    id,
    transform: `scaleX(${String(scale)})`,
    origin: id === 'p0' ? 'left center' : 'right center',
    opacity: cap(opacity),
  });
  let planes: LtNodeFrame29[];
  let contour: LtNodeFrame29;
  let highlight: LtNodeFrame29 = { id: 'p2-hl', opacity: 0 };
  // Takeover: how far the planes and the panel still stand at the outgoing band's place.
  let away = RW_HOME_29;

  if (clock.phase === 'in') {
    planes = [plane('p0', v('p0', 'scaleX'), 1), plane('p1', v('p1', 'scaleX'), 1)];
    contour = { id: 'p2', d: rest, opacity: cap(1), ...rwDraw29(v('p2', 'drawProgress')) };
  } else if (clock.phase === 'out') {
    planes = [
      plane('p0', CORNER_CLOSE_OUT_PLANE_SCALE_29, v('p0', 'opacity')),
      plane('p1', CORNER_CLOSE_OUT_PLANE_SCALE_29, v('p1', 'opacity')),
    ];
    contour = { id: 'p2', d: rest, opacity: cap(1), ...rwErase29(v('p2', 'eraseProgress')) };
  } else if (clock.phase === 'takeover') {
    const from = ctx.from ? cornerCloseContour29(ctx.from) : to;
    const morph = v('shared.contour', 'pathMorph');
    // The planes (and the panel) start where the outgoing band is drawn (ctx.from x/y) and move home with the contour.
    away = rwAway29(ctx, morph);
    planes = [
      {
        ...plane('p0', v('to.p0', 'scaleX'), CORNER_CLOSE_PLANE_OPACITY_29),
        ...rwMoved29(planeRect(box, P0), away),
      },
      {
        ...plane('p1', v('to.p1', 'scaleX'), CORNER_CLOSE_PLANE_OPACITY_29),
        ...rwMoved29(planeRect(box, P1), away),
      },
    ];
    // The contour starts as the outgoing one: its colour goes from the outgoing look's accent with it.
    contour = {
      id: 'p2',
      d: pathMorph29(from, to, morph),
      opacity: cap(1),
      ...rwDraw29(1),
      fromInk: Math.min(1, Math.max(0, 1 - morph)),
    };
  } else {
    planes = [plane('p0', 0, 0), plane('p1', 0, 0)];
    contour = { id: 'p2', d: rest, opacity: cap(1), ...rwDraw29(1) };
    if (!clock.noLoop && rwHas29(design, 'loop', 'p2', 'highlightProgress')) {
      const progress = rwValue29(design, 'loop', 'p2', 'highlightProgress', clock.at);
      const opacity = rwValue29(design, 'loop', 'p2', 'highlightOpacity', clock.at);
      const paint = dashPaint29(progress, cap(opacity));
      highlight = {
        id: 'p2-hl',
        d: rest,
        opacity: paint.opacity,
        dashArray: paint.strokeDasharray,
        dashOffset: Number(paint.strokeDashoffset),
      };
    }
  }
  return {
    native: rwNative29(words, rwPanelAway29(design.id, ctx, away)),
    nodes: [...planes, contour, highlight],
    ...(clock.phase === 'takeover' ? { fromWords: words.from } : {}),
  };
}

export const CORNER_CLOSE_MOTION_29: LtMotion29 = ltOutFromLoop29({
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
registerLtMotion29(CORNER_CLOSE_MOTION_29);
