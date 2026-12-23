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
  /** No graphics chip, or a computer that draws slowly (render/capability.ts); the operator's LIVE says it too. */
  weak?: boolean;
  /** A failed CPU surface does not disable other reworks; GPU loss separately selects the Max Fade paths. */
  failedKinds?: readonly Phase2TransitionKind[];
  /** Full slides only; key/fill and lower-third slide styles retain Fade. */
  fullSlide?: boolean;
}

/**
 * What a change's drawing failed for. 'slide': these two slides' pictures could not be taken (a slide with a video).
 * 'kind': this change, on this page. 'chip': every change the graphics chip draws.
 */
export type EffectFailure = 'slide' | 'kind' | 'chip';
export interface EffectFailures {
  gpu: boolean;
  kinds: readonly Phase2TransitionKind[];
  /** The slide coming on, whose own change is a Fade; the next slide's is what it asks for again. */
  slide?: { key: string | null; kind: Phase2TransitionKind };
}
export function effectFailed(
  old: EffectFailures,
  kind: Phase2TransitionKind,
  what: EffectFailure,
  key: string | null,
): EffectFailures {
  if (what === 'slide') return { ...old, slide: { key, kind } };
  return {
    ...old,
    gpu: old.gpu || what === 'chip',
    kinds: old.kinds.includes(kind) ? old.kinds : [...old.kinds, kind],
  };
}
/** The changes that are Fades as the slide `key` comes on. */
export const failedKindsAt = (
  { kinds, slide }: EffectFailures,
  key: string | null,
): readonly Phase2TransitionKind[] => (slide?.key === key ? [...kinds, slide.kind] : kinds);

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
  // Chosen by a volunteer, it plays on a Calm screen too. Slides in another style keep Fade, and so does a weak computer
  // (the lead, 23 Dec, by the owner's "the app shouldn't lag"): it moves and cuts whole slides at every frame.
  if (requested === 'curved-reveal')
    return policy.prefersReducedMotion || policy.fullSlide === false || policy.weak ? 'dissolve' : requested;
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
