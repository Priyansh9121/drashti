import { create } from 'zustand';
import type { TodayFacts } from '../../../shared/today';
import { useEngine } from '../engine/engine-store';
import { clickPlaylist, usePlaylists } from '../playlists/playlist-store';
import { type ContinueCard, todayAtStart } from './today-view';

/*
 * Today (alpha.28 UI pass, P8): the welcome in the middle of the operator window, in place of Start here. Shown:
 * - wherever Start here was (nothing chosen: an empty library, Skip for now, the open presentation deleted);
 * - as the window opens, for an operator with somewhere to continue (today-view.ts's todayAtStart), decided once and
 *   only before the window has opened (data-opened), so it never arrives after the window has settled;
 * - again from "Drashti" in the top bar.
 * Any pick in the left column (a playlist, the library's sheet, the Sabha flow), Esc, or one of its own cards leaves it,
 * and the middle shows what it would have shown. It is view state only: what is chosen underneath (the library's
 * first presentation, as before) never changes for it, and the show's keys work at once throughout.
 */

interface TodayView {
  /** Shown over the middle's own content (at start, or from "Drashti"). */
  shown: boolean;
  /** Today's one read (shared/today.ts), once it has come. */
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
  useToday.setState({ shown: true });
  void readToday();
}

/** The middle's own content again. */
export function leaveToday(): void {
  if (useToday.getState().shown) useToday.setState({ shown: false });
}

/** Open the playlist to continue: at its row and slide too when `atSlide` (brought into view, never put up). */
export async function continueIn(card: ContinueCard, atSlide: boolean): Promise<void> {
  leaveToday();
  await clickPlaylist(card.node.id);
  if (atSlide && card.itemId !== null) bringIntoView(card.itemId, card.slideIndex);
}

/** Open a recent playlist. */
export async function openRecent(playlistId: string): Promise<void> {
  leaveToday();
  await clickPlaylist(playlistId);
}

/**
 * The row (and slide) to continue at, scrolled to the middle of the open playlist once it is drawn: a few frames at
 * most. Only scrolled: a row's click puts it up (a show control), and a focused row would take Space or Enter.
 */
function bringIntoView(itemId: string, slideIndex: number | null): void {
  let frames = 0;
  const look = () => {
    const row = document.querySelector(`[data-item-row="${CSS.escape(itemId)}"]`);
    const slide =
      slideIndex === null
        ? null
        : row?.querySelector(`[data-testid="slide-thumb"][data-index="${String(slideIndex)}"]`);
    const target = slide ?? row;
    if (target) {
      target.scrollIntoView({ block: 'center' });
      return;
    }
    frames += 1;
    if (frames < 60) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

// ---- as the window opens ------------------------------------------------------------

let decided = false;

const windowOpened = () => document.documentElement.hasAttribute('data-opened');

/**
 * Decide once whether Today greets the operator: when its read, the playlists and the show's state are all in, and
 * only while the window has not yet opened (with the opening playing, under its field), so nothing arrives later.
 */
function decide(): void {
  if (decided) return;
  const { facts } = useToday.getState();
  const { tree, openId } = usePlaylists.getState();
  const state = useEngine.getState().state;
  const ready = facts !== null && state !== null && (facts.continueAt === null || tree.length > 0);
  if (!ready) {
    if (windowOpened()) decided = true;
    return;
  }
  decided = true;
  const somethingLive =
    state.live.presentationId !== null || state.live.playlist !== null || state.layers.slide !== null;
  if (todayAtStart({ continueAt: facts.continueAt, tree, somethingLive, playlistOpen: openId !== null }))
    useToday.setState({ shown: true });
}

let started = false;

/** Once a page, as the operator window starts (Pro Mode's middle). */
export function startToday(): void {
  if (started) return;
  started = true;
  const offs = [useToday.subscribe(decide), usePlaylists.subscribe(decide), useEngine.subscribe(decide)];
  const stop = () => {
    if (!decided) return;
    for (const off of offs) off();
  };
  offs.push(useToday.subscribe(stop));
  void readToday().then(() => {
    decide();
    stop();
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
}
