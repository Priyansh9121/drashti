import type { LowerThirdLayer } from '../../../../shared/engine/state';
import {
  animationById,
  cutIntoUnits,
  type LowerThirdAnimation,
} from '../../../../shared/lower-thirds/designs/lower-third-animations';
import { shownLines } from '../../../../shared/lower-thirds/lower-third-words';

/*
 * What the lower third's drawing (LowerThirdDrawing.tsx) and the studio's preview, which times its rounds with it from
 * the start (StudioPreview.previewPhaseLength), both ask of an animation.
 */

/** How a lower third goes out: its own out, or its in played backwards. */
export const outAnimationOf = (
  layer: Pick<LowerThirdLayer, 'animation' | 'outAnimation'>,
): LowerThirdAnimation => animationById(layer.outAnimation ?? layer.animation);

/** How many units of its kind (lines, words or letters) a lower third's words have, for its animation's length. */
export const unitCount = (lines: readonly string[], a: LowerThirdAnimation): number =>
  cutIntoUnits(shownLines(lines), a).units;
