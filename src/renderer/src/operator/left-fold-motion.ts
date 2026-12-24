import { useLayoutEffect, useRef, type RefObject } from 'react';
import { ANSWERS31, end31, MORPH31, play31 } from '../motion/answers31';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../motion/console-motion30';
import { flourish31 } from '../motion/showpiece31';
import { RAIL_WIDTH } from './ArrangementGrid';

const across = (x: number): string => `translateX(${String(x)}px)`;

/**
 * The column folds and opens as one pane that slides out from under the round key (alpha.31): the window is laid out once,
 * the slides have their room at once, and only the pane, its key and its words (or the rail's letters) go by transform and
 * opacity. Pressed again half-way it turns back from where it is. While anything is live, for a key and without Lively it
 * is simply there.
 */
export function useLeftFoldMotion(column: RefObject<HTMLElement | null>, folded: boolean): void {
  const was = useRef(folded);
  const ends = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const pane = column.current;
    if (was.current === folded || !pane) return;
    was.current = folded;
    // The keyboard was in the list that is no longer seen: the key that opens it has it now.
    if (folded && pane.contains(pane.ownerDocument.activeElement))
      pane.ownerDocument.querySelector<HTMLElement>('[data-testid="left-fold"]')?.focus();
    const slot = pane.parentElement;
    const by = pane.offsetWidth - RAIL_WIDTH;
    const now = ends.current
      ? pane.getBoundingClientRect().left - (slot?.getBoundingClientRect().left ?? 0)
      : null;
    ends.current?.();
    if (slot && by > 0 && flourish31())
      ends.current = slidePane(pane, slot, folded, by, now ?? (folded ? 0 : -by));
  }, [column, folded]);
  useLayoutEffect(() => () => ends.current?.(), []);
}

/** `from`: how far left of its open place the pane is seen now. */
function slidePane(
  pane: HTMLElement,
  slot: HTMLElement,
  folded: boolean,
  by: number,
  from: number,
): () => void {
  const timing: KeyframeAnimationOptions = {
    duration: folded ? CONSOLE_MOTION30.page : CONSOLE_MOTION30.move,
    easing: CONSOLE_OUT30,
  };
  const rail = folded ? pane.nextElementSibling : null;
  const words = pane.querySelector('[data-left-column]');
  const key = slot.parentElement?.querySelector('[data-left-edge]');
  // The pane alone is the column's ground on its way: its slot shows what the slides stand on, and the rail lies over it.
  const ground = folded ? (rail as HTMLElement | null) : slot;
  if (ground) ground.style.background = folded ? 'var(--console-s1)' : 'transparent';
  const moves = [
    play31(
      pane,
      [
        { transform: across(from), visibility: 'visible' },
        { transform: folded ? across(-by) : 'none', visibility: 'visible' },
      ],
      timing,
      () => ground?.style.removeProperty('background'),
    ),
  ];
  if (key)
    moves.push(
      play31(key, [{ transform: across(folded ? by + from : from) }, { transform: 'none' }], timing),
    );
  if (rail) moves.push(play31(rail, [{ opacity: 0 }, { opacity: 1 }], timing));
  else if (words)
    moves.push(
      play31(
        words,
        [
          { opacity: 0, filter: `blur(${String(ANSWERS31.soft)}px)` },
          { opacity: 1, filter: 'blur(0px)' },
        ],
        {
          duration: ANSWERS31.words,
          easing: MORPH31,
        },
      ),
    );
  return () => moves.forEach(end31);
}
