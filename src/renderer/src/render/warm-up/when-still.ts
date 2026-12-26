import { playingHolds } from '../../../../shared/library/save-waits';
import { getCurrentEngineState } from '../../engine/engine-store';
import { sinceShowChanged } from '../../engine/show-changed';
import { engineNow } from '../timer/clock';
import { goesSecond, pointedNow } from './pointed';
import {
  comesOrGoes,
  filmAlone,
  lastSeconds,
  QUIET_MS,
  showChanged,
  showStands,
  sinceChange,
  videoPlays,
} from '../timer-shows/ahead';

/*
 * What a page draws for nobody to see, before it is wanted (alpha.31): the pictures of the library's animated timers
 * (timer-shows/ShowsAhead.tsx) and each drawing that a graphics chip makes ready at its first time (lower-third/films/ahead.ts). One
 * after another, a turn at a time, while the page has nothing to do and its show has stood still for three seconds:
 * never while a slide's video plays in it, something of the show moves or has just changed, or nobody sees the page.
 *
 * A film behind the words may play from the first second to the last, as in many mandirs, and the show never stands
 * still. What the graphics chip makes for the first time waits all the same, for as long as a film of the show moves:
 * the chip is one, and as the stream's page had it begin a drawing, the hall's film stood for three frames. One shown
 * before it is made comes a moment late, and whole (lower-third/films/late.ts). What needs no chip goes on beside a film that has
 * kept it waiting for twenty seconds, in turns far apart. And the one that the operator has come to in the lists
 * (pointed.ts) waits for none of that, for it may be wanted within the second; beside a film the hall's page makes it
 * first, then the stream's.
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
  /** It is cancelled, and never asked again: whatever it still holds goes. */
  end?: () => void;
  /** Whether it is about to be wanted: then it goes before the others, whatever plays. */
  now?: () => boolean;
  /** Whether nothing that it has left is in what is open: then the others go before it. */
  last?: () => boolean;
  /** Its turns have a graphics chip make things for the first time. */
  chip?: boolean;
}

const PAUSE_MS = 20;
/** How long a page that is busy is left alone before it is looked at again; and by what is about to be wanted. */
const BUSY_MS = 1000;
const SOON_MS = 100;
/** How long only a film has moved before what needs no chip goes on beside it; and how far apart its turns are then. */
const FILM_MS = 20_000;
const APART_MS = 2000;
/** How much later than the hall's page the stream's begins with what is about to be wanted, beside a film. */
const SECOND_MS = 250;

/** Nobody can see this page: its window is behind others, minimized or not up. */
export const hidden = (): boolean =>
  document.visibilityState === 'hidden' || document.documentElement.dataset['windowVisible'] === 'no';

/** When the show last stood still here, or something first waited for it to (the engine's clock). */
let stoodAt = 0;
const waitedLong = (): boolean => Math.abs(engineNow() - stoodAt) >= FILM_MS;

/**
 * Whether a film or a camera moves on this page, or, as the show has it, on another: the stream may have none, the hall
 * one. The Stage screen's own background or camera is not meant.
 */
const filmMoves = (): boolean =>
  videoPlays(document) || playingHolds(getCurrentEngineState(), engineNow()) === 'video';
/** When one was last seen to (the engine's clock). */
let filmAt = -Infinity;
const waitsForFilm = (ahead: Ahead): boolean =>
  ahead.chip === true && !ahead.now?.() && Math.abs(engineNow() - filmAt) < QUIET_MS;
const sinceChanged = (now: number): number => Math.min(Math.abs(sinceChange(now)), sinceShowChanged());
/** Whether nothing of the show moves now, nor has for three seconds: a film, on any screen. */
export const allStands = (): boolean => {
  const now = engineNow();
  return !filmMoves() && Math.abs(now - filmAt) >= QUIET_MS && showStands(document, sinceChanged(now));
};

/** How long after a turn of `ahead` its next one is (ms); null: it has none now. */
function pace(ahead: Ahead): number | null {
  const now = engineNow();
  const { pauseMs = PAUSE_MS } = ahead;
  if (hidden() || lastSeconds(getCurrentEngineState()?.timers ?? [], now)) return null;
  if (ahead.now?.()) return comesOrGoes(document) ? null : pauseMs;
  if (waitsForFilm(ahead)) return null;
  const since = sinceChanged(now);
  if (showStands(document, since)) {
    stoodAt = now;
    return pauseMs;
  }
  // On a stream or in a recording a held frame stays for good.
  const besideFilm = !ahead.chip && waitedLong() && !pointedNow().onAir && filmAlone(document, since);
  return besideFilm ? APART_MS : null;
}

const all = new Set<Ahead>();
/** The one that has had a turn, and may hold something. */
let drawing: Ahead | null = null;
function rest(): void {
  const held = drawing;
  drawing = null;
  held?.rest?.();
}
function first(): Ahead | undefined {
  const ones = Array.from(all);
  const free = ones.filter((ahead) => !waitsForFilm(ahead));
  return ones.find((ahead) => ahead.now?.()) ?? free.find((ahead) => !ahead.last?.()) ?? free[0] ?? ones[0];
}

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
  if (all.size > 0 && filmMoves()) filmAt = engineNow();
  const ahead = first();
  if (!ahead) return;
  const its = pace(ahead);
  if (drawing !== ahead || its === null) rest();
  if (its === null) {
    ask(ahead.now?.() ? SOON_MS : BUSY_MS);
    return;
  }
  drawing = ahead;
  const left = ahead.turn();
  if (left !== 'more') all.delete(ahead);
  if (left === 'later') all.add(ahead);
  if (left !== 'more') rest();
  ask(left === 'later' ? Math.max(BUSY_MS, its) : its);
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
  if (!asked) ask(now ? (goesSecond() && filmMoves() ? SECOND_MS : 0) : PAUSE_MS);
  return () => {
    all.delete(ahead);
    if (drawing === ahead) rest();
    ahead.end?.();
  };
}
