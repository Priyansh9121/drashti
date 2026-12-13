/** Observe the computer preference without changing the operator's saved Motion choice. */
export function subscribeReducedMotion(changed: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  query.addEventListener('change', changed);
  return () => {
    query.removeEventListener('change', changed);
  };
}
