import type { MediaUsage, UsedIn } from '../../../../shared/video-and-sound/media-removal';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { describeSome } from '../../library/undo/undo';

/*
 * Deleting a VIDEO row from a playlist (the owner's review, 8 Dec 2026, item 5, as the owner clarified it: "a deleted
 * video row should also leave Library"; a whole playlist deleted leaves its media alone). The row's video leaves the
 * Library too, by the Library's own delete (main/library/media/media-removal.ts: Drashti's own copy, never a file of the
 * owner's, which takes its rows out of this playlist with it and whose Undo brings them back together), but only when
 * the rows being deleted are its only use. Used anywhere else (another playlist, another row of this one, slides, music,
 * a wallpaper, a look's or a stage layout's background), the Library keeps it and only its rows leave this playlist,
 * and the words say why, so nothing else is broken without a word. Worked out here as a pure function from what the main
 * process says of each video's use (media.usage); playlist-store.ts asks, decides and sends.
 */

type MediaRow = Extract<PlaylistItemInfo, { kind: 'media' }>;

/** A video's row (from Media): not a picture's, a sound's, a video input's or any other row. */
export const isVideoRow = (item: PlaylistItemInfo): item is MediaRow =>
  item.kind === 'media' && item.media === 'video';

/** A video the Library keeps: only its rows leave this playlist. */
export interface KeptVideo {
  mediaId: string;
  name: string;
  /** Why, in words ("it is also in the playlist “Youth”"). */
  why: string;
}

/** A video leaving the Library, with the rows of this playlist that go with it. */
export interface LeavingVideo {
  mediaId: string;
  name: string;
  rows: string[];
  /** On the screens now (asked about first; it stays up until it is changed). */
  live: boolean;
}

export interface RowRemoval {
  /** Rows taken out of this playlist only (the Library keeps what they hold). */
  rows: string[];
  /** Videos deleted from the Library, their rows here going with them. */
  library: LeavingVideo[];
  /** Videos whose rows leave, which the Library keeps, and why. */
  kept: KeptVideo[];
}

/** “A” or “A” and “B”, or “A”, “B” and 3 more. */
function namesOf(names: readonly string[], count: number): string {
  const quoted = names.map((n) => `“${n}”`);
  const more = count - names.length;
  if (more > 0) return `${quoted.join(', ')} and ${String(more)} more`;
  if (quoted.length <= 1) return quoted.join('');
  return `${quoted.slice(0, -1).join(', ')} and ${quoted.at(-1) ?? ''}`;
}

/** The playlists other than this one (`playlist`, by its name) that use it. */
function otherPlaylists(used: UsedIn, playlist: string): UsedIn {
  const at = used.names.indexOf(playlist);
  const names = at >= 0 ? [...used.names.slice(0, at), ...used.names.slice(at + 1)] : used.names;
  return { names, count: Math.max(0, used.count - 1) };
}

/**
 * Why the Library keeps a video (its first other use, in words), or null when the rows being deleted are its only use.
 * `elsewhereHere`: another row of this playlist, not being deleted, holds it.
 */
export function whyKept(
  usage: MediaUsage | undefined,
  playlist: string,
  elsewhereHere: boolean,
): string | null {
  if (!usage) return 'Drashti could not check where else it is used';
  if (elsewhereHere) return 'another row of this playlist uses it';
  const others = otherPlaylists(usage.playlists, playlist);
  if (others.count > 0)
    return `it is also in the ${others.count === 1 ? 'playlist' : 'playlists'} ${namesOf(others.names, others.count)}`;
  if (usage.presentations.count > 0)
    return `it is also in the slides of ${namesOf(usage.presentations.names, usage.presentations.count)}`;
  if (usage.music.count > 0)
    return `it is also in the music ${usage.music.count === 1 ? 'list' : 'lists'} ${namesOf(usage.music.names, usage.music.count)}`;
  if (usage.wallpapers && usage.wallpapers.count > 0)
    return `it is also in the ${usage.wallpapers.count === 1 ? 'wallpaper' : 'wallpapers'} ${namesOf(usage.wallpapers.names, usage.wallpapers.count)}`;
  if (usage.stageLayouts && usage.stageLayouts.count > 0)
    return 'it is also the background of a stage layout';
  if (usage.themes.count > 0) return 'it is also the background of a look';
  // A trimmed copy made from it, in a playlist (rc1 review): that row's Reset and a longer trim go back to it.
  if (usage.cuts && usage.cuts.count > 0)
    return `a trimmed copy of it is in the ${usage.cuts.count === 1 ? 'playlist' : 'playlists'} ${namesOf(usage.cuts.names, usage.cuts.count)}`;
  return null;
}

/**
 * What deleting `marked` (rows of the open playlist, whose rows are `all`, named `playlist`) does: which rows leave this
 * playlist only, which videos leave the Library with their rows, and which the Library keeps (and why). `usage`: each
 * marked video's use as the main process gave it (media.usage, by its media id); one missing is kept, unread.
 */
export function planRowRemoval(
  marked: readonly PlaylistItemInfo[],
  all: readonly PlaylistItemInfo[],
  usage: ReadonlyMap<string, MediaUsage>,
  playlist: string,
): RowRemoval {
  const markedIds = new Set(marked.map((i) => i.id));
  const rows: string[] = [];
  const library: LeavingVideo[] = [];
  const kept: KeptVideo[] = [];
  const decided = new Set<string>();
  for (const item of marked) {
    if (!isVideoRow(item)) {
      rows.push(item.id);
      continue;
    }
    if (decided.has(item.mediaId)) continue;
    decided.add(item.mediaId);
    const its = marked.filter((i) => isVideoRow(i) && i.mediaId === item.mediaId).map((i) => i.id);
    const elsewhereHere = all.some(
      (i) => i.kind === 'media' && i.mediaId === item.mediaId && !markedIds.has(i.id),
    );
    const used = usage.get(item.mediaId);
    const why = whyKept(used, playlist, elsewhereHere);
    if (why === null) {
      library.push({ mediaId: item.mediaId, name: item.label, rows: its, live: used?.live ?? false });
      continue;
    }
    kept.push({ mediaId: item.mediaId, name: item.label, why });
    rows.push(...its);
  }
  // In the playlist's order, as Delete takes them out.
  const order = new Map(all.map((i, at) => [i.id, at]));
  rows.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  return { rows, library, kept };
}

/**
 * The Undo line's words for a delete (`names`: every row deleted, `count` of them) from `playlist`: which left the
 * Library too, and why the Library keeps any video it keeps.
 */
export function rowRemovalText(
  names: readonly string[],
  count: number,
  playlist: string,
  library: readonly Pick<LeavingVideo, 'name'>[],
  kept: readonly Pick<KeptVideo, 'name' | 'why'>[],
): string {
  let text = `Removed ${describeSome(names, count, 'item')} from “${playlist}”`;
  if (library.length > 0)
    text +=
      library.length === count
        ? ' and the Library'
        : `; ${describeSome(
            library.map((v) => v.name),
            library.length,
            'video',
          )} from the Library too`;
  const [first] = kept;
  if (first)
    text +=
      kept.length === 1
        ? ` (the Library keeps ${library.length === 0 && count === 1 ? 'it' : `“${first.name}”`}: ${first.why})`
        : ` (the Library keeps ${String(kept.length)} videos used elsewhere)`;
  return text;
}
