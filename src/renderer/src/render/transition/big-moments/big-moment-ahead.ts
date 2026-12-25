import { useEffect, useRef } from 'react';
import type { UpNext } from '../../../../../shared/engine/state';
import {
  type ChangeAhead,
  type ChipChange,
  isChipChange,
} from '../../../../../shared/decks/phase2-transition-registry';
import type { Size } from '../../../../../shared/screens/scaling';
import { bigMoments } from './big-moments-load';
import { useEffectsChip } from '../../warm-up/capability';
import { usePointedChanges } from '../../video/start/clips-ahead';
import { onceDrawnAndIdle } from '../../warm-up/once-drawn-idle';
import { usePageReducedMotion } from '../../slide/page-reduced-motion';
import { loadThreeBackends } from './three-effects';
import type { Ahead } from '../../warm-up/when-still';

/*
 * Through the universes (alpha.31) is drawn with worlds that take a moment to make: a drawing surface, its programs and
 * its pictures (timer-shows/universes/universes-gl.ts). A press never waits for them: a hall screen and the stream make them ahead,
 * a little at a time. While Next itself comes with it, at once, whatever plays; for a slide that is only in what is live
 * or open, once nothing of the show moves on any screen, as all that a graphics chip makes for the first time.
 */

/** How long they stay once nothing has them any more: the change just begun draws with them, and Back may come. */
const KEPT_MS = 20_000;

export interface WorldsAhead {
  /** Next has come to it: they are made at once, if they are not there. */
  hurry: () => void;
  /** Lets them go again, in a while. */
  stop: () => void;
}
/** Makes the worlds ready, and keeps them until it is stopped. `soon`: whether what Next shows comes with them. */
export function worldsAhead(soon: () => boolean): WorldsAhead {
  let gone = false;
  let letGo: (() => void) | null = null;
  let cancel = (): void => undefined;
  let hurry = (): void => undefined;
  const stop = onceDrawnAndIdle(() => {
    bigMoments.load().then(
      ({ allStands, hearUniversesLost, holdUniverses, letGoUniverses, whenStill }) => {
        if (gone) return;
        let there = false;
        const ahead: Ahead = {
          chip: true,
          now: () => soon() || allStands(),
          turn: () => {
            if (!letGo) {
              letGo = letGoUniverses;
              void holdUniverses().then((here) => {
                there = true;
                // Its page says when they are made: from then on a press brings the change itself, and no Fade.
                if (here && !gone) document.documentElement.dataset['worlds'] = 'ready';
              });
            }
            // Nothing else is begun on the chip meanwhile.
            return there ? 'none' : 'more';
          },
        };
        hurry = () => {
          if (!letGo) cancel = whenStill(ahead);
        };
        hurry();
        hearUniversesLost(() => {
          if (gone) return;
          delete document.documentElement.dataset['worlds'];
          letGo?.();
          letGo = null;
          there = false;
          hurry();
        });
      },
      () => undefined,
    );
  });
  return {
    hurry: () => {
      hurry();
    },
    stop: () => {
      gone = true;
      stop();
      cancel();
      delete document.documentElement.dataset['worlds'];
      // eslint-disable-next-line no-restricted-syntax -- when what nobody sees any more is let go: it decides no frame
      if (letGo) setTimeout(letGo, KEPT_MS);
    },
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

const NONE: readonly ChangeAhead[] = [];

/**
 * What a page has ready before it is wanted: the changes that the chip draws, and the worlds, while the presentation
 * that Next is in, or one that is open in the operator's window, has them.
 */
export function useBigMomentsAhead(next: UpNext | null, canvas: Size): void {
  const reduced = usePageReducedMotion();
  const plays = useEffectsChip() && !reduced;
  const inNext = (next?.kind === 'slide' ? next.chipChanges : undefined) ?? NONE;
  const open = usePointedChanges();
  const soon = plays && comesThroughUniverses(next);
  const worlds = soon || (plays && (inNext.includes('universes') || open.includes('universes')));
  const aspect = canvas.width / canvas.height;
  const used = useRef<readonly ChipChange[]>([]);
  useEffect(() => {
    used.current = [...inNext, ...open].filter(isChipChange);
  }, [inNext, open]);
  useEffect(() => (plays ? chipChangesAhead(aspect, () => used.current) : undefined), [plays, aspect]);
  const nextHasThem = useRef(false);
  const ahead = useRef<WorldsAhead | null>(null);
  useEffect(() => {
    nextHasThem.current = soon;
    if (soon) ahead.current?.hurry();
  }, [soon]);
  useEffect(() => {
    if (!worlds) return;
    const making = (ahead.current = worldsAhead(() => nextHasThem.current));
    return () => {
      ahead.current = null;
      making.stop();
    };
  }, [worlds]);
}
