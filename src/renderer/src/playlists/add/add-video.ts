import type { MediaSummary, NewItem, PlaylistNode } from '../../../../shared/playlists/playlists';
import { takeOff31 } from '../../motion/cards/fly';
import {
  addFromLibrary,
  addingAt,
  importIntoPlaylist,
  showsFolders,
  usePlaylists,
} from '../panel/playlist-store';

/*
 * Add a video… (the owner's review, 8 Dec 2026, item 6): a video into the playlist open now, BOTH ways the owner
 * confirmed: a video already in the Library, or a new video file imported. The playlist is the one the dialog was
 * opened for (captured then); nothing asks about another playlist. What is added goes where the Library's Add to
 * playlist puts it: after the chosen item, else at the end (shown a folder at a time, at the end of the folder shown).
 */

/** A Library video Add a video… offers, with what to know about it (missing, not playable, here already). */
export interface VideoChoice {
  id: string;
  name: string;
  note: string | null;
}

/**
 * The Library's videos, by name, those whose name holds `query` (any case; all when it is empty), each saying whether
 * its file is missing, Drashti cannot play it, or the playlist (`here`: its rows' media ids) already holds it.
 */
export function libraryVideos(
  media: readonly MediaSummary[],
  query: string,
  here: ReadonlySet<string>,
): VideoChoice[] {
  const wanted = query.trim().toLocaleLowerCase();
  return media
    .filter((m) => m.kind === 'video' && (wanted === '' || m.name.toLocaleLowerCase().includes(wanted)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
    .map((m) => {
      const notes = [
        m.missing ? 'file missing' : null,
        m.unplayable ? `Drashti cannot play it (${m.unplayable})` : null,
        here.has(m.id) ? 'already in this playlist' : null,
      ].filter((n) => n !== null);
      return { id: m.id, name: m.name, note: notes.length > 0 ? notes.join(' · ') : null };
    });
}

/**
 * Whether a playlist offers Add a video…: a playlist (a smart one too, as a row of its own; a playlist made from a
 * folder too), never Repeat Slides (pictures and slides only: the main process refuses videos there), a template
 * (never played) or a folder of playlists.
 */
export function takesVideos(node: PlaylistNode | undefined): boolean {
  return node !== undefined && !node.isFolder && !node.template && node.kind !== 'repeat';
}

/** Where Add a video… puts what it adds in `playlistId`, and how to say it. */
export function videoPlace(playlistId: string): { at: number | null; header: string | null; words: string } {
  const state = usePlaylists.getState();
  if (state.openId !== playlistId) return { at: null, header: null, words: 'at the end of the playlist' };
  const last = state.items.findLastIndex((i) => state.marked.includes(i.id));
  if (last >= 0) return { at: last + 1, header: null, words: 'after the chosen item' };
  const { at, header } = addingAt();
  return {
    at,
    header,
    words: showsFolders(state) ? 'at the end of the folder shown' : 'at the end of the playlist',
  };
}

/** From the Library: these videos into `playlistId`, with one Undo (Add to playlist's). */
export function addLibraryVideos(playlistId: string, mediaIds: readonly string[]): Promise<string[]> {
  if (mediaIds.length === 0) return Promise.resolve([]);
  const { at, header } = videoPlace(playlistId);
  const items: NewItem[] = mediaIds.map((mediaId) => ({ kind: 'media', mediaId }));
  return addFromLibrary(
    playlistId,
    at,
    header === null ? items : [{ kind: 'header', label: header }, ...items],
    takeOff31(),
  );
}

/** Import a new video file…: the system dialog, videos only; [] when cancelled. */
export async function pickNewVideos(): Promise<string[]> {
  try {
    return await window.drashti.library.pickImportPaths('videos');
  } catch {
    return [];
  }
}

/** The picked files imported into the Library, and added to `playlistId` (its place taken now) as they come in. */
export async function importNewVideos(playlistId: string, paths: readonly string[]): Promise<void> {
  if (paths.length === 0) return;
  const { at, header } = videoPlace(playlistId);
  await importIntoPlaylist(playlistId, at, [...paths], header);
}
