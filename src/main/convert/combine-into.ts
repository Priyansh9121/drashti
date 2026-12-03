import type { ExportFileResult } from '../../shared/export-file';
import type { CombineInto } from '../../shared/video-copies';
import type { PlaylistRepo } from '../db/playlists';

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

/** The new video in its playlist too. Never throws. Today: Media only. */
export function placeCombined(deps: CombineIntoDeps, into: CombineInto, mediaId: string): Promise<void> {
  void deps;
  void into;
  void mediaId;
  return Promise.resolve();
}

/**
 * Media's file of the new video copied into a followed folder by Export…'s one helper (export-file.ts): a free name
 * beside any file already there, never over it. Today: none.
 */
export function copyInto(
  video: (mediaId: string) => { path: string; name: string } | null,
  mediaId: string,
  dir: string,
): Promise<ExportFileResult> {
  void video;
  void mediaId;
  void dir;
  return Promise.resolve({ ok: false, message: '' });
}
