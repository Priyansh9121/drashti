import type { BigMoment30 } from '../../../../../shared/wallpapers/big-moments';
import type { HallMove } from '../../../../../shared/slides/hall-moves';
import { createGoldDustBackend30 } from './gold-dust';
import { createHallMoveBackend } from '../hall-moves';
import doorLeaf from '../rendered-pictures/door-leaf.webp';
import { createLetterPortalBackend30 } from './letter-portal';
import { createLineDrawingBackend30 } from './line-drawing';
import type { OutputEffectBackend } from './output-effect-session';
import { createPhotoTunnelBackend30 } from './photo-tunnel';
import { createThroughUniversesBackend } from './through-universes';
import { createWhirlwindBackend31 } from './whirlwind';

const hallMove = (canvas: HTMLCanvasElement) => createHallMoveBackend(canvas, doorLeaf);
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
  liquid: hallMove,
  'fluted-glass': hallMove,
  'ink-in-water': hallMove,
  lens: hallMove,
  'silk-curtain': hallMove,
  'mandir-doors': hallMove,
  dawn: hallMove,
  'barn-doors-v': hallMove,
  'zoom-through': hallMove,
};
/** The worlds of Through the universes, made ready beside its code (big-moment-ahead.ts). */
export { hearUniversesLost, holdUniverses, letGoUniverses } from '../../timer-shows/universes/universes-gl';
/** Each change that the chip draws, drawn once before it is wanted (the same). */
export { changesAhead } from '../../warm-up/changes-ahead';
export { allStands, whenStill } from '../../warm-up/when-still';
