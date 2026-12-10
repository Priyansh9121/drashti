import { z } from 'zod';
import type { Transition } from './model';

/** A PowerPoint transition that moves the whole slide, independently of the screen's Look. */
export interface DeckNativeTransition extends Transition {
  deckEffect: 'dissolve' | 'fade-black' | 'push' | 'wipe' | 'cover' | 'uncover' | 'zoom' | 'split';
  direction?: 'left' | 'right' | 'up' | 'down';
  /** Split only (alpha.28): its line, vertical (its edges move left and right) or horizontal. */
  orient?: 'vertical' | 'horizontal';
  /** Split only: its edges travel from the slide's edges in to the middle (PowerPoint's "In"); left out, out. */
  inward?: true;
  /** Set only on LIVE when Drashti’s transition plays over the original. */
  deckDurationMs?: number;
  over?: Transition;
}

export const deckNativeTransitionSchema: z.ZodType<DeckNativeTransition> = z.object({
  kind: z.enum(['dissolve', 'fade-black', 'slide', 'wipe', 'zoom-dissolve']),
  durationMs: z
    .number()
    .int()
    .positive()
    .max(24 * 3600 * 1000),
  deckEffect: z.enum(['dissolve', 'fade-black', 'push', 'wipe', 'cover', 'uncover', 'zoom', 'split']),
  direction: z.enum(['left', 'right', 'up', 'down']).optional(),
  orient: z.enum(['vertical', 'horizontal']).optional(),
  inward: z.literal(true).optional(),
});

export function isDeckNativeTransition(
  transition: Transition | undefined,
): transition is DeckNativeTransition {
  return transition !== undefined && 'deckEffect' in transition;
}
