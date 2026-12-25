import { handMotion31 } from '../../ui/buttons/use-console-motion';
import { play31 } from './answers';
import { CONSOLE_OUT30 } from '../console/console-motion';
import { flourish31 } from '../showpieces/showpiece';

/*
 * Icons that say what they do (alpha.31; the owner's sheet of moving icons, 25 Dec 2026): a stopwatch's hand goes round,
 * a bin lifts its lid, a book opens. Once each time, when its control is pointed at or pressed, and then still. What moves
 * in which icon, how far and how long, is all in styles/icon-moves.css; here is when, and what plays it: as Console's
 * other answers to a press (answers.ts), so what stops those stops these.
 */

/** A pointer that only crosses a control on its way elsewhere, or presses it, sets nothing moving by being there. */
const RESTS_MS = 200;

const CONTROL = 'button, a[href], summary, .today-tile, [data-panel-heading]';
/**
 * The keys of the show, the hall's switches, what cannot be pressed now, and pictures of a window keep still; and a key
 * that is held for, whose bin opens only as it is full (ui/buttons/hold-button.css).
 */
const STILL =
  '[data-show-control], [data-testid="screen-switches"], [data-a11y-picture], [data-hold], :disabled, [aria-disabled="true"]';

/** The movements come with the first hand that asks for one, so a window opens without them. */
const sheet = () => import('../../styles/icon-moves.css');

/** How a part says how far each of the three goes. */
const FAR = [
  ['translate', '--m'],
  ['scale', '--s'],
  ['rotate', '--r'],
] as const;
/** `round`: about its place, as a glass looks and a pen writes. */
const ABOUT: [number, string][] = [
  [0.25, '8% -7%'],
  [0.5, '4% 8%'],
  [0.75, '-8% 2%'],
];
/** A part's movements, each of one thing and by itself. Its wait is the first of its time, so all of it is in its length. */
function play(part: Element): Animation[] {
  const says = getComputedStyle(part);
  const said = (name: string) => says.getPropertyValue(name);
  const [way, lasts, after] = [said('--moves'), Number(said('--lasts')), Number(said('--after'))];
  const duration = after + lasts;
  return FAR.flatMap(([what, how]) => {
    const far = said(how);
    if (!far || far === 'none') return [];
    const rest = said(what);
    const begins = way === 'from' ? far : rest;
    const goes = way === 'round' ? ABOUT : way === 'out' ? [[0.45, far] as const] : [];
    const frames = [[0, begins] as const, ...goes].map(([at, value]) => ({
      [what]: value,
      offset: (after + at * lasts) / duration,
      easing: CONSOLE_OUT30,
    }));
    return [
      play31(part, [{ [what]: begins, offset: 0 }, ...frames, { [what]: rest, offset: 1 }], { duration }),
    ];
  });
}
function moveIcons(control: Element): void {
  for (const icon of control.querySelectorAll('svg.lucide:not([data-moves])')) {
    if (icon.closest(STILL)) continue;
    icon.setAttribute('data-moves', '');
    const plays = [icon, ...icon.children].flatMap(play);
    void Promise.allSettled(plays.map((a) => a.finished)).then(() => icon.removeAttribute('data-moves'));
  }
}

let last: EventTarget | null = null;
let on: Element | null = null;
let rests: ReturnType<typeof setTimeout> | undefined;
/** Where the mouse is now. Only while nothing is live: a hand on its way in a sabha sets nothing moving. */
export function pointIcons(target: EventTarget | null): void {
  if (target === last) return;
  last = target;
  const control = target instanceof Element ? target.closest(CONTROL) : null;
  if (control === on) return;
  on = control;
  clearTimeout(rests);
  if (control)
    rests = setTimeout(() => {
      if (flourish31())
        void sheet().then(() => {
          if (on === control) moveIcons(control);
        });
    }, RESTS_MS);
}

/** What the mouse pressed answers for itself, while something is live too, and no more for the mouse that rests on it. */
export function pressIcons(target: EventTarget | null): void {
  clearTimeout(rests);
  const control = target instanceof Element && handMotion31() ? target.closest(CONTROL) : null;
  if (control) void sheet().then(() => moveIcons(control));
}
