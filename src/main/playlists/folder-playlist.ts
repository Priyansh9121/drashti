import type { ImportItemReport } from '../../shared/library/import';
import type { NewItem } from '../../shared/playlists/playlists';
import { kindRank, partsInFolderOrder, partTitle } from '../../shared/playlists/folder-order';
import type { PlaylistRepo } from '../db/playlists/playlists';

/*
 * A folder as one playlist (Session 26c; PLAN §7 "Media and playlists"): a
 * Dropbox folder link's import ends in a new playlist named after the folder
 * (" (2)" when taken), at the top of the list, in the folder's order
 * (shared/playlists/folder-order.ts): folder by folder, depth first, each folder's
 * videos then its decks, A→Z, with a header before each subfolder's part.
 * Its PDFs and pictures wait for one button; then each goes at the end of
 * its folder's part.
 */

/** A file the import was given: where it was (`path`), and where it is inside the saved folder. */
export interface FolderFile {
  path: string;
  /** "/"-separated, inside the saved folder. */
  relative: string;
}

/** Outcomes that leave something in the library for the file. */
const MADE = new Set(['imported', 'replaced', 'kept-both', 'skipped']);

/** What each file became in the library, by its path inside the folder (files that failed are left out). */
export function madeFrom(
  items: readonly ImportItemReport[],
  files: readonly FolderFile[],
): Map<string, NewItem> {
  const byPath = new Map<string, ImportItemReport>();
  for (const item of items) if (!byPath.has(item.sourcePath)) byPath.set(item.sourcePath, item);
  const out = new Map<string, NewItem>();
  for (const f of files) {
    const item = byPath.get(f.path);
    const target = item?.target;
    if (!item || !target || !MADE.has(item.outcome)) continue;
    if (target.kind === 'presentation')
      out.set(f.relative, { kind: 'presentation', presentationId: target.id });
    else if (target.kind === 'media') out.set(f.relative, { kind: 'media', mediaId: target.id });
  }
  return out;
}

/**
 * "Name", or the first "Name (n)" no playlist has; `removedToo`, nor one deleted that Undo could still bring back
 * (alpha.15: Simple Mode's new playlist for the day is never named as the one the operator deleted).
 */
export function freeName(repo: PlaylistRepo, name: string, removedToo = false): string {
  const names = [...repo.tree().map((n) => n.name), ...(removedToo ? repo.removedNames() : [])];
  const taken = new Set(names.map((n) => n.toLocaleLowerCase()));
  const base = name.trim() === '' ? 'Dropbox folder' : name.trim();
  if (!taken.has(base.toLocaleLowerCase())) return base;
  for (let n = 2; ; n++) {
    const next = `${base} (${String(n)})`;
    if (!taken.has(next.toLocaleLowerCase())) return next;
  }
}

/**
 * Make the folder's playlist at the top of the list: its id and name, or null when the import made nothing
 * (no playlist is made then).
 */
export function makeFolderPlaylist(
  repo: PlaylistRepo,
  name: string,
  items: readonly ImportItemReport[],
  files: readonly FolderFile[],
): { id: string; name: string } | null {
  if (madeFrom(items, files).size === 0) return null;
  const free = freeName(repo, name);
  const id = repo.createAtTop(free);
  // Shown a folder at a time (Session 44): the playlist says it came from one.
  repo.markFromFolder(id);
  addToFolderParts(repo, id, items, files);
  return { id, name: free };
}

/**
 * Add files, a new playlist's or later ones (the PDFs and pictures, one button): each at the end of its
 * folder's part, found by its header ("Week 1 › Videos"); a folder that had no part gets one at the end,
 * with its header. How many went in.
 */
export function addToFolderParts(
  repo: PlaylistRepo,
  playlistId: string,
  items: readonly ImportItemReport[],
  files: readonly FolderFile[],
): number {
  const made = madeFrom(items, files);
  const parts = partsInFolderOrder([...made.keys()], (p) => p, kindRank).map((part) => ({
    title: partTitle(part.folder),
    given: part.entries.flatMap((relative) => made.get(relative) ?? []),
  }));
  const rows = repo
    .itemsOf(playlistId)
    .map((i) => ({ id: i.id, header: i.kind === 'header' ? i.label : null }));
  // All at the end first, then each to its place in one write: read and numbered again for each file, or for each of
  // hundreds of parts, a long playlist held the main process, and so Next, up for seconds (alpha.33).
  const ids = addThoseThere(
    repo,
    playlistId,
    parts.flatMap((part) => part.given),
  );
  const came = parts
    .map(({ title, given }) => ({ title, ids: ids.splice(0, given.length).filter((id) => id !== null) }))
    .filter((part) => part.ids.length > 0);
  const titles = new Set(rows.map((r) => r.header));
  const without = came.filter(({ title }) => title !== '' && !titles.has(title));
  const headers = repo.addItems(
    playlistId,
    null,
    without.map(({ title }) => ({ kind: 'header', label: title })),
  );
  rows.push(...without.flatMap(({ title }, n) => (headers[n] ? [{ id: headers[n], header: title }] : [])));
  for (const { title, ids } of came) {
    // The part: from its header (the top folder's: from the start) to the next header.
    const from = title === '' ? 0 : rows.findIndex((r) => r.header === title) + 1;
    const next = rows.findIndex((r, index) => index >= from && r.header !== null);
    rows.splice(next < 0 ? rows.length : next, 0, ...ids.map((id) => ({ id, header: null })));
  }
  const fresh = new Set([...headers, ...came.flatMap((part) => part.ids)]);
  const placed = rows.flatMap(({ id }, at) => (fresh.has(id) ? [{ id, at }] : []));
  if (placed.length > 0)
    repo.moveItems(
      playlistId,
      placed.map((p) => p.id),
      placed.map((p) => p.at),
    );
  return came.reduce((sum, part) => sum + part.ids.length, 0);
}

/**
 * Add items at the end, together: the id of each, or null for one the operator deleted as it came in. It costs only
 * itself, where addItems adds none of them.
 */
function addThoseThere(repo: PlaylistRepo, playlistId: string, items: readonly NewItem[]): (string | null)[] {
  if (items.length === 0) return [];
  const ids = repo.addItems(playlistId, null, items);
  if (ids.length > 0) return ids;
  if (items.length === 1) return [null];
  const half = Math.ceil(items.length / 2);
  return [
    ...addThoseThere(repo, playlistId, items.slice(0, half)),
    ...addThoseThere(repo, playlistId, items.slice(half)),
  ];
}
