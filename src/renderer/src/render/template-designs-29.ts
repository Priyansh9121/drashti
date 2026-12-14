import type { TemplateDesign29 } from '../../../shared/lower-third-template-types-29';

/*
 * The 200 template designs (alpha.29) for the screens, loaded once, on first need, as a chunk of their own: their
 * sources (shared/lower-third-template-source-29.ts, 4.6 MB) never weigh on a screen that shows no template.
 */
type Lookup = (style: unknown) => TemplateDesign29 | undefined;
let lookup: Lookup | null = null;
let loading: Promise<Lookup> | null = null;

/** Loads the designs (once; every later call shares the first), resolving to the lookup by style. */
export function loadTemplateDesigns29(): Promise<Lookup> {
  loading ??= import('../../../shared/lower-third-template-data-29').then((data) => {
    lookup = data.templateDesign29;
    return lookup;
  });
  return loading;
}

/** A template's design by its style once the designs are loaded; undefined until then, or for any other style. */
export function loadedTemplateDesign29(style: unknown): TemplateDesign29 | undefined {
  return lookup?.(style);
}
