import { useDragging } from './drag';

/*
 * The live slide comes into view in the same frame it turns live (Session 25), but never under a hand (alpha.31).
 * Another helper's Next wound the list as the mouse went for a slide in it: the press put up another slide than the one
 * under the mouse a moment before, or, the button already down, was lost. While a mouse or a finger moves, rolls
 * or is held in the list, or something is dragged, the list stays as it is; once it has rested a moment LIVE comes into
 * view, if it is the live one still. One that was in sight as it went live, or under the hand, has nothing to come for:
 * the hand that pressed it may have rolled on to look ahead, and the list went back under it as it came to rest.
 */

/** So long after its last move a hand rests: longer than a hand takes from its aim to its press. */
const RESTS_MS = 700;
const LOOKS_AGAIN_MS = 100;
/** The middle: the open playlist, or a presentation's slides. Next and Back are not in it. */
const MIDDLE = '[data-testid="column-middle"]';

let watched: EventTarget | null = null;
let over: EventTarget | null = null;
let movedAt = -Infinity;
let held = false;
let at = { x: NaN, y: NaN };

/** What a hand does, a finger too: once it winds the list, the system tells of its touches alone. */
const HAND = 'pointermove pointerdown pointerup pointercancel wheel dragend touchmove touchend touchcancel';

const moved = (event: Event): void => {
  const { buttons, clientX, clientY, screenX, screenY, touches } = event as PointerEvent & TouchEvent;
  // The list wound under a mouse that rests is no move of its own.
  if (event.type === 'pointermove' && screenX === at.x && screenY === at.y) return;
  if (event.type.startsWith('pointer')) at = { x: screenX, y: screenY };
  // A drag's end is told where it began, or, that row taken out meanwhile, to the page: not where the hand is.
  over = event.type === 'dragend' ? document.elementFromPoint(clientX, clientY) : event.target;
  movedAt = performance.now();
  held = event.type.startsWith('touch') ? touches.length > 0 : buttons !== 0;
};

/** Where the hand is, and whether it holds; listened to once in a window. */
export function watchHand(target: EventTarget = window): void {
  if (watched === target) return;
  watched = target;
  for (const type of HAND.split(' ')) target.addEventListener(type, moved, { capture: true, passive: true });
}

const handOn = (row: Element): boolean =>
  useDragging.getState().on ||
  ((held || performance.now() - movedAt < RESTS_MS) &&
    row.closest(MIDDLE)?.contains(over as Node | null) === true);

/** Whether its middle is seen where it stands: whatever scrolls round it, or lies over it. */
function inSight(row: Element): boolean {
  const { left, top, width, height } = row.getBoundingClientRect();
  return row.contains(row.ownerDocument.elementFromPoint(left + width / 2, top + height / 2));
}

/** The live row into view, now or once no hand is on the list. What it returns lets go of that: it is live no more. */
export function liveInView(row: Element): (() => void) | undefined {
  const show = () => {
    row.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  if (!handOn(row)) {
    show();
    return undefined;
  }
  if (inSight(row) || row.contains(over as Node | null)) return undefined;
  const looking = setInterval(() => {
    if (handOn(row)) return;
    clearInterval(looking);
    show();
  }, LOOKS_AGAIN_MS);
  return () => {
    clearInterval(looking);
  };
}
