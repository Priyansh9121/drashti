import type * as LowerThirdDrawing from './LowerThirdDrawing';
import { laterPiece } from '../later-piece';

/*
 * The lower third's drawing (LowerThirdDrawing.tsx: every motion, the templates' scenes, the Max volumes, the tiers'
 * table), a piece of its own rather than part of every page's start (later-piece.ts: the windows that show lower thirds
 * started with about 400 KB of it). A warm-up waits for it. Unit tests have it at once (vitest.config.ts,
 * lower-third-drawing-now.ts).
 */
export type LowerThirdDrawingModule = typeof LowerThirdDrawing;

export const {
  now: lowerThirdDrawingNow,
  on: onLowerThirdDrawing,
  load: loadLowerThirdDrawing,
  preload: preloadLowerThirdDrawingOnceDrawn,
  loadOnceDrawn: loadLowerThirdDrawingOnceDrawn,
  use: useLowerThirdDrawing,
} = laterPiece<LowerThirdDrawingModule>(() => import('./LowerThirdDrawing'));
