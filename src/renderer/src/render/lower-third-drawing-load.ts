import type * as LowerThirdDrawing from './LowerThirdDrawing';
import { loadOnceDrawnAndIdle, onceDrawnAndIdle } from './once-drawn-idle';

/*
 * The lower third's drawing (LowerThirdDrawing.tsx: every motion, the templates' scenes, the Max volumes, the tiers'
 * table), a chunk of its own rather than part of every page's start (sc-pstart, for the owner's older Intel Macs: the
 * windows that show lower thirds started with about 400 KB of it, tests/e2e/page-weight.spec.ts). Each page asks for it
 * once it has drawn and is idle, so it is there before the first Take; a page that has a lower third up as it opens
 * asks for it at once; a warm-up waits for it. Unit tests have it at once (vitest.config.ts,
 * lower-third-drawing-now.ts).
 */
export type LowerThirdDrawingModule = typeof LowerThirdDrawing;

let drawing: LowerThirdDrawingModule | null = null;
let loading: Promise<LowerThirdDrawingModule> | null = null;
let asked = false;
const heard = new Set<() => void>();

/** The drawing once loaded; null until then. */
export function lowerThirdDrawingNow(): LowerThirdDrawingModule | null {
  return drawing;
}

/** Called once the drawing has loaded. Its removal. */
export function onLowerThirdDrawing(listener: () => void): () => void {
  heard.add(listener);
  return () => {
    heard.delete(listener);
  };
}

/** Loads the drawing (once; every later call shares the first). One that fails is asked for again by the next call. */
export function loadLowerThirdDrawing(): Promise<LowerThirdDrawingModule> {
  loading ??= import('./LowerThirdDrawing').then(
    (module) => {
      drawing = module;
      for (const listener of [...heard]) listener();
      return module;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** The drawing asked for once this page has drawn and is idle (once a page; a later call does nothing). */
export function preloadLowerThirdDrawingOnceDrawn(): void {
  if (asked || loading || typeof requestAnimationFrame !== 'function') return;
  asked = true;
  onceDrawnAndIdle(() => {
    void loadLowerThirdDrawing().catch(() => {
      asked = false;
    });
  });
}

/**
 * For a warm-up that draws lower thirds: the drawing, asked for once the page has drawn and is idle; resolves once it
 * is loaded (or could not be).
 */
export function loadLowerThirdDrawingOnceDrawn(): Promise<void> {
  if (loading)
    return loading.then(
      () => undefined,
      () => undefined,
    );
  return loadOnceDrawnAndIdle(loadLowerThirdDrawing);
}
