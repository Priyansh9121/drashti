import { cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Kbd } from './Kbd';
import { cx } from './cx';
import { arriveTransient, leaveTransient } from './transient-motion';

/*
 * A tooltip: shown on hover (after a moment) and on keyboard focus, hidden by
 * Esc, leaving, or a click. It never takes clicks itself. When it says more
 * than the thing's own label, it is linked to it (aria-describedby); for an
 * IconButton, whose label it repeats, it is not.
 */

const DELAY_MS = 450;

export function Tooltip({
  content,
  kbd,
  side = 'top',
  describes = true,
  onlyWhen,
  children,
}: {
  content: ReactNode;
  kbd?: string | undefined;
  side?: 'top' | 'bottom';
  /** Link it to the element for screen readers (false when it only repeats the element's label). */
  describes?: boolean;
  /**
   * Shown only while this holds: checked as it would show, and again as its element is resized while it is shown
   * (a button's words kept only where there is room, music/play-words.ts: its box changes as they go or come back).
   */
  onlyWhen?: () => boolean;
  children: ReactElement<{ 'aria-describedby'?: string }>;
}) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ x: number; y: number; below: boolean } | null>(null);
  // onlyWhen as its owner last rendered it, for the checks after the render that set them up.
  const holds = useRef(onlyWhen);
  useLayoutEffect(() => {
    holds.current = onlyWhen;
  });
  const watched = onlyWhen !== undefined;

  const clear = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const show = (now: boolean) => {
    clear();
    if (onlyWhen && !onlyWhen()) return;
    if (now) setOpen(true);
    else
      timer.current = window.setTimeout(() => {
        // The row can be resized in the moment before it shows.
        if (holds.current?.() !== false) setOpen(true);
      }, DELAY_MS);
  };
  const hide = useCallback(() => {
    clear();
    if (tip.current?.classList.contains('motionui-tooltip')) leaveTransient(tip.current, 'pop');
    setOpen(false);
    setPlace(null);
  }, [clear]);
  useEffect(() => clear, [clear]);
  useLayoutEffect(() => {
    const node = tip.current;
    return () => {
      if (node?.classList.contains('motionui-tooltip')) leaveTransient(node, 'pop');
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      hide();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, hide]);

  // Shown only while onlyWhen holds, it goes when that stops as it stands open: the row it is in is widened and the
  // words come back (review N6 of s60-rail). The box around its element is watched, which changes with them, and only
  // while it is open: on a resize, never every frame.
  useEffect(() => {
    const node = anchor.current;
    if (!open || !watched || !node) return;
    const resized = new ResizeObserver(() => {
      if (holds.current?.() === false) hide();
    });
    resized.observe(node);
    return () => {
      resized.disconnect();
    };
  }, [open, watched, hide]);

  useLayoutEffect(() => {
    if (!open) return;
    const box = anchor.current?.getBoundingClientRect();
    const own = tip.current?.getBoundingClientRect();
    if (!box || !own) return;
    const fitsAbove = box.top - own.height - 8 > 4;
    const below = side === 'bottom' || !fitsAbove;
    const x = Math.max(
      4,
      Math.min(box.left + box.width / 2 - own.width / 2, window.innerWidth - own.width - 4),
    );
    const y = below ? box.bottom + 6 : box.top - own.height - 6;
    setPlace({ x, y, below });
  }, [open, side, content]);

  useLayoutEffect(() => {
    if (place) arriveTransient(tip.current, 'pop');
  }, [place]);

  const child = describes && open ? cloneElement(children, { 'aria-describedby': id }) : children;
  return (
    <span
      ref={anchor}
      className="inline-flex"
      onPointerEnter={() => show(false)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => {
        if (e.target.matches(':focus-visible')) show(true);
      }}
      onBlur={hide}
    >
      {child}
      {open &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            aria-hidden={describes ? undefined : 'true'}
            style={{
              position: 'fixed',
              left: place?.x ?? -9999,
              top: place?.y ?? -9999,
            }}
            className={cx(
              'pointer-events-none z-[60] flex max-w-72 items-center gap-2 rounded-md border border-line-strong bg-panel-3 px-2 py-1 text-xs text-fg shadow-overlay',
              place && 'motionui-tooltip',
            )}
          >
            <span className="break-words">{content}</span>
            {kbd && <Kbd>{kbd}</Kbd>}
          </div>,
          document.body,
        )}
    </span>
  );
}
