import type { MovingNow } from '../../../shared/appearance/moving';

/** Hidden surfaces keep their compositor timelines paused; every other hold removes the decoration. */
export function liveSurfaceState(now: MovingNow): 'moving' | 'paused' | null {
  if (now === 'moving') return 'moving';
  return now === 'hidden' ? 'paused' : null;
}
