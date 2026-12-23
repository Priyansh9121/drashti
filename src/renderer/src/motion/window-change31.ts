import { CONSOLE_LINEAR30, CONSOLE_MOTION30, CONSOLE_OUT30 } from './console-motion30';
import { showpiece31 } from './showpiece31';
import './window-change31.css';

/*
 * The changes of the whole window (alpha.31, the owner's 23 Dec "crazy animations and transitions from the photos"): a
 * colour is poured from the card pressed, a ring of its own polished metal that runs out over the window; Pro and
 * Simple turn over like two sides of a cube; and a card opens into its room.
 *
 * What is asked for is done first, and it stands there whole and at rest: nothing of the real window is moved, so every
 * press, key and turn of the wheel lands where it belongs from the first frame, and the parts that measure themselves as
 * they are mounted measure right. The movement is one thing laid over the window that takes no press, and it is gone at
 * the next frame if anything goes live. Nothing is captured (main/motionlooks-safety.test.ts).
 */

/** The cube is round within this, and the new mode is plain to read well before. */
export const TURN_MS31 = 520;
export const POUR_MS31 = 620;
export const OPEN_MS31 = 380;
/** What came later than this simply stands there: its movement would answer no press any more. */
export const LATE_MS31 = 250;

/** Out of the hand at once, and to rest without a bounce. */
const TURN = 'cubic-bezier(0.32, 0.12, 0.18, 1)';
const POUR = 'cubic-bezier(0.36, 0.14, 0.6, 0.86)';

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

let end: (() => void) | null = null;

/** Lay one movement over the window until its last part is over or it may not play any more. One at a time. */
function lay31(kind: string, parts: readonly string[], play: (made: HTMLElement[]) => Animation[]): void {
  end?.();
  const over = document.createElement('div');
  over.dataset['showpiece31'] = kind;
  over.setAttribute('aria-hidden', 'true');
  const made: HTMLElement[] = [];
  for (const part of parts) {
    const node = document.createElement('i');
    node.dataset['part'] = part;
    // The sides are the cube's; everything else lies straight on the window.
    (part.startsWith('side') ? made[0] : over)?.append(node);
    made.push(node);
  }
  let next = 0;
  const stop = (): void => {
    if (end === stop) end = null;
    cancelAnimationFrame(next);
    over.remove();
  };
  const watch = (): void => {
    if (showpiece31()) next = requestAnimationFrame(watch);
    else stop();
  };
  end = stop;
  document.body.append(over);
  try {
    void Promise.all(play(made).map((move) => move.finished)).then(stop, stop);
    next = requestAnimationFrame(watch);
  } catch {
    stop();
  }
}

/** Do it, and only then show it: not if it was refused, came late, or something is live by now. */
async function changed31(change: () => Promise<boolean>, show: () => void): Promise<void> {
  const may = showpiece31();
  const asked = performance.now();
  if (!(await change()) || !may || performance.now() - asked > LATE_MS31 || !showpiece31()) return;
  show();
}

/** The ring's hole and its bright rim, as parts of its own radius (window-change31.css draws them so). */
const HOLE = 0.42;

/** How wide the ring must grow from a place in a window this size for its hole to have passed the farthest corner. */
export const poured31 = (x: number, y: number, width: number, height: number): number =>
  (2 * Math.hypot(Math.max(x, width - x), Math.max(y, height - y))) / HOLE;

/** A colour chosen by the mouse is poured over the window from its card, where there is one. `change` says if it was done. */
export const revealColours31 = (choice: string, change: () => Promise<boolean>): Promise<void> =>
  changed31(change, () => {
    const box = document
      .querySelector(`[role="radio"][data-choice="${CSS.escape(choice)}"]`)
      ?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    lay31('colour', ['pour'], ([pour]) => {
      if (!pour) return [];
      pour.style.left = `${String(x)}px`;
      pour.style.top = `${String(y)}px`;
      const whole = poured31(x, y, innerWidth, innerHeight) / pour.offsetWidth;
      const from = (box.height * 0.7) / pour.offsetWidth;
      return [
        pour.animate(
          [
            { transform: `scale(${String(from)}) rotate(0deg)`, opacity: 0.6 },
            { opacity: 1, offset: 0.12 },
            { opacity: 1, offset: 0.72 },
            { transform: `scale(${String(whole)}) rotate(38deg)`, opacity: 0 },
          ],
          { duration: POUR_MS31, easing: POUR, fill: 'both' },
        ),
      ];
    });
  });

/** The cube with its front turned this far, its middle half a window behind the glass. */
export const cube31 = (turned: number): string => `translateZ(-50vw) rotateY(${String(turned)}deg)`;

/**
 * Pro and Simple are two sides of one cube: Simple is on its right, and Pro comes back from the left. The side that
 * goes is the colour's polished metal; the one that comes is only light and shade over the new mode, which stands there.
 */
export const turnWindow31 = (to: 'pro' | 'simple', change: () => Promise<boolean>): Promise<void> =>
  changed31(change, () => {
    const way = to === 'simple' ? 1 : -1;
    lay31('turn', ['cube', 'side-goes', 'side-comes'], ([cube, goes, comes]) => {
      if (!cube || !goes || !comes) return [];
      cube.dataset['way'] = to;
      const timing = { duration: TURN_MS31, easing: TURN, fill: 'both' } as const;
      return [
        cube.animate({ transform: [cube31(-10 * way), cube31(-90 * way)] }, timing),
        goes.animate({ opacity: [1, 1, 0] }, { ...timing, easing: CONSOLE_LINEAR30 }),
        comes.animate({ opacity: [1, 0.85, 0] }, { ...timing, easing: CONSOLE_LINEAR30 }),
      ];
    });
  });

const placeOf = (of: Element | Place): Place => (of instanceof Element ? of.getBoundingClientRect() : of);

/** The place `from` as a movement of something that stands in the place `to`. */
export const grownFrom31 = (from: Place, to: Place): string =>
  `translate(${String(from.left - to.left)}px, ${String(from.top - to.top)}px) scale(${String(from.width / to.width)}, ${String(from.height / to.height)})`;

/**
 * A card opens into its room: call it once the room stands there, with the card (or the place it had, taken before it
 * went). A plate edged in the colour's metal grows from the card to the room's own size and clears; the room under it is
 * there from the first frame. Nothing plays where a showpiece may not.
 */
export function openInto31(card: Element | Place, room: Element | null): void {
  if (!room || !showpiece31()) return;
  const from = placeOf(card);
  const to = placeOf(room);
  if (from.width < 1 || from.height < 1 || to.width < 1 || to.height < 1) return;
  lay31('open', ['plate'], ([plate]) => {
    if (!plate) return [];
    for (const side of ['left', 'top', 'width', 'height'] as const)
      plate.style[side] = `${String(to[side])}px`;
    return [
      plate.animate(
        { transform: [grownFrom31(from, to), 'none'] },
        { duration: CONSOLE_MOTION30.move + 40, easing: CONSOLE_OUT30, fill: 'both' },
      ),
      plate.animate({ opacity: [1, 0.9, 0], offset: [0, 0.4, 1] }, { duration: OPEN_MS31, fill: 'both' }),
    ];
  });
}
