/**
 * letter-rise (lifecycle, sha256 26033a76…): the retained native entry raises the name one grapheme cluster at a
 * time over the native plate. Its ornament is one short baseline under each measured grapheme cell
 * (ctx.box.lines[i].graphemes; Gujarati clusters stay whole), hidden when landed. This item owns
 * out / still / takeover:
 * - out, groupedBaselineErase: the cell baselines show, then erase (shortening towards their trailing end) in
 *   whole-word groups, one word after another; each line's words fade as its groups erase. No glyph travels.
 * - takeover, graphemeBaselineMorph: every incoming cell baseline is remapped from the outgoing run's grapheme
 *   cell at the same proportional position (ctx.from) to its own cell, while the complete word faces crossfade
 *   above the retained plate.
 * - loop, clusterBaselineRelay: a soft wave of low-opacity light passes beneath the cells, quantised to whole
 *   clusters: each fixed cell dash brightens as the wave passes its centre; nothing moves.
 */
import { reviewedLowerThird, type ReviewedPoseFrame } from '../../lower-third';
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
  type LtRect29,
} from '../kit/contract';
import {
  clamp01,
  lineGraphemes,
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
  proportionalIndex,
} from '../kit/lifecycle-kit-lna';
import { lerp } from '../../../lerp';

export const LETTER_RISE_ID = 'letter-rise';
export const LETTER_RISE_SHA256 = '26033a760679984d97ecd7c73129df4c9148e2591974c1a13e301f5a3ea1e7e9';
/** JSON out.tracks[0] graphemeBaselines groupedBaselineErase. */
export const LETTER_RISE_OUT_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 189, value: 0.8 },
  { atMs: 420, value: 1 },
];
/** JSON takeover.tracks[0] shared.baselines graphemeBaselineMorph. */
export const LETTER_RISE_TAKEOVER_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 270, value: 0.78 },
  { atMs: 600, value: 1 },
];

/** Not in the JSON: the share of its grapheme cell's width a short cell baseline spans (centred). */
export const BASELINE_FILL = 0.6;
/**
 * Not in the JSON: the baseline stroke (authored px). It sits just below its cluster's feet: under the measured line
 * box and the cluster's own rect (the font's full height, where the tails of 'ુ', 'ૃ' and '્ર' hang), so a
 * below-base sign never runs into it.
 */
export const BASELINE_STROKE_PX1080 = 3;
/** Not in the JSON: the cell baselines' opacity while they show (out and takeover). */
export const BASELINE_OPACITY = 0.6;
/** Not in the JSON: the share of the out progress across which successive word groups start erasing. */
export const BASELINE_GROUP_STAGGER = 0.45;
/** Not in the JSON: the loop wave's half-width, as a share of the measured text span. */
export const RELAY_WAVE_HALF = 0.12;

const landed = lnaLanded(LETTER_RISE_ID);

export interface CellBaseline {
  readonly id: string;
  readonly line: number;
  readonly index: number;
  /** Whole-word group, counted over name words then role words. */
  readonly group: number;
  readonly cx: number;
  readonly halfWidth: number;
  readonly y: number;
}
const baselineOf = (cell: LtRect29, line: LtRect29, box: LtBox29) => ({
  cx: cell.x + cell.width / 2,
  halfWidth: (cell.width * BASELINE_FILL) / 2,
  y: Math.max(line.y + line.height, cell.y + cell.height) + (BASELINE_STROKE_PX1080 * box.px) / 2,
});
/** Which measured word of the line holds the cell (its centre inside the word, else the nearest word). */
function wordOf(cell: LtRect29, words: readonly LtRect29[]): number {
  const cx = cell.x + cell.width / 2;
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  words.forEach((w, i) => {
    const distance = cx < w.x ? w.x - cx : cx > w.x + w.width ? cx - w.x - w.width : 0;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}
/** One short baseline per measured grapheme cluster, name then role, left to right. */
export function cellBaselines(box: LtBox29): readonly CellBaseline[] {
  let groupBase = 0;
  return box.lines.flatMap((line, l) => {
    const base = groupBase;
    groupBase += Math.max(1, line.words.length);
    return line.graphemes.map((cell, i) => ({
      id: `${String(l)}-${String(i)}`,
      line: l,
      index: i,
      group: base + wordOf(cell, line.words),
      ...baselineOf(cell, line.rect, box),
    }));
  });
}
const groupCount = (box: LtBox29) => box.lines.reduce((n, line) => n + Math.max(1, line.words.length), 0);

/** groupedBaselineErase: how far word group g of n has erased at value v (0 shown whole, 1 erased). */
export function groupErase(v: number, group: number, groups: number): number {
  const start = groups > 1 ? (BASELINE_GROUP_STAGGER * group) / (groups - 1) : 0;
  return clamp01((v - start) / (1 - BASELINE_GROUP_STAGGER));
}
/** clusterBaselineRelay: the wave's brightness at text-span position f for loop value v. */
export function clusterWave(v: number, f: number): number {
  const front = -RELAY_WAVE_HALF + clamp01(v) * (1 + 2 * RELAY_WAVE_HALF);
  return LNA_LOOP_OPACITY_MAX * clamp01(1 - Math.abs(front - f) / RELAY_WAVE_HALF);
}

const linePaint = (x1: number, x2: number, y: number) => ({
  x1: Number(num(x1)),
  y1: Number(num(y)),
  x2: Number(num(x2)),
  y2: Number(num(y)),
});
const landedPaint = (b: CellBaseline, opacity: number): LtNodeFrame29 => ({
  id: `base-${b.id}`,
  ...linePaint(b.cx - b.halfWidth, b.cx + b.halfWidth, b.y),
  opacity,
});
/** The outgoing cell this incoming baseline is remapped from, or its own when there is nothing to remap. */
export function baselineOrigin(
  b: CellBaseline,
  count: number,
  from: LtBox29 | undefined,
): { cx: number; halfWidth: number; y: number } {
  const line = from?.lines[b.line];
  const cells = lineGraphemes(line);
  const cell = cells[proportionalIndex(b.index, count, cells.length)];
  return from && line && cell ? baselineOf(cell, line.rect, from) : b;
}

/**
 * Takeover: the retained plate is drawn from the start, so it starts where the outgoing band is (ctx.from x, y, in
 * band px; a native face's x/y are authored px) and eases to its own place with the baseline morph v. With no
 * ctx.from, or one at 0, 0, the faces are returned as they are.
 */
function fromPlace(native: ReviewedPoseFrame, ctx: LtMotionContext29, v: number): ReviewedPoseFrame {
  const dx = ((ctx.from?.x ?? 0) * (1 - v)) / ctx.box.px;
  const dy = ((ctx.from?.y ?? 0) * (1 - v)) / ctx.box.px;
  const panel = native.panel;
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

function frame(phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 {
  const box = ctx.box;
  const baselines = cellBaselines(box);
  const hidden = () => baselines.map((b) => landedPaint(b, 0));
  if (phase === 'out') {
    if (ctx.reduced) return { native: lnaNative(landed, 0, 0, 0), nodes: hidden() };
    const v = ltSample29(LETTER_RISE_OUT_KEYS, lnaOutTime(ms, ctx));
    const groups = groupCount(box);
    const erased = (b: CellBaseline) => groupErase(v, b.group, groups);
    // Each line's complete words fade as that line's word groups erase (the mean of its groups).
    const lineFade = (l: number) => {
      const own = baselines.filter((b) => b.line === l);
      return own.length ? own.reduce((sum, b) => sum + erased(b), 0) / own.length : v;
    };
    return {
      native: lnaNative(landed, 1 - v, 1 - lineFade(0), 1 - lineFade(1)),
      nodes: baselines.map((b) => {
        const e = erased(b);
        return {
          id: `base-${b.id}`,
          ...linePaint(b.cx - b.halfWidth + 2 * b.halfWidth * e, b.cx + b.halfWidth, b.y),
          opacity: e >= 1 ? 0 : BASELINE_OPACITY,
        };
      }),
    };
  }
  if (phase === 'takeover') {
    const words = lnaTakeoverWords(ms, ctx);
    if (ctx.reduced || ctx.movement === 'calm')
      return {
        native: lnaNative(landed, words.to, words.to, words.to),
        fromWords: words.from,
        nodes: hidden(),
      };
    const v = ltSample29(LETTER_RISE_TAKEOVER_KEYS, ms);
    const counts = box.lines.map((line) => line.graphemes.length);
    const opacity = v >= 1 ? 0 : BASELINE_OPACITY * Math.sin(Math.PI * clamp01(v));
    return {
      native: fromPlace(lnaNative(landed, 1, words.to, words.to), ctx, v),
      // The panel stands for the outgoing band's at first: its ground, easing to this look's with the rise (B107).
      nativeFromInk: { panel: 1 - clamp01(v) },
      fromWords: words.from,
      nodes: baselines.map((b) => {
        const o = baselineOrigin(b, counts[b.line] ?? 0, ctx.from);
        const cx = lerp(o.cx, b.cx, v);
        const half = lerp(o.halfWidth, b.halfWidth, v);
        return { id: `base-${b.id}`, ...linePaint(cx - half, cx + half, lerp(o.y, b.y, v)), opacity };
      }),
    };
  }
  // 'still': landed native faces; the cell dashes only brighten as the wave passes beneath them.
  if (ctx.reduced || phase === 'in') return { nodes: hidden() };
  const v = lnaLoopValue(ms, ctx);
  const x0 = Math.min(...baselines.map((b) => b.cx));
  const span = Math.max(...baselines.map((b) => b.cx)) - x0;
  return {
    nodes: baselines.map((b) => landedPaint(b, clusterWave(v, span > 0 ? (b.cx - x0) / span : 0.5))),
  };
}

function scene(ctx: LtMotionContext29): readonly LtNode29[] {
  const box = ctx.box;
  return cellBaselines(box).map((b): LtNode29 => ({
    id: `base-${b.id}`,
    part: 'graphemeBaselines',
    kind: 'line',
    stroke: 'accent',
    strokeWidth: BASELINE_STROKE_PX1080 * box.px,
    rest: { ...linePaint(b.cx - b.halfWidth, b.cx + b.halfWidth, b.y), opacity: 0 },
  }));
}

export const letterRiseMotion: LtMotion29 = {
  id: LETTER_RISE_ID,
  kind: 'lifecycle',
  sha256: LETTER_RISE_SHA256,
  owns: ['out', 'still', 'takeover'],
  inMs: reviewedLowerThird(LETTER_RISE_ID)?.inMs ?? 900,
  outMs: LNA_OUT_MS,
  takeoverMs: LNA_TAKEOVER_MS,
  loopMs: LNA_LOOP_MS,
  scene,
  frame,
};
registerLtMotion29(letterRiseMotion);
