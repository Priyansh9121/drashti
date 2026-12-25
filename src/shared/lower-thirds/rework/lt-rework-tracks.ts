/*
 * Reworked lower-third animation designs (alpha.29, LT-ANIMATION-REWORKS-29.json): the authored numeric tracks, held
 * as pure data. Pure: no DOM, no clock, no randomness. Keyframes are in ms of the phase. LtMotion29 samples them
 * (lower-thirds/motion/kit/rw2a-kit.ts, rw2b-common.ts) with the one shared sampler, ltSample29.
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
