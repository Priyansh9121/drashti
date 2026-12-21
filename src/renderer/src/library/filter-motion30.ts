import { consolePointerEnabled30 } from '../motion/console-pointer-bindings30';
import { trackConsoleAnimation30 } from '../motion/console-transition30';
import { CONSOLE_MOTION30, CONSOLE_GLIDE30 } from '../motion/console-motion30';
const captures = new WeakMap<
  Document,
  { list: HTMLElement; at: number; top: number; rows: Map<string, number> }
>();
const moves = new WeakMap<HTMLElement, Animation>();
export function filterRowFrames30(previous: number | undefined, current: number): Keyframe[] | null {
  if (previous === undefined) return [{ opacity: 0 }, { opacity: 1 }];
  const by = Math.round(previous - current);
  return by ? [{ translate: `0px ${by}px` }, { translate: 'none' }] : null;
}
const visibleRows30 = (list: HTMLElement) => {
  const pane = list.getBoundingClientRect(),
    win = list.ownerDocument.defaultView;
  return [...list.querySelectorAll<HTMLElement>('[data-structure-row]')].filter((row) => {
    const box = row.getBoundingClientRect();
    return (
      box.bottom > Math.max(0, pane.top) && box.top < Math.min(win?.innerHeight ?? pane.bottom, pane.bottom)
    );
  });
};
/** Only the filter's own change handlers can request this; search and virtual scrolling never do. */
export function captureKirtanFilter30(doc: Document) {
  captures.delete(doc);
  const list = doc.querySelector<HTMLElement>('[data-testid="presentation-list"]');
  if (!list || !consolePointerEnabled30(doc)) return;
  captures.set(doc, {
    list,
    at: performance.now(),
    top: list.getBoundingClientRect().top,
    rows: new Map(
      visibleRows30(list).map((row) => [
        row.getAttribute('data-structure-row') ?? '',
        row.getBoundingClientRect().top,
      ]),
    ),
  });
}
export function playKirtanFilter30(list: HTMLElement | null) {
  if (!list) return;
  const doc = list.ownerDocument,
    before = captures.get(doc);
  captures.delete(doc);
  if (before?.list !== list || performance.now() - before.at > 500 || !consolePointerEnabled30(doc)) return;
  const top = list.getBoundingClientRect().top,
    by = top - before.top;
  for (const row of visibleRows30(list)) {
    const prior = before.rows.get(row.getAttribute('data-structure-row') ?? '');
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
