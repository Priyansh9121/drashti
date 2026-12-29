import { create } from 'zustand';
import type { SmartPlaylistView } from '../../../../shared/playlists/playlists';
import { listsRead } from './playlist-store';

/*
 * Smart playlists (Session 26c): how following each one's folder goes, by
 * playlist, for the open playlist's header. The playlists and their items
 * come as any playlist's do (playlist-store.ts).
 */

export const useSmart = create<{ views: Record<string, SmartPlaylistView> }>(() => ({ views: {} }));

function set(views: SmartPlaylistView[]): void {
  useSmart.setState({ views: Object.fromEntries(views.map((v) => [v.playlistId, v])) });
}

let told = 0;

/** After the list, which is told of first: a file that came in is never without a row, nor has two (alpha.33). */
function afterTheList(views: SmartPlaylistView[]): void {
  const mine = ++told;
  const now = () => {
    if (mine === told) set(views);
  };
  void listsRead().then(now, now);
}

let connected = false;

export function connectSmart(): void {
  if (connected) return;
  connected = true;
  window.drashti.playlists.onSmartChanged(afterTheList);
  void window.drashti.playlists.smartViews().then(set);
}
