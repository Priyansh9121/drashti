import { supportsFlags } from 'motion-dom';

/** Set the lead-authorised Electron capability before any operator Motion call. */
export function prepareOperatorSpring(): void {
  // Electron Chromium supports linear(); avoid Motion's detached animation-based capability probe.
  supportsFlags['linearEasing'] = true;
}

/** Critically damped everyday motion: the owner's damping40 forbids overshoot. */
export const OPERATOR_SPRING = { mass: 1, stiffness: 400, damping: 40 } as const;
export const OPERATOR_SPRING_DURATION_MS = 500;
export const operatorSpringProgress = (p: number): number => {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const t = p * 10;
  return (1 - (1 + t) * Math.exp(-t)) / (1 - 11 * Math.exp(-10));
};
