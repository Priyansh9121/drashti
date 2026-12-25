import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { type PointedRules, usePointedRow } from '../lists/pointed-row';
import { DELAY_MS } from './Tooltip';
import { arriveTransient, leaveTransient } from '../movement/transient-motion';
import './glide-tip.css';

/** Between a row and its tip. */
const GAP = 10;

const TIPS: PointedRules = {
  rows: '[data-tip]',
  rest: () => DELAY_MS,
  byKey: true,
  stay: true,
  leaves: (tip, next) => {
    if (!next) leaveTransient(tip, 'pop');
  },
};

/**
 * The one name tip of a column of icons (alpha.31, the owner's film of a glass side panel, 25 Dec): it stands beside the
 * row pointed at and glides on to the next, its words changing on the way, instead of a tip a row that opens and shuts.
 * A row has one by its `data-tip`: those words, or what `say` makes of the row.
 *
 * It comes and goes as every tip (pointed-row.ts) and lets every press through. It only repeats what its rows are called
 * and described by, so a screen reader is not told it again. For a key it stands at the next row at once.
 */
export function GlideTip({
  list,
  side,
  say,
}: {
  list: RefObject<HTMLElement | null>;
  /** Which side of the column it stands on. */
  side: 'left' | 'right';
  say?: (row: HTMLElement) => ReactNode;
}) {
  const tip = useRef<HTMLDivElement>(null);
  const beside = usePointedRow(list, tip, TIPS);
  const shown = beside !== null;
  useEffect(() => {
    if (shown) arriveTransient(tip.current, 'pop');
  }, [shown]);

  if (!beside?.row.isConnected) return null;
  const box = beside.row.getBoundingClientRect();
  const words = say ? say(beside.row) : beside.row.dataset['tip'];
  return createPortal(
    <div
      className="glide-tip"
      data-side={side}
      style={{
        transform: `translateY(${String(box.top + box.height / 2)}px)`,
        ...(side === 'left' ? { right: window.innerWidth - box.left + GAP } : { left: box.right + GAP }),
      }}
    >
      <div
        ref={tip}
        role="tooltip"
        aria-hidden="true"
        data-opened-by={beside.keys ? 'keyboard' : 'pointer'}
        className="motionui-tooltip whitespace-nowrap rounded-md border border-line-strong bg-panel-3 px-2.5 py-1 text-xs text-fg shadow-overlay"
      >
        {words}
      </div>
    </div>,
    document.body,
  );
}
