import * as LowerThirdDrawing from './LowerThirdDrawing';
import type * as Lazy from './lower-third-drawing-load';

/*
 * Unit tests only: vitest.config.ts gives this in place of lower-third-drawing-load.ts, so a test that draws a lower
 * third (or a Scene with one) has the drawing at once, as every one did before it was a chunk of its own. The built
 * pages load it as that file says; render/lower-third-drawing-load.test.ts tests that.
 */
export type LowerThirdDrawingModule = Lazy.LowerThirdDrawingModule;

export const lowerThirdDrawingNow: typeof Lazy.lowerThirdDrawingNow = () => LowerThirdDrawing;
export const onLowerThirdDrawing: typeof Lazy.onLowerThirdDrawing = () => () => undefined;
export const loadLowerThirdDrawing: typeof Lazy.loadLowerThirdDrawing = () =>
  Promise.resolve(LowerThirdDrawing);
export const preloadLowerThirdDrawingOnceDrawn: typeof Lazy.preloadLowerThirdDrawingOnceDrawn = () =>
  undefined;
export const loadLowerThirdDrawingOnceDrawn: typeof Lazy.loadLowerThirdDrawingOnceDrawn = () =>
  Promise.resolve();
