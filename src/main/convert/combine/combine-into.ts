import { basename, dirname, isAbsolute, join } from 'node:path';
import type { ExportFileResult } from '../../../shared/library/export-file';
import type { CombineInto } from '../../../shared/video-and-sound/video-copies';
import type { PlaylistRepo } from '../../db/playlists/playlists';
import { safeName } from '../../links/names';
import { exportMediaFile } from '../edit/export-file';

/*
 * Combine videos… from the open playlist (combine27, the owner's O30 "A, after them"): the new video, once it is in
 * Media, goes into that playlist too, right after the last of the chosen rows still there. In a playlist that follows a
 * folder, its file is also saved into that folder, and the playlist never takes it in twice.
 */
export interface CombineIntoDeps {
  playlists: Pick<PlaylistRepo, 'activePlaylist' | 'itemsOf' | 'addItems'>;
  /** The followed folder's side (smart-folders.ts). */
  smart: {
    /** Where the file goes in a smart playlist's folder, or null: no copy (not one, its folder gone or full, outside it). */
    folder(playlistId: string, nearItemId: string | null): Promise<string | null>;
    /** The copy remembered as the folder's file of `itemId`, so the follower never imports it. */
    kept(playlistId: string, file: string, itemId: string): Promise<boolean>;
  };
  /** Media's own file of the new video copied into `dir`, never over a file there (Export…'s one helper). */
  copy(mediaId: string, dir: string): Promise<ExportFileResult>;
  /** The playlist's rows changed: the window reloads it (IPC.playlists.changed). */
  changed(playlistId: string): void;
  log(line: string): void;
}

/**
 * The new video in its playlist too, right after the last of the chosen rows still in it, as it stands now (all of them
 * gone: at its end); in a playlist that follows a folder, its file saved there and remembered with the new row. Main
 * reads the playlist and its rows again: a row not in it counts as gone, and a playlist it does not have (deleted
 * meanwhile, a folder, a template) gets nothing, with nothing logged. Never throws: Media has the video either way, so
 * each later step that fails leaves one log line and no words.
 */
export async function placeCombined(
  deps: CombineIntoDeps,
  into: CombineInto,
  mediaId: string,
): Promise<void> {
  try {
    if (!deps.playlists.activePlaylist(into.playlistId)) return;
    const chosen = new Set(into.itemIds);
    const rows = deps.playlists.itemsOf(into.playlistId);
    const last = rows.findLastIndex((row) => chosen.has(row.id));
    const [added] = deps.playlists.addItems(into.playlistId, last >= 0 ? last + 1 : null, [
      { kind: 'media', mediaId },
    ]);
    if (added === undefined) {
      deps.log('Combine videos: the playlist did not take the new video; it is in Media.');
      return;
    }
    deps.changed(into.playlistId);
    const dir = await deps.smart.folder(into.playlistId, last >= 0 ? (rows[last]?.id ?? null) : null);
    if (dir === null) return;
    const copied = await deps.copy(mediaId, dir);
    if (!copied.ok || copied.path === null) {
      deps.log('Combine videos: the new video’s file could not be saved into the playlist’s folder.');
      return;
    }
    if (!(await deps.smart.kept(into.playlistId, copied.path, added)))
      deps.log(
        'Combine videos: the new video’s file in the playlist’s folder was not remembered with its row.',
      );
  } catch {
    deps.log('Combine videos: the new video could not be put into its playlist; it is in Media.');
  }
}

/**
 * Media's file of the new video copied into a followed folder by Export…'s one helper (export-file.ts): a free name
 * beside any file already there, never over it, Media's own file unchanged. Into that folder itself only: the file's
 * name is the video's name in Media as it is now, which Rename… may have changed meanwhile, and a name that is not a
 * plain file name on either system ("../x", "a/b", "..\x"), or that joined would sit in another folder, gets no copy:
 * the playlist's one line is logged, as for a copy that fails (reviewer27 SHOULD-1; the lead 09:5x). A plain name is
 * made safe on both systems by Import from a Link's one rule (links/names.ts): ":" and the other characters Windows
 * refuses become "_", trailing dots and spaces go, a device's name ("NUL") gets "_" first, a long one is cut; a name
 * left with nothing gets no copy (the lead 10:3x, SHOULD-2).
 */
export function copyInto(
  video: (mediaId: string) => { path: string; name: string } | null,
  mediaId: string,
  dir: string,
): Promise<ExportFileResult> {
  // Asked of the name as Media has it: the one offered here is made safe already, for Export…'s dialog.
  const name = video(mediaId)?.name ?? '';
  const pickDest = (offered: string): Promise<string | null> => {
    if (!plainFileName(name) || safeName(name, '') === '') return Promise.resolve(null);
    const dest = join(dir, offered);
    return Promise.resolve(dirname(dest) === dir ? dest : null);
  };
  return exportMediaFile({ video, pickDest }, mediaId);
}

/** A file's name alone, on either system: no folder in it ("/" or "\"), not "." or "..", not a whole path. */
function plainFileName(name: string): boolean {
  const separator = name.includes('/') || name.includes('\\');
  return !separator && name !== '.' && name !== '..' && !isAbsolute(name) && basename(name) === name;
}
