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
/** How long a warm-up that waits for the designs waits for frames at most (a window not yet shown draws none). */
const NO_FRAMES_MS = 1000;

/**
 * `run` once this page has drawn the frame it is drawing now (two frames on) and then is idle (IDLE_WAIT_MS at most);
 * with `noFramesMs`, also that long after asked should no frame come. Its cancel.
 */
function onceDrawnAndIdle(run: () => void, noFramesMs?: number): () => void {
  let gone = false;
  let first = 0;
  let second = 0;
  let idle: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    gone = true;
    cancelAnimationFrame(first);
    cancelAnimationFrame(second);
    if (idle !== null) cancelIdleCallback(idle);
    if (timer !== null) clearTimeout(timer);
  };
  const go = () => {
    if (gone) return;
    cancel();
    run();
  };
  first = requestAnimationFrame(() => {
    second = requestAnimationFrame(() => {
      if (typeof requestIdleCallback === 'function')
        // eslint-disable-next-line no-restricted-syntax -- only paces when the designs' chunk is asked for: no frame waits on it
        idle = requestIdleCallback(go, { timeout: IDLE_WAIT_MS });
      else go();
    });
  });
  // eslint-disable-next-line no-restricted-syntax -- only when frames never come: it starts a load, it decides no frame
  if (noFramesMs !== undefined) timer = setTimeout(go, noFramesMs);
  return cancel;
}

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
  return onceDrawnAndIdle(() => {
    void loadTemplateDesigns29().catch(() => undefined);
  });
}

/**
 * For the LIVE picture's warm-up (sc-pstart, the lead's ruling of 16 Dec): the designs asked for the same way, once the
 * operator window has drawn and is idle, never with its start, rather than as the warm-up mounts. Resolves once they
 * are loaded (or could not be), so the warm-up still has them before it draws its template scenes. In a window that
 * draws no frames (not yet shown) they are asked for NO_FRAMES_MS after at most. Already loading: that one load.
 */
export function loadTemplateDesignsOnceDrawn29(): Promise<void> {
  const done = (): Promise<void> =>
    loadTemplateDesigns29().then(
      () => undefined,
      () => undefined,
    );
  if (loading || typeof requestAnimationFrame !== 'function') return done();
  return new Promise((resolve) => {
    onceDrawnAndIdle(() => {
      void done().then(resolve);
    }, NO_FRAMES_MS);
  });
}
