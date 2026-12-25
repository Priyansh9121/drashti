/**
 * corner-brackets lifecycle (LT-ANIMATION-LIFECYCLES-29.json item sha256 5446d1dc...): keeps the native 'in'.
 * out bracketStrokeErase, takeover bracketContourMorph, loop openBracketTrace.
 */
import type { LtBox29, LtMotion29, LtMotionContext29, LtNode29, LtNodeFrame29 } from '../kit/contract';
import {
  BRACKET_BOX_PX,
  BRACKET_DASH_LENGTH,
  BRACKET_ERASE_END,
  CORNER_BRACKETS_LIFECYCLE,
} from '../../lifecycle/lower-third-lifecycle-corner-brackets';
import { LCB_TRACE_PX, clamp01, keysOf, registerLcb, type LcbDef } from '../kit/lcb-kit';
import { lerp } from '../../../lerp';

export const CORNER_BRACKETS_SHA256 = '5446d1dc65de655b263b94a82c16ace8f8d17da21d8aa51471a4ab2d6189771f';
/** Native bracket geometry (lower-third.css): a 58 px square, 5 px strokes, sitting 16 px outside the band corner. */
export const BRACKET_STROKE_PX = 5;
export const BRACKET_OUTSET_PX = 16;
/** NOT AUTHORED: a bracket arm never exceeds this fraction of the contour side it runs along (only bites on tiny bands). */
export const BRACKET_ARM_MAX_FRACTION = 0.45;
const f = (n: number) => n.toFixed(3);

interface Corner {
  /** Band-pixel top-left of the native 58 px square. */
  readonly x: number;
  readonly y: number;
}
function corners(box: LtBox29): { tl: Corner; br: Corner; size: number; stroke: number } {
  const { px, width, height } = box;
  const size = BRACKET_BOX_PX * px;
  const out = BRACKET_OUTSET_PX * px;
  return {
    tl: { x: -out, y: -out },
    br: { x: width + out - size, y: height + out - size },
    size,
    stroke: BRACKET_STROKE_PX * px,
  };
}
/** L-shaped clip of one bracket (element-local px): `ax` along the horizontal arm, `ay` along the vertical arm. */
function armClip(kind: 'tl' | 'br', size: number, stroke: number, ax: number, ay: number): string {
  const tx = Math.min(stroke, ax);
  const ty = Math.min(stroke, ay);
  const p =
    kind === 'tl'
      ? [
          [0, 0],
          [ax, 0],
          [ax, ty],
          [tx, ty],
          [tx, ay],
          [0, ay],
        ]
      : [
          [size, size],
          [size - ax, size],
          [size - ax, size - ty],
          [size - tx, size - ty],
          [size - tx, size - ay],
          [size, size - ay],
        ];
  return `polygon(${p.map(([x, y]) => `${f(x ?? 0)}px ${f(y ?? 0)}px`).join(', ')})`;
}
/** Arm lengths along a contour of the given band size. */
function arms(box: LtBox29): { x: number; y: number } {
  const size = BRACKET_BOX_PX * box.px;
  return {
    x: Math.min(size, BRACKET_ARM_MAX_FRACTION * box.width),
    y: Math.min(size, BRACKET_ARM_MAX_FRACTION * box.height),
  };
}
/** The detached end points sit on the stroke centre at each arm's free end. */
function endPoints(box: LtBox29): readonly { id: string; cx: number; cy: number }[] {
  const { tl, br, size, stroke } = corners(box);
  const h = stroke / 2;
  return [
    { id: 'tipTlX', cx: tl.x + size, cy: tl.y + h },
    { id: 'tipTlY', cx: tl.x + h, cy: tl.y + size },
    { id: 'tipBrX', cx: br.x, cy: br.y + size - h },
    { id: 'tipBrY', cx: br.x + size - h, cy: br.y },
  ];
}
/** An open bracket contour: free end, corner, other free end (stroke centre line). */
function contour(box: LtBox29, kind: 'tl' | 'br'): string {
  const { tl, br, size, stroke } = corners(box);
  const h = stroke / 2;
  return kind === 'tl'
    ? `M ${f(tl.x + size)} ${f(tl.y + h)} L ${f(tl.x + h)} ${f(tl.y + h)} L ${f(tl.x + h)} ${f(tl.y + size)}`
    : `M ${f(br.x)} ${f(br.y + size - h)} L ${f(br.x + size - h)} ${f(br.y + size - h)} L ${f(br.x + size - h)} ${f(br.y)}`;
}

const def: LcbDef = {
  id: 'corner-brackets',
  sha256: CORNER_BRACKETS_SHA256,
  out: keysOf(CORNER_BRACKETS_LIFECYCLE.out),
  takeover: keysOf(CORNER_BRACKETS_LIFECYCLE.takeover),
  loop: keysOf(CORNER_BRACKETS_LIFECYCLE.loop),
  scene(ctx: LtMotionContext29) {
    const { box } = ctx;
    const { stroke } = corners(box);
    const nodes: LtNode29[] = endPoints(box).map((e, i) => ({
      id: e.id,
      part: i < 2 ? 'p0' : 'p1',
      kind: 'dot' as const,
      fill: 'accent' as const,
      rest: { cx: e.cx, cy: e.cy, r: stroke / 2, opacity: 0 },
    }));
    nodes.push(
      {
        id: 'traceTl',
        part: 'p0',
        kind: 'path',
        stroke: 'text',
        strokeWidth: LCB_TRACE_PX * box.px,
        rest: { d: contour(box, 'tl'), opacity: 0, dashArray: '0 2', dashOffset: 0 },
      },
      {
        id: 'traceBr',
        part: 'p1',
        kind: 'path',
        stroke: 'text',
        strokeWidth: LCB_TRACE_PX * box.px,
        rest: { d: contour(box, 'br'), opacity: 0, dashArray: '0 2', dashOffset: 0 },
      },
    );
    return nodes;
  },
  outGeom(value, wordOp, ctx, rest) {
    // bracketStrokeErase: each arm is erased as a drawn stroke, free end back to the corner (the corner never
    // moves); each free end leaves a detached end point, and those points are the last thing to go.
    const { box } = ctx;
    const erase = clamp01(value / BRACKET_ERASE_END);
    const points = 1 - clamp01((value - BRACKET_ERASE_END) / (1 - BRACKET_ERASE_END));
    const { size, stroke } = corners(box);
    const len = size * (1 - erase);
    const dots: LtNodeFrame29[] = endPoints(box).map((e) => ({
      id: e.id,
      opacity: erase > 0 ? points : 0,
    }));
    return {
      // the ground behind the words fades with them (the JSON gives the out target as the brackets only)
      panel: { op: (rest.panel?.op ?? 1) * wordOp },
      accent: { op: 1, kind: 'bracket-tl', cl: armClip('tl', size, stroke, len, len) },
      flare: { op: 1, kind: 'bracket-br', cl: armClip('br', size, stroke, len, len) },
      nodes: dots,
    };
  },
  takeoverGeom(value, ctx) {
    // bracketContourMorph: both corners stay anchored where they are; only the arm lengths go from the outgoing
    // word-ground contour (ctx.from, else this item's own) to the incoming one. The kit carries the brackets and the
    // panel from where the outgoing band is drawn (ctx.from x, y) to this band's own place with the same track.
    const { box } = ctx;
    const a = arms(ctx.from ?? box);
    const b = arms(box);
    const ax = lerp(a.x, b.x, value);
    const ay = lerp(a.y, b.y, value);
    const { size, stroke } = corners(box);
    // The brackets and the panel are the outgoing band's at first (where it is drawn), this band's at the end (B107).
    const k = 1 - clamp01(value);
    return {
      inks: { panel: k, accent: k, flare: k },
      accent: { op: 1, kind: 'bracket-tl', cl: armClip('tl', size, stroke, ax, ay) },
      flare: { op: 1, kind: 'bracket-br', cl: armClip('br', size, stroke, ax, ay) },
    };
  },
  loopDashes(value) {
    // openBracketTrace: a dim dash follows each open contour (free end, corner, other free end).
    const half = BRACKET_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return [
      { id: 'traceTl', from: at - half, to: at + half },
      { id: 'traceBr', from: at - half, to: at + half },
    ];
  },
};

export const cornerBrackets29: LtMotion29 = registerLcb(def);
