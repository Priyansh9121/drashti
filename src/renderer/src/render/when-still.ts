import { sinceShowChanged } from '../engine/show-changed';
import { engineNow } from './clock';
import { showChanged, showStands, sinceChange } from './timer-shows/ahead';

/*
 * What a page draws for nobody to see, before it is wanted (alpha.31): the pictures of the library's animated timers
 * (timer-shows/ShowsAhead.tsx) and each drawing that a graphics chip makes ready at its first time (films/ahead.ts). One
 * after another, a turn at a time, while the page has nothing to do and its show has stood still for three seconds:
 * never while a video plays in it, something of the show moves or has just changed, or nobody sees the page.
 */

/** 'more': another turn, please; 'later': not now, the others go first; 'none': it is all there. */
export type Left = 'more' | 'later' | 'none';
export interface Ahead {
  /** Its next drawing. A graphics chip makes one program ready in a turn, never two: every window waits for it. */
  turn: () => Left;
  /** Between its turns (ms). */
  pauseMs?: number;
  /** Gives back what it holds: the show moves again, it is all there, or the others go first. */
  rest?: () => void;
}

const PAUSE_MS = 20;
/** How long a page that is busy is left alone before it is looked at again. */
const BUSY_MS = 1000;

/** Nobody can see this page: its window is behind others, minimized or not up. */
export const hidden = (): boolean =>
  document.visibilityState === 'hidden' || document.documentElement.dataset['windowVisible'] === 'no';
const busy = (): boolean =>
  hidden() || !showStands(document, Math.min(Math.abs(sinceChange(engineNow())), sinceShowChanged()));

const all = new Set<Ahead>();
/** The one that has had a turn, and may hold something. */
let drawing: Ahead | null = null;
function rest(): void {
  const held = drawing;
  drawing = null;
  held?.rest?.();
}
let asked = false;
function ask(ms: number): void {
  asked = true;
  // eslint-disable-next-line no-restricted-syntax -- only when drawings nobody sees yet are made: it decides no frame
  setTimeout(() => {
    // eslint-disable-next-line no-restricted-syntax -- the same: a moment in which the page has nothing to do
    requestIdleCallback(next);
  }, ms);
}
function next(): void {
  asked = false;
  const [ahead] = all;
  if (!ahead) return;
  if (busy()) {
    rest();
    ask(BUSY_MS);
    return;
  }
  drawing = ahead;
  const left = ahead.turn();
  if (left !== 'more') all.delete(ahead);
  if (left === 'later') all.add(ahead);
  if (left !== 'more') rest();
  ask(left === 'later' ? BUSY_MS : (ahead.pauseMs ?? PAUSE_MS));
}

/** Has `ahead` drawn while the show stands still, three seconds from now at the earliest. Its cancel. */
export function whenStill(ahead: Ahead): () => void {
  // A browser without idle moments (Safari's, on a phone) draws it as it is wanted.
  if (typeof requestIdleCallback !== 'function') return () => undefined;
  showChanged(engineNow());
  all.add(ahead);
  if (!asked) ask(PAUSE_MS);
  return () => {
    all.delete(ahead);
    if (drawing === ahead) rest();
  };
}
