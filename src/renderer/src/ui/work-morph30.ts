import { workProgress30 } from '../motion/console-motion30';
/** The sample's 40px face keeps 30px above and 2px below its eight-pixel bar. */
export const workBarInsets30 = (height: number) => ({
  top: height * 0.75,
  bottom: height * 0.05,
  bar: height * 0.2,
});
export function workPercent30(state: 'idle' | 'busy' | 'done' | undefined, progress?: number): string | null {
  if (state !== 'busy' && state !== 'done') return null;
  const real = workProgress30(state, progress);
  return real === undefined ? null : `${Math.round(real * 100)}%`;
}
