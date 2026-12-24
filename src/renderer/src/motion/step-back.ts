import { onShowChanged } from '../engine/show-changed';
import { end31, play31 } from './answers31';
import type { Box31 } from './console-choice-motion30';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from './console-motion30';
import { showpiece31 } from './showpiece31';
import { LIT31 } from './stage31';

/*
 * Sheets in layers (alpha.31, the owner's king-like look, 25 Dec): as a dialog, a sheet or the Library opens, what lies
 * behind it steps back a touch, and comes forward again as it closes. The playlists' column and the slides alone: LIVE, the
 * show controls, the bars, the tools and the warnings stand where they stand, and with anything on the screens nothing moves at all, since
 * a slide's row may be pressed beside an open dialog then (ui/beside-show31.ts).
 */
export const STEP_BACK = 0.985;
const BEHIND = [
  ...['left', 'middle', 'wallpaper'].map((slot) => `[data-arrangement-slot="${slot}"]`),
  '[data-left-edge]',
].join();

/** The middle of `whole` as a transform-origin of a part of it, so that the parts go back as one sheet. */
export const originIn = (whole: Box31, part: Box31): string =>
  `${String(whole.left + whole.width / 2 - part.left)}px ${String(whole.top + whole.height / 2 - part.top)}px`;

/** Those that stand back now, each with its movement while that lasts. */
const back = new Map<HTMLElement, Animation | null>();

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

/** To `size` from wherever it is drawn now. */
function go(node: HTMLElement, size: number, ms: number, there: () => void): void {
  const from = getComputedStyle(node).scale;
  const before = back.get(node);
  // Said first: what one that is ended here leaves behind depends on where the part belongs now.
  node.style.scale = size === 1 ? '' : String(size);
  if (before) end31(before);
  const move = play31(
    node,
    [{ scale: from === 'none' ? '1' : from }, { scale: String(size) }],
    { duration: ms, easing: CONSOLE_OUT30 },
    () => {
      if (back.get(node) === move) back.set(node, null);
      there();
    },
  );
  back.set(node, move);
}
function sendBack(node: HTMLElement, origin: string): void {
  node.style.transformOrigin = origin;
  go(node, STEP_BACK, CONSOLE_MOTION30.move, () => undefined);
}
function bringForward(node: HTMLElement): void {
  if (!back.has(node)) return;
  const there = () => {
    if (node.style.scale !== '') return;
    node.style.transformOrigin = '';
    back.delete(node);
  };
  if (showpiece31()) go(node, 1, CONSOLE_MOTION30.page, there);
  else standForward(node);
}
/** Where it belongs, at once. */
function standForward(node: HTMLElement): void {
  const move = back.get(node);
  node.style.scale = '';
  node.style.transformOrigin = '';
  back.delete(node);
  if (move) end31(move);
}

/**
 * All of it stands where it belongs, at once: something went up on the screens, or a line with a key in it came into a part
 * that is on its way (library/UndoBar.tsx), which may be pressed from its first frame.
 */
export function standAllForward(): void {
  for (const node of [...back.keys()]) standForward(node);
}

/** What the Library or Sabha flow lies over steps back under it; what it returns brings it forward. */
export function stepBack(node: HTMLElement): () => void {
  if (!showpiece31()) return () => undefined;
  sendBack(node, '50% 50%');
  const unhear = onShowChanged(standAllForward);
  return () => {
    unhear();
    bringForward(node);
  };
}

/** How many dialogs and sheets lie over the window. */
let layers = 0;
let unhearShow = (): void => undefined;
/** A dialog or a sheet has opened: the window steps back under the first, and comes forward as the last closes. */
export function layerOver(): () => void {
  layers += 1;
  if (layers === 1 && showpiece31()) {
    const window: Box31 = { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const parts = [...document.querySelectorAll<HTMLElement>(BEHIND)].filter(
      (part) => !part.querySelector(LIT31),
    );
    const origins = parts.map((part) => originIn(window, part.getBoundingClientRect()));
    parts.forEach((part, i) => sendBack(part, origins[i] ?? ''));
    unhearShow = onShowChanged(standAllForward);
  }
  let over = false;
  return () => {
    if (over) return;
    over = true;
    layers -= 1;
    if (layers > 0) return;
    unhearShow();
    unhearShow = () => undefined;
    for (const part of document.querySelectorAll<HTMLElement>(BEHIND)) bringForward(part);
  };
}
