import {
  consolePointerEnabled30,
  consolePointerStarts30,
} from '../../motion/console/console-pointer-bindings';
import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import { CONSOLE_OUT30 } from '../../motion/console/console-motion';
/** Existing private section bodies keep their owner; only following, safe siblings glide to their new places. */
export function installCollapseGlide30(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  const moves = new Map<HTMLElement, Animation>(),
    frames = new Set<number>();
  const click = (event: MouseEvent) => {
    if (event.detail === 0 || !consolePointerStarts30(doc)) return;
    const button =
      event.target instanceof win.Element ? event.target.closest<HTMLElement>('button[aria-expanded]') : null;
    if (
      !button ||
      button.closest('details,[data-show-control]') ||
      !(
        button.getAttribute('data-testid')?.startsWith('group-') ||
        button.getAttribute('aria-controls')?.endsWith('-body')
      )
    )
      return;
    const section = button.closest('section');
    if (!section) return;
    const before = new Map<HTMLElement, number>();
    for (let node = section.nextElementSibling; node; node = node.nextElementSibling) {
      if (
        !(node instanceof win.HTMLElement) ||
        node.matches('[data-show-control]') ||
        node.querySelector('[data-show-control]')
      )
        continue;
      const box = node.getBoundingClientRect();
      if (box.bottom > 0 && box.top < win.innerHeight) before.set(node, box.top);
    }
    const opening = button.getAttribute('aria-expanded') !== 'true';
    const frame = win.requestAnimationFrame(() => {
      frames.delete(frame);
      if (!consolePointerEnabled30(doc)) return;
      for (const [node, top] of before) {
        if (!node.isConnected) continue;
        moves.get(node)?.cancel();
        const by = Math.round(top - node.getBoundingClientRect().top);
        if (!by) continue;
        const original = node.style.translate;
        const a = trackConsoleAnimation30(
          node.animate([{ translate: `0px ${by}px` }, { translate: original || 'none' }], {
            duration: opening ? 200 : 150,
            easing: CONSOLE_OUT30,
            fill: 'none',
          }),
        );
        moves.set(node, a);
        const clear = () => {
          if (moves.get(node) === a) moves.delete(node);
        };
        a.addEventListener('finish', clear, { once: true });
        a.addEventListener('cancel', clear, { once: true });
      }
    });
    frames.add(frame);
  };
  doc.addEventListener('click', click, true);
  return () => {
    doc.removeEventListener('click', click, true);
    for (const frame of frames) win.cancelAnimationFrame(frame);
    for (const a of moves.values()) a.cancel();
  };
}
