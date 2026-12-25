import { sinceShowChanged } from '../engine/show-changed';
import { engineNow } from './clock';
import { pagePlace, pointedNow } from './pointed';
import {
  comesOrGoes,
  filmAlone,
  lastSeconds,
  showChanged,
  showStands,
  sinceChange,
} from './timer-shows/ahead';

/*
 * What a page draws for nobody to see, before it is wanted (alpha.31): the pictures of the library's animated timers
 * (timer-shows/ShowsAhead.tsx) and each drawing that a graphics chip makes ready at its first time (films/ahead.ts). One
 * after another, a turn at a time, while the page has nothing to do and its show has stood still for three seconds:
 * never while a slide's video plays in it, something of the show moves or has just changed, or nobody sees the page.
 *
 * A film behind the words may play from the first second to the last, as in many mandirs, and the show never stands
 * still. So where that alone has kept the rest waiting for twenty seconds, it goes on in single turns far apart: a turn
 * that holds the film for a frame is not seen, a row of them is; nor does one page's fall together with another's, for
 * the chip is one. And the one that the operator has come to in the lists (pointed.ts) waits for none of that: it may be
 * wanted within the second.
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
  /** Whether it is about to be wanted: then it goes before the others, whatever plays. */
  now?: () => boolean;
}

const PAUSE_MS = 20;
/** How long a page that is busy is left alone before it is looked at again; and by what is about to be wanted. */
const BUSY_MS = 1000;
const SOON_MS = 100;
/** How long only a film has moved before the rest goes on beside it; how far apart its turns are then, and the pages'. */
const FILM_MS = 20_000;
const APART_MS = 2000;
const PAGE_MS = 250;

/** Nobody can see this page: its window is behind others, minimized or not up. */
export const hidden = (): boolean =>
  document.visibilityState === 'hidden' || document.documentElement.dataset['windowVisible'] === 'no';

/** When the show last stood still here, or something first waited for it to (the engine's clock). */
let stoodAt = 0;
const waitedLong = (): boolean => Math.abs(engineNow() - stoodAt) >= FILM_MS;

/** Whether `ahead` has a turn now, and how long until the next one (ms); null: the show is busy. */
function pace(ahead: Ahead): { now: boolean; next: number } | null {
  const now = engineNow();
  const { pauseMs = PAUSE_MS } = ahead;
  if (hidden() || lastSeconds(now)) return null;
  if (ahead.now?.()) return comesOrGoes(document) ? null : { now: true, next: pauseMs };
  const since = Math.min(Math.abs(sinceChange(now)), sinceShowChanged());
  if (showStands(document, since)) {
    stoodAt = now;
    return { now: true, next: pauseMs };
  }
  // On a stream or in a recording a held frame stays for good.
  if (!waitedLong() || pointedNow().onAir || !filmAlone(document, since)) return null;
  const past = (now + APART_MS - ((pagePlace() * PAGE_MS) % APART_MS)) % APART_MS;
  return { now: past < PAGE_MS, next: APART_MS - past };
}

const all = new Set<Ahead>();
/** The one that has had a turn, and may hold something. */
let drawing: Ahead | null = null;
function rest(): void {
  const held = drawing;
  drawing = null;
  held?.rest?.();
}
const first = (): Ahead | undefined =>
  Array.from(all).find((ahead) => ahead.now?.()) ?? (all.values().next().value as Ahead | undefined);

/** The wait before the next turn; undefined: none, or that turn is asked for. */
let waits: ReturnType<typeof setTimeout> | undefined;
let asked = false;
function ask(ms: number): void {
  asked = true;
  // eslint-disable-next-line no-restricted-syntax -- only when drawings nobody sees yet are made: it decides no frame
  waits = setTimeout(() => {
    waits = undefined;
    // eslint-disable-next-line no-restricted-syntax -- the same: a moment in which the page has nothing to do
    requestIdleCallback(next, first()?.now?.() ? { timeout: SOON_MS } : undefined);
  }, ms);
}
function next(): void {
  asked = false;
  const ahead = first();
  if (!ahead) return;
  const its = pace(ahead);
  // Between turns far apart it keeps what it holds, through a press of Next too, or slides would have it begin anew.
  if (drawing !== ahead || (its === null && !waitedLong())) rest();
  if (its === null) {
    ask(ahead.now?.() ? SOON_MS : BUSY_MS);
    return;
  }
  if (!its.now) {
    ask(its.next);
    return;
  }
  drawing = ahead;
  const left = ahead.turn();
  if (left !== 'more') all.delete(ahead);
  if (left === 'later') all.add(ahead);
  if (left !== 'more') rest();
  ask(left === 'later' ? Math.max(BUSY_MS, its.next) : its.next);
}

/** Has `ahead` drawn while the show stands still, three seconds from now at the earliest, or at once. Its cancel. */
export function whenStill(ahead: Ahead): () => void {
  // A browser without idle moments (Safari's, on a phone) draws it as it is wanted.
  if (typeof requestIdleCallback !== 'function') return () => undefined;
  const now = ahead.now?.() === true;
  if (!now) showChanged(engineNow());
  if (all.size === 0) stoodAt = engineNow();
  all.add(ahead);
  if (now && waits !== undefined) {
    clearTimeout(waits);
    asked = false;
  }
  if (!asked) ask(now ? 0 : PAUSE_MS);
  return () => {
    all.delete(ahead);
    if (drawing === ahead) rest();
  };
}
