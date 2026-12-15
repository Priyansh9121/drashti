/**
 * Shared pieces for three retained-entry lifecycles (underline-ink, word-cascade-up, letter-rise), pinned to
 * LT-ANIMATION-LIFECYCLES-29.json sha256 4814054aa40c917cbd6bb4fafea5f66968ea94febef63633b7781ca3e64f2f7e.
 * Pure helpers only: no DOM, clock or randomness. Every track is sampled with ltSample29.
 */
import { reviewedLowerThird, type ReviewedPose, type ReviewedPoseFrame } from '../lower-third-29';
import {
  ltLoopMs29,
  ltSample29,
  type LtKey29,
  type LtLineBox29,
  type LtMotionContext29,
  type LtRect29,
} from './contract';

/** JSON wordCrossfade.from (identical in all three items): the outgoing words' opacity. travelPx 0. */
export const LNA_WORD_FROM_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 1 },
  { atMs: 300, value: 1 },
  { atMs: 600, value: 0 },
];
/** JSON wordCrossfade.to (identical in all three items): the incoming words' opacity, readable by 560 ms. */
export const LNA_WORD_TO_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 300, value: 0 },
  { atMs: 560, value: 1 },
];
/** JSON loop keys (identical in all three items) over loop.periodMs 12000. */
export const LNA_LOOP_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: 6000, value: 1 },
  { atMs: 12000, value: 0 },
];
export const LNA_OUT_MS = 420;
export const LNA_TAKEOVER_MS = 600;
export const LNA_LOOP_MS = 12000;
/** JSON calm: takeover is a 250 ms crossfade, the loop runs at 24000 ms and never above 0.1 opacity. */
export const LNA_CALM_TAKEOVER_MS = 250;
export const LNA_CALM_LOOP_MS = 24000;
export const LNA_LOOP_OPACITY_MAX = 0.1;
/** The approved calm out length (alpha.28 calm lengths 250 in / 180 out). */
export const LNA_CALM_OUT_MS = 180;
/** The calm crossfade as a track: the incoming lower third goes from absent to landed over 250 ms. */
export const LNA_CALM_CROSSFADE_KEYS: readonly LtKey29[] = [
  { atMs: 0, value: 0 },
  { atMs: LNA_CALM_TAKEOVER_MS, value: 1 },
];

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Short, stable numbers for path and dash strings (no -0, no float noise). */
export const num = (n: number) => {
  const r = Math.round(n * 1000) / 1000;
  return String(Object.is(r, -0) ? 0 : r);
};
export const lerpRect = (a: LtRect29, b: LtRect29, t: number): LtRect29 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  width: lerp(a.width, b.width, t),
  height: lerp(a.height, b.height, t),
});
export const unionRect = (rects: readonly LtRect29[]): LtRect29 | null => {
  if (rects.length === 0) return null;
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.width));
  const y1 = Math.max(...rects.map((r) => r.y + r.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};
/** Index i of `count` incoming parts mapped proportionally onto `fromCount` outgoing parts. */
export const proportionalIndex = (i: number, count: number, fromCount: number) =>
  fromCount <= 1 || count <= 1 ? 0 : Math.round((i * (fromCount - 1)) / (count - 1));

/** The words' and ornament's time for 'out': calm plays the same named op inside the approved 180 ms. */
export function lnaOutTime(ms: number, ctx: LtMotionContext29): number {
  return ctx.movement === 'calm' ? (ms * LNA_OUT_MS) / LNA_CALM_OUT_MS : ms;
}
/** The loop value 0..1..0; calm stretches the same keys over 24000 ms. */
export function lnaLoopValue(ms: number, ctx: LtMotionContext29): number {
  const t =
    ctx.movement === 'calm'
      ? (ltLoopMs29(ms, LNA_CALM_LOOP_MS) * LNA_LOOP_MS) / LNA_CALM_LOOP_MS
      : ltLoopMs29(ms, LNA_LOOP_MS);
  return ltSample29(LNA_LOOP_KEYS, t);
}
/** Word opacities in a takeover. Bold: the JSON word tracks. Calm: one 250 ms crossfade. Reduced: a cut. */
export function lnaTakeoverWords(ms: number, ctx: LtMotionContext29): { to: number; from: number } {
  if (ctx.reduced) return { to: 1, from: 0 };
  if (ctx.movement === 'calm') {
    const u = ltSample29(LNA_CALM_CROSSFADE_KEYS, ms);
    return { to: u, from: 1 - u };
  }
  return { to: ltSample29(LNA_WORD_TO_KEYS, ms), from: ltSample29(LNA_WORD_FROM_KEYS, ms) };
}

/** The retained native entry's landed pose (the end of its own 'in'). */
export function lnaLanded(id: string): ReviewedPoseFrame {
  const item = reviewedLowerThird(id);
  if (!item) throw new Error(`Unknown reviewed lower third: ${id}`);
  return item.pose(1);
}
const withOp = (pose: ReviewedPose | undefined, scale: number): ReviewedPose => ({
  ...(pose ?? {}),
  op: (pose?.op ?? 1) * clamp01(scale),
});
/**
 * Native faces at the landed pose, with only opacity changed: the panel (the reading ground) by `panel`, the name
 * and role faces by `name` and `role`. Per-unit poses stay landed, so no glyph travels.
 */
export function lnaNative(
  landed: ReviewedPoseFrame,
  panel: number,
  name: number,
  role: number,
  more: Partial<ReviewedPoseFrame> = {},
): ReviewedPoseFrame {
  return {
    panel: withOp(landed.panel, panel),
    name: withOp(landed.name, name),
    role: withOp(landed.role, role),
    ...(landed.nu ? { nu: landed.nu } : {}),
    ...(landed.ru ? { ru: landed.ru } : {}),
    ...more,
  };
}

/** A measured line's words, or nothing for an absent line. */
export const lineWords = (line: LtLineBox29 | undefined): readonly LtRect29[] => line?.words ?? [];
export const lineGraphemes = (line: LtLineBox29 | undefined): readonly LtRect29[] => line?.graphemes ?? [];
