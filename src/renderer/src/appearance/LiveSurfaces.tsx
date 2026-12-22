import { useLayoutEffect } from 'react';
import { useLookMoving } from './LookMotion';
import { liveSurfaceState } from './live-surface-motion';
import '../styles/live-surfaces.css';

/**
 * Operator decoration only. The stylesheet lights the existing ground and panel headings with pseudo-elements;
 * no control, word or ancestor moves. It uses the same motion holds as the header, and pauses hidden timelines.
 */
export function LiveSurfaces() {
  const { now, look } = useLookMoving();
  // A shiny colour's light is behind the window or over its bar, never on its surfaces too.
  const state = look.some((kind) => kind === 'light' || kind === 'sweep') ? null : liveSurfaceState(now);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (state) root.dataset['liveSurfaces'] = state;
    else delete root.dataset['liveSurfaces'];
    return () => {
      delete root.dataset['liveSurfaces'];
    };
  }, [state]);
  return null;
}
