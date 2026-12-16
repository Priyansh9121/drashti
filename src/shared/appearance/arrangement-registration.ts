import { z } from 'zod';
import approved from './approved-arrangements-i-p.v1.json';
import approvedThroughT from './approved-arrangements-i-t.v2.json';
import { A_H_ARRANGEMENT_IDS } from './arrangement-reference-ids';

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
const CORE_GROUNDS: Readonly<Record<ExpansionArrangementId, 'A' | 'B' | 'C'>> = Object.freeze({
  'companion-desk': 'A',
  'reading-desk': 'C',
  'media-workbench': 'A',
  'laptop-deck': 'C',
  'lyrics-desk': 'B',
  'video-watch': 'A',
  'stage-cues': 'B',
  'room-to-read': 'C',
  'cross-desk': 'A',
  'inner-spine': 'B',
  'broadcast-bridge': 'C',
  'paired-bays': 'A',
});

const track = z.union([z.number().int().positive(), z.literal('1fr')]);
const geometrySchema = z
  .object({
    cols1024: z.array(track).min(3).max(5).readonly(),
    cols1280: z.array(track).min(3).max(5).readonly(),
    rows: z.array(track).min(4).max(6).readonly(),
    areas: z.array(z.string().min(1)).min(4).max(6).readonly(),
    toolArea: z.enum(['top', 'rail', 'right']),
    soundArea: z.enum(['side', 'right', 'desk']),
    previewMaxWidth: z.tuple([z.number().int().positive(), z.number().int().positive()]).readonly(),
  })
  .strict()
  .readonly();
const registrationSchema = z
  .object({
    id: z.enum(ALL_EXPANSION_ARRANGEMENT_IDS),
    letter: z.enum(['I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T']),
    name: z.string().min(1),
    purpose: z.string().min(1),
    geometry: geometrySchema,
  })
  .strict()
  .readonly();
const legacyContractSchema = z
  .object({ version: z.literal(1), registrations: z.array(registrationSchema).length(8).readonly() })
  .strict()
  .readonly();
const currentContractSchema = z
  .object({ version: z.literal(2), registrations: z.array(registrationSchema).length(12).readonly() })
  .strict()
  .readonly();
const contractSchema = z.union([legacyContractSchema, currentContractSchema]);
export type ExpansionRegistration = z.infer<typeof registrationSchema>;
export type ExpansionRegistrationContract = z.infer<typeof contractSchema>;

/** Shared build data only: no runtime setting, palette, renderer, IPC or numerical approval is installed here. */
const APPROVED_I_P_CONTRACT = legacyContractSchema.parse(approved);
export const APPROVED_EXPANSION_CONTRACT = currentContractSchema.parse(approvedThroughT);

export function isApprovedArrangementId(value: unknown): value is ApprovedArrangementId {
  return typeof value === 'string' && APPROVED_ARRANGEMENT_IDS.some((id) => id === value);
}

export function isExpansionArrangementId(value: unknown): value is ExpansionArrangementId {
  return typeof value === 'string' && ALL_EXPANSION_ARRANGEMENT_IDS.some((id) => id === value);
}

/** Refuse stale, foreign or modified geometry rather than quietly registering an unreviewed variant. */
export function parseExpansionRegistrationContract(input: unknown): ExpansionRegistrationContract {
  const parsed = contractSchema.parse(input);
  for (const [index, entry] of parsed.registrations.entries()) {
    const expected = (parsed.version === 1 ? APPROVED_I_P_CONTRACT : APPROVED_EXPANSION_CONTRACT)
      .registrations[index];
    if (!expected) throw new Error('The approved registration is missing.');
    if (
      entry.id !== expected.id ||
      entry.letter !== expected.letter ||
      entry.name !== expected.name ||
      entry.purpose !== expected.purpose ||
      JSON.stringify(entry.geometry) !== JSON.stringify(expected.geometry)
    )
      throw new Error('Registration must match the exact approved identity, order and geometry.');
  }
  return parsed;
}

export function expansionRegistration(id: unknown): ExpansionRegistration {
  const entry = APPROVED_EXPANSION_CONTRACT.registrations.find((registration) => registration.id === id);
  if (!entry) throw new Error('Unknown approved I-T arrangement; no grid or palette is borrowed.');
  return entry;
}

export interface ExpansionColourContext {
  readonly coreGround: 'A' | 'B' | 'C';
  readonly side: boolean;
  readonly chipZone: 'top' | 'right';
  readonly openToolZone: 'right' | 'side';
  readonly wallpaperZone: 'left' | 'right' | 'middle' | 'side';
  readonly listColumn: number;
  readonly tools: 'topbar' | 'rail' | 'grid';
  readonly slides: 'cards' | 'filmstrip' | 'cues';
}

/** Actual slot grounds only. The sole manifest/checker must still enumerate and certify every role/pair. */
export function expansionColourContext(id: unknown): Readonly<ExpansionColourContext> {
  const { id: ownId, geometry } = expansionRegistration(id);
  const listColumn = geometry.areas[1]?.split(' ').indexOf('left') ?? -1;
  const wallColumn = geometry.areas.at(-2)?.split(' ').indexOf('wall') ?? -1;
  const wallpaperZone = geometry.areas.at(-3)?.split(' ')[wallColumn];
  const side = geometry.areas.some((row) => row.split(' ').includes('side'));
  if (
    listColumn < 0 ||
    wallColumn < 0 ||
    (wallpaperZone !== 'left' &&
      wallpaperZone !== 'right' &&
      wallpaperZone !== 'middle' &&
      wallpaperZone !== 'side')
  )
    throw new Error('The approved grid must identify its list column and Wallpaper ground.');
  return Object.freeze({
    coreGround: CORE_GROUNDS[ownId],
    side,
    chipZone: geometry.toolArea === 'right' ? 'right' : 'top',
    openToolZone: side ? 'side' : 'right',
    wallpaperZone,
    listColumn,
    tools: geometry.toolArea === 'top' ? 'topbar' : geometry.toolArea === 'right' ? 'grid' : 'rail',
    slides: ownId === 'video-watch' ? 'filmstrip' : ownId === 'stage-cues' ? 'cues' : 'cards',
  });
}
