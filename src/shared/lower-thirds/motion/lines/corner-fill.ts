/**
 * corner-fill lifecycle (LT-R29-LIFECYCLE-corner-fill, sha256 5675c5b4...). Keeps its native 'in'; owns out, still, takeover.
 * out: triangularStripRelease. takeover: polygonUnionMorph. loop: diagonalJoinTrace.
 */
import { ltSample29, registerLtMotion29 } from '../kit/contract';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNode29,
} from '../kit/contract';
import {
  CORNER_FILL_DASH_LENGTH,
  CORNER_FILL_FLATTEN_END,
  CORNER_FILL_FULL_K,
  CORNER_FILL_LIFECYCLE,
  CORNER_FILL_STRIPS,
} from '../../lifecycle/lower-third-lifecycle-corner-fill';
import {
  LCC_BOLD_LOOP_MS,
  LCC_BOLD_OUT_MS,
  LCC_BOLD_TAKEOVER_MS,
  LCC_WORDS_FROM,
  LCC_WORDS_TO,
  dashOpacity,
  lccClamp01,
  lccClipToRect,
  lccFromShift,
  lccHull,
  lccKeys,
  lccLanded,
  lccLerp,
  lccOutWords,
  lccPlate,
  lccPoints,
  lccRectPoly,
  lccReviewedInMs,
  lccShiftPose,
  lccTakeoverValue,
  lccTime,
  type LccPoint,
} from '../kit/lcc-shared';

const ID = 'corner-fill';
const OUT = lccKeys(CORNER_FILL_LIFECYCLE.out.keys);
const TAKEOVER = lccKeys(CORNER_FILL_LIFECYCLE.takeover.keys);
const LOOP = lccKeys(CORNER_FILL_LIFECYCLE.loop.keys);
const OUT_WORDS_END_MS = OUT[1]?.atMs ?? 0;
/** The takeover key at which the incoming ground is fully opaque (270 ms, value 0.8). */
const GROUND_IN_VALUE = TAKEOVER[1]?.value ?? 1;

/** A diagonal band of the plate between k = a and k = b (% of the plate width), on the entry's own diagonal. */
function diagonalBand(box: LtBox29, a: number, b: number): LccPoint[] {
  const w = box.width / 100;
  const poly = [
    { x: a * w, y: 0 },
    { x: b * w, y: 0 },
    { x: (b - 100) * w, y: box.height },
    { x: (a - 100) * w, y: box.height },
  ];
  return lccClipToRect(poly, lccPlate(box));
}

/** The incoming plate filled to k (the entry's own polygon(0 0, k 0, k-100 100, 0 100)), clipped to the plate. */
const filledTo = (box: LtBox29, k: number): LccPoint[] => diagonalBand(box, -100, k);

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const stripWidth = CORNER_FILL_FULL_K / CORNER_FILL_STRIPS;
  const strips = Array.from({ length: CORNER_FILL_STRIPS }, (_, i): LtNode29 => ({
    id: `p0-${String(i)}`,
    part: 'p0',
    kind: 'polygon',
    fill: 'ground',
    rest: { points: lccPoints(diagonalBand(ctx.box, stripWidth * i, stripWidth * (i + 1))), opacity: 0 },
  }));
  const box = ctx.box;
  return [
    ...strips,
    {
      id: 'p1',
      part: 'p1',
      kind: 'polygon',
      fill: 'ground',
      rest: { points: lccPoints(lccRectPoly(lccPlate(box))), opacity: 0 },
    },
    {
      id: 'p2',
      part: 'p2',
      kind: 'polygon',
      fill: 'ground',
      rest: { points: lccPoints(filledTo(box, CORNER_FILL_FULL_K)), opacity: 0 },
    },
    {
      id: 'p3',
      part: 'p3',
      kind: 'line',
      stroke: 'text',
      strokeWidth: 2 * box.px,
      rest: {
        x1: box.width,
        y1: 0,
        x2: 0,
        y2: box.height,
        dashArray: `${String(CORNER_FILL_DASH_LENGTH)} ${String(1 - CORNER_FILL_DASH_LENGTH)}`,
        dashOffset: 0,
        opacity: 0,
      },
    },
  ];
}

const stripHidden = () =>
  Array.from({ length: CORNER_FILL_STRIPS }, (_, i) => ({ id: `p0-${String(i)}`, opacity: 0 }));

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const base = lccLanded(ID);
  const t = lccTime(phase, ms, ctx);
  const plate = lccPlate(ctx.box);

  if (phase === 'out') {
    const value = ltSample29(OUT, t);
    const flatten = lccClamp01(value / CORNER_FILL_FLATTEN_END);
    const fade = 1 - lccClamp01((value - CORNER_FILL_FLATTEN_END) / (1 - CORNER_FILL_FLATTEN_END));
    const width = CORNER_FILL_FULL_K / CORNER_FILL_STRIPS;
    const words = lccOutWords(t, OUT_WORDS_END_MS);
    return {
      // The strips replace the plate (they tile it at flatten 0); the accent line fades with them.
      native: {
        panel: { ...base.panel, op: 0 },
        accent: { ...base.accent, op: fade },
        name: { ...base.name, op: words },
        role: { ...base.role, op: words },
      },
      nodes: [
        ...Array.from({ length: CORNER_FILL_STRIPS }, (_, i) => {
          const centre = width * (i + 0.5);
          const half = (width / 2) * (1 - flatten);
          return {
            id: `p0-${String(i)}`,
            points: lccPoints(diagonalBand(ctx.box, centre - half, centre + half)),
            opacity: fade,
          };
        }),
        { id: 'p1', opacity: 0 },
        { id: 'p2', opacity: 0 },
        { id: 'p3', opacity: 0 },
      ],
    };
  }

  if (phase === 'takeover') {
    const value = lccTakeoverValue(TAKEOVER, t, ctx);
    const from = lccPlate(ctx.from ?? ctx.box);
    // One expanding union: the outgoing plate morphing into the incoming one, joined by the hull of the incoming
    // plate growing from the shared anchor corner. The anchor starts at the outgoing band's corner (ctx.from x, y)
    // and eases to this band's (0, 0) with the union; the native plate and accent come along from there with it.
    const anchor = lccFromShift(ctx, value);
    const corners = [
      ...lccRectPoly({
        x: anchor.x,
        y: anchor.y,
        width: lccLerp(from.width, plate.width, value),
        height: lccLerp(from.height, plate.height, value),
      }),
      ...lccRectPoly({ x: anchor.x, y: anchor.y, width: plate.width * value, height: plate.height * value }),
    ];
    const toWords = ltSample29(LCC_WORDS_TO, t);
    return {
      native: {
        panel: lccShiftPose(base.panel, anchor, ctx.box.px),
        accent: lccShiftPose(base.accent, anchor, ctx.box.px),
        name: { ...base.name, op: toWords },
        role: { ...base.role, op: toWords },
      },
      fromWords: ltSample29(LCC_WORDS_FROM, t),
      nodes: [
        ...stripHidden(),
        // The hull starts as the outgoing plate: its colour goes from the outgoing look's ground with it.
        { id: 'p1', points: lccPoints(lccHull(corners)), opacity: 1, fromInk: lccClamp01(1 - value) },
        {
          id: 'p2',
          points: lccPoints(filledTo(ctx.box, CORNER_FILL_FULL_K * value)),
          opacity: lccClamp01(value / GROUND_IN_VALUE),
        },
        { id: 'p3', opacity: 0 },
      ],
    };
  }

  const value = ctx.reduced ? 0 : ltSample29(LOOP, t);
  const half = CORNER_FILL_DASH_LENGTH / 2;
  const at = lccLerp(half, 1 - half, value);
  return {
    native: { panel: base.panel, accent: base.accent, name: base.name, role: base.role },
    nodes: [
      ...stripHidden(),
      { id: 'p1', opacity: 0 },
      { id: 'p2', opacity: 0 },
      { id: 'p3', dashOffset: -(at - half), opacity: ctx.reduced ? 0 : dashOpacity(value) },
    ],
  };
}

export const cornerFillMotion: LtMotion29 = {
  id: ID,
  kind: 'lifecycle',
  sha256: '5675c5b42f738d69655dbf7f86302a798e55ba49c3576e58576dd9ac2d7c2515',
  owns: ['out', 'still', 'takeover'],
  inMs: lccReviewedInMs(ID),
  outMs: LCC_BOLD_OUT_MS,
  takeoverMs: LCC_BOLD_TAKEOVER_MS,
  loopMs: LCC_BOLD_LOOP_MS,
  scene,
  frame,
};
registerLtMotion29(cornerFillMotion);
