import type { ReviewedPose } from './lower-third-29';

/**
 * Lifecycle (out / takeover / loop) core for the reviewed-48 lower thirds, pinned to
 * LT-ANIMATION-LIFECYCLES-29.json sha256 4814054aa40c917cbd6bb4fafea5f66968ea94febef63633b7781ca3e64f2f7e.
 * Pure, seek-only and clock-free: every function maps a time to plain numbers, so a view may paint them
 * onto the retained reviewed faces without a scheduler, asset or Lottie/GPU runtime.
 */
export type LifecyclePhase = 'out' | 'takeover' | 'loop';
export type TrackKey = readonly [atMs: number, value: number];
/** One authored track: the JSON's target, named geometry op and keyframes (linear between keys). */
export interface LifecycleTrack {
  readonly target: string;
  readonly op: string;
  readonly keys: readonly TrackKey[];
}
export interface LifecycleSpec {
  readonly id: string;
  readonly outMs: number;
  readonly takeoverMs: number;
  readonly loopMs: number;
  readonly out: LifecycleTrack;
  readonly takeover: LifecycleTrack;
  readonly loop: LifecycleTrack;
}
/** wordCrossfade, identical in all six items: only opacity, never travel (travelPx 0). */
export const WORD_CROSSFADE_29 = {
  takeoverMs: 250,
  loopOpacityMax: 0.1,
  from: [
    [0, 1],
    [300, 1],
    [600, 0],
  ],
  to: [
    [0, 0],
    [300, 0],
    [560, 1],
  ],
} as const satisfies { takeoverMs: number; loopOpacityMax: number; from: TrackKey[]; to: TrackKey[] };

/** A short lit section along a retained part: positions are fractions of that part's own length. */
export interface LifecycleDash {
  part: string;
  from: number;
  to: number;
  opacity: number;
}
export interface LifecycleSnapshot {
  id: string;
  phase: LifecyclePhase;
  op: string;
  /** The authored track value at this time. */
  value: number;
  parts: {
    panel?: ReviewedPose;
    accent?: ReviewedPose;
    flare?: ReviewedPose;
    toPanel?: ReviewedPose;
    nameGround?: ReviewedPose;
    roleGround?: ReviewedPose;
    joint?: ReviewedPose;
    strip0?: ReviewedPose;
    strip1?: ReviewedPose;
    strip2?: ReviewedPose;
  };
  /** Word faces: opacity only. `from`/`to` are the outgoing and incoming runs. */
  words: { from: number; to: number };
  dashes: readonly LifecycleDash[];
  /** Named scalar geometry (px or fractions, documented per op) for parts a ReviewedPose cannot express. */
  metrics: Readonly<Record<string, number>>;
}
export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Piecewise-linear keyframe sampling, clamped to the first and last key. */
export function sampleKeys(keys: readonly TrackKey[], tMs: number): number {
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) return 0;
  if (!(tMs > first[0])) return first[1];
  if (tMs >= last[0]) return last[1];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (a && b && tMs <= b[0]) return lerp(a[1], b[1], (tMs - a[0]) / (b[0] - a[0]));
  }
  return last[1];
}
/** A triangle 0..1..0 over a loop-shaped value used to fade a dim dash in and out at its ends. */
export const dashOpacity = (value: number) =>
  WORD_CROSSFADE_29.loopOpacityMax * Math.min(1, value * 8, (1 - value) * 8);
/** Outgoing word opacity (out phase): only opacity changes, linearly across the authored out duration. */
export const outWordOpacity = (tMs: number, outMs: number) => 1 - clamp01(tMs / outMs);
export const wordCrossfade = (tMs: number) => ({
  from: sampleKeys(WORD_CROSSFADE_29.from, tMs),
  to: sampleKeys(WORD_CROSSFADE_29.to, tMs),
});

/** An op receives the sampled value (and a size context for the takeover) and returns the geometry. */
export type LifecycleOp<C> = (
  value: number,
  context: C,
  tMs: number,
) => Pick<LifecycleSnapshot, 'parts' | 'dashes' | 'metrics'>;

type Geometry = Pick<LifecycleSnapshot, 'parts' | 'dashes' | 'metrics'>;
export interface LifecycleOps<C> {
  out(value: number, tMs: number, context: C): Geometry;
  takeover(value: number, context: C): Geometry;
  loop(value: number, context: C): Geometry;
}
/** Samples the item's own authored track for the phase and hands the value to its named geometry op. */
export function buildLifecycleSnapshot<C>(
  spec: LifecycleSpec,
  ops: LifecycleOps<C>,
  phase: LifecyclePhase,
  tMs: number,
  context: C,
): LifecycleSnapshot {
  const track = spec[phase];
  const time = phase === 'loop' ? ((tMs % spec.loopMs) + spec.loopMs) % spec.loopMs : tMs;
  const value = sampleKeys(track.keys, time);
  const geometry =
    phase === 'out'
      ? ops.out(value, time, context)
      : phase === 'takeover'
        ? ops.takeover(value, context)
        : ops.loop(value, context);
  const words =
    phase === 'out'
      ? { from: outWordOpacity(time, spec.outMs), to: 0 }
      : phase === 'takeover'
        ? wordCrossfade(time)
        : { from: 1, to: 0 };
  return { id: spec.id, phase, op: track.op, value, words, ...geometry };
}
