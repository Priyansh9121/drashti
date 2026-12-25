import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { isQuietFocus } from '../dialogs/quiet-focus';
import { boxOf, GRACE_MS, within } from '../panels/Tooltip';

/** The row that has the words now, and whether a key brought them. */
export interface PointedRow {
  readonly row: HTMLElement;
  readonly keys: boolean;
}
/** How the one tip, or the one card, of a list of keys goes with the pointer. Made once, not in a drawing. */
export interface PointedRules {
  /** Which of the list has words of its own. */
  readonly rows: string;
  /** How long the pointer rests on the first one (ms). */
  readonly rest: () => number;
  /** Whether the keyboard brings them too. */
  readonly byKey: boolean;
  /** Whether the pointer may go on to the words and rest there; else they go as it leaves the rows. */
  readonly stay: boolean;
  /** As they go elsewhere, or away (null), before anything is drawn anew. */
  readonly leaves: (words: HTMLElement | null, next: PointedRow | null) => void;
}

/**
 * Which of a list's rows has the one tip or card that they share (alpha.31, the owner's film of a glass side panel, 25
 * Dec), or null. As every tip (Tooltip.tsx): a moment after the pointer rests, at once for the keyboard; gone with
 * Escape, a press, a scroll and leaving. From one row to the next it goes at once, a row that was pressed says nothing
 * more until the pointer has been elsewhere, and none does while something is dragged. The words let the pointer through,
 * so a press on what lies under them is that thing's.
 */
export function usePointedRow(
  list: RefObject<HTMLElement | null>,
  words: RefObject<HTMLElement | null>,
  { rows, rest, byKey, stay, leaves }: PointedRules,
): PointedRow | null {
  const [pointed, setPointed] = useState<PointedRow | null>(null);
  useEffect(() => {
    const column = list.current;
    if (!column) return;
    let at: PointedRow | null = null;
    let timer: number | undefined;
    let goes = false;
    let pressed: HTMLElement | null = null;
    const rowOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>(rows) : null;
    const wait = () => {
      window.clearTimeout(timer);
      goes = false;
    };
    const to = (next: PointedRow | null) => {
      wait();
      if (at) leaves(words.current, next);
      at = next;
      setPointed(next);
    };
    const over = (event: PointerEvent) => {
      const row = rowOf(event.target);
      if (!row || row === pressed || event.pointerType === 'touch' || event.buttons !== 0) return;
      pressed = null;
      if (at?.row === row) wait();
      else if (at) to({ row, keys: false });
      else {
        wait();
        timer = window.setTimeout(() => {
          if (row.matches(':hover')) to({ row, keys: false });
        }, rest());
      }
    };
    const out = (event: PointerEvent) => {
      if (event.relatedTarget instanceof Node && column.contains(event.relatedTarget)) return;
      pressed = null;
      if (!at) wait();
    };
    const move = (event: PointerEvent) => {
      if (!at || at.keys) return;
      const box = stay ? boxOf(words.current) : null;
      const on =
        (event.target instanceof Node && column.contains(event.target)) ||
        (box !== null && within(box, event.clientX, event.clientY));
      if (on) wait();
      else if (!stay) gone();
      else if (!goes) {
        goes = true;
        timer = window.setTimeout(gone, GRACE_MS);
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
    if (byKey) column.addEventListener('focusin', focus);
    column.addEventListener('focusout', gone);
    column.addEventListener('scroll', gone, quiet);
    window.addEventListener('pointermove', move, quiet);
    window.addEventListener('pointerdown', down, quiet);
    window.addEventListener('dragstart', gone, true);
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
      window.removeEventListener('dragstart', gone, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', gone);
    };
  }, [list, words, rows, rest, byKey, stay, leaves]);
  return pointed;
}
