/** Authored rework design (LT-ANIMATION-REWORKS-29.json), keyframes as [atMs, value]. */
export type ReworkPhase29 = 'in' | 'out' | 'takeover' | 'loop';
export interface ReworkTrack29 {
  readonly target: string;
  readonly property: string;
  readonly keyframes: readonly (readonly [number, number])[];
}
export interface ReworkPhaseData29 {
  readonly durationMs: number;
  readonly mechanism: string;
  readonly tracks: readonly ReworkTrack29[];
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
export interface ReworkDesign29 {
  readonly id: string;
  readonly tier: string;
  readonly sha256: string;
  readonly parts: readonly ReworkPart29[];
  readonly maxTravelPx1080: number;
  readonly readableByMs: number;
  readonly calm: {
    readonly handover: string;
    readonly handoverMs: number;
    readonly inMs: number;
    readonly outMs: number;
    readonly maxOrnamentOpacity: number;
    readonly loopPeriodMs: number;
    readonly wordTracks: readonly unknown[];
  };
  readonly reduced: { readonly construct: boolean; readonly loop: boolean; readonly handover: string };
  readonly in: ReworkPhaseData29;
  readonly out: ReworkPhaseData29;
  readonly takeover: ReworkPhaseData29;
  readonly loop: ReworkPhaseData29;
}
