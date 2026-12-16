/**
 * Shared pieces for three alpha.29 lifecycles (letter-spread, type-caret, ticker-band), pinned to
 * LT-ANIMATION-LIFECYCLES-29.json sha256 4814054aa40c917cbd6bb4fafea5f66968ea94febef63633b7781ca3e64f2f7e.
 * Pure: no DOM, clock or randomness. Every track is sampled with ltSample29 and every loop wraps with ltLoopMs29.
 */
import { reviewedLowerThird, type ReviewedPoseFrame } from '../lower-third-29';
import {
  ltLoopMs29,
  ltSample29,
  type LtBox29,
  type LtKey29,
  type LtMotionContext29,
  type LtRect29,
} from './contract';

export const keys29 = (...pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** JSON wordCrossfade (identical in all three items): only opacity, travelPx 0. */
export const LNB_WORD_FROM_KEYS = keys29([0, 1], [300, 1], [600, 0]);
export const LNB_WORD_TO_KEYS = keys29([0, 0], [300, 0], [560, 1]);
/** JSON calm: takeover is a crossfade of 250 ms, loop period 24000 ms, loop opacity at most 0.1. */
export const LNB_CALM_TAKEOVER_MS = 250;
export const LNB_CALM_LOOP_PERIOD_MS = 24000;
export const LNB_LOOP_OPACITY_MAX = 0.1;
/** The approved calm out length (lower-third-29-frame reviewedLength). */
export const LNB_CALM_OUT_MS = 180;

/** NOT IN THE JSON: calm/reduced out is one whole-band fade over the calm out length. */
export const LNB_CALM_OUT_KEYS = keys29([0, 1], [LNB_CALM_OUT_MS, 0]);
/** NOT IN THE JSON: the calm crossfade's two word tracks over the calm takeover length. */
export const LNB_CALM_FROM_KEYS = keys29([0, 1], [LNB_CALM_TAKEOVER_MS, 0]);
export const LNB_CALM_TO_KEYS = keys29([0, 0], [LNB_CALM_TAKEOVER_MS, 1]);
/**
 * NOT IN THE JSON: the bold out's word fade (opacity only, fixed faces). It ends at 189 ms, the time of the out
 * track's middle key in all three items, so whole words are clear when the second stage of each op begins.
 */
export const LNB_OUT_WORD_KEYS = keys29([0, 1], [189, 0]);
/** The native band's line height (LowerThirdView data-lt-band lineHeight): one em = line box height / 1.25. */
export const LNB_LINE_HEIGHT = 1.25;

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Exact at both ends (t 0 gives a, t 1 gives b). */
export const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t;
/** The part of an op's value between two of its stage marks, as 0..1. */
export const stage = (value: number, from: number, to: number) =>
  to > from ? clamp01((value - from) / (to - from)) : value >= to ? 1 : 0;
export const lerpRect = (a: LtRect29, b: LtRect29, t: number): LtRect29 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});
/** A percentage for a CSS clip on a native face (the panel spans the band: inset 0). */
export const pct = (fraction: number) => `${(100 * clamp01(fraction)).toFixed(3)}%`;

/** The measured line, or a zero box under the name when the lower third has no such line. */
export function lineRect(box: LtBox29, line: number): LtRect29 | null {
  return box.lines[line]?.rect ?? null;
}
/** The measured name, or the whole band (an outgoing band, ctx.from, at its own place x, y) when it has none. */
export function nameRect(box: LtBox29): LtRect29 {
  return lineRect(box, 0) ?? { x: box.x ?? 0, y: box.y ?? 0, width: box.width, height: box.height };
}

/**
 * A native face (the panel) held at the outgoing band's place (ctx.from x, y: its top-left in this band's pixels, a
 * lift glide included) and eased to its own place as the morph value runs 0 -> 1: pose x, y in authored px (band
 * px / px). Only the keys that are not 0, so a takeover with no outgoing place paints the face as before.
 */
export function fromPlacePose(ctx: LtMotionContext29, value: number) {
  const x = lerp(ctx.from?.x ?? 0, 0, value) / ctx.box.px;
  const y = lerp(ctx.from?.y ?? 0, 0, value) / ctx.box.px;
  return { ...(x !== 0 && { x }), ...(y !== 0 && { y }) };
}
export const emOf = (rect: LtRect29) => rect.height / LNB_LINE_HEIGHT;

/** An item's retained native 'in' length (lifecycles keep their native entry). */
export function reviewedInMs(id: string): number {
  const item = reviewedLowerThird(id);
  if (!item) throw new Error(`Not a reviewed lower third: ${id}`);
  return item.inMs;
}
/** The reviewed item's landed native pose (its own pose at progress 1): faces, units and caret as on air. */
export function landedNative(id: string): ReviewedPoseFrame {
  const item = reviewedLowerThird(id);
  if (!item) throw new Error(`Not a reviewed lower third: ${id}`);
  return item.pose(1);
}

export const calmOrReduced = (ctx: LtMotionContext29) => ctx.reduced || ctx.movement === 'calm';

/** Bold out word opacity, or the calm/reduced whole-band fade. */
export const outFade = (ms: number) => ltSample29(LNB_CALM_OUT_KEYS, ms);
export const outWords = (ms: number) => ltSample29(LNB_OUT_WORD_KEYS, ms);

/** Takeover words: bold = the JSON crossfade, calm = the 250 ms crossfade, reduced = a cut to the end. */
export function takeoverWords(ms: number, ctx: LtMotionContext29): { from: number; to: number } {
  if (ctx.reduced) return { from: 0, to: 1 };
  if (ctx.movement === 'calm')
    return { from: ltSample29(LNB_CALM_FROM_KEYS, ms), to: ltSample29(LNB_CALM_TO_KEYS, ms) };
  return { from: ltSample29(LNB_WORD_FROM_KEYS, ms), to: ltSample29(LNB_WORD_TO_KEYS, ms) };
}

/**
 * The loop's value: bold wraps on the authored period; calm stretches the same keys over the calm period
 * (24000 ms). Reduced has no loop (the caller paints the landed frame).
 */
export function loopValue(
  loopKeys: readonly LtKey29[],
  periodMs: number,
  ms: number,
  ctx: LtMotionContext29,
) {
  if (ctx.movement === 'calm')
    return ltSample29(
      loopKeys,
      (ltLoopMs29(ms, LNB_CALM_LOOP_PERIOD_MS) * periodMs) / LNB_CALM_LOOP_PERIOD_MS,
    );
  return ltSample29(loopKeys, ltLoopMs29(ms, periodMs));
}
