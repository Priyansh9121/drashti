/** What was chosen to read: pictures (read at once), a PDF (its pages asked for next), or nothing. */
export type ReadWordsChoice =
  | { ok: true; kind: 'pictures'; names: string[] }
  | { ok: true; kind: 'pdf'; name: string }
  | { ok: false; cancelled: true }
  | { ok: false; message: string };

/** A reading's words, each page's after the last's (a blank line between), or why there are none. */
export type ReadWordsResult =
  { ok: true; text: string; pages: number } | { ok: false; message: string; stopped?: true };

/** How a reading goes, for its progress bar. */
export interface ReadWordsProgress {
  /** Drawing a PDF's pages, starting the reader, or reading page `page` (from 1) of `pages`. */
  stage: 'drawing' | 'starting' | 'reading';
  page: number;
  pages: number;
  /** The whole reading, from 0 to 1. */
  fraction: number;
}
