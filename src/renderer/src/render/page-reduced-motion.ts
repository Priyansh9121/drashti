import { useSyncExternalStore } from 'react';
import { systemPrefersReducedMotion } from '../motion/policy';
import { subscribeReducedMotion } from '../motion/preference';

/** Whether the computer this page is on asks for less movement (never the operator window's own Motion choice). */
export const usePageReducedMotion = (): boolean =>
  useSyncExternalStore(subscribeReducedMotion, systemPrefersReducedMotion, () => false);
