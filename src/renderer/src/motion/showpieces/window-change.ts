import { CONSOLE_LINEAR30 } from '../console/console-motion';
import { holedCut31 } from '../cards/holed-cut';
import { brisk31, movementSeen31, paced31 } from './brisk';
import { showpiece31 } from './showpiece';
import './window-change.css';

/*
 * The changes of the whole window (alpha.31, the owner's 23 Dec "crazy animations and transitions from the photos"): a
 * colour is poured from the card pressed, a ring of its own polished metal that runs out over the window; and
 * Pro and Simple turn over like two sides of a cube.
 *
 * What is asked for is done first, and it stands there whole and at rest: nothing of the real window is moved, so every
 * press, key and turn of the wheel lands where it belongs from the first frame, and the parts that measure themselves as
 * they are mounted measure right. The movement is one thing laid over the window that takes no press, and it is gone at
 * the next frame if anything goes live. Nothing is captured (tests/rules/look/colours-and-movement/motionlooks-safety.test.ts).
 */

/** The cube is round within this, and the new mode is plain to read well before. */
const TURN_MS31 = 520;
const POUR_MS31 = 620;
/**
 * What came later than this simply stands there. The movement begins with the change itself, so a busy computer's half
 * second still belongs to its press; after most of a second the hand is somewhere else.
 */
export const LATE_MS31 = 800;

/** Out of the hand at once, and to rest without a bounce. */
const TURN = 'cubic-bezier(0.32, 0.12, 0.18, 1)';
const POUR = 'cubic-bezier(0.36, 0.14, 0.6, 0.86)';

let end: (() => void) | null = null;

/** Lay one movement over the window until its last part is over or it may not play any more. One at a time. */
export function lay31(
  kind: string,
  parts: readonly string[],
  play: (made: HTMLElement[]) => Animation[] | Promise<unknown>,
): void {
  end?.();
  const over = document.createElement('div');
  over.dataset['showpiece'] = kind;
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
  let drawn = performance.now();
  const frames: number[] = [];
  const stop = (): void => {
    if (end === stop) end = null;
    cancelAnimationFrame(next);
    over.remove();
    movementSeen31(frames.splice(0));
  };
  const watch = (at: number): void => {
    frames.push(at - drawn);
    drawn = at;
    if (showpiece31()) next = requestAnimationFrame(watch);
    else stop();
  };
  end = stop;
  document.body.append(over);
  try {
    const moves = play(made);
    void (Array.isArray(moves) ? Promise.all(moves.map((move) => move.finished)) : moves).then(stop, stop);
    next = requestAnimationFrame(watch);
  } catch {
    stop();
  }
}

/**
 * What is asked for, and its word for the moment it has come into the window, where it has one: said as it is drawn,
 * before main's answer is back.
 */
type Change31 = (drawn: () => void) => Promise<boolean>;

/**
 * Do it, and show it in the frame that draws it first, so nobody sees the new window bare and only then its movement:
 * not if it was refused, came late, or something is live by now. What fails after all takes its movement away.
 */
async function changed31(change: Change31, show: () => void): Promise<void> {
  const may = showpiece31();
  const asked = performance.now();
  let told = false;
  const laid: { end: (() => void) | null } = { end: null };
  const drawn = (): void => {
    if (told) return;
    told = true;
    if (!may || performance.now() - asked > LATE_MS31 || !showpiece31()) return;
    show();
    laid.end = end;
  };
  let done = false;
  try {
    done = await change(drawn);
  } finally {
    if (done) drawn();
    // Another movement may lie there by now: only its own goes.
    else if (laid.end !== null && laid.end === end) laid.end();
  }
}

/** The ring's hole and its bright rim, as parts of its own radius (window-change.css draws them so). */
const HOLE = 0.42;

/** How wide the ring must grow from a place in a window this size for its hole to have passed the farthest corner. */
export const poured31 = (x: number, y: number, width: number, height: number): number =>
  (2 * Math.hypot(Math.max(x, width - x), Math.max(y, height - y))) / HOLE;

/** A colour chosen by the mouse is poured over the window from its card, where there is one. `change` says if it was done. */
export const revealColours31 = (choice: string, change: Change31): Promise<void> =>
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
          { duration: paced31(POUR_MS31), easing: POUR, fill: 'both' },
        ),
      ];
    });
  });

/** The cube with its front turned this far, its middle half a window behind the glass. */
export const cube31 = (turned: number): string => `translateZ(-50vw) rotateY(${String(turned)}deg)`;

/** How far down the window the eye is (window-change.css: perspective-origin). */
const EYE = 0.44;
/**
 * The same cube, cut at the top bar's foot: a slow computer keeps the whole bar in sight, not the switch alone. A round
 * hole has the graphics chip draw all of the window into a picture of its own and cut that, in every frame; a straight
 * edge costs it nothing (alpha.33).
 */
function underBar31(over: HTMLElement, cube: HTMLElement, bar: number): void {
  over.style.top = `${String(bar)}px`;
  over.style.perspectiveOrigin = `50% ${String(EYE * innerHeight - bar)}px`;
  cube.style.top = `${String(-bar)}px`;
}

/**
 * Pro and Simple are two sides of one cube: Simple is on its right, and Pro comes back from the left. The side that
 * goes is the colour's polished metal; the one that comes is only light and shade over the new mode, which stands there.
 * The switch that was pressed stays in sight in the new mode's top bar, so that its own movement is seen (alpha.32).
 */
export const turnWindow31 = (to: 'pro' | 'simple', change: Change31): Promise<void> =>
  changed31(change, () => {
    const way = to === 'simple' ? 1 : -1;
    lay31('turn', ['cube', 'side-goes', 'side-comes'], ([cube, goes, comes]) => {
      if (!cube || !goes || !comes) return [];
      cube.dataset['way'] = to;
      // Once the new mode is drawn, before it is seen.
      requestAnimationFrame(() => {
        const over = cube.parentElement;
        const bar = brisk31() ? document.querySelector('[data-header]')?.getBoundingClientRect() : null;
        if (over && bar) {
          underBar31(over, cube, bar.bottom);
          return;
        }
        const pressed = document.querySelector(`[data-console-mode="${to}"]`)?.getBoundingClientRect();
        if (pressed && over)
          over.style.clipPath = holedCut31(innerWidth, innerHeight, [pressed], pressed.height / 2);
      });
      // On a pale window the shade is thin and gone before the turn is: what comes is a side turning into the light.
      const pale = getComputedStyle(document.documentElement).colorScheme === 'light';
      if (pale) cube.dataset['pale'] = '';
      const timing = { duration: paced31(TURN_MS31), easing: TURN, fill: 'both' } as const;
      return [
        cube.animate({ transform: [cube31(-10 * way), cube31(-90 * way)] }, timing),
        goes.animate({ opacity: [1, 1, 0] }, { ...timing, easing: CONSOLE_LINEAR30 }),
        comes.animate(
          pale ? { opacity: [1, 0.85, 0, 0], offset: [0, 0.35, 0.7, 1] } : { opacity: [1, 0.85, 0] },
          { ...timing, easing: CONSOLE_LINEAR30 },
        ),
      ];
    });
  });
