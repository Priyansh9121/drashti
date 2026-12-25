import { laterPiece } from '../../later-piece';

/**
 * What draws the Big moments (big-moment-backends.ts), a piece of its own: the hall, the stream, the stage, a node and
 * a phone started with 38 KB of it. Each page with a graphics chip asks for it once it has drawn and is idle
 * (SlideLayerView.tsx); a Big moment before it is there waits as while its pictures are taken.
 */
export const bigMoments = laterPiece(() => import('./big-moment-backends'));
