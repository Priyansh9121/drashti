import { CONSOLE_GLIDE30, CONSOLE_MOTION30 } from './console-motion30';
import { showpiece31 } from './showpiece31';
import './window-change31.css';

/*
 * The two changes of the whole window (alpha.31, the owner's 23 Dec "crazy animations and transitions from the photos"):
 * a colour spreads in a circle from the card pressed (clip-path reveal), and Pro and Simple turn over like two sides of
 * a cube (cylinder carousel). What is asked for is done as ever; only its picture is shown on the way. The page
 * underneath takes every press meanwhile (window-change31.css), and the picture goes at once if anything goes live.
 */

/** Long enough to be seen crossing the window. */
export const CHANGE_MS31 = 4 * CONSOLE_MOTION30.move;

interface WindowChange {
  old?: Keyframe[] | PropertyIndexedKeyframes;
  new: Keyframe[] | PropertyIndexedKeyframes;
}

async function changeWindow31(change: () => Promise<void>, frames: () => WindowChange | null): Promise<void> {
  const seen = typeof document !== 'undefined' && document.visibilityState === 'visible';
  const how = seen && showpiece31() ? frames() : null;
  if (!how) {
    await change();
    return;
  }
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
      for (const side of ['old', 'new'] as const)
        if (how[side])
          document.documentElement.animate(how[side], {
            duration: CHANGE_MS31,
            easing: CONSOLE_GLIDE30,
            fill: 'both',
            pseudoElement: `::view-transition-${side}(root)`,
          });
    },
    // Passed over (a quicker press, a hidden window): what was asked for is there all the same.
    () => undefined,
  );
  void shown.finished
    .catch(() => undefined)
    .finally(() => {
      over = true;
    });
  await shown.updateCallbackDone;
}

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

/** A colour chosen by the mouse spreads over the window from its card, where there is one. */
export const revealColours31 = (choice: string, change: () => Promise<void>): Promise<void> =>
  changeWindow31(change, () => {
    const box = document
      .querySelector(`[role="radio"][data-choice="${CSS.escape(choice)}"]`)
      ?.getBoundingClientRect();
    return box && box.width > 0
      ? {
          new: {
            clipPath: circles31(box.left + box.width / 2, box.top + box.height / 2, innerWidth, innerHeight),
          },
        }
      : null;
  });

/** One side of the cube, turned this far: its own middle is half a window behind the glass. */
export const side31 = (turned: number): string =>
  `perspective(240vw) translateZ(-50vw) rotateY(${String(turned)}deg) translateZ(50vw)`;

/** Pro and Simple are two sides of one cube: Simple is on its right, and Pro comes back from the left. */
export const turnWindow31 = (to: 'pro' | 'simple', change: () => Promise<void>): Promise<void> =>
  changeWindow31(change, () => {
    const way = to === 'simple' ? 1 : -1;
    // A step back at the half way, so the cube's edge does not come through the glass.
    return {
      old: { transform: [side31(0), side31(-45 * way), side31(-90 * way)], opacity: [1, 1, 0.4] },
      new: { transform: [side31(90 * way), side31(45 * way), side31(0)], opacity: [0.4, 1, 1] },
    };
  });
