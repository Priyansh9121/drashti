import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { type PointedRules, usePointedRow } from './pointed-row';
import { DELAY_MS } from './Tooltip';
import { arriveTransient, leaveTransient } from './transient-motion';
import './glide-tip.css';

/** Between a row and its tip; half as high as a tip is, with a pixel or two to spare; and as wide as one can be. */
const GAP = 10;
const HALF = 15;
const WIDE = 260;

/** The height nearest to `y` at which a tip lies over none of these. */
export function clearOf(y: number, over: readonly Pick<DOMRect, 'top' | 'height'>[]): number {
  const free = (at: number) =>
    over.every(({ top, height }) => at + HALF <= top || at - HALF >= top + height);
  return (
    [y, ...over.flatMap(({ top, height }) => [top - HALF, top + height + HALF])]
      .filter(free)
      .sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0] ?? y
  );
}

const TIPS: PointedRules = {
  rows: '[data-tip]',
  rest: () => DELAY_MS,
  byKey: true,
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
  keepsOff,
}: {
  list: RefObject<HTMLElement | null>;
  /** Which side of the column it stands on. */
  side: 'left' | 'right';
  say?: (row: HTMLElement) => ReactNode;
  /** What it never lies over, though it lets a press through: a selector. It stands a little higher or lower there. */
  keepsOff?: string;
}) {
  const tip = useRef<HTMLDivElement>(null);
  const beside = usePointedRow(list, tip, TIPS);
  const shown = beside !== null;
  useEffect(() => {
    if (shown) arriveTransient(tip.current, 'pop');
  }, [shown]);

  if (!beside?.row.isConnected) return null;
  const box = beside.row.getBoundingClientRect();
  const [from, to] = side === 'left' ? [box.left - GAP - WIDE, box.left] : [box.right, box.right + GAP + WIDE];
  const over = [...(keepsOff ? document.querySelectorAll(keepsOff) : [])]
    .map((one) => one.getBoundingClientRect())
    .filter((one) => one.width > 0 && one.left < to && one.right > from);
  const words = say ? say(beside.row) : beside.row.dataset['tip'];
  return createPortal(
    <div
      className="glide-tip"
      data-side={side}
      style={{
        transform: `translateY(${String(clearOf(box.top + box.height / 2, over))}px)`,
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
