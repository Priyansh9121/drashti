/** Window arrangements are independent of the existing Saral/Ek/Rekha density setting. */
export const ARRANGEMENT_IDS = [
  'console',
  'night',
  'daylight',
  'mirror',
  'slides-first',
  'studio',
  'big-live',
  'cue-list',
] as const;
export type ArrangementId = (typeof ARRANGEMENT_IDS)[number];
export const DEFAULT_ARRANGEMENT: ArrangementId = 'console';

export interface ArrangementChoiceProps {
  readonly arrangement: ArrangementId;
  readonly onChoose: (arrangement: ArrangementId) => void | Promise<void>;
}

/** Narrow contract implemented by the appearance store after validated catalogue data is available. */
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
