import type { ArrangementResizableColumn } from './arrangement-columns';

/*
 * A column's width while its divider is dragged (alpha.31). Only the grid hears it, so a move of the hand lays the
 * columns out again and draws nothing else; kept with the window's other widths on each move, it drew every row of the
 * playlist, LIVE and the tools again too, and wrote the width to the disk each time. Let go, the width is kept once.
 */

interface ColumnDrag {
  readonly column: ArrangementResizableColumn;
  readonly width: number;
  /** Keep this width, as letting go does. */
  readonly keep: () => void;
}

let drag: ColumnDrag | null = null;
const heard = new Set<() => void>();

export const columnDrag = (): ColumnDrag | null => drag;

/** The divider dragged to a new width, or let go (null). */
export function dragColumn(to: ColumnDrag | null): void {
  if (drag === to) return;
  drag = to;
  for (const changed of heard) changed();
}

export function hearColumnDrag(changed: () => void): () => void {
  heard.add(changed);
  return () => {
    heard.delete(changed);
    // The columns gone from under the hand (the other mode, from the keyboard): the width it had is kept all the same.
    if (heard.size > 0) return;
    const last = drag;
    drag = null;
    last?.keep();
  };
}
