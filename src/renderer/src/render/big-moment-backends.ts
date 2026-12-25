import type { BigMoment30 } from '../../../shared/big-moments30';
import type { HallMove } from '../../../shared/hall-moves';
import { createGoldDustBackend30 } from './gold-dust30';
import { createHallMoveBackend } from './hall-moves';
import { createLetterPortalBackend30 } from './letter-portal30';
import { createLineDrawingBackend30 } from './line-drawing30';
import type { OutputEffectBackend } from './output-effect-session';
import { createPhotoTunnelBackend30 } from './photo-tunnel30';
import { createThroughUniversesBackend } from './through-universes';
import { createWhirlwindBackend31 } from './whirlwind31';

/** What draws each Big moment and "Water, glass and light", in a piece of their own: big-moments-load.ts. */
export const BIG_MOMENT_BACKENDS: Readonly<
  Record<BigMoment30 | HallMove, (canvas: HTMLCanvasElement) => OutputEffectBackend>
> = {
  'gold-dust': createGoldDustBackend30,
  'photo-tunnel': createPhotoTunnelBackend30,
  'letter-portal': createLetterPortalBackend30,
  'line-drawing': createLineDrawingBackend30,
  whirlwind: createWhirlwindBackend31,
  universes: createThroughUniversesBackend,
  liquid: createHallMoveBackend,
  'fluted-glass': createHallMoveBackend,
  'ink-in-water': createHallMoveBackend,
  lens: createHallMoveBackend,
  'silk-curtain': createHallMoveBackend,
  dawn: createHallMoveBackend,
  'barn-doors-v': createHallMoveBackend,
  'zoom-through': createHallMoveBackend,
};
/** The worlds of Through the universes, made ready beside its code (big-moment-ahead.ts). */
export { holdUniverses, letGoUniverses } from './timer-shows/universes-gl';
/** Each change that the chip draws, drawn once before it is wanted (the same). */
export { changesAhead } from './changes-ahead';
export { allStands, whenStill } from './when-still';
