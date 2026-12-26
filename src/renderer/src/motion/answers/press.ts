import type { Box31 } from '../console/console-choice-motion';
import { boxForward } from '../showpieces/box-forward';

/*
 * The control last pressed by the mouse, with its place and its look as it was pressed: what a dialog grows out of and
 * folds back into (pour.ts), and where the ring of work just done goes out from (pulse.ts). Kept because by then the
 * control may be gone: a menu's choice, the Undo line, a dialog's own Save.
 */
export interface Pressed31 {
  /** Null once it has gone for good: a dialog names what it came out of, and does not hold it (`opened`). */
  readonly control: HTMLElement | null;
  /** Where it stood as it was pressed. */
  readonly box: DOMRect;
  /** Its own colours and the turn of its corners, as they were: they can no longer be read once it is gone. */
  readonly look: Look31;
  readonly at: number;
  /** The menu or dialog it was in, and the press outside it that opened that. */
  readonly over: Element | null;
  readonly home: Pressed31 | null;
}

export interface Look31 {
  /** Its face from top to bottom where that is a gradient, and its one colour; its edge; its words. */
  readonly face: string;
  /** How large each part of that gradient is drawn, and from where: a metal is drawn wider than its button. */
  readonly fit: string;
  readonly place: string;
  readonly ground: string;
  readonly edge: string;
  readonly words: string;
  readonly round: number;
}
/**
 * What wears a control's face while the control itself has none: drawn aside or leaning with the pointer, going with its
 * new words, or at work (console-pointer-bindings.ts, card-tilt.ts, answers.ts, ui/buttons/ConsoleButtonPaint.tsx).
 */
const WORN31 = [
  ':scope > [data-console-magnetic-face]',
  ':scope > [data-tilt-sheet]',
  ':scope > [data-answer-face]',
  ':scope[data-console-work-face-owner] > [data-console-work-face]',
].join(', ');
export function lookOf31(control: Element): Look31 {
  const style = getComputedStyle(control);
  const worn = control.querySelector(WORN31);
  const paint = worn ? getComputedStyle(worn) : style;
  return {
    face: paint.backgroundImage,
    fit: paint.backgroundSize,
    place: paint.backgroundPosition,
    ground: paint.backgroundColor,
    edge: paint.borderTopColor,
    words: style.color,
    round: parseFloat(style.borderTopLeftRadius) || 0,
  };
}

const CONTROLS =
  "button, a[href], summary, [role='button'], [role='menuitem'], [role='menuitemcheckbox'], [role='menuitemradio'], [role='option'], [role='tab'], .today-tile";
const OVER = "[role='menu'], [role='dialog'], [role='alertdialog']";

let last: Pressed31 | null = null;
/** The last thing done in the window was that press, not a key and not a press on nothing. */
let fresh = false;
/** When the mouse was last pressed, on anything at all. */
let pressed = -Infinity;
/** The press that opened a dialog, as the dialog knew it when it opened (pour.ts); null where no press did. */
const opened = new WeakMap<Element, Pressed31 | null>();

/** Heard once a window (answers-bindings.ts). `point`: a right-click, whose menu begins at the pointer. */
export function rememberPress31(target: Element | null, at: number, point?: { x: number; y: number }): void {
  const control = target?.closest<HTMLElement>(CONTROLS) ?? null;
  const over = target?.closest(OVER) ?? null;
  pressed = at;
  fresh = control !== null;
  if (!control) {
    // On a dialog's own ground, or in a field of it: the way back to what opened it is kept.
    if (!over) last = null;
    return;
  }
  const home = over && last?.over === over ? last.home : last;
  last = {
    control,
    box: point ? new DOMRect(point.x - 8, point.y - 8, 16, 16) : control.getBoundingClientRect(),
    look: lookOf31(control),
    at,
    over,
    home: over ? (opened.has(over) ? (opened.get(over) ?? null) : home) : null,
  };
}
/**
 * A key was used, or what was pressed is dragged: nothing comes out of a button for it. In a menu or a dialog, what opened
 * that is still known.
 */
export function keyed31(target: Element | null): void {
  fresh = false;
  if (!target?.closest(OVER)) last = null;
}
export const lastPress31 = (): Pressed31 | null => (fresh ? last : null);
/** It is that press's doing: not a menu of the computer's own, nor something that ends by itself. */
export const justPressed31 = (): boolean => performance.now() - pressed < 500;
/** What this dialog came out of, for as long as it is open. */
export function openedBy31(dialog: Element, press: Pressed31 | null): void {
  opened.set(dialog, press && named31(press));
}
/**
 * A press whose control and dialog may go. A panel that stays in the window keeps what it last came out of; the button
 * held, it held the whole window of the mode before with it, which had gone.
 */
function named31(press: Pressed31): Pressed31 {
  const [control, over] = [press.control, press.over].map((el) => el && new WeakRef<Element>(el));
  return {
    ...press,
    get control() {
      return (control?.deref() as HTMLElement | undefined) ?? null;
    },
    get over() {
      return over?.deref() ?? null;
    },
    home: press.home && named31(press.home),
  };
}
export const whatOpened31 = (dialog: Element): Pressed31 | null => opened.get(dialog) ?? null;

const seen = (control: HTMLElement): boolean =>
  control.isConnected && control.checkVisibility({ checkOpacity: true, visibilityProperty: true });

/**
 * Where what was pressed stands now: itself, or, once a menu or a dialog has closed over it, what opened that. Null where
 * neither is in sight any more.
 */
export function pressStands31(press: Pressed31): { control: HTMLElement; box: Box31 } | null {
  for (let at: Pressed31 | null = press; at; at = at.home) {
    const { control } = at;
    if (control && seen(control)) {
      const box = boxForward(control);
      if (box.width > 0 && box.height > 0) return { control, box };
    }
    // It went, and its dialog is still over what opened that.
    if (at.over?.isConnected) return null;
  }
  return null;
}
