import { useEffect } from 'react';
import type { UpNext } from '../../../shared/engine/state';
import { bigMoments } from './big-moments-load';
import { useEffectsChip } from './capability';
import { onceDrawnAndIdle } from './once-drawn-idle';
import { usePageReducedMotion } from './page-reduced-motion';

/*
 * Through the universes (alpha.31) is drawn with worlds that take a moment to make: a drawing surface, its programs and
 * its pictures (timer-shows/universes-gl.ts). A press never waits for them: a hall screen and the stream make them while
 * the slide that Next shows comes with it, as they load that slide's pictures, a little at a time.
 */

/** A slide that is just coming on goes first: how soon it is looked at again. */
const AGAIN_MS = 300;
/** How long they stay once Next shows another change: the one just begun draws with them, and Back may come. */
const KEPT_MS = 20_000;

/** Makes the worlds ready once this page has nothing better to do. What it gives back lets them go again, in a while. */
export function worldsAhead(): () => void {
  let gone = false;
  let letGo: (() => void) | null = null;
  let stop = (): void => undefined;
  const make = () => {
    if (document.querySelector('[data-transition]')) {
      // eslint-disable-next-line no-restricted-syntax -- when what nobody sees yet is made: it decides no frame
      const again = setTimeout(make, AGAIN_MS);
      stop = () => {
        clearTimeout(again);
      };
      return;
    }
    bigMoments.load().then(
      ({ holdUniverses, letGoUniverses }) => {
        if (gone) return;
        letGo = letGoUniverses;
        // Its page says when they are made: from then on Next brings the change itself, and no Fade in its place.
        void holdUniverses().then((here) => {
          if (here && !gone) document.documentElement.dataset['worlds'] = 'ready';
        });
      },
      () => undefined,
    );
  };
  stop = onceDrawnAndIdle(make);
  return () => {
    gone = true;
    stop();
    delete document.documentElement.dataset['worlds'];
    // eslint-disable-next-line no-restricted-syntax -- when what nobody sees any more is let go: it decides no frame
    if (letGo) setTimeout(letGo, KEPT_MS);
  };
}

/** Whether what Next shows comes with it: as the engine says, or a deck's slide or its step by a change of its own. */
export function comesThroughUniverses(next: UpNext | null): boolean {
  if (next?.kind !== 'slide') return false;
  const { deck } = next.slide;
  const own = next.step ? deck?.stepTransitions?.[next.step] : deck?.drashti;
  return next.universes === true || own?.transition.kind === 'universes';
}

export function useWorldsAhead(next: UpNext | null): void {
  const reduced = usePageReducedMotion();
  const chip = useEffectsChip();
  const wanted = comesThroughUniverses(next) && chip && !reduced;
  useEffect(() => (wanted ? worldsAhead() : undefined), [wanted]);
}
