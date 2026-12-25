import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
export const dismissSheet30 = (distance: number, height: number, velocity: number) =>
  distance > height / 3 || (distance >= 24 && velocity > 0.65);
export const sheetDistance30 = (from: number, current: number, offset: number, height: number) =>
  Math.min(Math.max(0, Math.round(current - from + offset)), Math.max(0, Math.round(height)));
interface Drag30 {
  id: number;
  from: number;
  offset: number;
  height: number;
  distance: number;
  moving: boolean;
  samples: { y: number; at: number }[];
}
/** Only the top owns pointer capture; body scrolling and all show-command paths remain native. */
export function useSheetDrag30(root: RefObject<HTMLDivElement | null>, onClose: () => void) {
  const drag = useRef<Drag30 | null>(null),
    animation = useRef<Animation | null>(null),
    saved = useRef<{ node: HTMLElement; translate: string; willChange: string } | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const permitted = () => {
    const node = root.current,
      doc = node?.ownerDocument,
      win = doc?.defaultView;
    return (
      !!node &&
      !!win &&
      doc.body.matches('.web') &&
      doc.documentElement.hasAttribute('data-phone-viewport30') &&
      !win.matchMedia('(prefers-reduced-motion:reduce)').matches &&
      !win.matchMedia('(forced-colors:active)').matches &&
      !doc.hidden
    );
  };
  const restore = () => {
    const previous = saved.current;
    saved.current = null;
    if (previous) {
      previous.node.style.translate = previous.translate;
      previous.node.style.willChange = previous.willChange;
      previous.node.removeAttribute('data-phone-sheet-dragging30');
    }
  };
  const reset = () => {
    drag.current = null;
    animation.current?.cancel();
    animation.current = null;
    restore();
  };
  useEffect(() => {
    const node = root.current,
      doc = node?.ownerDocument,
      win = doc?.defaultView;
    if (!win) return;
    const reduced = win.matchMedia('(prefers-reduced-motion:reduce)'),
      forced = win.matchMedia('(forced-colors:active)');
    const stop = () => {
      drag.current = null;
      animation.current?.cancel();
      animation.current = null;
      restore();
    };
    doc.addEventListener('keydown', stop, { capture: true });
    doc.addEventListener('visibilitychange', stop);
    reduced.addEventListener('change', stop);
    forced.addEventListener('change', stop);
    return () => {
      doc.removeEventListener('keydown', stop, { capture: true });
      doc.removeEventListener('visibilitychange', stop);
      reduced.removeEventListener('change', stop);
      forced.removeEventListener('change', stop);
      stop();
    };
  }, [root]);
  const down = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !event.isPrimary || drag.current) return;
    const node = root.current,
      doc = node?.ownerDocument;
    if (
      !node ||
      !doc?.documentElement.hasAttribute('data-phone-viewport30') ||
      !doc.body.matches('.web') ||
      (event.target instanceof Element &&
        event.target.closest('button,a,input,textarea,select,[contenteditable],[role="button"]'))
    )
      return;
    const seen = doc.defaultView?.getComputedStyle(node).translate ?? 'none';
    const offset = seen === 'none' ? 0 : Number.parseFloat(seen.split(' ')[1] ?? '0');
    const previous = saved.current ?? {
      node,
      translate: node.style.translate,
      willChange: node.style.willChange,
    };
    reset();
    saved.current = previous;
    const moving = permitted();
    drag.current = {
      id: event.pointerId,
      from: event.clientY,
      offset: Number.isFinite(offset) ? offset : 0,
      height: node.getBoundingClientRect().height,
      distance: Math.max(0, offset),
      moving,
      samples: [{ y: event.clientY, at: event.timeStamp }],
    };
    if (moving) {
      node.style.setProperty('will-change', 'translate');
      node.style.setProperty('translate', `0px ${Math.round(offset)}px`);
      node.setAttribute('data-phone-sheet-dragging30', '');
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current,
      node = root.current;
    if (!state || !node || state.id !== event.pointerId) return;
    state.distance = sheetDistance30(state.from, event.clientY, state.offset, state.height);
    state.samples.push({ y: event.clientY, at: event.timeStamp });
    state.samples = state.samples.filter((p) => event.timeStamp - p.at <= 100);
    if (state.moving) node.style.setProperty('translate', `0px ${state.distance}px`);
  };
  const finish = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const state = drag.current,
      node = root.current;
    if (!state || !node || state.id !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    const points = [...state.samples, { y: event.clientY, at: event.timeStamp }].filter(
        (p) => event.timeStamp - p.at <= 100,
      ),
      first = points[0];
    const velocity = first ? (event.clientY - first.y) / Math.max(1, event.timeStamp - first.at) : 0;
    if (!cancelled && dismissSheet30(state.distance, state.height, velocity)) {
      restore();
      close.current();
      return;
    }
    if (!state.moving || !permitted() || !state.distance) {
      restore();
      return;
    }
    const original = saved.current?.translate;
    const goal = original === undefined || original === '' ? 'none' : original;
    node.style.setProperty('translate', goal);
    const a = node.animate([{ translate: `0px ${state.distance}px` }, { translate: goal }], {
      duration: CONSOLE_MOTION30.page,
      easing: CONSOLE_OUT30,
      fill: 'none',
    });
    animation.current = a;
    const done = () => {
      if (animation.current === a) {
        animation.current = null;
        restore();
      }
    };
    a.addEventListener('finish', done, { once: true });
    a.addEventListener('cancel', done, { once: true });
  };
  return {
    onPointerDown: down,
    onPointerMove: move,
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => finish(e),
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => finish(e, true),
    onLostPointerCapture: (e: ReactPointerEvent<HTMLElement>) => finish(e, true),
  };
}
