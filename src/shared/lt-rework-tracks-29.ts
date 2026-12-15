/*
 * Reworked lower-third animation designs (alpha.29, LT-ANIMATION-REWORKS-29.json): the authored numeric tracks, held
 * as pure data, and the one evaluator that reads them. Pure: no DOM, no clock, no randomness. Keyframes are in ms of
 * the phase, interpolated linearly (the authored JSON names no easing) and held before the first and after the last.
 * Properties here (drawProgress, relayProgress, arcProgress, ...) are the authored names; mapping them onto a painter
 * is the job of the template pipeline (see the report), never guessed here.
 */
export interface ReworkKey29 {
  readonly atMs: number;
  readonly value: number;
}
export interface ReworkTrack29 {
  /** Part id (p0..p2), `name`/`role` for the words, or a `shared.`/`from.`/`to.` takeover target. */
  readonly target: string;
  readonly property: string;
  readonly keys: readonly ReworkKey29[];
}
export interface ReworkPart29 {
  readonly id: string;
  readonly kind: string;
  readonly relation: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface ReworkPhase29 {
  readonly durationMs: number;
  readonly tracks: readonly ReworkTrack29[];
}
export interface ReworkDesign29 {
  readonly id: string;
  readonly reviewId: string;
  readonly sha256: string;
  readonly parts: readonly ReworkPart29[];
  readonly in: ReworkPhase29;
  readonly out: ReworkPhase29;
  readonly takeover: ReworkPhase29;
  readonly loop: ReworkPhase29;
  readonly calm: {
    readonly handoverMs: 250;
    readonly inMs: 250;
    readonly outMs: 180;
    readonly maxOrnamentOpacity: 0.1;
    readonly loopPeriodMs: 24000;
  };
  readonly reduced: { readonly construct: false; readonly loop: false; readonly handover: 'cut' };
}
export type ReworkPhaseName29 = 'in' | 'out' | 'takeover' | 'loop';

/** One track's value at ms; undefined for an empty track. */
export function reworkTrackValue29(keys: readonly ReworkKey29[], ms: number): number | undefined {
  const first = keys[0],
    last = keys[keys.length - 1];
  if (!first || !last) return undefined;
  if (!(ms > first.atMs)) return first.value;
  if (ms >= last.atMs) return last.value;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1],
      b = keys[i];
    if (a && b && ms <= b.atMs) {
      const span = b.atMs - a.atMs;
      return span <= 0 ? b.value : a.value + ((b.value - a.value) * (ms - a.atMs)) / span;
    }
  }
  return last.value;
}

/** Every track of a phase at ms, keyed `target.property`. The loop wraps at its period; other phases clamp. */
export function reworkPoseAt29(
  design: ReworkDesign29,
  phase: ReworkPhaseName29,
  ms: number,
): ReadonlyMap<string, number> {
  const plan = design[phase];
  const t = phase === 'loop' ? ((ms % plan.durationMs) + plan.durationMs) % plan.durationMs : ms;
  const pose = new Map<string, number>();
  for (const track of plan.tracks) {
    const value = reworkTrackValue29(track.keys, t);
    if (value !== undefined) pose.set(`${track.target}.${track.property}`, value);
  }
  return pose;
}
