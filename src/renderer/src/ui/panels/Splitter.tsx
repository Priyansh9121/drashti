import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { letGo31, past31, pull31 } from '../../motion/cards/rubber';
import { handMotion31 } from '../buttons/use-console-motion';
import type { DataAttributes } from '../drawing/cx';
import { cx } from '../drawing/cx';
import './splitter-targets.css';
import './splitter-forced-colors.css';
import { stillHeld } from '../lists/still-held';

/*
 * The handle between two panels. Drag it, or focus it and use the arrow
 * keys (Shift for bigger steps), Home and End; Enter or a double-click puts
 * the default size back. `value` is the size of the panel it resizes, and
 * `grow` says which way makes that panel bigger. Put back, it asks for the
 * default itself, even where `max` is less (a narrow window): the panel's
 * owner shows it clamped and keeps it, so a wider window brings it back (U02).
 * With `onReset` the owner keeps "the default" itself instead (the live column's follows the window's width: P3b).
 */

/**
 * A column splitter's own room between the columns (variant 'column'): alpha.28 UI (Direction A) gives it 1 px, its
 * line; its 25 px target reaches 24 px back over the column before it (ui/panels/splitter-targets.css).
 */
export const COLUMN_SPLITTER_SPACE = 1;

const STEP = 16;
const BIG_STEP = 64;

/**
 * Whether a key pressed on a splitter is its own (K25, bh-opui, 17 Dec; the K22 class, a control a click focused
 * keeping a show key). A drag leaves the splitter focused, with no ring (ui29 R4). There its arrows (← and →, or ↑ and
 * ↓ on one between rows) are the window's: Next and Previous slide, Shift with them Next and Previous item. An operator
 * who widens a column mid-sabha and then presses → for Next moved the column and not the slide. On a splitter the
 * keyboard reached (Tab) the arrows resize, as before. With Cmd, Ctrl or Alt a key is never a splitter's: ⌘↩ (Ctrl+Enter
 * on Windows), Go cued video, put the column's width back instead.
 */
export function splitterTakes(
  e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean },
  dragged: boolean,
  orientation: 'vertical' | 'horizontal',
): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  const arrows = orientation === 'vertical' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  return !(dragged && arrows.includes(e.key));
}

export function Splitter({
  value,
  onChange,
  onReset,
  min,
  max,
  defaultValue,
  label,
  orientation = 'vertical',
  variant,
  grow = 1,
  className,
  ...data
}: {
  value: number;
  onChange: (value: number) => void;
  /** Enter or a double-click: the default put back by its owner, in place of onChange(defaultValue). */
  onReset?: () => void;
  min: number;
  max: number;
  defaultValue: number;
  /** What it resizes, for screen readers ("Resize the library"). */
  label: string;
  /** vertical: a handle between columns (moves left and right); horizontal: between rows. */
  orientation?: 'vertical' | 'horizontal';
  /**
   * column: a handle between the operator window's columns (operator/layout/Layout.tsx), a 24 px target in 20 px of its own
   * that reaches 4 px over the column before it, which must keep those 4 px empty. Without it a vertical handle is an
   * 8 px band over both panels' edges that takes no room, as a horizontal one is.
   */
  variant?: 'column';
  /** 1: moving right (or down) makes the panel bigger; -1: smaller. */
  grow?: 1 | -1;
  className?: string;
} & DataAttributes) {
  const drag = useRef<{ from: number; start: number } | null>(null);
  // Focused by a drag, until the focus leaves it (splitterTakes).
  const dragged = useRef(false);
  // The presses on it since the focus came: a double-click is its own only when both were. Cancel pressed twice, in a
  // dialog over LIVE's divider, shut the dialog with the first and put LIVE's width back with the second: Back and Next
  // moved from under the hand (alpha.33).
  const presses = useRef(0);
  const clamp = (n: number) => Math.round(Math.min(max, Math.max(min, n)));
  const at = (e: PointerEvent) => (orientation === 'vertical' ? e.clientX : e.clientY);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragged.current = true;
    presses.current += 1;
    e.currentTarget.setPointerCapture(e.pointerId);
    // Focused, with no ring: only a keyboard focus shows one (ui29 R4). Its arrows stay the window's (splitterTakes).
    e.currentTarget.focus({ focusVisible: false });
    drag.current = { from: at(e), start: value };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // Let go where this never heard it (a system box took the mouse): the column stays as it was left.
    if (!stillHeld(e, onPointerUp)) return;
    const asked = d.start + (at(e) - d.from) * grow;
    onChange(clamp(asked));
    // Past its limit only the handle gives, and springs back as it is let go: the column's width stops at the limit.
    if (handMotion31())
      pull31(e.currentTarget, orientation === 'vertical' ? 'x' : 'y', past31(asked, min, max) * grow);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    letGo31(e.currentTarget);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const reset = () => {
    if (onReset) onReset();
    else onChange(Math.round(defaultValue));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!splitterTakes(e, dragged.current, orientation)) return;
    const step = e.shiftKey ? BIG_STEP : STEP;
    const less = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
    const more = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    let next: number | null = null;
    if (e.key === less) next = value - step * grow;
    else if (e.key === more) next = value + step * grow;
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    else if (e.key === 'Enter') next = defaultValue;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Enter') reset();
    else onChange(clamp(next));
  };

  const vertical = orientation === 'vertical';
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onLostPointerCapture={onPointerUp}
      onDoubleClick={() => {
        if (presses.current > 1) reset();
      }}
      onKeyDown={onKeyDown}
      onBlur={() => {
        presses.current = 0;
        // Not as the window loses the focus (K26): Cmd+Tab to the stream or the chat, or another Drashti window, blurs
        // it too, and on the way back the same splitter has the keyboard again, still dragged. A move inside the
        // window (Tab, a click elsewhere) clears it.
        if (typeof document === 'undefined' || document.hasFocus()) dragged.current = false;
      }}
      className={cx(
        'group relative z-10 shrink-0 touch-none',
        vertical
          ? variant === 'column'
            ? 'splitter-column-target cursor-col-resize'
            : '-mx-1 w-2 cursor-col-resize'
          : '-my-1 h-2 cursor-row-resize',
        className,
      )}
      {...data}
    >
      <span
        aria-hidden="true"
        className={cx(
          'absolute bg-field transition-colors group-hover:bg-accent group-focus-visible:bg-accent group-active:bg-accent',
          // With the keyboard on it, the line thickens inside the usual focus ring, a pixel to each side. On whole pixels:
          // half a one off, a screen of 1x draws it over two, at half its strength.
          vertical
            ? 'inset-y-0 left-1/2 w-px group-focus-visible:-ml-px group-focus-visible:w-[3px]'
            : 'inset-x-0 top-1/2 h-px group-focus-visible:-mt-px group-focus-visible:h-[3px]',
        )}
      />
    </div>
  );
}
