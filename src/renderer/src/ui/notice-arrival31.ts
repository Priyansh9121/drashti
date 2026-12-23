import { useEffect, useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { arriveNotice31, settlePlaces31 } from '../motion/notice31';

/**
 * A notice that arrives (its `data-motion`, ui/motion.ts) opens out of the pill round its icon (motion/notice31.ts)
 * where the window's motion is on, and as it did before where it is not. Before it is drawn.
 */
export function openFromPill31(node: HTMLElement | null): void {
  if (node?.dataset['motion'] === 'notice' && arriveNotice31(node)) node.removeAttribute('data-motion');
}
/** `arriving` says so for a notice whose arrival was nothing but this. */
export function useNoticeArrival31(ref: RefObject<HTMLElement | null>, arriving?: string): void {
  useLayoutEffect(() => {
    if (arriving === undefined) openFromPill31(ref.current);
    else arriveNotice31(ref.current);
  }, [ref, arriving]);
}

/** A place that opens with what it says: its notices are news only once it is open. */
export function usePlace31(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (ref.current) settlePlaces31([ref.current]);
  }, [ref]);
}
