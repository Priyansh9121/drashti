import { consolePointerStarts30 } from '../../motion/console/console-pointer-bindings';
import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import { CONSOLE_MOTION30, CONSOLE_GLIDE30 } from '../../motion/console/console-motion';
import { CASCADE31, cascadeRows31 } from '../../motion/cards/cascade';
const captures = new WeakMap<
  Document,
  { list: HTMLElement; at: number; top: number; rows: Map<string, { top: number; seen: boolean }> }
>();
const moves = new WeakMap<HTMLElement, Animation>();
export function filterRowFrames30(previous: number | undefined, current: number): Keyframe[] | null {
  if (previous === undefined) return [{ opacity: 0 }, { opacity: 1 }];
  const by = Math.round(previous - current);
  return by ? [{ translate: `0px ${by}px` }, { translate: 'none' }] : null;
}
const visibleRows30 = (list: HTMLElement, attribute: string) => {
  const pane = list.getBoundingClientRect(),
    win = list.ownerDocument.defaultView;
  return [...list.querySelectorAll<HTMLElement>(`[${attribute}]`)].filter((row) => {
    const box = row.getBoundingClientRect();
    return (
      box.bottom > Math.max(0, pane.top) && box.top < Math.min(win?.innerHeight ?? pane.bottom, pane.bottom)
    );
  });
};
/** Only the filter's own change handlers can request this; search and virtual scrolling never do. */
export function captureKirtanFilter30(doc: Document) {
  captureRows30(doc, doc.querySelector<HTMLElement>('[data-testid="presentation-list"]'));
}
/** Where a list's rows are, just before a press changes which of them show (a playlist folder too, alpha.31). */
export function captureRows30(doc: Document, list: HTMLElement | null, attribute = 'data-structure-row') {
  captures.delete(doc);
  if (!list || !consolePointerStarts30(doc)) return;
  const seen = new Set(visibleRows30(list, attribute));
  captures.set(doc, {
    list,
    at: performance.now(),
    top: list.getBoundingClientRect().top,
    rows: new Map(
      [...list.querySelectorAll<HTMLElement>(`[${attribute}]`)].map((row) => [
        row.getAttribute(attribute) ?? '',
        { top: row.getBoundingClientRect().top, seen: seen.has(row) },
      ]),
    ),
  });
}
/**
 * Rows that were there glide to where they are now; new ones fade in or, where they `drop`, come down one by one. There,
 * a row counts as there wherever it was drawn: one still on its way up as its folder was shut, and so under the list's
 * end, went out and dropped in with the folder's own when that was opened again at once.
 */
export function playRows30(list: HTMLElement | null, attribute = 'data-structure-row', drop = false) {
  if (!list) return;
  const doc = list.ownerDocument,
    before = captures.get(doc);
  captures.delete(doc);
  if (before?.list !== list || performance.now() - before.at > 500 || !consolePointerStarts30(doc)) return;
  const top = list.getBoundingClientRect().top,
    by = top - before.top;
  const rows = visibleRows30(list, attribute);
  const known = (row: HTMLElement) => before.rows.has(row.getAttribute(attribute) ?? '');
  const dropped =
    drop &&
    cascadeRows31(
      rows.filter((row) => !known(row)).map((row) => ({ row })),
      -CASCADE31.rise,
    );
  for (const row of rows) {
    if (dropped && !known(row)) continue;
    const was = before.rows.get(row.getAttribute(attribute) ?? '');
    const prior = drop || was?.seen ? was?.top : undefined;
    const old = moves.get(row);
    old?.cancel();
    const frames = filterRowFrames30(
      prior === undefined ? undefined : prior + by,
      row.getBoundingClientRect().top,
    );
    if (!frames) continue;
    const a = trackConsoleAnimation30(
      row.animate(frames, { duration: CONSOLE_MOTION30.page, easing: CONSOLE_GLIDE30, fill: 'none' }),
    );
    moves.set(row, a);
    row.setAttribute('data-filter-motion30', '');
    const clear = () => {
      if (moves.get(row) === a) {
        moves.delete(row);
        row.removeAttribute('data-filter-motion30');
      }
    };
    a.addEventListener('finish', clear, { once: true });
    a.addEventListener('cancel', clear, { once: true });
  }
}
