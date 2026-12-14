/** Window arrangements are independent of the existing Saral/Ek/Rekha density setting. */
export const A_H_ARRANGEMENT_IDS = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
] as const;
/** The mounted runtime and immutable r5 palette contract expand together with the approved grid join. */
export const ARRANGEMENT_IDS = A_H_ARRANGEMENT_IDS;
export type ArrangementId = (typeof ARRANGEMENT_IDS)[number];
export const DEFAULT_ARRANGEMENT: ArrangementId = 'console';

export interface ArrangementChoiceProps {
  readonly arrangement: ArrangementId;
  readonly onChoose: (arrangement: ArrangementId) => void | Promise<void>;
}

/** Existing appearance-store selection; installing colour data remains a separate acceptance gate. */
export interface ArrangementSelection {
  readonly arrangement: ArrangementId;
  readonly chooseArrangement: (arrangement: ArrangementId) => Promise<void>;
}

export function isArrangementId(value: unknown): value is ArrangementId {
  return typeof value === 'string' && ARRANGEMENT_IDS.some((id) => id === value);
}

/** Only the application setting reader defaults; strict catalogue parsing must reject invalid ids. */
export function arrangementOrDefault(value: unknown): ArrangementId {
  return isArrangementId(value) ? value : DEFAULT_ARRANGEMENT;
}
