import type { TransitionReworkPaint } from './rework/transition-rework-types';
import type { TransitionTextureEffect } from '../../../../shared/decks/phase2-transition-registry';
/** A seeked word/ornament layer. The old catalogue keeps its rectangular clips; approved phase2 also has output-only geometric reveals. */
export interface PartFrame {
  opacity: number;
  transform: string;
  clip: string;
  /** Output-only approved phase-2 reveals; never used on picture boxes or operator controls. */
  mask?: string;
  origin?: string;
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
  /** Pictures/backgrounds are complementary opacity values, never transformed or clipped but by a whole slide's `sheet`. */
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
  light?: PartFrame & { background: string };
  unit?: 'line' | 'word' | 'grapheme';
  outgoingAbove?: boolean;
  rework?: TransitionReworkPaint;
  /** Curved reveal (alpha.31): both whole slides move and are cut, by how far the edge has risen (curved-reveal.ts). */
  sheet?: { rise: number };
  gpu?: TransitionTextureEffect;
  gpuProgress?: number;
}
