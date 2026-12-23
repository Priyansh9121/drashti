import { create } from 'zustand';
import type { SharedPlaylist } from '../../../../shared/phone-files';
import type { PlaylistItemInfo } from '../../../../shared/playlists';
import { api } from '../device';
import { oneAtATime } from '../one-at-a-time';
import { closeViewer, useViewer, type ViewerPage } from '../viewer/viewer-store';
import { useMirror } from './mirror-store';

/*
 * Files between Drashti and this phone, as the remote showed them (Session 54, D3): the playlists Drashti shares with
 * phones ("Shared from Drashti"), the one opened and the file being opened in D1's viewer (which closes once its
 * playlist is no longer shared). No page loads this any more: only its test does.
 */

interface PhoneFilesView {
  /** The shared playlists, in the order they were shared; null until read. */
  shared: SharedPlaylist[] | null;
  /** The shared playlist whose items are shown, and its items (null while they are read). */
  open: { id: string; items: PlaylistItemInfo[] | null } | null;
  /** The item of the open playlist being opened on this device (its presentations read first), by its id. */
  opening: string | null;
  /** The item that could not be opened (its presentation gone), by its label: said under the list. */
  notOpened: string | null;
}

export const usePhoneFiles = create<PhoneFilesView>(() => ({
  shared: null,
  open: null,
  opening: null,
  notOpened: null,
}));

/** The shared playlist whose files D1's viewer was opened with, and those pages. */
let looking: { playlistId: string; pages: readonly ViewerPage[] } | null = null;

/** D1's viewer shows this shared playlist's files now. */
export function lookingAt(playlistId: string, pages: readonly ViewerPage[]): void {
  looking = { playlistId, pages };
}

/** A playlist no longer shared: its files close on this device, if the viewer still shows them. */
function stopLooking(playlistId: string): void {
  if (looking?.playlistId !== playlistId) return;
  if (useViewer.getState().pages === looking.pages) closeViewer();
  looking = null;
}

/** The playlists shared with phones, one read at a time however often Drashti says they changed. */
export const loadShared = oneAtATime(readShared);

async function readShared(): Promise<void> {
  const r = await api<{ playlists: SharedPlaylist[] }>('/api/v1/shared');
  if (!r.ok) return;
  usePhoneFiles.setState({ shared: r.playlists });
  // Nothing shared: the library's Shared from Drashti goes, back to Presentations, never chosen again by itself.
  if (r.playlists.length === 0 && useMirror.getState().libraryKind === 'shared')
    useMirror.setState({ libraryKind: 'presentations' });
  // Its files looked at here close once it is no longer shared.
  const lookedAt = looking?.playlistId;
  if (lookedAt !== undefined && !r.playlists.some((p) => p.id === lookedAt)) stopLooking(lookedAt);
  const open = usePhoneFiles.getState().open;
  if (!open) return;
  // The one open is read again; no longer shared, it closes.
  if (r.playlists.some((p) => p.id === open.id)) void openShared(open.id);
  else usePhoneFiles.setState({ open: null, opening: null, notOpened: null });
}

/** Show a shared playlist's items (or, with null, the shared playlists again). */
export async function openShared(id: string | null): Promise<void> {
  if (id === null) {
    usePhoneFiles.setState({ open: null, opening: null, notOpened: null });
    return;
  }
  const was = usePhoneFiles.getState().open;
  // Another playlist: what was being opened, or could not be, was the one before's.
  usePhoneFiles.setState(
    was?.id === id
      ? { open: { id, items: was.items } }
      : { open: { id, items: null }, opening: null, notOpened: null },
  );
  const r = await api<{ items: PlaylistItemInfo[] }>(`/api/v1/shared/${encodeURIComponent(id)}/items`);
  if (usePhoneFiles.getState().open?.id !== id) return;
  if (r.ok) usePhoneFiles.setState({ open: { id, items: r.items } });
  else if (r.status === 404) {
    usePhoneFiles.setState({ open: null, opening: null, notOpened: null });
    stopLooking(id);
  }
}
