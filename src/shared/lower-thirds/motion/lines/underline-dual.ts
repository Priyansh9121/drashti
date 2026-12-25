/**
 * underline-dual, "Continuous meander" (reviewed-48 rework): one open curved stroke (p0) threads two point constraints
 * (p1, p2) and settles as a baseline. Keyframes: LT_REWORK_UNDERLINE_DUAL_29 (verbatim JSON). 'p0-dash' is the short
 * dash that follows the stroke (loop dashProgress/dashOpacity, and takeover to.p0 dashProgress).
 */
import { LT_REWORK_UNDERLINE_DUAL_29 as design } from '../../rework/lt-rework-underline-dual';
import { curveFlatten29, dashPaint29, pathMorph29, type Pt29 } from '../../rework/lt-rework-painters';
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
  rwDraw29,
  rwHas29,
  rwNative29,
  rwPathText29,
  rwValue29,
  rwWords29,
} from '../kit/rw2a-kit';
import { ltOutFromLoop29 } from '../ground/out-from-loop';

/** Not in the JSON: stroke width in 1080p px (the earlier builder's 3). */
export const UNDERLINE_DUAL_STROKE_PX_29 = 3;
/** Not in the JSON: the meander's amplitude as a fraction of band height (the earlier builder's 0.08). */
export const UNDERLINE_DUAL_AMPLITUDE_29 = 0.08;
/** Not in the JSON: the curve's sample count (13 points, every 1/12 of the part width). */
export const UNDERLINE_DUAL_SAMPLES_29 = 13;
/** Not in the JSON: opacity of the takeover dash (to.p0 dashProgress gives no dashOpacity); the loop's upper 0.2. */
export const UNDERLINE_DUAL_TAKEOVER_DASH_OPACITY_29 = 0.2;
/** Not in the JSON: out scaleX shortens about the stroke centre. */
export const UNDERLINE_DUAL_OUT_ORIGIN_29 = 'center';

const part = (id: string) => {
  const p = design.parts.find((q) => q.id === id);
  if (!p) throw new Error(`underline-dual part ${id}`);
  return p;
};
const P0 = part('p0');
const P1 = part('p1');
const P2 = part('p2');

export function underlineDualBaselineY29(box: LtBox29): number {
  return (box.y ?? 0) + P1.y * box.height;
}
/**
 * The meander through both points: zero crossings at p1.x and p2.x, in band pixels. An outgoing band (ctx.from)
 * carries its place in x, y, so its meander stands where it is drawn.
 */
export function underlineDualCurve29(box: LtBox29): readonly Pt29[] {
  const n = UNDERLINE_DUAL_SAMPLES_29;
  const left = box.x ?? 0;
  const top = box.y ?? 0;
  return Array.from({ length: n }, (_, i): Pt29 => {
    const x = P0.x + (i / (n - 1)) * P0.width;
    return [
      left + x * box.width,
      top +
        (P1.y + UNDERLINE_DUAL_AMPLITUDE_29 * Math.sin((2 * Math.PI * (x - P1.x)) / (P2.x - P1.x))) *
          box.height,
    ];
  });
}

const dotPaint = (box: LtBox29, p: typeof P1) => ({
  cx: (p.x + p.width / 2) * box.width,
  cy: (p.y + p.height / 2) * box.height,
  r: (p.width * box.width) / 2,
});

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const { box } = ctx;
  const d = rwPathText29(underlineDualCurve29(box));
  const strokeWidth = UNDERLINE_DUAL_STROKE_PX_29 * box.px;
  return [
    {
      id: 'p0',
      part: 'p0',
      kind: 'path',
      stroke: 'accent',
      strokeWidth,
      rest: { d, opacity: 1, dashArray: '1 1', dashOffset: 0 },
    },
    {
      id: 'p0-dash',
      part: 'p0',
      kind: 'path',
      stroke: 'text',
      strokeWidth,
      rest: { d, opacity: 0, dashArray: '0.14 1', dashOffset: 0 },
    },
    { id: 'p1', part: 'p1', kind: 'dot', fill: 'accent', rest: { ...dotPaint(box, P1), opacity: 1 } },
    { id: 'p2', part: 'p2', kind: 'dot', fill: 'accent', rest: { ...dotPaint(box, P2), opacity: 1 } },
  ];
}

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29) {
  const clock = rwClock29(design, phase, ms, ctx);
  const { box } = ctx;
  const curve = underlineDualCurve29(box);
  const rest = rwPathText29(curve);
  const words = rwWords29(design, clock);
  const cap = (x: number) => rwCap29(clock, x);
  const v = (target: string, property: string) => rwValue29(design, clock.phase, target, property, clock.at);
  const dot = (id: 'p1' | 'p2', opacity: number): LtNodeFrame29 => ({ id, opacity: cap(opacity) });
  let stroke: LtNodeFrame29;
  let dash: LtNodeFrame29 = { id: 'p0-dash', opacity: 0 };
  let dots: LtNodeFrame29[];

  if (clock.phase === 'in') {
    stroke = {
      id: 'p0',
      d: rest,
      opacity: cap(1),
      transform: 'scaleX(1)',
      ...rwDraw29(v('p0', 'drawProgress')),
    };
    dots = [dot('p1', v('p1', 'opacity')), dot('p2', v('p2', 'opacity'))];
  } else if (clock.phase === 'out') {
    stroke = {
      id: 'p0',
      d: curveFlatten29(curve, underlineDualBaselineY29(box), v('p0', 'curveFlatten')),
      opacity: cap(1),
      transform: `scaleX(${String(v('p0', 'scaleX'))})`,
      origin: UNDERLINE_DUAL_OUT_ORIGIN_29,
      ...rwDraw29(1),
    };
    dots = [dot('p1', v('p1', 'opacity')), dot('p2', v('p2', 'opacity'))];
  } else if (clock.phase === 'takeover') {
    const from = ctx.from ? underlineDualCurve29(ctx.from) : curve;
    const morph = v('shared.path', 'pathMorph');
    const d = pathMorph29(from, curve, morph);
    // The meander starts as the outgoing one: its colour goes from the outgoing look's accent with it.
    stroke = {
      id: 'p0',
      d,
      opacity: cap(1),
      transform: 'scaleX(1)',
      ...rwDraw29(1),
      fromInk: Math.min(1, Math.max(0, 1 - morph)),
    };
    const paint = dashPaint29(v('to.p0', 'dashProgress'), cap(UNDERLINE_DUAL_TAKEOVER_DASH_OPACITY_29));
    dash = {
      id: 'p0-dash',
      d,
      opacity: paint.opacity,
      dashArray: paint.strokeDasharray,
      dashOffset: Number(paint.strokeDashoffset),
    };
    // The two points start where the outgoing band is drawn (ctx.from x/y) and move home with the meander.
    const away = rwAway29(ctx, morph);
    const placed = (id: 'p1' | 'p2', p: typeof P1): LtNodeFrame29 => {
      const at = dotPaint(box, p);
      return {
        ...dot(id, 1),
        // On each axis the outgoing band is drawn off this one's place: every frame, home once the meander is (A188).
        ...((ctx.from?.x ?? 0) !== 0 && { cx: at.cx + away.x }),
        ...((ctx.from?.y ?? 0) !== 0 && { cy: at.cy + away.y }),
      };
    };
    dots = [placed('p1', P1), placed('p2', P2)];
  } else {
    stroke = { id: 'p0', d: rest, opacity: cap(1), transform: 'scaleX(1)', ...rwDraw29(1) };
    // The points at their own place: a takeover's last frame can leave them short of it, and the still puts them
    // there itself, not the view's reset to rest (A188).
    const home = (id: 'p1' | 'p2', p: typeof P1): LtNodeFrame29 => {
      const { cx, cy } = dotPaint(box, p);
      return { ...dot(id, 1), cx, cy };
    };
    dots = [home('p1', P1), home('p2', P2)];
    if (!clock.noLoop && rwHas29(design, 'loop', 'p0', 'dashProgress')) {
      const paint = dashPaint29(
        rwValue29(design, 'loop', 'p0', 'dashProgress', clock.at),
        cap(rwValue29(design, 'loop', 'p0', 'dashOpacity', clock.at)),
      );
      dash = {
        id: 'p0-dash',
        d: rest,
        opacity: paint.opacity,
        dashArray: paint.strokeDasharray,
        dashOffset: Number(paint.strokeDashoffset),
      };
    }
  }
  return {
    native: rwNative29(words),
    nodes: [stroke, dash, ...dots],
    ...(clock.phase === 'takeover' ? { fromWords: words.from } : {}),
  };
}

export const UNDERLINE_DUAL_MOTION_29: LtMotion29 = ltOutFromLoop29({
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
registerLtMotion29(UNDERLINE_DUAL_MOTION_29);
