import type { Movement } from '../../../shared/looks';
import type { TransitionKind } from '../../../shared/model';
import { resolveSlideMotion } from '../motion/policy';

export interface CatalogueMotionPolicy {
  /** Existing per-group design choice, independent of the operator window's comfort preference. */
  movement: Movement;
  /** The output page's own matchMedia result. */
  prefersReducedMotion?: boolean;
  kirtan?: boolean;
  sharedRefrain?: boolean;
}

/** Adapt the shared pure policy to the additive catalogue, keeping legacy frame functions unchanged. */
export function resolveTransitionKind(
  requested: TransitionKind,
  policy: CatalogueMotionPolicy,
): TransitionKind {
  const resolved = resolveSlideMotion(requested, {
    mode: policy.movement,
    prefersReducedMotion: policy.prefersReducedMotion,
    kirtan: policy.kirtan,
    wordByWord: requested === 'word-rise',
    requiresKirtan: requested === 'refrain-hold',
  });
  if (
    resolved === 'lines' &&
    (requested === 'words' || requested === 'word-rise' || requested === 'crash-zoom')
  )
    return 'line-cascade';
  if (resolved === 'refrain-hold' && !policy.sharedRefrain) return 'focus-pull';
  return resolved;
}
