import { trackConsoleAnimation30 } from './console-transition30';
import { CONSOLE_MOTION30, CONSOLE_OUT30, CONSOLE_LINEAR30, CONSOLE_GLIDE30 } from './console-motion30';
import {
  dragLean31,
  dragTilt30,
  POINTER_CARD30,
  POINTER_CARD31,
  rubberBand30,
  type DragPoint30,
} from './console-pointer-drag30';
import { consolePointerEnabled30 } from './console-pointer-bindings30';
import { liftDrag31, type Lift31 } from './drag-lift31';
import { flourish31 } from './showpiece31';
export interface NativeDragGesture30 {
  dataTransfer: DataTransfer;
  clientX: number;
  clientY: number;
}
/** Keep Chromium's native payload, drop and Undo. Only an inert visual copy follows its drag events. */
export function beginConsoleNativeDrag30(
  source: HTMLElement,
  gesture?: NativeDragGesture30,
): (() => void) | null {
  if (!consolePointerEnabled30(source.ownerDocument)) return null;
  const doc = source.ownerDocument,
    win = doc.defaultView;
  if (!win) return null;
  const activeWindow = win;
  let ghost: HTMLElement | null = null,
    clear: HTMLCanvasElement | null = null;
  const sourceOpacity = source.style.opacity;
  /** While nothing is live it is a card in the hand (alpha.31); else the quiet copy it always was. */
  let lift: Lift31 | null = null;
  let held: { scale: number; tilt: number } = { scale: POINTER_CARD30.heldScale, tilt: POINTER_CARD30.tilt };
  if (gesture) {
    const box = source.getBoundingClientRect(),
      style = win.getComputedStyle(source);
    ghost = source.cloneNode(true) as HTMLElement;
    for (const node of [ghost, ...ghost.querySelectorAll<HTMLElement>('*')]) {
      for (const attribute of [...node.attributes]) {
        if (
          attribute.name === 'id' ||
          attribute.name === 'draggable' ||
          attribute.name === 'autofocus' ||
          attribute.name === 'data-testid' ||
          attribute.name === 'data-item-row' ||
          attribute.name === 'data-node-id' ||
          attribute.name === 'data-slide-id' ||
          attribute.name === 'data-structure-row' ||
          attribute.name === 'data-console-button30' ||
          attribute.name === 'data-motion' ||
          attribute.name === 'data-structure'
        )
          node.removeAttribute(attribute.name);
      }
      node.setAttribute('tabindex', '-1');
    }
    ghost.querySelectorAll('iframe,webview,script,video,audio').forEach((node) => node.remove());
    const originals = source.querySelectorAll('canvas'),
      copies = ghost.querySelectorAll('canvas');
    originals.forEach((canvas, index) => copies[index]?.getContext('2d')?.drawImage(canvas, 0, 0));
    for (let i = 0; i < style.length; i++) {
      const key = style.item(i);
      if (/^--(?:color|state|zone|radius)-/u.test(key))
        ghost.style.setProperty(key, style.getPropertyValue(key));
    }
    Object.assign(ghost.style, {
      position: 'fixed',
      inset: 'auto',
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: '0',
      zIndex: '2147483000',
      pointerEvents: 'none',
      color: style.color,
      backgroundColor: style.backgroundColor,
      font: style.font,
      boxSizing: 'border-box',
      opacity: '1',
    });
    ghost.dataset['consoleDragGhost30'] = '';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    clear = doc.createElement('canvas');
    clear.width = clear.height = 1;
    clear.inert = true;
    clear.setAttribute('aria-hidden', 'true');
    Object.assign(clear.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '1px',
      height: '1px',
      pointerEvents: 'none',
    });
    doc.body.append(clear, ghost);
    gesture.dataTransfer.setDragImage(clear, 0, 0);
    if (flourish31()) {
      lift = liftDrag31(source, ghost, box, gesture);
      held = { scale: POINTER_CARD31.heldScale, tilt: dragLean31(box.width) };
    } else source.style.opacity = '.45';
  }
  const paint = ghost ?? source;
  const before = { rotate: paint.style.rotate, scale: paint.style.scale, translate: paint.style.translate };
  let last: DragPoint30 | null = null,
    leaning = 0,
    rotation: Animation | undefined,
    timer: number | undefined;
  const turn = (to: number) => {
    const from = activeWindow.getComputedStyle(paint).rotate;
    rotation?.cancel();
    paint.style.rotate = `${to}deg`;
    rotation = paint.animate([{ rotate: from }, { rotate: `${to}deg` }], {
      duration: POINTER_CARD30.rotateMs,
      easing: CONSOLE_LINEAR30,
    });
  };
  const list =
    source.closest<HTMLElement>(
      '[role="list"],[role="listbox"],[data-testid="playlist-items"],[data-testid="playlists"],[data-testid="presentation-list"]',
    ) ?? source.parentElement;
  const move = (event: DragEvent) => {
    if (!consolePointerEnabled30(doc)) {
      stop();
      return;
    }
    if (event.clientX === 0 && event.clientY === 0) return;
    const point = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    if (last) {
      const to = dragTilt30(last, point, held.tilt);
      // A lean this deep follows the hand, not each jolt of it.
      leaning = lift ? (leaning + to) / 2 : to;
      turn(leaning);
    }
    last = point;
    let y = point.y;
    if (list) {
      const box = list.getBoundingClientRect();
      y =
        point.y < box.top
          ? box.top + rubberBand30(point.y - box.top)
          : point.y > box.bottom
            ? box.bottom + rubberBand30(point.y - box.bottom)
            : point.y;
    }
    paint.style.translate =
      ghost && gesture ? `${point.x - gesture.clientX}px ${y - gesture.clientY}px` : `0px ${y - point.y}px`;
    activeWindow.clearTimeout(timer);
    timer = activeWindow.setTimeout(() => {
      leaning = 0;
      turn(0);
    }, 70);
  };
  const raise = () => {
    const from = activeWindow.getComputedStyle(paint).scale;
    paint.style.scale = String(held.scale);
    return paint.animate([{ scale: from }, { scale: String(held.scale) }], {
      duration: CONSOLE_MOTION30.hover,
      easing: CONSOLE_OUT30,
    });
  };
  source.setAttribute('data-console-native-drag30', '');
  let scale = raise();
  lift?.whenCalm(() => {
    held = { scale: POINTER_CARD30.heldScale, tilt: POINTER_CARD30.tilt };
    scale.cancel();
    scale = raise();
  });
  const observer = new activeWindow.MutationObserver(() => {
    if (!consolePointerEnabled30(doc)) stop();
  });
  observer.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-console-motion30', 'data-console-pointer30'],
  });
  // Chromium can enter a new target without another dragover until the pointer
  // moves again. Paint that first position too, including just beyond the list.
  doc.addEventListener('dragenter', move, true);
  doc.addEventListener('dragover', move, true);
  let cancelledDrop = false;
  const ended = (event: DragEvent) => {
    if (event.target instanceof activeWindow.Node && source.contains(event.target))
      cancelledDrop = event.dataTransfer?.dropEffect === 'none';
  };
  // Register before the existing window-capture afterDrag cleanup so its native result is known first.
  activeWindow.addEventListener('dragend', ended, true);
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    const style = activeWindow.getComputedStyle(paint),
      from = { translate: style.translate, rotate: style.rotate, scale: style.scale };
    activeWindow.clearTimeout(timer);
    observer.disconnect();
    doc.removeEventListener('dragenter', move, true);
    doc.removeEventListener('dragover', move, true);
    activeWindow.removeEventListener('dragend', ended, true);
    rotation?.cancel();
    scale.cancel();
    source.style.opacity = sourceOpacity;
    source.removeAttribute('data-console-native-drag30');
    if (ghost) {
      if (cancelledDrop && source.isConnected && consolePointerEnabled30(doc)) {
        const returning = ghost;
        returning.setAttribute('data-console-drag-return30', '');
        if (lift) lift.settle();
        else source.style.opacity = '0';
        const returned = trackConsoleAnimation30(
          returning.animate([from, { translate: 'none', rotate: 'none', scale: '1' }], {
            duration: CONSOLE_MOTION30.move,
            easing: CONSOLE_GLIDE30,
          }),
        );
        const clean = () => {
          source.style.opacity = sourceOpacity;
          lift?.end();
          returning.remove();
          clear?.remove();
        };
        returned.addEventListener('finish', clean, { once: true });
        returned.addEventListener('cancel', clean, { once: true });
        return;
      }
      const landed = ghost;
      const gone = () => {
        landed.remove();
        clear?.remove();
      };
      if (!cancelledDrop && consolePointerEnabled30(doc) && lift?.land(from, gone)) return;
      lift?.end();
      gone();
      return;
    }
    Object.assign(source.style, before);
    if (source.isConnected && consolePointerEnabled30(doc))
      trackConsoleAnimation30(
        source.animate(
          [
            from,
            {
              translate: before.translate || 'none',
              rotate: before.rotate || 'none',
              scale: before.scale || 'none',
            },
          ],
          { duration: CONSOLE_MOTION30.move, easing: CONSOLE_GLIDE30 },
        ),
      );
  }
  return stop;
}
