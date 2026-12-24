import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { isQuietFocus } from './quiet-focus';
import { boxOf, DELAY_MS, GRACE_MS, within } from './Tooltip';
import { arriveTransient, leaveTransient } from './transient-motion';
import './glide-tip.css';

/** Between a row and its tip. */
const GAP = 10;

/** Which row it stands beside, and what brought it there. */
interface Beside {
  readonly row: HTMLElement;
  readonly keys: boolean;
}

/**
 * The one name tip of a column of icons (alpha.31, the owner's film of a glass side panel, 25 Dec): it stands beside the
 * row pointed at and glides on to the next, its words changing on the way, instead of a tip a row that opens and shuts.
 * A row has one by its `data-tip`: those words, or what `say` makes of the row.
 *
 * As every tip (Tooltip.tsx): a moment after the pointer rests, at once for the keyboard; gone with Escape, a press and
 * leaving; it can be rested on and lets every press through. It only repeats what its rows are called and described by,
 * so a screen reader is not told it again. For a key it stands at the next row at once.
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
  const [beside, setBeside] = useState<Beside | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const shown = beside !== null;

  useEffect(() => {
    const column = list.current;
    if (!column) return;
    let at: Beside | null = null;
    let timer: number | undefined;
    let goes = false;
    /** The row last pressed: it says nothing more until the pointer has been elsewhere. */
    let pressed: HTMLElement | null = null;
    const rowOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null;
    const wait = () => {
      window.clearTimeout(timer);
      goes = false;
    };
    const to = (next: Beside | null) => {
      wait();
      if (at && !next) leaveTransient(tip.current, 'pop');
      at = next;
      setBeside(next);
    };
    const over = (event: PointerEvent) => {
      const row = rowOf(event.target);
      if (!row || row === pressed || event.pointerType === 'touch') return;
      pressed = null;
      if (at?.row === row) wait();
      else if (at) to({ row, keys: false });
      else {
        wait();
        timer = window.setTimeout(() => {
          if (row.matches(':hover')) to({ row, keys: false });
        }, DELAY_MS);
      }
    };
    const out = (event: PointerEvent) => {
      if (event.relatedTarget instanceof Node && column.contains(event.relatedTarget)) return;
      pressed = null;
      if (!at) wait();
    };
    const move = (event: PointerEvent) => {
      if (!at || at.keys) return;
      const box = boxOf(tip.current);
      const on =
        (event.target instanceof Node && column.contains(event.target)) ||
        (box !== null && within(box, event.clientX, event.clientY));
      if (on) wait();
      else if (!goes) {
        goes = true;
        timer = window.setTimeout(() => {
          to(null);
        }, GRACE_MS);
      }
    };
    const gone = () => {
      to(null);
    };
    const down = (event: PointerEvent) => {
      pressed = rowOf(event.target);
      gone();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && at) gone();
    };
    const focus = (event: FocusEvent) => {
      const row = rowOf(event.target);
      if (row?.matches(':focus-visible') && !isQuietFocus(row)) to({ row, keys: true });
    };
    const quiet = { capture: true, passive: true };
    column.addEventListener('pointerover', over);
    column.addEventListener('pointerout', out);
    column.addEventListener('focusin', focus);
    column.addEventListener('focusout', gone);
    column.addEventListener('scroll', gone, quiet);
    window.addEventListener('pointermove', move, quiet);
    window.addEventListener('pointerdown', down, quiet);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', gone);
    return () => {
      window.clearTimeout(timer);
      column.removeEventListener('pointerover', over);
      column.removeEventListener('pointerout', out);
      column.removeEventListener('focusin', focus);
      column.removeEventListener('focusout', gone);
      column.removeEventListener('scroll', gone, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', gone);
    };
  }, [list]);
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
