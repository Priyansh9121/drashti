import { phase2Maximum30 } from '../../../shared/big-moments30';
import { drawsWholeSlides } from '../../../shared/hall-moves';
import type { Movement } from '../../../shared/looks';
import type { TransitionKind } from '../../../shared/model';
import { resolveSlideMotion } from '../motion/policy';
import {
  isPhase2Transition,
  PHASE2_TRANSITIONS,
  type Phase2TransitionKind,
} from '../../../shared/phase2-transition-registry';
import { isAddedTransition, WORD_MOVES31 } from '../../../shared/transition-registry';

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

/**
 * Whether a change plays on a Calm screen because a volunteer chose it, drawn as a Bold screen draws it (alpha.31). It
 * keeps to Curved reveal's rules: a Fade with reduced motion, on a weak computer, and where slides are drawn as a lower
 * third. One the graphics chip draws (CHIP_MOVES) is a Fade where there is none to draw it, as in LIVE. A kirtan's
 * words never come word by word: there Word by word is Line cascade.
 */
export function playsAsChosen31(requested: TransitionKind, policy: CatalogueMotionPolicy): boolean {
  if (policy.movement !== 'calm' || policy.prefersReducedMotion || policy.weak || policy.fullSlide === false)
    return false;
  return WORD_MOVES31.includes(requested) || (requested === 'words' && policy.kirtan === true);
}

/** Adapt the shared pure policy to the additive catalogue, keeping legacy frame functions unchanged. */
export function resolveTransitionKind(
  requested: TransitionKind,
  asked: CatalogueMotionPolicy,
): TransitionKind {
  const policy: CatalogueMotionPolicy = playsAsChosen31(requested, asked)
    ? { ...asked, movement: 'bold' }
    : asked;
  if (isPhase2Transition(requested) && policy.failedKinds?.includes(requested)) return 'dissolve';
  if (drawsWholeSlides(requested)) {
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
  if (native) return { kind, ms: requestedMs };
  const ms = resolveTransitionDuration(requested, kind, requestedMs);
  if (kind === 'dissolve' || !playsAsChosen31(requested, { ...policy, kirtan })) return { kind, ms };
  // On a Calm screen the length of most was never seen (one saved at five seconds was the 500 ms Fade), and a Slow one
  // may ask a second and a half. Where one plays it is over in about a second, whatever was saved.
  return { kind, ms: Math.min(LONGEST_CHOSEN_MS31, isAddedTransition(requested) ? Math.max(300, ms) : ms) };
}

/** The longest a change runs that plays because it was chosen (the lead, 23 Dec: nothing over about a second). */
export const LONGEST_CHOSEN_MS31 = 1100;

/**
 * The Movement a slide layer draws its change by: its screen's, but Bold's where the change plays because it was chosen
 * (`drawn`, as drawnSlideTransition has it), so the hall draws exactly what a Bold screen always did. One that came down
 * to the Fade is the Calm Fade, and a deck's own Push or Wipe is the deck's.
 */
export function drawnMovement31(
  requested: TransitionKind,
  drawn: TransitionKind,
  native: boolean,
  policy: CatalogueMotionPolicy,
): Movement {
  return !native && drawn !== 'dissolve' && playsAsChosen31(requested, policy) ? 'bold' : policy.movement;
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
