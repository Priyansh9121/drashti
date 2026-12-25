import { z } from 'zod';
import type { Transition } from '../slides/model';

/** A PowerPoint transition that moves the whole slide, independently of the screen's Look. */
export interface DeckNativeTransition extends Transition {
  deckEffect: 'dissolve' | 'fade-black' | 'push' | 'wipe' | 'cover' | 'uncover' | 'zoom' | 'split' | 'morph';
  direction?: 'left' | 'right' | 'up' | 'down';
  /** Split only (alpha.28): its line, vertical (its edges move left and right) or horizontal. */
  orient?: 'vertical' | 'horizontal';
  /** Split only: its edges travel from the slide's edges in to the middle (PowerPoint's "In"); left out, out. */
  inward?: true;
  /**
   * Morph only (alpha.28): what it pairs, object by object (PowerPoint's own "Objects"), or by word or by letter
   * (shared/decks/deck-morph.ts).
   */
  morph?: 'object' | 'word' | 'char';
  /** Set only on LIVE when Drashti’s transition plays over the original. */
  deckDurationMs?: number;
  over?: Transition;
}

const KINDS = ['dissolve', 'fade-black', 'slide', 'wipe', 'zoom-dissolve'] as const;
const EFFECTS = [
  'dissolve',
  'fade-black',
  'push',
  'wipe',
  'cover',
  'uncover',
  'zoom',
  'split',
  'morph',
] as const;

/** A deck's own change of a kind only a later Drashti has. */
export function isLaterDeckTransition(t: { kind?: unknown; deckEffect?: unknown }): boolean {
  const later = (value: unknown, known: readonly string[]) =>
    typeof value === 'string' && !known.includes(value);
  return later(t.kind, KINDS) || later(t.deckEffect, EFFECTS);
}

export const deckNativeTransitionSchema: z.ZodType<DeckNativeTransition> = z.object({
  kind: z.enum(KINDS),
  durationMs: z
    .number()
    .int()
    .positive()
    .max(24 * 3600 * 1000),
  deckEffect: z.enum(EFFECTS),
  direction: z.enum(['left', 'right', 'up', 'down']).optional(),
  orient: z.enum(['vertical', 'horizontal']).optional(),
  inward: z.literal(true).optional(),
  morph: z.enum(['object', 'word', 'char']).optional(),
});

export function isDeckNativeTransition(
  transition: Transition | undefined,
): transition is DeckNativeTransition {
  return transition !== undefined && 'deckEffect' in transition;
}
