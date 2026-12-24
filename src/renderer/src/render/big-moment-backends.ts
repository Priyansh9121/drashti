import type { BigMoment30 } from '../../../shared/big-moments30';
import { createGoldDustBackend30 } from './gold-dust30';
import { createLetterPortalBackend30 } from './letter-portal30';
import { createLineDrawingBackend30 } from './line-drawing30';
import type { OutputEffectBackend } from './output-effect-session';
import { createPhotoTunnelBackend30 } from './photo-tunnel30';
import { createThroughUniversesBackend } from './through-universes';
import { createWhirlwindBackend31 } from './whirlwind31';

/** What draws each Big moment, in a piece of their own: big-moments-load.ts. */
export const BIG_MOMENT_BACKENDS: Readonly<
  Record<BigMoment30, (canvas: HTMLCanvasElement) => OutputEffectBackend>
> = {
  'gold-dust': createGoldDustBackend30,
  'photo-tunnel': createPhotoTunnelBackend30,
  'letter-portal': createLetterPortalBackend30,
  'line-drawing': createLineDrawingBackend30,
  whirlwind: createWhirlwindBackend31,
  universes: createThroughUniversesBackend,
};
/** The worlds of Through the universes, made ready beside its code (big-moment-ahead.ts). */
export { holdUniverses, letGoUniverses } from './timer-shows/universes-gl';
