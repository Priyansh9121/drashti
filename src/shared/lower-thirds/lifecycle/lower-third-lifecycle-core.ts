/**
 * Lifecycle (out / takeover / loop) specs for the reviewed-48 lower thirds, pinned to
 * LT-ANIMATION-LIFECYCLES-29.json sha256 4814054aa40c917cbd6bb4fafea5f66968ea94febef63633b7781ca3e64f2f7e.
 * Data and shared constants only: the LtMotion29 items (lt-motion-29/) sample these keys with ltSample29.
 */
export type TrackKey = readonly [atMs: number, value: number];
/** One authored track: the JSON's target, named geometry op and keyframes. */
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
/** A triangle 0..1..0 over a loop-shaped value used to fade a dim dash in and out at its ends. */
export const dashOpacity = (value: number) =>
  WORD_CROSSFADE_29.loopOpacityMax * Math.min(1, value * 8, (1 - value) * 8);
