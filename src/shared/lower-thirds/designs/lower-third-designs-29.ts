import type { TemplateCatalogueEntry29 } from '../templates/lower-third-template-types';
import { TEMPLATE_CATALOGUE_SOURCE_29 } from '../templates/lower-third-template-catalogue-source';
import { resolveLowerThirdTier } from '../lifecycle/lower-third-tier';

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

/** The same light identity projection for strict native schema/animation registration. */
export {
  TEMPLATE_REGISTRATIONS_29,
  TEMPLATE_STYLE_KEYS_29,
  TEMPLATE_ANIMATION_KEYS_29,
  isTemplateStyle29,
  isTemplateAnimation29,
  templateStyleName29,
} from '../templates/lower-third-template-registration';
export type {
  TemplateStyleId29,
  TemplateAnimationId29,
} from '../templates/lower-third-template-registration';
