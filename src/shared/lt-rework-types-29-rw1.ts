export interface LtReworkKeyframe29 {
  readonly atMs: number;
  readonly value: number;
}
export interface LtReworkTrack29 {
  /** Authored target: a part id ("p0", "p1[*]"), a word slot ("name", "role"), or a takeover scope ("from.words"). */
  readonly target: string;
  /** Authored property name, verbatim (scaleX, cellReveal, translateYpx, ...). */
  readonly property: string;
  readonly keyframes: readonly LtReworkKeyframe29[];
}
export interface LtReworkPhase29 {
  readonly durationMs: number;
  readonly tracks: readonly LtReworkTrack29[];
}
export interface LtReworkPart29 {
  readonly id: string;
  readonly kind: string;
  readonly relation: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface LtReworkItem29 {
  readonly id: string;
  readonly reviewId: string;
  readonly name: string;
  readonly sourceSha256: string;
  readonly parts: readonly LtReworkPart29[];
  readonly in: LtReworkPhase29;
  readonly out: LtReworkPhase29;
  readonly takeover: LtReworkPhase29;
  readonly loop: LtReworkPhase29 & { readonly continuous: boolean };
  readonly calm: {
    readonly handover: string;
    readonly handoverMs: number;
    readonly inMs: number;
    readonly outMs: number;
    readonly maxOrnamentOpacity: number;
    readonly loopPeriodMs: number;
    readonly wordTracks: readonly never[];
  };
  readonly reduced: { readonly construct: boolean; readonly loop: boolean; readonly handover: string };
  readonly text: { readonly readableByMs: number; readonly maxTravelPx1080: number };
}
