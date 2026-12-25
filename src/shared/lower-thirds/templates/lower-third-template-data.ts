import type { TemplateDesign29 } from './lower-third-template-types';
import { TEMPLATE_SOURCES_29 } from './lower-third-template-source';
import { NEW_LOWER_THIRD_TEMPLATES_29 } from '../designs/lower-third-designs-29';
import { LOWER_THIRD_TIER_DATA_PINS_29 } from '../lifecycle/lower-third-tier-data';

export { NEW_LOWER_THIRD_TEMPLATES_29, TEMPLATE_STYLE_IDS_29 } from '../designs/lower-third-designs-29';

const CATALOGUE = new Map(NEW_LOWER_THIRD_TEMPLATES_29.map((template) => [template.id, template]));
/** Unmounted preparation. No style, animation, schema, gallery or drawing registration. */
export const TEMPLATE_DESIGNS_29: readonly TemplateDesign29[] = Object.freeze(
  TEMPLATE_SOURCES_29.map((source) => {
    const template = CATALOGUE.get(source.id);
    if (!template) throw new Error(`Missing lower-third catalogue source: ${source.id}`);
    return Object.freeze({ ...source, template });
  }),
);
/** Reuse the sole policy source pins; approval and feature validation remain separate. */
export const TEMPLATE_DATA_PINS_29 = LOWER_THIRD_TIER_DATA_PINS_29;
const BY_STYLE = new Map(TEMPLATE_DESIGNS_29.map((design) => [design.template.input.look.style, design]));
export function templateDesign29(style: unknown): TemplateDesign29 | undefined {
  return typeof style === 'string' ? BY_STYLE.get(style) : undefined;
}
