/** The window arrangements there were, A to T. Console is the one drawn; the others are read in a data folder of alpha.29's. */
export const ARRANGEMENT_IDS = Object.freeze([
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
  'cross-desk',
  'inner-spine',
  'broadcast-bridge',
  'paired-bays',
] as const);
export type ArrangementId = (typeof ARRANGEMENT_IDS)[number];
export const DEFAULT_ARRANGEMENT: ArrangementId = 'console';

export interface ArrangementChoiceProps {
  readonly arrangement: ArrangementId;
  readonly onChoose: (arrangement: ArrangementId) => void | Promise<void>;
}

/** Existing appearance-store selection. */
export interface ArrangementSelection {
  readonly arrangement: ArrangementId;
  readonly chooseArrangement: (arrangement: ArrangementId) => Promise<void>;
}

export function isArrangementId(value: unknown): value is ArrangementId {
  return typeof value === 'string' && ARRANGEMENT_IDS.some((id) => id === value);
}

/** What a setting names, or Console: a file an older or newer Drashti wrote may name none of these. */
export function arrangementOrDefault(value: unknown): ArrangementId {
  return isArrangementId(value) ? value : DEFAULT_ARRANGEMENT;
}
