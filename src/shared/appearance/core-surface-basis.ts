import { z } from 'zod';
import { applyQrCoreConsumerBindings } from './qr-core-consumer-bindings';
import { applyStCoreConsumerBindings } from './st-core-consumer-bindings';
import type { ReferenceArrangementId } from './arrangements';
import { CORE_COMBINATIONS, combinationManifest, type DraftArrangement } from './combination-manifest';
import {
  isApprovedArrangementId,
  isExpansionArrangementId,
  expansionColourContext,
} from './arrangement-registration';
import { OPAQUE_HEX_PATTERN } from './layout-token-generator';
import snapshot from './core-surface-basis.v1.json';
import { NIGHT_BAND_STRIPE_TOKENS, WALLPAPER_COLOUR_TOKENS } from './combination-contract';
import derived from './core-derived-roles.v3.json';
import { applyCoreConsumerBindings } from './core-consumer-bindings';
import { applyMopCoreConsumerBindings } from './mop-core-consumer-bindings';
import rowFills from './core-row-fills.v1.json';

export type CoreCombinationId = (typeof CORE_COMBINATIONS)[number]['id'];
export interface CoreSurfaceBasis {
  readonly layout: DraftArrangement;
  readonly id: CoreCombinationId;
  readonly name: string;
  readonly base: 'dark' | 'light';
  readonly tokens: Readonly<Record<string, string>>;
  readonly complete: false;
  readonly missingRoles: readonly string[];
  readonly stripes: Readonly<Record<string, string>>;
}
const opaque = z.string().regex(new RegExp(OPAQUE_HEX_PATTERN, 'u'));
const stripeSchema = z
  .object({ library: opaque, playlist: opaque, slides: opaque, live: opaque, tool: opaque, desk: opaque })
  .strict();
const schema = z
  .object({
    version: z.literal(1),
    status: z.literal('unpromoted-reference'),
    source: z
      .object({
        spec: z.literal('BUILD-SPEC v2'),
        section: z.literal('8.8'),
        sha256: z.string().regex(/^[a-f0-9]{64}$/u),
        sectionSha256: z.string().regex(/^[a-f0-9]{64}$/u),
      })
      .strict(),
    sets: z.array(
      z
        .object({
          id: z.string(),
          name: z.string(),
          base: z.enum(['dark', 'light']),
          tokens: z.record(z.string(), opaque),
          bdLive: z
            .object({ '--zone-right-surface': opaque, '--zone-right-band': opaque })
            .strict()
            .nullable(),
          barDivider: opaque.nullable(),
          stripes: stripeSchema,
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.sets.length !== CORE_COMBINATIONS.length ||
      CORE_COMBINATIONS.some((core, index) => {
        const entry = data.sets[index];
        return entry?.id !== core.id || entry.name !== core.name;
      })
    )
      ctx.addIssue({
        code: 'custom',
        message: 'The exact ten core identities must remain in their published order.',
      });
  });
const data = schema.parse(snapshot);
export const CORE_SURFACE_BASIS_VERSION = data.version;
export const CORE_SURFACE_BASIS_SOURCE = Object.freeze({ ...data.source });
export const CORE_DERIVED_ROLE_FIXES_VERSION = derived.version;
export const CORE_DERIVED_ROLE_FIXES_SOURCE = Object.freeze({ ...derived.source });

/** Published basis plus explicitly approved derived-role fixes; still incomplete and unpromoted. */
export function coreSurfaceBasis(layout: DraftArrangement, id: CoreCombinationId): CoreSurfaceBasis {
  if (!isApprovedArrangementId(layout)) throw new Error('Unknown arrangement; no core basis is borrowed.');
  const entry = data.sets.find((item) => item.id === id);
  if (!entry) throw new Error('Unknown core combination identity.');
  const expansion = isExpansionArrangementId(layout) ? expansionColourContext(layout) : null;
  // The approved I-T source explicitly names these ten-core grounds, never another catalogue.
  const reference: ReferenceArrangementId = expansion
    ? expansion.coreGround === 'A'
      ? 'console'
      : expansion.coreGround === 'B'
        ? 'night'
        : 'daylight'
    : (layout as ReferenceArrangementId);
  const side = expansion?.side ?? (layout === 'studio' || layout === 'big-live');
  const striped = reference === 'night';
  const tokens = Object.fromEntries(
    Object.entries(entry.tokens).filter(([role]) => side || !role.startsWith('--zone-side-')),
  );
  if ((reference === 'night' || reference === 'mirror') && entry.bdLive) Object.assign(tokens, entry.bdLive);
  if (entry.barDivider) {
    tokens['--zone-top-line'] = entry.barDivider;
    tokens['--zone-bar-line'] = entry.barDivider;
  }
  if (striped) {
    tokens['--zone-left-stripe'] = entry.stripes.library;
    tokens['--zone-middle-stripe'] = entry.stripes.slides;
    tokens['--zone-right-stripe'] = entry.stripes.live;
    tokens['--zone-desk-stripe'] = entry.stripes.desk;
    tokens[NIGHT_BAND_STRIPE_TOKENS.library] = entry.stripes.library;
    tokens[NIGHT_BAND_STRIPE_TOKENS.playlist] = entry.stripes.playlist;
    tokens[NIGHT_BAND_STRIPE_TOKENS.openTool] = entry.stripes.tool;
  }
  Object.assign(tokens, derived.overrides[reference][id]);
  if (expansion?.wallpaperZone === 'right') {
    const actualGround: Readonly<Record<string, string>> = derived.overrides.mirror[id];
    for (const role of Object.values(WALLPAPER_COLOUR_TOKENS)) {
      const value = actualGround[role];
      if (value !== undefined) tokens[role] = value;
    }
  }
  Object.assign(tokens, applyCoreConsumerBindings(layout, id, tokens));
  Object.assign(tokens, applyMopCoreConsumerBindings(layout, id, tokens));
  if (layout === 'stage-cues') {
    const approvedRows: Readonly<Partial<Record<CoreCombinationId, string>>> = rowFills.fills;
    const fill = approvedRows[id];
    if (fill !== undefined) {
      const role = '--zone-middle-live-row';
      if (Object.hasOwn(tokens, role))
        throw new Error('A new row fill cannot replace a provided core value.');
      tokens[role] = opaque.parse(fill);
    }
  }
  Object.assign(tokens, applyStCoreConsumerBindings(layout, id, tokens));
  Object.assign(tokens, applyQrCoreConsumerBindings(layout, id, tokens));
  const manifest = combinationManifest(layout);
  if (Object.keys(tokens).some((role) => !manifest.roles.includes(role)))
    throw new Error('The published basis contains an unsupported role; no alias is substituted.');
  const ordered = Object.fromEntries(Object.entries(tokens).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return Object.freeze({
    layout,
    id,
    name: entry.name,
    base: entry.base,
    tokens: Object.freeze(ordered),
    complete: false,
    missingRoles: Object.freeze(manifest.roles.filter((role) => !Object.hasOwn(tokens, role))),
    stripes: Object.freeze(striped ? { ...entry.stripes } : {}),
  });
}
