export type ReworkLt4Phase29 = 'in' | 'out' | 'takeover' | 'loop';
export interface ReworkPart29 {
  readonly id: string;
  readonly kind: string;
  readonly relation: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface ReworkTrack29 {
  /** A part id (p0..), words (name, role, from.words, to.words), shared.* or to.* target; "a+b" means both. */
  readonly target: string;
  readonly property: string;
  /** [atMs, value] keyframes in time order. */
  readonly keys: readonly (readonly [number, number])[];
}
export interface ReworkPhaseData29 {
  readonly durationMs: number;
  readonly tracks: readonly ReworkTrack29[];
}
export interface ReworkItem29 {
  readonly id: string;
  readonly sha256: string;
  readonly parts: readonly ReworkPart29[];
  readonly readableByMs: number;
  readonly phases: Readonly<Record<ReworkLt4Phase29, ReworkPhaseData29>>;
  readonly calm: {
    readonly inMs: number;
    readonly outMs: number;
    readonly handoverMs: number;
    readonly maxOrnamentOpacity: number;
    readonly loopPeriodMs: number;
  };
  readonly reduced: { readonly construct: boolean; readonly loop: boolean; readonly handover: string };
}
