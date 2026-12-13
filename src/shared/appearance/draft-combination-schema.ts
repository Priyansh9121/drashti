import { z } from 'zod';
import {
  COLOUR_RULES,
  DRAFT_ARRANGEMENTS,
  REFERENCE_DEFAULTS,
  combinationManifest,
} from './combination-manifest';
import { COMBINATION_ID_PATTERN, OPAQUE_HEX_PATTERN, generateTokenCatalogue } from './layout-token-generator';

const idSchema = z.string().max(80).regex(new RegExp(COMBINATION_ID_PATTERN, 'u'));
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
    const reference = REFERENCE_DEFAULTS[entry.arrangement];
    if (entry.id === reference.id && entry.name !== reference.name)
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: 'The reference candidate needs its exact declared name.',
      });
    try {
      generateTokenCatalogue(combinationManifest(entry.arrangement), [
        { layout: entry.arrangement, id: entry.id, tokens: entry.tokens },
      ]);
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        path: ['tokens'],
        message: error instanceof Error ? error.message : 'The role map is incomplete.',
      });
    }
  });
export type DraftCombination = z.infer<typeof entrySchema>;

const commonFields = {
  version: z.literal(2),
  status: z.literal('draft'),
  arrangement: z.enum(DRAFT_ARRANGEMENTS),
  combinations: z.array(entrySchema).min(1),
};

function checkCollection(
  data: { arrangement: DraftCombination['arrangement']; combinations: DraftCombination[] },
  intendedId: string,
  ctx: z.RefinementCtx,
): void {
  if (intendedId !== REFERENCE_DEFAULTS[data.arrangement].id)
    ctx.addIssue({ code: 'custom', message: 'The intended default must use the arrangement reference id.' });
  if (!data.combinations.some((entry) => entry.id === intendedId))
    ctx.addIssue({ code: 'custom', message: 'The intended default is unknown; no fallback is selected.' });
  if (data.combinations.some((entry) => entry.arrangement !== data.arrangement))
    ctx.addIssue({ code: 'custom', message: 'Every combination must belong to the declared arrangement.' });
  if (new Set(data.combinations.map((entry) => entry.id)).size !== data.combinations.length)
    ctx.addIssue({ code: 'custom', message: 'Combination ids must be unique within the arrangement.' });
}

const candidateSchema = z
  .object({ ...commonFields, intendedDefaultId: idSchema })
  .strict()
  .superRefine((data, ctx) => {
    checkCollection(data, data.intendedDefaultId, ctx);
    if (data.combinations.some((entry) => entry.default))
      ctx.addIssue({
        code: 'custom',
        message: 'Candidate analysis requires every default flag to be false.',
      });
  });
export type DraftCandidateCatalogue = z.infer<typeof candidateSchema>;

const catalogueSchema = z
  .object({ ...commonFields, defaultId: idSchema })
  .strict()
  .superRefine((data, ctx) => {
    checkCollection(data, data.defaultId, ctx);
    const defaults = data.combinations.filter((entry) => entry.default);
    if (defaults.length !== 1 || defaults[0]?.id !== data.defaultId)
      ctx.addIssue({
        code: 'custom',
        message: 'Exactly one promoted default must match the explicit default id.',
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
      ctx.addIssue({ code: 'custom', message: 'A family may contain at most ten combinations.' });
    for (const base of ['dark', 'light'])
      if (data.combinations.filter((entry) => entry.base === base).length < 15)
        ctx.addIssue({ code: 'custom', message: 'A ready catalogue needs at least fifteen of each base.' });
  });
export type DraftCatalogue = z.infer<typeof catalogueSchema>;

/** Structural parsing does not certify a candidate or authorize an installed default. */
export function parseDraftCombination(input: unknown): DraftCombination {
  return entrySchema.parse(input);
}

/** Strict promoted structure; the sole common checker must still FULL-check R1–R8 after this step. */
export function parseDraftCatalogue(input: unknown): DraftCatalogue {
  return catalogueSchema.parse(input);
}

/** Diagnostic pre-promotion input. The common checker still runs and reports all numeric/spread failures. */
export function parseDraftCandidateCatalogue(input: unknown): DraftCandidateCatalogue {
  return candidateSchema.parse(input);
}
