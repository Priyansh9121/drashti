import type { LowerThirdWhere } from './lower-thirds';

/*
 * What a list of lower thirds says of each, and what is said as the studio closes. Apart from lower-thirds.ts, whose
 * checks bring every animation with them: a window that only lists lower thirds starts without those.
 */

export const WHERE_NAMES: Record<LowerThirdWhere, string> = {
  hall: 'The hall’s screens',
  stream: 'The stream',
  both: 'Both',
};

/** Its lines with words, trimmed (blank lines take no room). */
export const shownLines = (lines: readonly string[]): string[] =>
  lines.map((l) => l.trim()).filter((l) => l !== '');

/** What a lower third is called in a list: its first line with words. */
export const lowerThirdName = (lines: readonly string[]): string => shownLines(lines)[0] ?? 'Lower third';

/** The operator window's one line as the studio closes, or stays, for the practice show or Simple Mode. */
export const STUDIO_CLOSED_PRACTICE = 'The Lower Thirds studio closed: practice is on.';
export const STUDIO_KEPT_PRACTICE = 'Practice stopped: the Lower Thirds studio has changes not saved.';
export const STUDIO_CLOSED_SIMPLE = 'The Lower Thirds studio closed: Simple Mode is on.';
export const STUDIO_KEPT_SIMPLE = 'Still in Pro Mode: the Lower Thirds studio has changes not saved.';
