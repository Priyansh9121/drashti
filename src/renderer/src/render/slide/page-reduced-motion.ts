import { useSyncExternalStore } from 'react';
import { subscribeReducedMotion, systemPrefersReducedMotion } from '../../motion/policy';

/** Whether the computer this page is on asks for less movement (never the operator window's own Motion choice). */
export const usePageReducedMotion = (): boolean =>
  useSyncExternalStore(subscribeReducedMotion, systemPrefersReducedMotion, () => false);
