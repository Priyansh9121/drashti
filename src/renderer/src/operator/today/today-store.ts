import { create } from 'zustand';
import type { TodayFacts } from '../../../../shared/calendar/today';
import { useEngine } from '../../engine/engine-store';
import { clickPlaylist, usePlaylists } from '../../playlists/panel/playlist-store';
import { layToday31 } from '../../motion/cards/cascade';
import { openCard31 } from '../../motion/showpieces/pour';
import { holdOpening } from '../../ui/movement/motion';
import { type ContinueCard, todayAtStart } from './today-view';

/*
 * Today (alpha.28 UI pass, P8): the welcome in the middle of the operator window, in place of Start here. Shown:
 * - wherever Start here was (nothing chosen: an empty library, Skip for now, the open presentation deleted);
 * - as the window opens, for an operator with somewhere to continue (today-view.ts's todayAtStart), decided once and
 *   only before the window has opened (data-opened), so it never arrives after the window has settled: the window
 *   waits for Today's read and the show's first state (ui/movement/motion.ts's holdOpening), as it does for its first data;
 * - again from "Drashti" in the top bar.
 * Any pick in the left column (a playlist, the library's sheet, the Sabha flow), Esc, or one of its own cards leaves it,
 * and the middle shows what it would have shown. It is view state only: what is chosen underneath (the library's
 * first presentation, as before) never changes for it, and the show's keys work at once throughout.
 */

interface TodayView {
  /** Shown over the middle's own content (at start, or from "Drashti"). */
  shown: boolean;
  /** Today's one read (shared/calendar/today.ts), once it has come. */
  facts: TodayFacts | null;
}

const EMPTY: TodayFacts = { continueAt: null, recent: [] };

export const useToday = create<TodayView>(() => ({ shown: false, facts: null }));

/** Read where the operator left off and the recent playlists (each time Today is shown: they move on). */
export async function readToday(): Promise<void> {
  const facts = await window.drashti.playlists.today().catch(() => EMPTY);
  useToday.setState({ facts });
}

/** Today again ("Drashti" in the top bar). */
export function showToday(): void {
  const comes = !useToday.getState().shown;
  useToday.setState({ shown: true });
  void readToday();
  // It is in the page by the next frame, and its cards are laid there from the first one it is seen in.
  if (comes) requestAnimationFrame(layToday31);
}

/** The middle's own content again. */
export function leaveToday(): void {
  if (useToday.getState().shown) useToday.setState({ shown: false });
}

/** Open the playlist to continue: at its row and slide too when `atSlide` (brought into view, never put up). */
export async function continueIn(card: ContinueCard, atSlide: boolean): Promise<void> {
  await openCard31(async () => {
    leaveToday();
    await clickPlaylist(card.node.id);
  });
  if (atSlide && card.itemId !== null) bringIntoView(card.itemId, card.slideIndex);
}

/** Open a recent playlist. */
export async function openRecent(playlistId: string): Promise<void> {
  await openCard31(async () => {
    leaveToday();
    await clickPlaylist(playlistId);
  });
}

/**
 * The longest the slide to continue at is waited for: its deck is read, then drawn a few slides a turn (rows-drawn.ts).
 * No longer, or the list could move just as the operator comes to press a row.
 */
const LOOKS_MS = 2_000;

/**
 * The row to continue at, scrolled to the middle of the open playlist once it is drawn, then its slide as soon as that
 * is (alpha.31: a slide far down a deck comes some turns after its row, and only the row was brought). The operator's
 * own wheel, press or key ends it, so the list never moves under a hand; the second press of a double click on the card
 * does not (only mousedown counts its presses; a finger that scrolls sends none, so touchstart too). Only scrolled: a
 * row's click puts it up (a show control), and a focused row would take Space or Enter.
 */
function bringIntoView(itemId: string, slideIndex: number | null): void {
  const until = performance.now() + LOOKS_MS;
  const over = new AbortController();
  let atRow = false;
  const look = () => {
    if (over.signal.aborted) return;
    const row = document.querySelector(`[data-item-row="${CSS.escape(itemId)}"]`);
    const slide =
      slideIndex === null
        ? null
        : row?.querySelector(`[data-testid="slide-thumb"][data-index="${String(slideIndex)}"]`);
    const target = slide ?? (atRow ? null : row);
    target?.scrollIntoView({ block: 'center' });
    atRow ||= row !== null;
    if (slide || (atRow && slideIndex === null) || performance.now() > until) over.abort();
    else requestAnimationFrame(look);
  };
  for (const own of ['wheel', 'mousedown', 'touchstart', 'keydown'] as const)
    window.addEventListener(
      own,
      (event) => {
        if (event.detail < 2) over.abort();
      },
      { capture: true, passive: true, signal: over.signal },
    );
  requestAnimationFrame(look);
}

// ---- as the window opens ------------------------------------------------------------

let decided = false;

const windowOpened = () => document.documentElement.hasAttribute('data-opened');

/**
 * Decide once whether Today greets the operator: when its read, the playlists and the show's state are all in, and
 * only while the window has not yet opened (with the opening playing, under its field), so nothing arrives later.
 * Once the window has opened (its first data in and the page idle, or the operator's first key or click) it is too
 * late: Today stays away until "Drashti" brings it (a28-review-ui's REVIEW-ui.md #3).
 */
function decide(): void {
  if (decided) return;
  if (windowOpened()) {
    decided = true;
    return;
  }
  const { facts } = useToday.getState();
  const { tree, openId } = usePlaylists.getState();
  const state = useEngine.getState().state;
  const ready = facts !== null && state !== null && (facts.continueAt === null || tree.length > 0);
  if (!ready) return;
  decided = true;
  const somethingLive =
    state.live.presentationId !== null || state.live.playlist !== null || state.layers.slide !== null;
  if (todayAtStart({ continueAt: facts.continueAt, tree, somethingLive, playlistOpen: openId !== null }))
    useToday.setState({ shown: true });
}

let started: Promise<void> | null = null;

/** Once a page, as Pro Mode starts in it: resolved once Today is decided. */
export const startToday = (): Promise<void> => (started ??= greet());

function greet(): Promise<void> {
  // The window keeps opening until Today's read and the show's first state are in (the library and the playlists
  // are App.tsx's hold), so Today is decided before it opens.
  const open = holdOpening();
  let known: () => void = () => undefined;
  const release = () => {
    open();
    known();
  };
  let read = false;
  const offs: (() => void)[] = [];
  const check = () => {
    decide();
    if (decided) {
      for (const off of offs.splice(0)) off();
      release();
    } else if (read && useEngine.getState().state !== null) release();
  };
  offs.push(useToday.subscribe(check), usePlaylists.subscribe(check), useEngine.subscribe(check));
  void readToday().finally(() => {
    read = true;
    check();
  });
  // A playlist opened (from the tree, a phone, Simple Mode's), or another chosen: the middle's own content again.
  usePlaylists.subscribe((s, was) => {
    if (s.openId !== was.openId && s.openId !== null) leaveToday();
  });
  // Esc leaves it (never kept from the show: Stop Repeat Slides still hears it).
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) leaveToday();
  });
  // A pick in the left column (a playlist, the library's sheet, the Sabha flow): the middle's own content again.
  document.addEventListener(
    'click',
    (e) => {
      if (e.target instanceof Element && e.target.closest('[data-zone="left"]')) leaveToday();
    },
    true,
  );
  return new Promise((resolve) => {
    known = resolve;
  });
}
