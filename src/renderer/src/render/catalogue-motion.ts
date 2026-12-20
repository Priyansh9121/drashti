import { isBigMoment30, phase2Maximum30 } from '../../../shared/big-moments30';
import type { Movement } from '../../../shared/looks';
import type { TransitionKind } from '../../../shared/model';
import { resolveSlideMotion } from '../motion/policy';
import {
  isPhase2Transition,
  PHASE2_TRANSITIONS,
  type Phase2TransitionKind,
} from '../../../shared/phase2-transition-registry';
import { isAddedTransition } from '../../../shared/transition-registry';

export interface CatalogueMotionPolicy {
  /** Existing per-group design choice, independent of the operator window's comfort preference. */
  movement: Movement;
  /** The output page's own matchMedia result. */
  prefersReducedMotion?: boolean;
  kirtan?: boolean;
  sharedRefrain?: boolean;
  /** The actual output page's GPU availability, never the operator's comfort setting. */
  gpuAvailable?: boolean;
  /** A failed CPU surface does not disable other reworks; GPU loss separately selects the Max Fade paths. */
  failedKinds?: readonly Phase2TransitionKind[];
  /** Full slides only; key/fill and lower-third slide styles retain Fade. */
  fullSlide?: boolean;
}

/** Adapt the shared pure policy to the additive catalogue, keeping legacy frame functions unchanged. */
export function resolveTransitionKind(
  requested: TransitionKind,
  policy: CatalogueMotionPolicy,
): TransitionKind {
  if (isPhase2Transition(requested) && policy.failedKinds?.includes(requested)) return 'dissolve';
  if (isBigMoment30(requested)) {
    return policy.prefersReducedMotion || policy.gpuAvailable === false || policy.fullSlide === false
      ? 'dissolve'
      : requested;
  }
  if (isAddedTransition(requested) && (policy.prefersReducedMotion || policy.movement === 'calm')) {
    const phase2 = PHASE2_TRANSITIONS.find((item) => item.kind === requested);
    if (policy.prefersReducedMotion || phase2?.tier !== 'standard') return 'dissolve';
  }
  if (isPhase2Transition(requested)) {
    if (policy.prefersReducedMotion) return 'dissolve';
    const item = PHASE2_TRANSITIONS.find((candidate) => candidate.kind === requested);
    if (
      item &&
      ('shader' in item || 'scene' in item || 'nativeEffect' in item) &&
      policy.gpuAvailable === false
    )
      return 'dissolve';
    if (policy.movement === 'calm' && item?.tier !== 'standard') return 'dissolve';
    if (policy.kirtan && ['words-drift', 'letters-rise', 'typewriter'].includes(requested))
      return 'lines-settle';
    return requested;
  }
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

/**
 * What a slide layer draws for the transition asked of it: its kind and its length (ms), as the policy above resolves
 * them. The layer runs its fade for this length and shows it on itself (data-transition-ms): one value for both.
 */
export function drawnSlideTransition(input: {
  /** A transition is running (the layer has a fade). */
  fading: boolean;
  requested: TransitionKind;
  requestedMs: number;
  /** A deck's own transition: drawn as the deck has it. */
  native: boolean;
  /** The slide coming in is a kirtan's. */
  kirtan: boolean | undefined;
  policy: Omit<CatalogueMotionPolicy, 'kirtan'> & { prefersReducedMotion: boolean };
}): { kind: TransitionKind; ms: number } {
  const { fading, requested, requestedMs, native, kirtan, policy } = input;
  const cataloguePolicy =
    isAddedTransition(requested) || policy.prefersReducedMotion || (requested === 'words' && kirtan === true);
  const kind =
    fading && !native && requested !== 'cut' && cataloguePolicy
      ? resolveTransitionKind(requested, { ...policy, kirtan })
      : requested;
  return { kind, ms: native ? requestedMs : resolveTransitionDuration(requested, kind, requestedMs) };
}

/** The approved fallback is the existing500ms Fade. Legacy saved durations remain untouched. */
export function resolveTransitionDuration(
  requested: TransitionKind,
  resolved: TransitionKind,
  durationMs: number,
): number {
  if (isAddedTransition(requested) && resolved === 'dissolve') return 500;
  return isPhase2Transition(requested)
    ? Math.min(phase2Maximum30(requested), Math.max(300, durationMs))
    : durationMs;
}
