import { CONSOLE_MOTION30 } from './console-motion30';
import { consolePointerEnabled30, consolePointerStarts30 } from './console-pointer-bindings30';
import { flipOffset30 } from './console-pointer-drag30';
import { gapOf31, slideFrames31, slides31 } from './slide-beside31';
const moves = new WeakMap<HTMLElement, Animation>();
const currentY = (row: HTMLElement): number => {
  if (!moves.has(row)) return 0;
  const value = row.ownerDocument.defaultView?.getComputedStyle(row).translate ?? 'none';
  const parts = value.split(/\s+/u);
  return Number.parseFloat(parts[1] ?? '0') || 0;
};
/** Keep natural row positions in snapshots; the current visual offset is sampled when retargeting. */
export function consoleRowTops30(list: HTMLElement, attribute: string): Map<string, number> {
  const tops = new Map<string, number>();
  for (const row of list.querySelectorAll<HTMLElement>(`[${attribute}]`))
    tops.set(
      row.getAttribute(attribute) ?? '',
      row.getBoundingClientRect().top - currentY(row) + list.scrollTop,
    );
  return tops;
}
/** One replaceable translation per actual row; native order and Undo commit before this runs. */
export function consoleFlipRows30(
  list: HTMLElement,
  attribute: string,
  before: Map<string, number>,
): boolean {
  if (!consolePointerStarts30(list.ownerDocument)) return false;
  const win = list.ownerDocument.defaultView;
  if (!win) return false;
  const known = [...list.querySelectorAll<HTMLElement>(`[${attribute}]`)].flatMap((row) => {
    const previous = before.get(row.getAttribute(attribute) ?? '');
    if (previous === undefined || row.hasAttribute('data-console-native-drag30')) return [];
    const current = currentY(row),
      box = row.getBoundingClientRect();
    const top = box.top - current + list.scrollTop;
    const start = top + flipOffset30(previous, top, current);
    return [{ row, box, top, start, height: box.height, gap: gapOf31(row) }];
  });
  for (const slide of slides31(known)) {
    const { row, box, by, foot } = slide;
    if ((Math.abs(by) < 1 && foot === 0) || box.bottom < 0 || box.top > win.innerHeight) continue;
    const original = row.style.translate;
    moves.get(row)?.cancel();
    const a = row.animate(slideFrames31(slide, original || 'none'), {
      duration: CONSOLE_MOTION30.move,
      easing: win.getComputedStyle(list.ownerDocument.documentElement).getPropertyValue('--a30-glide').trim(),
    });
    moves.set(row, a);
    row.setAttribute('data-console-row-flip30', '');
    const observer = new win.MutationObserver(() => {
      if (!consolePointerEnabled30(list.ownerDocument)) clean();
    });
    observer.observe(list.ownerDocument.documentElement, {
      attributes: true,
      attributeFilter: ['data-console-motion30', 'data-console-pointer30'],
    });
    function clean() {
      observer.disconnect();
      a.cancel();
      if (moves.get(row) === a) {
        moves.delete(row);
        row.removeAttribute('data-console-row-flip30');
      }
    }
    a.onfinish = clean;
    a.oncancel = () => {
      observer.disconnect();
      if (moves.get(row) === a) {
        moves.delete(row);
        row.removeAttribute('data-console-row-flip30');
      }
    };
  }
  return true;
}
