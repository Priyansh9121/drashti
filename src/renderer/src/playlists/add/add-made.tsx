import type { NewItem, PlaylistNode } from '../../../../shared/playlists/playlists';
import { addFromLibrary, loadTree, usePlaylists } from '../panel/playlist-store';

/*
 * Add to playlist after an import (Session 26a): the import report, and the
 * link dialog before Download, offer the open playlist, another, or a new one
 * named after the file or folder. Everything the import made goes in, in the
 * order imported, at the end; Undo takes it out again. Adding to the playlist
 * that is live never changes what is on the screens.
 */

export type AddTarget = { kind: 'none' } | { kind: 'playlist'; id: string } | { kind: 'new'; name: string };

/** "Name", or "Name (2)" when a playlist has it already. */
export function uniquePlaylistName(name: string, taken: readonly PlaylistNode[]): string {
  const names = new Set(taken.map((n) => n.name.toLocaleLowerCase()));
  const base = name.trim() === '' ? 'New playlist' : name.trim();
  if (!names.has(base.toLocaleLowerCase())) return base;
  for (let n = 2; ; n++) {
    const next = `${base} (${String(n)})`;
    if (!names.has(next.toLocaleLowerCase())) return next;
  }
}

/** A file's or folder's name without its folder and extension, for a playlist named after it. */
export function nameAfter(path: string): string {
  const last = path.split(/[\\/]/u).filter(Boolean).pop() ?? path;
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.slice(0, dot) : last;
}

/** Where `addMadeInto` put what an import made: the playlist (made for it, when new), and the new items. */
export interface AddedTo {
  playlistId: string;
  name: string;
  itemIds: string[];
}

/** Add `items` to the target, making it first when it is a new playlist; null when nothing was added. */
export async function addMadeInto(
  target: AddTarget,
  items: NewItem[],
  since?: number,
): Promise<AddedTo | null> {
  if (target.kind === 'none' || items.length === 0) return null;
  let id = target.kind === 'playlist' ? target.id : null;
  if (target.kind === 'new') {
    const name = uniquePlaylistName(target.name, usePlaylists.getState().tree);
    const made = await window.drashti.playlists.create(name, null, false);
    if (!made.ok) return null;
    id = made.ids[0] ?? null;
    await loadTree();
  }
  if (!id) return null;
  const playlistId = id;
  const itemIds = await addFromLibrary(playlistId, null, items, null, since);
  if (itemIds.length === 0) return null;
  const name = usePlaylists.getState().tree.find((n) => n.id === playlistId)?.name ?? 'the playlist';
  return { playlistId, name, itemIds };
}
