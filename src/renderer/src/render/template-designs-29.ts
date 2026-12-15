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

/** How long the designs wait for an idle moment at most, on a page that is never idle (as render/studio-fonts.ts). */
const IDLE_WAIT_MS = 200;

/**
 * The designs, loaded once this page has drawn what it opened to draw (sc-pstart, the lead's ruling on sc-perfsets'
 * finding), in Drashti's own windows only: two frames on, then at an idle moment, as the studio's fonts are. Loaded on
 * first need instead, their 2.4 MB chunk loaded during the first template's own entrance on a screen whose warm-up had
 * not loaded them (sc-perfsets: the first row kept 73% of its frames, open-interval, and 76%, brass-sculpture). Never
 * with a page's start; where a warm-up runs, it has loaded them already (WarmUp.tsx warmTemplateDesigns29). Unwaited
 * for: a template asked for before then loads them itself, sharing this one load. For an effect: its cancel, should
 * the page go before.
 */
export function preloadTemplateDesignsOnceDrawn29(): () => void {
  if (loading || typeof requestAnimationFrame !== 'function' || typeof location === 'undefined')
    return () => undefined;
  if (location.protocol !== 'file:') return () => undefined;
  let gone = false;
  let idle: number | null = null;
  const load = () => {
    if (!gone) void loadTemplateDesigns29().catch(() => undefined);
  };
  let next = 0;
  const first = requestAnimationFrame(() => {
    next = requestAnimationFrame(() => {
      if (typeof requestIdleCallback === 'function')
        // eslint-disable-next-line no-restricted-syntax -- only paces an unwaited-for load: nothing drawn waits on it
        idle = requestIdleCallback(load, { timeout: IDLE_WAIT_MS });
      else load();
    });
  });
  return () => {
    gone = true;
    cancelAnimationFrame(first);
    cancelAnimationFrame(next);
    if (idle !== null) cancelIdleCallback(idle);
  };
}
