import { useEffect, useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { arriveNotice31, settlePlace31 } from '../../motion/notices/notice';
import { takePlace31 } from '../../motion/notices/notice-order';

/**
 * A notice that arrives (its `data-motion`, ui/movement/motion.ts) opens out of the pill round its icon (motion/notices/notice.ts)
 * where the window's motion is on, and as it did before where it is not. Before it is drawn. `arriving` says so for one
 * whose arrival was nothing but this.
 */
export function useNoticeArrival31(ref: RefObject<HTMLElement | null>, arriving?: string): void {
  useLayoutEffect(() => {
    const node = ref.current;
    takePlace31(node);
    if (arriving !== undefined) arriveNotice31(node);
    else if (node?.dataset['motion'] === 'notice') {
      // Said before it is measured: the arrival it had moves its icon, and the pill is drawn round where that rests.
      node.dataset['pill31'] = '';
      if (!arriveNotice31(node)) delete node.dataset['pill31'];
    }
  }, [ref, arriving]);
}

/** A place that opens with what it says: its notices are news only once it is open. `as` is what it shows now. */
export function usePlace31(ref: RefObject<HTMLElement | null>, as?: unknown): void {
  useEffect(() => {
    if (ref.current) settlePlace31(ref.current);
  }, [ref, as]);
}
