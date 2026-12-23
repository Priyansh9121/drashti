import { CONSOLE_GLIDE30, CONSOLE_MOTION30 } from './console-motion30';
import { showpiece31 } from './showpiece31';
import './colour-reveal31.css';

/** Long enough to be seen crossing the window. */
export const REVEAL_MS31 = 4 * CONSOLE_MOTION30.move;

/**
 * The circle from a place in a window this size that ends by covering all of it. In parts of the window, not in pixels:
 * on a sharp screen the picture's own pixels are half the page's, and the circle began halfway to the corner.
 */
export function circles31(x: number, y: number, width: number, height: number): [from: string, to: string] {
  const far = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  const whole = Math.hypot(width, height) / Math.SQRT2;
  const at = `${String((x / width) * 100)}% ${String((y / height) * 100)}%`;
  return [`circle(0% at ${at})`, `circle(${String((far / whole) * 100)}% at ${at})`];
}

/**
 * A colour chosen by the mouse spreads over the window in a circle from the card pressed (alpha.31; the owner's photos:
 * clip-path reveal). The choice itself is made as ever, by `change`; only its picture is held back to be uncovered. The
 * page underneath takes every press meanwhile (colour-reveal31.css), and the picture goes at once if anything goes live.
 */
export async function revealColours31(from: Element | null, change: () => Promise<void>): Promise<void> {
  const box = from?.getBoundingClientRect();
  if (!box || box.width === 0 || document.visibilityState !== 'visible' || !showpiece31()) {
    await change();
    return;
  }
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const shown = document.startViewTransition(change);
  let over = false;
  const watch = (): void => {
    if (over) return;
    if (!showpiece31()) shown.skipTransition();
    else requestAnimationFrame(watch);
  };
  shown.ready.then(
    () => {
      requestAnimationFrame(watch);
      document.documentElement.animate(
        { clipPath: circles31(x, y, innerWidth, innerHeight) },
        { duration: REVEAL_MS31, easing: CONSOLE_GLIDE30, pseudoElement: '::view-transition-new(root)' },
      );
    },
    // Passed over (a quicker choice, a hidden window): the colour is there all the same.
    () => undefined,
  );
  void shown.finished
    .catch(() => undefined)
    .finally(() => {
      over = true;
    });
  await shown.updateCallbackDone;
}
