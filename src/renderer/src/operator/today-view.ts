import type { PlaylistNode } from '../../../shared/playlists';
import type { ContinueAt, RecentPlaylist } from '../../../shared/today';

/* RED STUB (alpha.28 UI pass, P8): filled in by the next commit. */

export const RECENT_SHOWN = 0;

export function greeting(_now: Date): string {
  return '';
}
export function dateLine(_now: Date): string {
  return '';
}
export function dayWords(_at: string, _now: Date): string {
  return '';
}
export function firstSteps(_have: {
  presentations: number;
  playlists: number;
}): { done: boolean; now: boolean }[] {
  return [];
}
export function continueCard(
  _saved: ContinueAt | null,
  _tree: readonly PlaylistNode[],
): { node: PlaylistNode; itemId: string | null; slideIndex: number | null; at: string } | null {
  return null;
}
export function recentCards(
  _recent: readonly RecentPlaylist[],
  _tree: readonly PlaylistNode[],
  _skip: string | null,
): { node: PlaylistNode; at: string }[] {
  return [];
}
export function todayAtStart(_facts: {
  continueAt: ContinueAt | null;
  tree: readonly PlaylistNode[];
  somethingLive: boolean;
  playlistOpen: boolean;
}): boolean {
  return false;
}
