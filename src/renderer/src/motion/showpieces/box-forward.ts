import type { Box31 } from '../console/console-choice-motion';

/*
 * Where a part stands once what is drawn behind a dialog has come forward again. Every page with a button asks this
 * (press.ts); the stepping back itself (step-back.ts) and all it moves by are only for a window with dialogs.
 */

/** Those that stand back now, each with its movement while that lasts: step-back.ts puts them here and takes them out. */
export const back = new Map<HTMLElement, Animation | null>();

/** Where `node` stands once what stands back has come forward: what goes back into a key goes there. */
export function boxForward(node: Element): Box31 {
  const now = node.getBoundingClientRect();
  const part = [...back.keys()].find((one) => one.contains(node));
  if (!part) return now;
  const { scale, transformOrigin } = getComputedStyle(part);
  const size = Number(scale) || 1;
  const drawn = part.getBoundingClientRect();
  const [x = 0, y = 0] = transformOrigin.split(' ').map(parseFloat);
  // The point it is drawn smaller about: at `x`, `y` of its whole box, wherever that box's own corner is drawn now.
  const [across, down] = [drawn.left + x * size, drawn.top + y * size];
  // In the browser's own steps, a 64th of a pixel: the very place it was pressed at.
  const whole = (px: number) => Math.round(px * 64) / 64;
  return {
    left: whole(across + (now.left - across) / size),
    top: whole(down + (now.top - down) / size),
    width: whole(now.width / size),
    height: whole(now.height / size),
  };
}
