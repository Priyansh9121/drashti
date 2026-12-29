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

/** The items for `made` in folder order, a header before each subfolder's part. */
export function folderItems(made: ReadonlyMap<string, NewItem>): NewItem[] {
  const parts = partsInFolderOrder([...made.keys()], (p) => p, kindRank);
  const out: NewItem[] = [];
  for (const part of parts) {
    if (part.title !== '') out.push({ kind: 'header', label: part.title });
    for (const relative of part.entries) {
      const item = made.get(relative);
      if (item) out.push(item);
    }
  }
  return out;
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
  const ordered = folderItems(madeFrom(items, files));
  if (ordered.length === 0) return null;
  const free = freeName(repo, name);
  const id = repo.createAtTop(free);
  // Shown a folder at a time (Session 44): the playlist says it came from one.
  repo.markFromFolder(id);
  repo.addItems(id, null, ordered);
  return { id, name: free };
}

/**
 * Add files later (the PDFs and pictures, one button): each at the end of its folder's part, found by its
 * header ("Week 1 › Videos"); a folder that had no part gets one at the end, with its header. How many
 * went in.
 */
export function addToFolderParts(
  repo: PlaylistRepo,
  playlistId: string,
  items: readonly ImportItemReport[],
  files: readonly FolderFile[],
): number {
  return intoParts(repo, playlistId, madeFrom(items, files));
}

/**
 * All of them in two writes, however many: read and numbered again for each file, 500 more in a playlist of 2,000 held
 * the main process, and so Next, up for seconds (alpha.33).
 */
function intoParts(repo: PlaylistRepo, playlistId: string, made: ReadonlyMap<string, NewItem>): number {
  const parts = partsInFolderOrder([...made.keys()], (p) => p, kindRank);
  // The rows as they will be: each header's words, and which of `fresh` each new one is.
  const rows = repo
    .itemsOf(playlistId)
    .map((i): { header: string | null; fresh?: number } => ({
      header: i.kind === 'header' ? i.label : null,
    }));
  const fresh: NewItem[] = [];
  for (const part of parts) {
    const title = partTitle(part.folder);
    // The part: from its header (the top folder's: from the start) to the next header. No part yet: a new one at the end.
    const from = title === '' ? 0 : rows.findIndex((r) => r.header === title) + 1;
    const given = part.entries.flatMap((relative) => made.get(relative) ?? []);
    const missing = title !== '' && from === 0;
    if (missing) given.unshift({ kind: 'header', label: title });
    const next = missing ? -1 : rows.findIndex((r, index) => index >= from && r.header !== null);
    rows.splice(
      next < 0 ? rows.length : next,
      0,
      ...given.map((item) => ({
        header: item.kind === 'header' ? item.label : null,
        fresh: fresh.push(item) - 1,
      })),
    );
  }
  if (fresh.length === 0) return 0;
  const ids = repo.addItems(playlistId, null, fresh);
  if (ids.length > 0) {
    const places: number[] = [];
    for (const [at, r] of rows.entries()) if (r.fresh !== undefined) places[r.fresh] = at;
    repo.moveItems(playlistId, ids, places);
    return made.size;
  }
  if (made.size === 1) return 0;
  // One of them left the library meanwhile: the others go in without it.
  let added = 0;
  for (const relative of parts.flatMap((part) => part.entries)) {
    const item = made.get(relative);
    if (item) added += intoParts(repo, playlistId, new Map([[relative, item]]));
  }
  return added;
}
