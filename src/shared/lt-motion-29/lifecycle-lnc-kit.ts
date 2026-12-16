/**
 * Shared pieces for the three m29-lnc lifecycles (swap-roll, plate-iris, plate-breath), which keep their native 'in'
 * and own 'out', 'still' and 'takeover' (contract.ts). Pinned to LT-ANIMATION-LIFECYCLES-29.json
 * (sha256 4814054aa40c917cbd6bb4fafea5f66968ea94febef63633b7781ca3e64f2f7e). Pure: no DOM, clock or randomness.
 *
 * The wordCrossfade and calm blocks below are identical, value for value, in all three items' JSON entries.
 */
import type { LtBox29, LtKey29, LtMotionContext29, LtNodeFrame29, LtNodePaint29 } from './contract';
import { ltLoopMs29, ltSample29 } from './contract';

/** JSON keyframes, written as [atMs, value] pairs exactly as authored. */
export const ltKeys29 = (pairs: readonly (readonly [number, number])[]): readonly LtKey29[] =>
  pairs.map(([atMs, value]) => ({ atMs, value }));

/** wordCrossfade.from (from.words opacity) and wordCrossfade.to (to.words opacity); travelPx 0. */
export const LNC_WORDS_FROM_KEYS = ltKeys29([
  [0, 1],
  [300, 1],
  [600, 0],
]);
export const LNC_WORDS_TO_KEYS = ltKeys29([
  [0, 0],
  [300, 0],
  [560, 1],
]);

/** calm: { takeover: 'crossfade', takeoverMs: 250, loopOpacityMax: 0.1, loopPeriodMs: 24000 }. */
export const LNC_CALM_TAKEOVER_MS = 250;
export const LNC_LOOP_OPACITY_MAX = 0.1;
export const LNC_CALM_LOOP_PERIOD_MS = 24000;
/** The approved Calm out length (contract: Calm uses 250 in / 180 out). */
export const LNC_CALM_OUT_MS = 180;

/**
 * NOT IN THE JSON: the out phases carry no word track. Words keep their fixed faces and clear by opacity alone
 * by the out track's first authored key (189 ms in all three items), so the ornament finishes the exit.
 */
export const LNC_OUT_WORDS_CLEAR_MS = 189;
export const LNC_OUT_WORD_KEYS = ltKeys29([
  [0, 1],
  [LNC_OUT_WORDS_CLEAR_MS, 0],
]);

/** Calm out keeps the item's own named exit, compressed from its bold length onto the 180 ms Calm out. */
export function lncOutMs(ms: number, ctx: LtMotionContext29, outMs: number): number {
  return ctx.movement === 'calm' ? (Math.min(ms, LNC_CALM_OUT_MS) * outMs) / LNC_CALM_OUT_MS : ms;
}

/** The loop value: bold wraps on the authored period; Calm stretches the same keys onto its 24000 ms period. */
export function lncLoopValue(
  keys: readonly LtKey29[],
  ms: number,
  ctx: LtMotionContext29,
  periodMs: number,
): number {
  if (ctx.movement !== 'calm') return ltSample29(keys, ltLoopMs29(ms, periodMs));
  const scale = LNC_CALM_LOOP_PERIOD_MS / periodMs;
  return ltSample29(keys, ltLoopMs29(ms, LNC_CALM_LOOP_PERIOD_MS) / scale);
}

/** Takeover words: the JSON crossfade (bold) or the Calm 250 ms crossfade. */
export function lncTakeoverWords(ms: number, ctx: LtMotionContext29): { from: number; to: number } {
  if (ctx.movement === 'calm') {
    const to = ltSample29(
      ltKeys29([
        [0, 0],
        [LNC_CALM_TAKEOVER_MS, 1],
      ]),
      ms,
    );
    return { from: 1 - to, to };
  }
  return { from: ltSample29(LNC_WORDS_FROM_KEYS, ms), to: ltSample29(LNC_WORDS_TO_KEYS, ms) };
}

/** The outgoing band for a takeover morph: ctx.from, else this item's own band. */
export const lncFromBox = (ctx: LtMotionContext29): LtBox29 => ctx.from ?? ctx.box;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * What is left at morph value v of the outgoing band's place (ctx.from x, y: its top-left in this band's pixels, a
 * lift glide included): all of it at v 0, none at v 1; 0, 0 without ctx.from. Geometry built from ctx.from's measured
 * lines already stands there; geometry built from a band's width and height (or from 0, 0) adds this.
 */
export function lncFromShift(ctx: LtMotionContext29, v: number): { x: number; y: number } {
  return { x: lerp(ctx.from?.x ?? 0, 0, v), y: lerp(ctx.from?.y ?? 0, 0, v) };
}

/**
 * A native face held at the outgoing band's place and eased to its own with v: pose x, y in authored px (band px /
 * px). Only the keys that are not 0, so a takeover with no outgoing place paints the face as before.
 */
export function lncFromPose(ctx: LtMotionContext29, v: number) {
  const shift = lncFromShift(ctx, v);
  return {
    ...(shift.x !== 0 && { x: shift.x / ctx.box.px }),
    ...(shift.y !== 0 && { y: shift.y / ctx.box.px }),
  };
}

/**
 * The outgoing band's top-left for a part that stands where it is drawn (the outgoing plate, sized from ctx.from)
 * and whose frame otherwise gives no x, y (its rest is 0, 0): only the keys that are not 0, so a takeover with no
 * outgoing place paints the part as before.
 */
export function lncFromPlace(from: LtBox29) {
  const x = from.x ?? 0;
  const y = from.y ?? 0;
  return { ...(x !== 0 && { x }), ...(y !== 0 && { y }) };
}

/** Fixed-precision number for SVG strings (pure and stable). */
export const n2 = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
};

/**
 * A frame's node paints, every scene node starting hidden: each frame paints the whole scene, so nothing an earlier
 * phase painted lingers (an absent node would keep its last paint).
 */
export function lncNodePaints<Id extends string>(ids: readonly Id[]) {
  const paints = new Map<Id, LtNodeFrame29>(ids.map((id) => [id, { id, opacity: 0 }]));
  return {
    set(id: Id, paint: LtNodePaint29): void {
      paints.set(id, { ...paint, id });
    },
    list(): readonly LtNodeFrame29[] {
      return [...paints.values()];
    },
  };
}
