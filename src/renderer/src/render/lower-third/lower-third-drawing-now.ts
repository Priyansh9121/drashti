import * as MessageMotion from '../../../../shared/messages-and-timers/message-motion';
import * as LowerThirdDrawing from './LowerThirdDrawing';
import type * as Lazy from './lower-third-drawing-load';
import type * as LazyMotion from '../slide/message-motion-load';

/*
 * Unit tests only: vitest.config.ts gives this in place of lower-third-drawing-load.ts, so a test that draws a lower
 * third (or a Scene with one) has the drawing at once, as every one did before it was a chunk of its own; and of
 * message-motion-load.ts, for one that draws a hall message. The built pages load them as those files say;
 * render/lower-third/lower-third-drawing-load.test.ts and render/later-piece.test.ts test that.
 */
export type LowerThirdDrawingModule = Lazy.LowerThirdDrawingModule;

export const lowerThirdDrawingNow: typeof Lazy.lowerThirdDrawingNow = () => LowerThirdDrawing;
export const onLowerThirdDrawing: typeof Lazy.onLowerThirdDrawing = () => () => undefined;
export const loadLowerThirdDrawing: typeof Lazy.loadLowerThirdDrawing = () =>
  Promise.resolve(LowerThirdDrawing);
export const useLowerThirdDrawing: typeof Lazy.useLowerThirdDrawing = () => LowerThirdDrawing;
export const useMessageMotion: typeof LazyMotion.useMessageMotion = () => MessageMotion;
