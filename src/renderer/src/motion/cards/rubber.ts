import { handMotion31 } from '../../ui/buttons/use-console-motion';
import { end31, play31 } from '../answers/answers';
import { CONSOLE_MOTION30, CONSOLE_SPRING30 } from '../console/console-motion';
import { rubberBand30 } from '../console/console-pointer-drag';
import { inset31 } from '../showpieces/cut';

/*
 * What is pulled past its end gives a little and springs back (alpha.31, the fourth of the owner's nine rules, 23 Dec):
 * a list or a strip scrolled past its last row, a slider or a column's edge dragged past its limit. A third of the pull,
 * 24 px at most (rubberBand30, as a dragged row). It is paint alone: how far a list is scrolled, a slider's value and a
 * column's width stop where they stopped before.
 *
 * A list that holds a control of the show stands still: a row that puts a slide up is never under a moving hand.
 */
const STILL =
  "[data-show-control], [data-live-preview], [data-testid='live-still'], [data-testid='live-scroll'], [data-testid='live-rest']";
/** A wheel says nothing as it stops: this long without a word, it has. */
const IDLE_MS = 70;
/** A trackpad goes on by itself after the fingers have left. Once it has slowed to this, the list goes back. */
const SLOWED = 0.5;

type Axis = 'x' | 'y';
const holding = new WeakMap<HTMLElement, Animation>();

/** How far what stops between `least` and `most` gives to a hand at `at`. */
export const past31 = (at: number, least: number, most: number): number =>
  at < least ? rubberBand30(at - least) : at > most ? rubberBand30(at - most) : 0;

/** How a list of this size is drawn, pulled `by` px past its end: moved, and cut where it would leave its own place. */
export function pulledFrame31(
  axis: Axis,
  by: number,
  box: { width: number; height: number },
): { transform: string; clipPath: string } {
  const [before, after] = [Math.max(0, -by), Math.max(0, by)];
  return {
    transform: `translate${axis === 'y' ? 'Y' : 'X'}(${String(by)}px)`,
    clipPath: inset31(box, axis === 'y' ? [before, 0, after, 0] : [0, after, 0, before]),
  };
}
/** The end of a list a wheel asks to pass: -1 its start, 1 its end, 0 neither, as it can still go that way. */
export function atEnd31(
  { at, view, whole }: { at: number; view: number; whole: number },
  delta: number,
): -1 | 0 | 1 {
  if (whole <= view + 1) return 0;
  if (delta < 0 && at <= 1) return -1;
  return delta > 0 && at + view >= whole - 1 ? 1 : 0;
}

/**
 * A whole notch of a mouse's wheel, by its older word for a turn (120 a notch, in whole ones on Windows). One notch alone
 * is a pull of 100 px: a list at its end jumped its whole 24 px and sprang back at every one. Only a hand on a trackpad
 * feels a give; its turns are of any size, and one that happens to be a notch's is one of many.
 */
export const notch31 = (turned: number | undefined): boolean =>
  turned !== undefined && turned !== 0 && turned % 120 === 0;

/** Holds `node` drawn `by` px off its place until it is let go. `cut`: it is a list, kept inside its own place. */
export function pull31(node: HTMLElement, axis: Axis, by: number, cut = false): void {
  const before = holding.get(node);
  if (by === 0 && !before) return;
  const { transform, clipPath } = pulledFrame31(axis, by, {
    width: node.offsetWidth,
    height: node.offsetHeight,
  });
  const frame: Keyframe = cut ? { transform, clipPath } : { transform };
  holding.set(node, play31(node, [frame, frame], { duration: CONSOLE_MOTION30.press, fill: 'forwards' }));
  if (before) end31(before);
}
/** Lets it go: it springs back to its place. Null where it is there at once. */
export function letGo31(node: HTMLElement): Animation | null {
  const held = holding.get(node);
  if (!held) return null;
  holding.delete(node);
  const { transform, clipPath } = getComputedStyle(node);
  end31(held);
  if (!node.isConnected || !handMotion31(node.ownerDocument) || transform === 'none') return null;
  const frames: Keyframe[] =
    clipPath === 'none'
      ? [{ transform }, { transform: 'none' }]
      : [
          { transform, clipPath },
          { transform: 'none', clipPath: 'inset(0% 0% 0% 0%)' },
        ];
  return play31(node, frames, { duration: CONSOLE_MOTION30.move, easing: CONSOLE_SPRING30 });
}

const scrolls = (style: string) => style === 'auto' || style === 'scroll';
/** The list a wheel turned over `from` pulls past its end; null where one round it can still go that way. */
function pulledList31(from: Element, axis: Axis, delta: number): HTMLElement | null {
  let pulled: HTMLElement | null = null;
  for (let node: Element | null = from; node && node !== node.ownerDocument.body; node = node.parentElement) {
    if (!(node instanceof HTMLElement)) continue;
    const size =
      axis === 'y'
        ? { at: node.scrollTop, view: node.clientHeight, whole: node.scrollHeight }
        : { at: node.scrollLeft, view: node.clientWidth, whole: node.scrollWidth };
    if (size.whole <= size.view + 1) continue;
    const style = getComputedStyle(node);
    if (!scrolls(axis === 'y' ? style.overflowY : style.overflowX)) continue;
    if (atEnd31(size, delta) === 0) return null;
    pulled ??= node;
  }
  return pulled && !pulled.closest(STILL) && !pulled.querySelector(STILL) ? pulled : null;
}

/** Lists and sliders, for the operator's window (operator/main.tsx). It only looks: nothing is held up or changed. */
export function installRubber31(doc: Document): () => void {
  const win = doc.defaultView ?? window;
  let list: { node: HTMLElement; axis: Axis; pull: number; fastest: number } | null = null;
  /** This turn of the wheel has had its answer. */
  let answered = false;
  let idle = 0;
  /** The list on its way back. */
  let going: Animation | null = null;
  /**
   * A button is down: a list off its place stands where it is drawn until it is up again. Going back, or put back at
   * once, it had another row under the hand by then, and neither got the click.
   */
  let pressed = false;
  const back = () => {
    if (!list || pressed) return;
    going = letGo31(list.node);
    list = null;
  };
  const wheel = (event: WheelEvent & { readonly wheelDelta?: number }) => {
    if (notch31(event.wheelDelta)) return;
    win.clearTimeout(idle);
    idle = win.setTimeout(() => {
      back();
      answered = false;
    }, IDLE_MS);
    if (answered || pressed || event.ctrlKey || !handMotion31(doc)) return;
    const axis: Axis = Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.shiftKey ? 'x' : 'y';
    const turned = axis === 'x' ? event.deltaX || event.deltaY : event.deltaY;
    const delta = event.deltaMode === win.WheelEvent.DOM_DELTA_LINE ? turned * 16 : turned;
    if (delta === 0) return;
    // Turned the other way: it goes back, and scrolls as ever.
    if (list && (list.axis !== axis || Math.sign(list.pull) !== Math.sign(delta))) {
      back();
      return;
    }
    if (!list) {
      const node = event.target instanceof win.Element ? pulledList31(event.target, axis, delta) : null;
      if (!node) return;
      list = { node, axis, pull: 0, fastest: 0 };
    }
    const speed = Math.abs(delta);
    list.fastest = Math.max(list.fastest, speed);
    if (speed < list.fastest * SLOWED) {
      back();
      answered = true;
      return;
    }
    list.pull += delta;
    pull31(list.node, axis, -rubberBand30(list.pull), true);
  };

  let slider: { field: HTMLInputElement; left: number; right: number } | null = null;
  const free = () => {
    if (slider) letGo31(slider.field);
    slider = null;
  };
  const up = () => {
    free();
    if (!pressed) return;
    pressed = false;
    if (going?.playState === 'paused') going.play();
    back();
  };
  const down = (event: PointerEvent) => {
    free();
    pressed = true;
    if (going?.playState === 'running') going.pause();
    const field = event.target;
    if (event.button !== 0 || !(field instanceof win.HTMLInputElement) || field.type !== 'range') return;
    if (field.disabled || field.closest('[data-show-control]') || !handMotion31(doc)) return;
    const { left, right, width, height } = field.getBoundingClientRect();
    if (width > height) slider = { field, left, right };
  };
  const move = (event: PointerEvent) => {
    // Let go where nothing heard it.
    if (event.buttons === 0) up();
    else if (slider) pull31(slider.field, 'x', past31(event.clientX, slider.left, slider.right));
  };
  const quiet = { capture: true, passive: true };
  win.addEventListener('wheel', wheel, quiet);
  win.addEventListener('pointerdown', down, quiet);
  win.addEventListener('pointermove', move, quiet);
  win.addEventListener('pointerup', up, quiet);
  win.addEventListener('pointercancel', up, quiet);
  return () => {
    win.clearTimeout(idle);
    up();
    back();
    win.removeEventListener('wheel', wheel, true);
    win.removeEventListener('pointerdown', down, true);
    win.removeEventListener('pointermove', move, true);
    win.removeEventListener('pointerup', up, true);
    win.removeEventListener('pointercancel', up, true);
  };
}
