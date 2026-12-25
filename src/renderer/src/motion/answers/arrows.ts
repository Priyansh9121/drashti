import { end31, play31 } from './answers';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../console/console-motion';
import { showAsked31 } from '../showpieces/show-asked';

/*
 * When an arrow goes (the owner, 25 Dec 2026: "the arrow movements in app can be more premium"). How each kind moves is
 * ui/movement/arrows.css: here one number runs once from 0 to 1 on its <svg>, and beside its lines stands a copy of them for as
 * long, the next one that comes in as it goes. Paint alone: nothing of it takes a press, and nothing is left.
 */
const named = (...names: string[]) => `svg:is(${names.map((name) => `.lucide-${name}`).join(', ')})`;
/** These say where a press leads as the mouse comes to them. */
const BACK = named('chevron-left', 'arrow-left');
const LEADS = `${named('chevron-right', 'arrow-right', 'arrow-up-right')}, ${BACK}`;
/** These go the way the press moves something. */
const GOES = named(
  ...['chevron-up', 'chevron-down', 'arrow-up', 'arrow-down', 'arrow-up-to-line', 'arrow-down-to-line'],
  ...['a-arrow-up', 'a-arrow-down', 'maximize-2', 'minimize-2', 'undo-2', 'redo-2', 'repeat', 'shuffle'],
);
const ROUND = named('rotate-cw', 'rotate-ccw', 'refresh-cw');
/**
 * A fold's and a menu's stand as what they open does; the Sabha flow's Back and Next are pressed over and over; and as a
 * playlist's row moves, only the pressed button's own give is seen (tests/e2e/appearance/motion.spec.ts).
 */
const STILL =
  '[data-show-control], [data-arrow-still31], [data-move], [aria-haspopup], :disabled, [data-busy]';

const arrowOf = (button: Element, kinds: string): SVGElement | null => {
  const arrow = button.closest(STILL) ? null : button.querySelector<SVGElement>(kinds);
  return arrow?.matches('[data-fold-chevron]') ? null : arrow;
};

const RUN = [{ '--arrow-run': 0 }, { '--arrow-run': 1 }];
/** Back by a fifth of the way (its square), then as the others. */
const RUN_BACK = [{ '--arrow-run': 0 }, { '--arrow-run': -0.45, offset: 0.375 }, { '--arrow-run': 1 }].map(
  (frame) => ({ ...frame, easing: CONSOLE_OUT30 }),
);
const going = new WeakMap<SVGElement, Animation>();
function go(arrow: SVGElement): void {
  // Pressed again before it is there: the next press's is a new one.
  const before = going.get(arrow);
  if (before) end31(before);
  const next = arrow.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
  next.dataset['next'] = '';
  if (!arrow.matches(`${ROUND}, .lucide-arrow-up-right`)) {
    next.append(...[...arrow.children].map((line) => line.cloneNode(true)));
    arrow.append(next);
  }
  arrow.dataset['arrow'] = '';
  const back = arrow.matches(BACK);
  const run = play31(
    arrow,
    back ? RUN_BACK : RUN,
    { duration: CONSOLE_MOTION30.arrow, easing: back ? 'linear' : CONSOLE_OUT30 },
    () => {
      going.delete(arrow);
      next.remove();
      delete arrow.dataset['arrow'];
    },
  );
  going.set(arrow, run);
}

/** The mouse has come to a button (ui/buttons/use-console-motion.ts): while anything is live, nothing moves for that alone. */
export function arrowLeads(button: Element): void {
  const arrow = showAsked31() ? null : arrowOf(button, LEADS);
  if (!arrow) return;
  arrow.dataset['arrowLeans'] = '';
  go(arrow);
}
/** The mouse has left it, and its arrow has come back. */
export function arrowRests(button: Element): void {
  for (const arrow of button.querySelectorAll('[data-arrow-leans]'))
    arrow.removeAttribute('data-arrow-leans');
}
/** The mouse has pressed it. */
export function arrowGoes(button: Element): void {
  const arrow = arrowOf(button, `${LEADS}, ${GOES}, ${ROUND}`);
  if (arrow) go(arrow);
}
/**
 * On a phone's own page, where no window's motion says whether it may: the arrow tapped, and what it steps through comes in
 * the same way, a little.
 */
export function arrowSteps(
  { currentTarget, detail }: { currentTarget: Element; detail: number },
  what: Element | null,
  to: -1 | 1,
): void {
  if (
    detail === 0 ||
    !matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)').matches
  )
    return;
  arrowGoes(currentTarget);
  what?.animate([{ translate: `${String(to * 24)}px 0` }, { translate: '0 0' }], {
    duration: CONSOLE_MOTION30.page,
    easing: CONSOLE_OUT30,
  });
}
