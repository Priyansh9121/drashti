/** A word or ornament layer at a seeked frame. Clips are empty or rectangular inset() clips. */
export interface PartFrame {
  opacity: number;
  transform: string;
  clip: string;
}

export interface PartFrames {
  in: PartFrame;
  out: PartFrame;
}

/** Stable rectangles in canvas pixels: y and dimensions stay fixed; x is painted with translateX. */
export interface SpeedLineFrame {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
}

/** Shared deterministic data only. The painter owns nodes and resolves semantic CSS colour roles. */
export interface TransitionPartsFrame {
  /** Pictures/backgrounds are complementary opacity values, never transformed or clipped. */
  pictures: { in: number; out: number };
  words: PartFrames;
  ornaments: PartFrames;
  lines: readonly SpeedLineFrame[];
  /** At most one white flash; at most 0.36, for at most 160 ms at catalogue pace. */
  flash: number;
  /** Light sweep, with a static gradient painted once and only transform/opacity changing. */
  sweep?: PartFrame;
  /** Outgoing words/ornaments only, duplicated behind the incoming parts for Doors. */
  outgoingCopies?: readonly PartFrame[];
}
