import { cutIntoUnits, type LowerThirdAnimation } from '../../../shared/lower-third-animations';
import { shownLines } from '../../../shared/lower-thirds';

/** How many units of its kind (lines, words or letters) a lower third's words have, for its animation's length. */
export const unitCount = (lines: readonly string[], a: LowerThirdAnimation): number =>
  cutIntoUnits(shownLines(lines), a).units;
