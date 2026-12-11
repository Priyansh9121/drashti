import type { morphLayers } from '../../../shared/deck-morph';

export type MorphFrame = ReturnType<typeof morphLayers>;

/** Red (alpha.28): not yet drawn. */
export function paintMorph(
  _layers: { in: HTMLElement | null; out: HTMLElement | null },
  _frame: MorphFrame | null,
): void {}
