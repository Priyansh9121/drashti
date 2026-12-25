/**
 * underline-ink (lifecycle, sha256 3c4c9122…): the retained native entry inks one open stroke under the name
 * (lower-third-vector-ornaments-29 'ink'). This item owns out / still / takeover:
 * - out, openSegmentFade: the same open stroke breaks into INK_SEGMENTS short open segments (gaps open at the
 *   centre of each period), then the segments fade together; the words fade in place over the out track's first
 *   key (189 ms, D2), as in every other lifecycle.
 * - takeover, openPathContourMorph: the one open cubic stroke interpolates, point by point, from the outgoing
 *   underline contour (ctx.from) to this item's contour while the stationary words crossfade.
 * - loop, inkContourHighlight: one short low-opacity highlight slides along the open ink path by arc length.
 */
import { reviewedLowerThird } from '../../lower-third';
import { ltDashNum29 } from '../../rework/lt-dash';
import {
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
import {
  clamp01,
  lnaLanded,
  lnaLoopValue,
  lnaNative,
  lnaOutTime,
  lnaTakeoverWords,
  LNA_LOOP_MS,
  LNA_LOOP_OPACITY_MAX,
  LNA_OUT_MS,
  LNA_TAKEOVER_MS,
  num,
} from '../kit/lifecycle-kit-lna';
import { ltOutFromLoop29 } from '../ground/out-from-loop';
import { lerp } from '../../../lerp';

export const UNDERLINE_INK_ID = 'underline-ink';
export const UNDERLINE_INK_SHA256 = '3c4c91220349019c92f72ace975837a67f1df21f026d78f7ac67b9099832130d';
/** JSON out.tracks[0] inkPath openSegmentFade. */
export const UNDERLINE_INK_OUT_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.72 },
  { atMs: 420, value: 1 },
];
/** D2 (the lead's ruling for the owner, 16 Dec): the bold out words fade 1 -> 0 over the out track's first key. */
export const UNDERLINE_INK_OUT_WORD_FADE_MS = 189;
export const UNDERLINE_INK_OUT_WORD_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: UNDERLINE_INK_OUT_WORD_FADE_MS, value: 0 },
];
/** JSON takeover.tracks[0] shared.inkPath openPathContourMorph. */
export const UNDERLINE_INK_TAKEOVER_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 270, value: 0.8 },
  { atMs: 600, value: 1 },
];

/** The retained native ink box (vector 'ink'), in authored 1080p px from the band's edges. */
export const INK_BOX_PX1080 = { left: 34, right: 40, top: 96, height: 34 } as const;
/** The native ink viewBox (preserveAspectRatio none). */
export const INK_VIEWBOX = { width: 400, height: 40 } as const;
/** The native ink path 'M10 26 C70 18 100 20 160 16 C220 20 340 16 390 24' as its seven viewBox points. */
export const INK_POINTS: readonly (readonly [number, number])[] = [
  [10, 26],
  [70, 18],
  [100, 20],
  [160, 16],
  [220, 20],
  [340, 16],
  [390, 24],
];
/** The native stroke is 4 viewBox units, drawn through the 34/40 vertical scale: 3.4 authored px. */
export const INK_STROKE_PX1080 = 3.4;
/** Not in the JSON: how many short open segments the ink edge breaks into. */
export const INK_SEGMENTS = 7;
/** Not in the JSON: the share of each segment period that is gap once the edge has fully broken. */
export const INK_GAP_MAX = 0.55;
/** The authored openSegmentFade value at 189 ms: the break is complete; the segments then fade together. */
export const INK_BROKEN_AT = 0.72;
/** Not in the JSON: the loop highlight's length, as a share of the ink path. */
export const INK_HIGHLIGHT_LENGTH = 0.16;
/** Not in the JSON: the highlight dims to nothing within 1/8 of its travel at either end of the path. */
export const INK_HIGHLIGHT_TAPER = 8;

const landed = lnaLanded(UNDERLINE_INK_ID);
type Point = readonly [number, number];

/** The ink contour in band pixels, exactly where the native vector draws it on this band. */
export function inkPoints(box: LtBox29): readonly Point[] {
  const left = INK_BOX_PX1080.left * box.px;
  const width = Math.max(0, box.width - (INK_BOX_PX1080.left + INK_BOX_PX1080.right) * box.px);
  const top = INK_BOX_PX1080.top * box.px;
  const height = INK_BOX_PX1080.height * box.px;
  return INK_POINTS.map(
    ([x, y]) => [left + (x * width) / INK_VIEWBOX.width, top + (y * height) / INK_VIEWBOX.height] as const,
  );
}
/** One open stroke: a move and two cubic segments. */
export function inkPath(points: readonly Point[]): string {
  const p = (i: number) => {
    const pt = points[i] ?? points[0] ?? [0, 0];
    return `${num(pt[0])} ${num(pt[1])}`;
  };
  return `M${p(0)} C${p(1)} ${p(2)} ${p(3)} C${p(4)} ${p(5)} ${p(6)}`;
}
const placedPoints = (points: readonly Point[], x: number, y: number): readonly Point[] =>
  points.map(([px, py]) => [px + x, py + y] as const);
const morphPoints = (a: readonly Point[], b: readonly Point[], t: number): readonly Point[] =>
  b.map((pb, i) => {
    const pa = a[i] ?? pb;
    return [lerp(pa[0], pb[0], t), lerp(pa[1], pb[1], t)] as const;
  });

/** openSegmentFade at value v: the dash pattern of the broken edge and its opacity. */
export function openSegmentFade(v: number): { dashArray: string; dashOffset: number; opacity: number } {
  const period = 1 / INK_SEGMENTS;
  const gap = period * INK_GAP_MAX * clamp01(v / INK_BROKEN_AT);
  const dash = period - gap;
  // Each dash is centred in its period, so the gaps open around the period boundaries.
  return {
    dashArray: `${ltDashNum29(dash)} ${ltDashNum29(gap)}`,
    dashOffset: Number(ltDashNum29(dash + gap / 2)),
    opacity: 1 - clamp01((v - INK_BROKEN_AT) / (1 - INK_BROKEN_AT)),
  };
}
/** inkContourHighlight at loop value v: a short dash centred at arc position `at`, dimmed at both ends. */
export function inkContourHighlight(v: number): { at: number; dashOffset: number; opacity: number } {
  const at = INK_HIGHLIGHT_LENGTH / 2 + clamp01(v) * (1 - INK_HIGHLIGHT_LENGTH);
  const taper = Math.min(1, v * INK_HIGHLIGHT_TAPER, (1 - v) * INK_HIGHLIGHT_TAPER);
  return {
    at,
    dashOffset: Number(ltDashNum29(INK_HIGHLIGHT_LENGTH / 2 - at)),
    opacity: LNA_LOOP_OPACITY_MAX * clamp01(taper),
  };
}

const HIGHLIGHT_DASHES = `${num(INK_HIGHLIGHT_LENGTH)} 2`;
const hidden = (d: string): readonly LtNodeFrame29[] => [
  { id: 'ink', d, opacity: 0, dashArray: '1 0', dashOffset: 0 },
  { id: 'glow', d, opacity: 0, dashArray: HIGHLIGHT_DASHES, dashOffset: 0 },
];

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const d = inkPath(inkPoints(ctx.box));
  // The native ink exists only in bold, unreduced output; calm and reduced never draw an ink stroke here either.
  const inked = ctx.movement !== 'calm' && !ctx.reduced;
  if (phase === 'out') {
    if (ctx.reduced) return { native: lnaNative(landed, 0, 0, 0), nodes: hidden(d) };
    const v = ltSample29(UNDERLINE_INK_OUT_KEYS, lnaOutTime(ms, ctx));
    // Bold: the words clear by 189 ms (D2). Calm keeps its whole-out word fade inside the approved 180 ms.
    const words = ctx.movement === 'calm' ? 1 - v : ltSample29(UNDERLINE_INK_OUT_WORD_KEYS, ms);
    const broken = openSegmentFade(v);
    return {
      native: lnaNative(landed, 1, words, words, { lottie: 0 }),
      nodes: [
        { id: 'ink', d, ...broken, opacity: inked ? broken.opacity : 0 },
        { id: 'glow', d, opacity: 0, dashArray: HIGHLIGHT_DASHES, dashOffset: 0 },
      ],
    };
  }
  if (phase === 'takeover') {
    const words = lnaTakeoverWords(ms, ctx);
    if (!inked)
      return {
        native: lnaNative(landed, ctx.reduced ? 1 : words.to, words.to, words.to),
        fromWords: words.from,
        nodes: hidden(d),
      };
    const v = ltSample29(UNDERLINE_INK_TAKEOVER_KEYS, ms);
    const own = inkPoints(ctx.box);
    // The outgoing ink where the outgoing band is drawn: inkPoints is in a band's own pixels, so it moves by the
    // outgoing band's place (ctx.from's x/y, D3).
    const from = ctx.from ? placedPoints(inkPoints(ctx.from), ctx.from.x ?? 0, ctx.from.y ?? 0) : own;
    return {
      native: lnaNative(landed, 1, words.to, words.to, { lottie: 0 }),
      fromWords: words.from,
      nodes: [
        // The stroke starts as the outgoing ink: its colour goes from the outgoing look's accent with it.
        {
          id: 'ink',
          d: inkPath(morphPoints(from, own, v)),
          opacity: 1,
          dashArray: '1 0',
          dashOffset: 0,
          fromInk: Math.min(1, Math.max(0, 1 - v)),
        },
        { id: 'glow', d, opacity: 0, dashArray: HIGHLIGHT_DASHES, dashOffset: 0 },
      ],
    };
  }
  // 'still' (and 'in', which this lifecycle does not own): the native ink stays; only the highlight moves.
  if (ctx.reduced || phase === 'in') return { nodes: hidden(d) };
  const glow = inkContourHighlight(lnaLoopValue(ms, ctx));
  return {
    nodes: [
      { id: 'ink', d, opacity: 0, dashArray: '1 0', dashOffset: 0 },
      { id: 'glow', d, opacity: glow.opacity, dashArray: HIGHLIGHT_DASHES, dashOffset: glow.dashOffset },
    ],
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const d = inkPath(inkPoints(ctx.box));
  const strokeWidth = INK_STROKE_PX1080 * ctx.box.px;
  return [
    // The broken / morphing copy of the ink stroke. Landed, the native vector draws the ink, so this rests hidden.
    {
      id: 'ink',
      part: 'inkPath',
      kind: 'path',
      fill: 'none',
      stroke: 'accent',
      strokeWidth,
      // The native vector's ink stroke ends round (native-vector-ornament-29); its copy ends as it does.
      linecap: 'round',
      rest: { d, opacity: 0, dashArray: '1 0', dashOffset: 0 },
    },
    // The on-air highlight that follows the same open path.
    {
      id: 'glow',
      part: 'inkPath',
      kind: 'path',
      fill: 'none',
      stroke: 'text',
      strokeWidth,
      rest: { d, opacity: 0, dashArray: HIGHLIGHT_DASHES, dashOffset: 0 },
    },
  ];
}

export const underlineInkMotion: LtMotion29 = ltOutFromLoop29({
  id: UNDERLINE_INK_ID,
  kind: 'lifecycle',
  sha256: UNDERLINE_INK_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedLowerThird(UNDERLINE_INK_ID)?.inMs ?? 900,
  outMs: LNA_OUT_MS,
  takeoverMs: LNA_TAKEOVER_MS,
  loopMs: LNA_LOOP_MS,
  scene,
  frame,
});
registerLtMotion29(underlineInkMotion);
