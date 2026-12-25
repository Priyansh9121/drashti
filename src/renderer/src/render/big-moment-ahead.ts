import { useEffect, useRef } from 'react';
import type { UpNext } from '../../../shared/engine/state';
import type { ChipChange } from '../../../shared/phase2-transition-registry';
import type { Size } from '../../../shared/scaling';
import { bigMoments } from './big-moments-load';
import { useEffectsChip } from './capability';
import { onceDrawnAndIdle } from './once-drawn-idle';
import { usePageReducedMotion } from './page-reduced-motion';
import { loadThreeBackends } from './three-effects';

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

/** The changes that the chip draws, each drawn once while the show stands still (changes-ahead.ts). Its cancel. */
export function chipChangesAhead(aspect: number, used: () => readonly ChipChange[]): () => void {
  let gone = false;
  let cancel = (): void => undefined;
  const stop = onceDrawnAndIdle(() => {
    Promise.all([bigMoments.load(), loadThreeBackends()]).then(
      ([{ changesAhead, whenStill }, { createOutputEffectBackend }]) => {
        if (!gone) cancel = whenStill(changesAhead(aspect, used, createOutputEffectBackend));
      },
      () => undefined,
    );
  });
  return () => {
    gone = true;
    stop();
    cancel();
  };
}

/** What a page has ready before Next is pressed: each change that the chip draws, and the worlds while Next has them. */
export function useBigMomentsAhead(next: UpNext | null, canvas: Size): void {
  const reduced = usePageReducedMotion();
  const plays = useEffectsChip() && !reduced;
  const wanted = comesThroughUniverses(next) && plays;
  const aspect = canvas.width / canvas.height;
  const used = useRef<readonly ChipChange[]>([]);
  useEffect(() => {
    used.current = (next?.kind === 'slide' ? next.chipChanges : undefined) ?? [];
  }, [next]);
  useEffect(() => (plays ? chipChangesAhead(aspect, () => used.current) : undefined), [plays, aspect]);
  useEffect(() => (wanted ? worldsAhead() : undefined), [wanted]);
}
