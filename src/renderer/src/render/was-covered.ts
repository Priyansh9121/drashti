import { useState } from 'react';

/**
 * Whether the hall sees a cover (Black-out or the Wallpaper button) in this drawing, or did until it: for a layer that
 * follows a change in the same drawing. The engine takes a cover off in the very change that puts the next thing up
 * (alpha.31), so what was up before was hidden on purpose: it is never seen going out as the new one comes in.
 */
export function useWasCovered(covered: boolean): boolean {
  const [was, setWas] = useState(covered);
  if (was !== covered) setWas(covered);
  return was || covered;
}
