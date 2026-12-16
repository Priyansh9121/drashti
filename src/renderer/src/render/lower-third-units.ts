import type { LowerThirdLayer } from '../../../shared/engine/state';
import {
  animationById,
  cutIntoUnits,
  type LowerThirdAnimation,
} from '../../../shared/lower-third-animations';
import { shownLines } from '../../../shared/lower-thirds';

/*
 * What the lower third's light shell (LowerThirdView.tsx) gives from the start without its drawing (a chunk of its own,
 * LowerThirdDrawing.tsx): the studio's preview times its rounds with them (StudioPreview.previewPhaseLength).
 */

/** How a lower third goes out: its own out, or its in played backwards. */
export const outAnimationOf = (
  layer: Pick<LowerThirdLayer, 'animation' | 'outAnimation'>,
): LowerThirdAnimation => animationById(layer.outAnimation ?? layer.animation);

/** How many units of its kind (lines, words or letters) a lower third's words have, for its animation's length. */
export const unitCount = (lines: readonly string[], a: LowerThirdAnimation): number =>
  cutIntoUnits(shownLines(lines), a).units;
