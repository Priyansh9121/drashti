/** The operator window's dialogs that hold changes until they are saved, as a quit names each (alpha.31). */
export const DRAFT_WINDOWS = {
  words: 'New presentation window',
  stageLayout: 'Stage layouts window',
  pipLayout: 'Picture in Picture layouts window',
  markers: 'Markers window',
  trim: 'Trim window',
  editVideo: 'Edit video window',
} as const;

export type DraftWindow = keyof typeof DRAFT_WINDOWS;

/** What a page sent names one of them. */
export const isDraftWindow = (what: unknown): what is DraftWindow =>
  typeof what === 'string' && Object.hasOwn(DRAFT_WINDOWS, what);
