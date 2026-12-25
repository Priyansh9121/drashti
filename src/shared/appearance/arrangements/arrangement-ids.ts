import { A_H_ARRANGEMENT_IDS } from './arrangement-reference-ids';

/*
 * The approved arrangements' names alone, with nothing that reads or checks their geometry (arrangement-registration.ts
 * does): the preload needs only these, and with the checks it brought all of zod into the start of every window
 * (half of its 367 KB; a31, the owner’s older computers).
 */

/** Exact reviewed I-P identities; colour seeds in the review are not catalogue data. */
export const EXPANSION_ARRANGEMENT_IDS = [
  'companion-desk',
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'video-watch',
  'stage-cues',
  'room-to-read',
] as const;
export const ADDITIONAL_ARRANGEMENT_IDS = [
  'cross-desk',
  'inner-spine',
  'broadcast-bridge',
  'paired-bays',
] as const;
export const ALL_EXPANSION_ARRANGEMENT_IDS = Object.freeze([
  ...EXPANSION_ARRANGEMENT_IDS,
  ...ADDITIONAL_ARRANGEMENT_IDS,
] as const);
export type ExpansionArrangementId = (typeof ALL_EXPANSION_ARRANGEMENT_IDS)[number];
export const APPROVED_ARRANGEMENT_IDS = Object.freeze([
  ...A_H_ARRANGEMENT_IDS,
  ...ALL_EXPANSION_ARRANGEMENT_IDS,
] as const);
export type ApprovedArrangementId = (typeof APPROVED_ARRANGEMENT_IDS)[number];
export function isApprovedArrangementId(value: unknown): value is ApprovedArrangementId {
  return typeof value === 'string' && APPROVED_ARRANGEMENT_IDS.some((id) => id === value);
}
