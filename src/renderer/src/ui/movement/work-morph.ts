import { workProgress30 } from '../../motion/console/console-motion';
export function workPercent30(state: 'idle' | 'busy' | 'done' | undefined, progress?: number): string | null {
  if (state !== 'busy' && state !== 'done') return null;
  const real = workProgress30(state, progress);
  return real === undefined ? null : `${Math.round(real * 100)}%`;
}
