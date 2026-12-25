import { handMotion31 } from '../ui/use-console-motion30';
import { flourish31 } from './showpiece31';

/*
 * Icons that say what they do (alpha.31; the owner's sheet of moving icons, 25 Dec 2026): a stopwatch's hand goes round,
 * a bin lifts its lid, a book opens. Once each time, when its control is pointed at or pressed, and then still. What moves
 * in which icon is all in styles/icon-moves.css; here is only when: the attribute that starts it is put on and taken off.
 */

/** As long as the longest of them, with its delay (styles/icon-moves.css): a press is answered in 300 ms at most. */
export const ICON_MOVES_MS = 300;
/** A pointer that only crosses a control on its way elsewhere sets nothing moving. */
const RESTS_MS = 60;

const CONTROL = 'button, a[href], summary, .today-tile, [data-panel-heading]';
/**
 * The keys of the show, the hall's switches, what cannot be pressed now, and pictures of a window keep still; and a key
 * that is held for, whose bin opens only as it is full (ui/hold-button.css).
 */
const STILL =
  '[data-show-control], [data-testid="screen-switches"], [data-a11y-picture], [data-hold], :disabled, [aria-disabled="true"]';

/** The movements come with the first hand that asks for one, so a window opens without them. */
const sheet = () => import('../styles/icon-moves.css');

function moveIcons(control: Element): void {
  for (const icon of control.querySelectorAll('svg.lucide:not([data-moves])')) {
    if (icon.closest(STILL)) continue;
    icon.setAttribute('data-moves', '');
    setTimeout(() => icon.removeAttribute('data-moves'), ICON_MOVES_MS);
  }
}

let last: EventTarget | null = null;
let on: Element | null = null;
/** Where the mouse is now. Only while nothing is live: a hand on its way in a sabha sets nothing moving. */
export function pointIcons(target: EventTarget | null): void {
  if (target === last) return;
  last = target;
  const control = target instanceof Element ? target.closest(CONTROL) : null;
  if (control === on) return;
  on = control;
  if (control)
    setTimeout(() => {
      if (on === control && flourish31())
        void sheet().then(() => {
          if (on === control) moveIcons(control);
        });
    }, RESTS_MS);
}

/** What the mouse pressed answers for itself, while something is live too. */
export function pressIcons(target: EventTarget | null): void {
  const control = target instanceof Element && handMotion31() ? target.closest(CONTROL) : null;
  if (control) void sheet().then(() => moveIcons(control));
}
