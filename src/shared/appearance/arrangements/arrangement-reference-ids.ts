/** Immutable A-H reference identities used by the historical palette contracts. */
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
export type ReferenceArrangementId = (typeof A_H_ARRANGEMENT_IDS)[number];
