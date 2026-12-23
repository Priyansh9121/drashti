import type { InterfaceMotion } from '../../../shared/appearance/appearances';

export type MotionMode = 'bold' | 'calm' | 'reduced';

/** Keep the existing persisted setting and bridge contract while presenting the UI29 names. */
export function motionModeFromInterface(value: string | undefined): MotionMode {
  return value === 'lively' ? 'bold' : value === 'off' ? 'reduced' : 'calm';
}

export function interfaceMotionFromMode(mode: MotionMode): InterfaceMotion {
  return mode === 'bold' ? 'lively' : mode === 'reduced' ? 'off' : 'calm';
}

export function systemPrefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Read at the point of use; a computer preference never overwrites the saved choice. */
export function readMotionMode(
  root?: { dataset: Record<string, string | undefined> },
  prefersReducedMotion = systemPrefersReducedMotion(),
): MotionMode {
  if (prefersReducedMotion) return 'reduced';
  const page = root ?? (typeof document === 'undefined' ? undefined : document.documentElement);
  return motionModeFromInterface(page?.dataset['interfaceMotion']);
}

export interface SlideMotionPolicy {
  mode: MotionMode;
  prefersReducedMotion?: boolean;
  kirtan?: boolean;
  /** For future word-by-word kinds in addition to the existing `words`. */
  wordByWord?: boolean;
  requiresKirtan?: boolean;
}

/**
 * Pure selection only: audience renderers remain the sole writers of their frame styles. Calm, like Reduced, draws a
 * Fade (alpha.29's final Calm policy). A slide change a volunteer chose is asked for as Bold on a Calm screen since
 * alpha.31 (render/catalogue-motion.ts playsAsChosen31).
 */
export function resolveSlideMotion<Kind extends string>(
  requested: Kind,
  policy: SlideMotionPolicy,
): Kind | 'dissolve' | 'focus-pull' | 'lines' {
  if (policy.prefersReducedMotion || policy.mode === 'reduced' || policy.mode === 'calm') return 'dissolve';
  if (policy.kirtan && (policy.wordByWord || requested === 'words' || requested === 'crash-zoom'))
    return 'lines';
  if (policy.requiresKirtan && !policy.kirtan) return 'focus-pull';
  return requested;
}

/** Resolve on the actual zone; inherited theme tokens remain the colour authority. */
export function motionColour(element: Element, token: `--${string}`): string {
  return getComputedStyle(element).getPropertyValue(token).trim();
}
