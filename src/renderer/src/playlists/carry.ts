import { consolePointerEnabled30 } from '../motion/console/console-pointer-bindings';
import { dragCopy30 } from '../motion/console/console-native-drag';
import { isShowKey31 } from '../operator/keys/handed-keys';
import { STILL_HELD } from '../ui/buttons/held-press';

/*
 * A row in the hand, carried by Drashti itself (alpha.31). A drag Chromium starts is the computer's own, and while it
 * lasts the page is told of no key: a clicker's Next, pressed as the operator moved a row for later, never reached the
 * hall, and nothing said so. So Chromium only says that a drag starts; the computer's is refused, and the lists hear the
 * same events (dragenter, dragover, dragleave, drop, dragend) from here, by the mouse's moves. The show's keys go on as
 * ever; every other key waits, as it did, and Esc puts the row back. A drag by touch or pen stays the computer's.
 */

/** This near a list's edge it goes on under the hand, and so far a frame at most; not at once: as Chromium's drags do. */
const EDGE = 20;
const WAIT_MS = 200;

let byMouse = false;
if (typeof window !== 'undefined')
  window.addEventListener('pointerdown', (e) => (byMouse = e.pointerType === 'mouse'), {
    capture: true,
    passive: true,
  });
/** Whether the drag that starts now is the mouse's, and so carried here. */
export const carries31 = (): boolean => byMouse;

/** How far a list goes on in this frame, for a hand at `at` in what shows of it from `from` to `to`. */
export const edgeStep31 = (at: number, from: number, to: number): number =>
  at < from + EDGE ? Math.max(-EDGE, at - from - EDGE) : at > to - EDGE ? Math.min(EDGE, at - to + EDGE) : 0;

/** What only the hand hears of the mouse while a row is carried. Leaving something is still told, coming to it is not. */
const HANDS = ['mousemove', 'pointerover', 'mouseover', 'pointerenter', 'mouseenter', 'mouseup'];

const take = (e: Event) => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

/** Called last in a dragstart handler: `source` goes with the hand from here, `data` with it, as `type`. */
export function carry31(
  start: DragEvent,
  source: HTMLElement,
  effect: 'move' | 'copy',
  type: string,
  data: string,
): void {
  start.preventDefault();
  const held = new DataTransfer();
  held.setData(type, data);
  // Chromium keeps these two for the computer's drags: here they are plain values, which the lists set and read.
  Object.defineProperty(held, 'effectAllowed', { value: effect });
  Object.defineProperty(held, 'dropEffect', { value: 'none', writable: true });

  let hand: MouseEvent = start;
  let over: Element | null = null;
  let taken = false;
  let frame = 0;
  let near = 0;
  const tell = (what: string, to: EventTarget, relatedTarget: EventTarget | null = null): boolean => {
    const { clientX, clientY, screenX, screenY, altKey, ctrlKey, metaKey, shiftKey } = hand;
    if (what !== 'dragend') held.dropEffect = effect;
    const event = new DragEvent(what, {
      bubbles: true,
      composed: true,
      cancelable: what !== 'dragleave' && what !== 'dragend',
      dataTransfer: held,
      relatedTarget,
      ...{ clientX, clientY, screenX, screenY, altKey, ctrlKey, metaKey, shiftKey },
    });
    to.dispatchEvent(event);
    return event.defaultPrevented && held.dropEffect === effect;
  };
  /** What is under the hand now is told of it: that it came, or that it is still there. */
  const hover = () => {
    const under = document.elementFromPoint(hand.clientX, hand.clientY);
    if (under === over) {
      if (under) taken = tell('dragover', under);
      return;
    }
    const left = over;
    over = under;
    taken = under !== null && tell('dragenter', under, left);
    if (left?.isConnected) tell('dragleave', left, under);
  };
  /** The nearest list under the hand that can go on there does. */
  const goOn = (now: number) => {
    frame = 0;
    for (let el = over; el; el = el.parentElement) {
      const box = el.getBoundingClientRect();
      const left = el.scrollWidth > el.clientWidth ? edgeStep31(hand.clientX, box.left, box.right) : 0;
      const top = el.scrollHeight > el.clientHeight ? edgeStep31(hand.clientY, box.top, box.bottom) : 0;
      if (left === 0 && top === 0) continue;
      const style = getComputedStyle(el);
      if (!/auto|scroll/u.test(`${left ? style.overflowX : ''} ${top ? style.overflowY : ''}`)) continue;
      near ||= now;
      frame = requestAnimationFrame(goOn);
      if (now - near >= WAIT_MS) el.scrollBy({ left, top, behavior: 'instant' });
      return;
    }
    near = 0;
  };

  const copy = consolePointerEnabled30(document) ? null : dragCopy30(source, source.getBoundingClientRect());
  if (copy) {
    copy.style.opacity = '.7';
    document.body.append(copy);
  }
  /** The list's own row was taken out meanwhile (another computer, a phone): there is nothing to put anywhere. */
  const gone = () => effect === 'move' && !source.isConnected;
  /** The last move told of no button. */
  let loose = false;
  const move = (e: PointerEvent) => {
    e.stopImmediatePropagation();
    // Let go of where no window of ours heard it: said here to all (cancel, below). By the second such move, as every
    // one is then: the computer can tell of a single one, elsewhere, while the button is held (macOS does).
    if ((e.buttons & 1) === 0) {
      if (loose) window.dispatchEvent(new PointerEvent('pointercancel'));
      loose = true;
      return;
    }
    loose = false;
    if (gone()) {
      end(false);
      return;
    }
    hand = e;
    if (copy) copy.style.translate = `${e.clientX - start.clientX}px ${e.clientY - start.clientY}px`;
    hover();
    frame ||= requestAnimationFrame(goOn);
  };
  const up = (e: PointerEvent) => {
    e.stopImmediatePropagation();
    // Asked once more: the list may have gone on, or changed, under a hand that kept still.
    hand = e;
    hover();
    end(!gone());
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      take(e);
      end(false);
    } else if (!isShowKey31(e)) take(e);
  };
  const cancel = () => {
    end(false);
  };
  const leave = (e: Event) => {
    if (e.target === window) end(false);
  };
  const quiet = (e: Event) => {
    e.stopImmediatePropagation();
  };
  /** The button let go is no click on the row it is over: a slide's would go to the hall. */
  const click = (e: MouseEvent) => {
    if (e.detail > 0) take(e);
  };
  const off = new AbortController();
  const listen = { capture: true, signal: off.signal };
  const end = (letGo: boolean) => {
    off.abort();
    cancelAnimationFrame(frame);
    copy?.remove();
    window.addEventListener('pointerdown', () => window.removeEventListener('click', click, true), {
      capture: true,
      once: true,
    });
    const lands = letGo && taken && over !== null;
    if (over?.isConnected) tell(lands ? 'drop' : 'dragleave', over);
    held.dropEffect = lands ? effect : 'none';
    tell('dragend', source.isConnected ? source : document.body);
  };
  // Whatever the press lit or holds down is let go of, as when the computer takes a drag; but Space, which is Next here,
  // would press the row the mouse holds as it is let go of (ui/buttons/held-press.ts), and put a picture up.
  source.dispatchEvent(
    new PointerEvent('pointercancel', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'mouse',
      detail: STILL_HELD,
    }),
  );
  for (const what of HANDS) window.addEventListener(what, quiet, listen);
  window.addEventListener('pointermove', move, listen);
  window.addEventListener('pointerup', up, listen);
  window.addEventListener('pointercancel', cancel, listen);
  // Another window or program has the keyboard now, and may hear the button let go of: the row goes back.
  window.addEventListener('blur', leave, listen);
  window.addEventListener('keydown', key, listen);
  window.addEventListener('scroll', hover, listen);
  // The other button opens no menu over what is in the hand: it stayed there, with the arrows and Space.
  window.addEventListener('contextmenu', take, listen);
  window.addEventListener('click', click, true);
}
