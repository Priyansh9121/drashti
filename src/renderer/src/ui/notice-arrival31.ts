import { useEffect, useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { arriveNotice31, settlePlace31 } from '../motion/notice31';

/**
 * A notice that arrives (its `data-motion`, ui/motion.ts) opens out of the pill round its icon (motion/notice31.ts)
 * where the window's motion is on, and as it did before where it is not. Before it is drawn. `arriving` says so for one
 * whose arrival was nothing but this.
 */
export function useNoticeArrival31(ref: RefObject<HTMLElement | null>, arriving?: string): void {
  useLayoutEffect(() => {
    const node = ref.current;
    if (arriving !== undefined) arriveNotice31(node);
    else if (node?.dataset['motion'] === 'notice' && arriveNotice31(node)) node.dataset['pill31'] = '';
  }, [ref, arriving]);
}

/** A place that opens with what it says: its notices are news only once it is open. `as` is what it shows now. */
export function usePlace31(ref: RefObject<HTMLElement | null>, as?: unknown): void {
  useEffect(() => {
    if (ref.current) settlePlace31(ref.current);
  }, [ref, as]);
}
