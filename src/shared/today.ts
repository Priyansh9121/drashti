import type { LiveCursor } from './engine/state';

/*
 * Today (alpha.28 UI pass, P8): the welcome in the middle of the operator window. RED STUB: filled in by the next commit.
 */

export interface ContinueAt {
  playlistId: string;
  itemId: string | null;
  slideIndex: number | null;
  at: string;
}

/** A playlist the operator last made, changed or opened, and when (Today's Recent). */
export interface RecentPlaylist {
  id: string;
  at: string;
}

/** Today's one read: where the operator left off, and the recent playlists. */
export interface TodayFacts {
  continueAt: ContinueAt | null;
  recent: RecentPlaylist[];
}

export const RECENT_MAX = 0;

export function continueFromOpened(
  prev: ContinueAt | null,
  _playlistId: string | null,
  _at: string,
): ContinueAt | null {
  return prev;
}

export function continueFromLive(prev: ContinueAt | null, _live: LiveCursor, _at: string): ContinueAt | null {
  return prev;
}

export function readContinueAt(_saved: unknown): ContinueAt | null {
  return null;
}
