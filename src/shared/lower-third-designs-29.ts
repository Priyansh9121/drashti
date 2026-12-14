import type { TemplateCatalogueEntry29 } from './lower-third-template-types-29';
import { TEMPLATE_CATALOGUE_SOURCE_29 } from './lower-third-template-catalogue-source-29';
import { resolveLowerThirdTier } from './lower-third-tier-29';

/** Unmounted catalogue metadata. Importing it never imports scene/phase/GPU construction DATA. */
export const NEW_LOWER_THIRD_TEMPLATES_29: readonly TemplateCatalogueEntry29[] = Object.freeze(
  TEMPLATE_CATALOGUE_SOURCE_29.map((template) =>
    Object.freeze({
      ...template,
      tier: resolveLowerThirdTier(template.input).tier,
    }),
  ),
);
export const TEMPLATE_STYLE_IDS_29: readonly string[] = Object.freeze(
  NEW_LOWER_THIRD_TEMPLATES_29.map((template) => template.input.look.style),
);
