import { z } from 'zod';
import {
  COLOUR_RULES,
  CORE_COMBINATIONS,
  CORE_DISPLAY_GROUP,
  DRAFT_ARRANGEMENTS,
  SYSTEM_DEFAULT_IDS,
  combinationManifest,
  type DraftArrangement,
} from './combination-manifest';
import {
  COMBINATION_ID_PATTERN,
  OPAQUE_HEX_PATTERN,
  checkTokenCombination,
  type TokenRoleManifest,
} from './layout-token-generator';

/**
 * Each arrangement's role manifest as the entry check reads it (its version and roles), made once (sc-pstart, alpha.29):
 * combinationManifest makes the same manifest afresh at every call, and Main checks every bundled entry (over 2,000)
 * before its first window. One that cannot be made (an unknown arrangement) throws as before, and is never kept.
 */
const entryManifests = new Map<DraftArrangement, TokenRoleManifest>();
function entryManifest(arrangement: DraftArrangement): TokenRoleManifest {
  const kept = entryManifests.get(arrangement);
  if (kept) return kept;
  const { version, roles } = combinationManifest(arrangement);
  const made: TokenRoleManifest = Object.freeze({ version, roles: Object.freeze([...roles]) });
  entryManifests.set(arrangement, made);
  return made;
}

const idSchema = z.string().max(80).regex(new RegExp(COMBINATION_ID_PATTERN, 'u'));
const systemIdsSchema = z.object({ dark: z.literal('black'), light: z.literal('white') }).strict();
const entrySchema = z
  .object({
    id: idSchema,
    name: z.string().trim().min(1),
    family: z.string().trim().min(1),
    arrangement: z.enum(DRAFT_ARRANGEMENTS),
    base: z.enum(['dark', 'light']),
    default: z.boolean(),
    tokens: z.record(z.string(), z.string().regex(new RegExp(OPAQUE_HEX_PATTERN, 'u'))),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (entry.family.toLowerCase() === CORE_DISPLAY_GROUP.toLowerCase())
      ctx.addIssue({
        code: 'custom',
        path: ['family'],
        message: 'Default is a display group; give this combination its own real family.',
      });
    const core = CORE_COMBINATIONS.find((item) => item.id === entry.id);
    if (core && entry.name !== core.name)
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: 'A core combination needs its exact declared name.',
      });
    if (core && entry.base !== core.base)
      ctx.addIssue({
        code: 'custom',
        path: ['base'],
        message: 'A core combination needs its exact approved base.',
      });
    try {
      // generateTokenCatalogue's own refusals for this one entry, without making its catalogue (sc-pstart).
      checkTokenCombination(entryManifest(entry.arrangement), {
        layout: entry.arrangement,
        id: entry.id,
        tokens: entry.tokens,
      });
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        path: ['tokens'],
        message: error instanceof Error ? error.message : 'The role map is incomplete.',
      });
    }
  });
export type DraftCombination = z.infer<typeof entrySchema>;
export type SystemDefaultIds = z.infer<typeof systemIdsSchema>;
const commonFields = {
  version: z.literal(3),
  status: z.literal('draft'),
  arrangement: z.enum(DRAFT_ARRANGEMENTS),
  combinations: z.array(entrySchema).min(1),
};

function checkCollection(
  data: { arrangement: DraftCombination['arrangement']; combinations: DraftCombination[] },
  ids: SystemDefaultIds,
  ctx: z.RefinementCtx,
): void {
  if (data.combinations.some((entry) => entry.arrangement !== data.arrangement))
    ctx.addIssue({ code: 'custom', message: 'Every combination must belong to the declared arrangement.' });
  if (new Set(data.combinations.map((entry) => entry.id)).size !== data.combinations.length)
    ctx.addIssue({ code: 'custom', message: 'Combination ids must be unique within the arrangement.' });
  for (const base of ['dark', 'light'] as const) {
    const entry = data.combinations.find((item) => item.id === ids[base]);
    if (entry?.base !== base)
      ctx.addIssue({
        code: 'custom',
        message: 'Both explicit system defaults must exist with the correct id and base; no fallback.',
      });
  }
}

const candidateSchema = z
  .object({ ...commonFields, intendedDefaultIds: systemIdsSchema })
  .strict()
  .superRefine((data, ctx) => {
    checkCollection(data, data.intendedDefaultIds, ctx);
    if (data.combinations.some((entry) => entry.default))
      ctx.addIssue({
        code: 'custom',
        message: 'Candidate analysis requires every promoted default flag to be false.',
      });
  });
export type DraftCandidateCatalogue = z.infer<typeof candidateSchema>;

const catalogueSchema = z
  .object({ ...commonFields, defaultIds: systemIdsSchema })
  .strict()
  .superRefine((data, ctx) => {
    checkCollection(data, data.defaultIds, ctx);
    const marked = data.combinations.filter((entry) => entry.default);
    if (
      marked.length !== 2 ||
      !marked.some((entry) => entry.id === 'black' && entry.base === 'dark') ||
      !marked.some((entry) => entry.id === 'white' && entry.base === 'light')
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Exactly Black/dark and White/light must be promoted; no additional defaults.',
      });
    if (CORE_COMBINATIONS.some((item, index) => data.combinations[index]?.id !== item.id))
      ctx.addIssue({
        code: 'custom',
        message: 'The ten core combinations must come first in their declared order.',
      });
    if (data.combinations.length < COLOUR_RULES.R8.minEntries)
      ctx.addIssue({ code: 'custom', message: 'A ready catalogue needs at least 50 combinations.' });
    const families = new Map<string, number>();
    for (const entry of data.combinations) {
      const family = entry.family.toLowerCase();
      families.set(family, (families.get(family) ?? 0) + 1);
    }
    if (families.size < COLOUR_RULES.R8.minFamilies)
      ctx.addIssue({ code: 'custom', message: 'A ready catalogue needs at least eight families.' });
    if ([...families.values()].some((count) => count > COLOUR_RULES.R8.maxPerFamily))
      ctx.addIssue({
        code: 'custom',
        message: 'A family may contain at most ten combinations, including core entries.',
      });
    for (const base of ['dark', 'light'])
      if (
        data.combinations.filter((entry) => entry.base === base).length <
        COLOUR_RULES.R8[base === 'dark' ? 'minDark' : 'minLight']
      )
        ctx.addIssue({ code: 'custom', message: 'A ready catalogue needs at least fifteen of each base.' });
  });
export type DraftCatalogue = z.infer<typeof catalogueSchema>;

/** Structural parsing never certifies numeric acceptance or authorizes installation. */
export function parseDraftCombination(input: unknown): DraftCombination {
  return entrySchema.parse(input);
}
/** After strict parsing, the sole common checker must FULL-check R1–R8 again. */
export function parseDraftCatalogue(input: unknown): DraftCatalogue {
  return catalogueSchema.parse(input);
}
/**
 * parseDraftCatalogue's own result for a catalogue it has already accepted, made without checking it again (sc-pstart,
 * alpha.29): the same fields in its order, each name and family trimmed as it trims them, and the input's own role maps
 * kept (the caller freezes them). Only for the bundled catalogues whose texts the build checked
 * (main/appearance/catalogue-texts.ts), which also holds that this gives parseDraftCatalogue's exact result for each of
 * them. Anything else goes through parseDraftCatalogue.
 */
export function rebuildCheckedCatalogue(input: unknown): DraftCatalogue {
  const data = input as DraftCatalogue;
  return {
    version: data.version,
    status: data.status,
    arrangement: data.arrangement,
    combinations: data.combinations.map((entry) => ({
      id: entry.id,
      name: entry.name.trim(),
      family: entry.family.trim(),
      arrangement: entry.arrangement,
      base: entry.base,
      default: entry.default,
      tokens: entry.tokens,
    })),
    defaultIds: { dark: data.defaultIds.dark, light: data.defaultIds.light },
  };
}
/** Diagnostics still run every numeric and spread rule, even when this structure fails. */
export function parseDraftCandidateCatalogue(input: unknown): DraftCandidateCatalogue {
  return candidateSchema.parse(input);
}
/** The caller supplies the actual system preference through the existing application path. */
export function systemDefaultId(dark: boolean): 'black' | 'white' {
  return SYSTEM_DEFAULT_IDS[dark ? 'dark' : 'light'];
}
