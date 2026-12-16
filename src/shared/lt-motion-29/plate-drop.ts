/**
 * plate-drop (rework): a diagonal fine line tensions a blank plate into level. Parts: p0 diagonal tension line,
 * p1 blank plane, p2 lower stop. Keyframes come from the pinned JSON data; the line's direction, the point's size
 * and the plane's hinge are named constants below. Words stay native and never move.
 */
import { paintPoint29, paintPointMorph29 } from '../lower-third-rework-lt4-paint-29';
import {
  RW4_OUTLINE_PX,
  registerRw4,
  rw4FromOffset,
  rw4LineWidth,
  rw4PartRect,
  rw4Points,
  rw4Rotate,
  rw4RectPts,
  type Pt,
  type Rw4Node,
} from './rw4-kit';

/** Not in the JSON: the diagonal runs from the top-right anchor (x + width, y) down-left to the plate (x, y + height). */
export const PLATE_DROP_ANCHOR_AT_TOP_RIGHT = true;
/** Not in the JSON: radius of the loop's travelling point and of the retained anchor, 1080p px. */
export const PLATE_DROP_POINT_RADIUS_PX = 3;
/** Not in the JSON: the diagonal's stroke, 1080p px. */
export const PLATE_DROP_LINE_PX = RW4_OUTLINE_PX;
/** Not in the JSON: the plane tilts about its own centre. */
export const PLATE_DROP_HINGE = 'centre';

interface State {
  /** Fraction of the diagonal drawn, from the anchor. */
  line: number;
  ty: number;
  rot: number;
  stopScale: number;
  stopTy: number;
  planeOp: number;
  pointProgress: number;
  pointOp: number;
  /** Takeover: anchor morph amount; null = not morphing (the point follows the diagonal). */
  anchorMorph: number | null;
}

export const plateDrop29 = registerRw4<State>({
  id: 'plate-drop',
  state(phase, ms, _ctx, v, item) {
    const base: State = {
      line: 0,
      ty: 0,
      rot: 0,
      stopScale: 1,
      stopTy: 0,
      planeOp: 1,
      pointProgress: 0,
      pointOp: 0,
      anchorMorph: null,
    };
    const loopOp = v('loop', 'p0', 'pointOpacity', 0, 0);
    const landedLine = v('in', 'p0', 'drawProgress', item.phases.in.durationMs, 0);
    if (phase === 'loop')
      return {
        ...base,
        pointProgress: v('loop', 'p0', 'pointProgress', ms, 0),
        pointOp: v('loop', 'p0', 'pointOpacity', ms, 0),
      };
    if (phase === 'in') {
      const line = v('in', 'p0', 'drawProgress', ms, 0);
      return {
        ...base,
        line,
        // the point only appears as the line withdraws
        pointOp: loopOp * (1 - line),
        ty: v('in', 'p1', 'translateYpx', ms, 0),
        rot: v('in', 'p1', 'rotateZdeg', ms, 0),
        stopScale: v('in', 'p2', 'scaleX', ms, 1),
      };
    }
    if (phase === 'out') {
      const sy = v('out', 'p0', 'scaleY', ms, 1);
      return {
        ...base,
        line: landedLine * sy,
        pointOp: loopOp * sy,
        stopTy: v('out', 'p2', 'translateYpx', ms, 0),
        planeOp: v('out', 'p1', 'opacity', ms, 1),
      };
    }
    return {
      ...base,
      pointOp: loopOp,
      anchorMorph: v('takeover', 'shared.anchor', 'pointMorph', ms, 1),
      rot: v('takeover', 'to.p1', 'rotateZdeg', ms, 0),
      stopScale: v('takeover', 'to.p2', 'scaleX', ms, 1),
    };
  },
  nodes(s, ctx, item) {
    const box = ctx.box;
    const from = ctx.from ?? box;
    const endsOf = (b: typeof box): [Pt, Pt] => {
      const r = rw4PartRect(item, 'p0', b);
      return [
        [r.x + r.width, r.y],
        [r.x, r.y + r.height],
      ];
    };
    const [a, b] = endsOf(box);
    const [fa] = endsOf(from);
    const tip: Pt = [a[0] + (b[0] - a[0]) * s.line, a[1] + (b[1] - a[1]) * s.line];
    const point =
      s.anchorMorph === null
        ? paintPoint29(s.pointProgress, s.pointOp, a, b)
        : (() => {
            const [x, y] = paintPointMorph29(s.anchorMorph, fa, a);
            return { x, y, opacity: s.pointOp };
          })();

    // Takeover: the plane and the stop start where the outgoing band is drawn and come home with the anchor.
    const [ox, oy] = rw4FromOffset(ctx, s.anchorMorph ?? 1);
    const plane = rw4PartRect(item, 'p1', box);
    const moved = { ...plane, x: plane.x + ox, y: plane.y + s.ty * box.px + oy };
    const stop = rw4PartRect(item, 'p2', box);
    const xStop = stop.x + ox;
    const yStop = stop.y + stop.height / 2 + s.stopTy * box.px + oy;
    const stopH = item.parts.find((p) => p.id === 'p2')?.height ?? 0;
    const nodes: Rw4Node[] = [
      {
        id: 'p1',
        part: 'p1',
        kind: 'polygon',
        fill: 'ground',
        paint: {
          points: rw4Points(
            rw4Rotate(rw4RectPts(moved), s.rot, [moved.x + moved.width / 2, moved.y + moved.height / 2]),
          ),
          opacity: s.planeOp,
        },
      },
      {
        id: 'p2',
        part: 'p2',
        kind: 'line',
        stroke: 'accent',
        strokeWidth: rw4LineWidth(stopH, box),
        paint: { x1: xStop, y1: yStop, x2: xStop + stop.width * s.stopScale, y2: yStop, opacity: 1 },
      },
      {
        id: 'p0',
        part: 'p0',
        kind: 'line',
        stroke: 'accent',
        strokeWidth: PLATE_DROP_LINE_PX * box.px,
        paint: { x1: a[0], y1: a[1], x2: tip[0], y2: tip[1], opacity: s.line > 0 ? 1 : 0 },
      },
      {
        id: 'p0-point',
        part: 'p0',
        kind: 'dot',
        fill: 'accent',
        paint: {
          cx: point.x,
          cy: point.y,
          r: PLATE_DROP_POINT_RADIUS_PX * box.px,
          opacity: point.opacity,
          // Takeover: the anchor starts as the outgoing one; its colour goes from the outgoing look's with it.
          ...(s.anchorMorph !== null && { fromInk: Math.min(1, Math.max(0, 1 - s.anchorMorph)) }),
        },
      },
    ];
    return nodes;
  },
});
