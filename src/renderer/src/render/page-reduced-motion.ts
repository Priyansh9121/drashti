import { useSyncExternalStore } from 'react';
import { systemPrefersReducedMotion } from '../motion/policy';

function subscribe(changed: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  query.addEventListener('change', changed);
  return () => {
    query.removeEventListener('change', changed);
  };
}

/** Whether the computer this page is on asks for less movement (never the operator window's own Motion choice). */
export const usePageReducedMotion = (): boolean =>
  useSyncExternalStore(subscribe, systemPrefersReducedMotion, () => false);
