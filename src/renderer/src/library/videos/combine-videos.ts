import { create } from 'zustand';
import type { MediaSummary, PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import { exportedNotice, type ExportFileResult } from '../../../../shared/library/export-file';
import { formatDuration, timeLeft } from '../../../../shared/words/format';
import {
  COMBINE_MOST,
  type CombineInto,
  type CombineJob,
  type CombineRequest,
  type CombineTransition,
} from '../../../../shared/video-and-sound/video-copies';
import { addFileMenuItems, type FileTarget } from '../../files/file-menu';
import { Layers } from '../../ui/drawing/icons';
import type { MenuEntry } from '../../ui/dialogs/Menu';
import { usePlaylists } from '../../playlists/panel/playlist-store';
import { useMedia } from '../list/library-store';

/*
 * Combine videos… (alpha.22; the owner, 24 Nov 2026: "new feature, combine 2 videos", "Yes, one after other"): in
 * Media, the right-click menu of a video chosen with one or more other videos (Cmd-click on a Mac, Ctrl-click on
 * Windows) opens a small window to put them in order and join them into one new video. Pro Mode's menu only.
 */
export interface CombineVideo {
  id: string;
  name: string;
  /** Its length, once the library knows it. */
  durationMs?: number | null;
}
/**
 * The videos to combine (at most COMBINE_MOST), how many more were chosen than it takes (its window says so), and the
 * open playlist they were chosen in (combine27), or null from Media.
 */
export const useCombineVideos = create<{
  videos: CombineVideo[] | null;
  left: number;
  into: CombineInto | null;
}>(() => ({ videos: null, left: 0, into: null }));

export const isGoing = (job: CombineJob) => job.state === 'waiting' || job.state === 'preparing';
/**
 * Every combine, for its window and the notices: null until read; `unread`, when they last could not be; `seen`, those
 * that had ended before the window was closed: the notices say nothing of them.
 */
export const useCombines = create<{
  jobs: CombineJob[] | null;
  unread: boolean;
  seen: ReadonlySet<string>;
}>(() => ({ jobs: null, unread: false, seen: new Set() }));
export function closeCombineVideos(): void {
  const ended = (useCombines.getState().jobs ?? []).filter((job) => !isGoing(job));
  useCombines.setState({ seen: new Set(ended.map((job) => job.id)) });
  useCombineVideos.setState({ videos: null, left: 0, into: null });
}
let next: ReturnType<typeof setTimeout> | undefined;
/** Read the combines now, then each second while the window is open or one is going. */
export async function followCombines(): Promise<void> {
  clearTimeout(next);
  try {
    useCombines.setState({ jobs: await window.drashti.media.combineList(), unread: false });
  } catch {
    useCombines.setState({ unread: true });
  }
  clearTimeout(next);
  if (useCombineVideos.getState().videos || useCombines.getState().jobs?.some(isGoing))
    next = setTimeout(() => void followCombines(), 1000);
}

/** A video that can be combined: in Media, its file there, and one Drashti plays. */
const combinable = (m: MediaSummary) => m.kind === 'video' && !m.missing && m.unplayable === null;

/** The chosen videos, in Media's order, when the right-click is on one of two or more of them; else nothing. */
export function combineItems(
  target: FileTarget,
  media: readonly MediaSummary[],
  marked: readonly string[],
  open = (videos: CombineVideo[], left: number) => useCombineVideos.setState({ videos, left, into: null }),
): MenuEntry[] {
  const id = target.mediaId;
  if (target.place !== 'media' || target.kind !== 'video' || !id || !marked.includes(id)) return [];
  const chosen = media.filter((m) => marked.includes(m.id) && combinable(m));
  if (chosen.length < 2 || !chosen.some((m) => m.id === id)) return [];
  // More chosen than one combine takes: the first ones, in Media's order, and the window says how many were left out.
  const videos = chosen.slice(0, COMBINE_MOST).map(({ id, name, durationMs }) => ({ id, name, durationMs }));
  const left = chosen.length - videos.length;
  return [{ label: 'Combine videos…', icon: Layers, onSelect: () => open(videos, left) }];
}

/** The open playlist, as the window has it: its rows and the chosen ones (combine27). */
export interface CombinePlaylist {
  playlistId: string;
  items: readonly PlaylistItemInfo[];
  marked: readonly string[];
}

/** A playlist row that can be combined, by Media's rule: a video, its file there, and one Drashti plays. */
const combinableRow = (row: PlaylistItemInfo): row is Extract<PlaylistItemInfo, { kind: 'media' }> =>
  row.kind === 'media' && row.media === 'video' && !row.missing && row.unplayable === null;

/**
 * combine27: the open playlist's chosen videos, in its order, when the right-click is on one of them and there are two
 * or more: each video once, at its first chosen row (the request refuses repeats); headers, pictures and the rest
 * passed over. The window remembers the playlist and the rows taken into the combine (each video's first chosen row, at
 * most COMBINE_MOST): the new video goes right after the last of them still there when it is done (Main reads them again
 * then), so it sits after what it was made from and any videos left out stay after it (the lead 09:02).
 */
export function combinePlaylistItems(
  target: FileTarget,
  playlist: CombinePlaylist | null,
  open = (videos: CombineVideo[], left: number, into: CombineInto) =>
    useCombineVideos.setState({ videos, left, into }),
): MenuEntry[] {
  const at = target.itemId;
  if (!playlist || target.place !== 'playlist' || target.kind !== 'video' || !at) return [];
  if (target.playlistId !== playlist.playlistId) return [];
  const marked = new Set(playlist.marked);
  const chosen = playlist.items.filter((row) => marked.has(row.id)).filter(combinableRow);
  if (!chosen.some((row) => row.id === at)) return [];
  const { media } = useMedia.getState();
  const distinct = new Map<string, { video: CombineVideo; row: string }>();
  for (const row of chosen)
    if (!distinct.has(row.mediaId))
      distinct.set(row.mediaId, {
        video: {
          id: row.mediaId,
          name: row.mediaName ?? row.label,
          // As its row plays it: between its own start and end, or as Media has it, with its edits.
          durationMs:
            row.playingMs != null && row.playingMs !== row.durationMs
              ? row.playingMs
              : (media.find((m) => m.id === row.mediaId)?.durationMs ?? row.durationMs),
        },
        row: row.id,
      });
  if (distinct.size < 2) return [];
  // More chosen than one combine takes: the first ones, in the playlist's order, and the window says how many were left.
  const taken = [...distinct.values()].slice(0, COMBINE_MOST);
  const videos = taken.map((t) => t.video);
  const left = distinct.size - taken.length;
  const into = { playlistId: playlist.playlistId, itemIds: taken.map((t) => t.row) };
  return [{ label: 'Combine videos…', icon: Layers, onSelect: () => open(videos, left, into) }];
}

/** What the window asks Main for: from the open playlist, where the videos came from too; from Media, nothing more. */
export function combineRequest(
  mediaIds: string[],
  transition: CombineTransition,
  transitionMs: number,
  saveCopy: boolean,
  into: CombineInto | null,
  /** The rows they were chosen in, in a playlist. */
  rows: readonly string[] = [],
): CombineRequest {
  const request = {
    ...{ mediaIds, transition, transitionMs, saveCopy },
    ...(rows.length > 0 ? { rows: [...rows] } : {}),
  };
  return into ? { ...request, into } : request;
}

/** Preserve the chosen-row position in its original playlist; another destination appends the result. */
export function combineDestination(into: CombineInto | null, playlistId: string): CombineInto | null {
  if (playlistId === '') return null;
  return { playlistId, itemIds: into?.playlistId === playlistId ? [...into.itemIds] : [] };
}

/** Repeat Slides takes pictures and slides, never videos. */
export function acceptsCombinedVideo(
  playlist: Pick<PlaylistNode, 'isFolder' | 'template' | 'kind'>,
): boolean {
  return !playlist.isFolder && !playlist.template && playlist.kind !== 'repeat';
}

export function addCombineToMenu(): () => void {
  return addFileMenuItems((target) => {
    if (target.place === 'playlist') {
      const { openId, items, marked } = usePlaylists.getState();
      return combinePlaylistItems(target, openId === null ? null : { playlistId: openId, items, marked });
    }
    const { media, marked } = useMedia.getState();
    return combineItems(target, media, marked, (videos, left) => {
      const { openId, tree, view } = usePlaylists.getState();
      const playlist =
        view === 'playlists' ? tree.find((p) => p.id === openId && acceptsCombinedVideo(p)) : undefined;
      useCombineVideos.setState({
        videos,
        left,
        into: playlist ? { playlistId: playlist.id, itemIds: [] } : null,
      });
    });
  });
}

/** What the window says when more were chosen than one combine takes, or nothing. */
export function leftWords(left: number): string | null {
  if (left <= 0) return null;
  const all = String(COMBINE_MOST + left);
  return `You chose ${all} videos: Combine takes ${String(COMBINE_MOST)} at a time, so the first ${String(COMBINE_MOST)} are here.`;
}

/** The list moved: the video at `at` one place up (-1) or down (+1). */
export function moved<T>(list: readonly T[], at: number, by: -1 | 1): T[] {
  const to = at + by;
  if (at < 0 || at >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(at, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/** A file's name from its full path, on a Mac or Windows. */
const fileName = (path: string) => path.split(/[\\/]/u).pop() ?? path;
const secondsWords = (ms: number) => `${String(ms / 1000)} s`;

export async function stopCombine(id: string): Promise<void> {
  await window.drashti.media.stopCombine(id).catch(() => false);
  await followCombines();
}
/** The new video's length as its row of videos stands, in words; null while the library does not know them all. */
export function lengthWords(
  videos: readonly CombineVideo[],
  transition: CombineTransition,
  transitionMs: number,
): string | null {
  if (videos.some((v) => !v.durationMs)) return null;
  const all = videos.reduce((sum, v) => sum + (v.durationMs ?? 0), 0);
  const over = transition === 'cut' ? 0 : transitionMs * (videos.length - 1);
  return `The new video will be about ${formatDuration(Math.max(0, all - over))} long.`;
}

/** What a combine is doing, in plain words: its line, then what to know about it (a cut, a copy saved, a problem). */
export function combineJobWords(job: CombineJob): string[] {
  const lines: string[] = [];
  if (job.state === 'done') lines.push(`Added “${job.name}” to Media.`);
  else if (job.state === 'waiting') lines.push(job.note ?? `Waiting to combine “${job.name}”.`);
  else if (job.state === 'preparing') {
    const far =
      job.leftMs !== null
        ? timeLeft(job.leftMs)
        : job.progress
          ? `${String(Math.round(job.progress * 100))}%`
          : 'starting';
    lines.push(job.note ?? `Combining “${job.name}”… ${far}`);
  } else if (job.state === 'stopped') lines.push(job.message ?? 'Stopped. Nothing was added to Media.');
  else lines.push(job.message ?? 'The videos could not be combined. Check them, then Combine again.');
  if (isGoing(job) && job.longer)
    lines.push(
      'One of the videos could not be joined as it is, so Drashti makes it again: this takes longer.',
    );
  if (job.state !== 'failed' && job.state !== 'stopped') {
    for (const name of job.short)
      lines.push(
        `“${name}” is too short for the ${secondsWords(job.transitionMs)} transition: it is joined with a plain cut there.`,
      );
    for (const name of job.unedited)
      lines.push(
        `“${name}” goes in as its original: its edited copy is not ready. To have the edits in, wait until it is ready in Edit video…, then Combine again.`,
      );
    for (const name of job.stops)
      lines.push(`“${name}” stops before its end: its last picture stands still from there.`);
    for (const name of job.damaged.filter((one) => !job.stops.includes(one)))
      lines.push(`“${name}” has a damaged part: a moment of its picture or sound may be missing there.`);
  }
  if (job.state === 'done' && job.savedTo) lines.push(`A copy was saved as “${fileName(job.savedTo)}”.`);
  if (job.state === 'done' && job.message) lines.push(job.message);
  return lines;
}

/** Export…'s words (media:export-file's, as a22-save-trim's notice says them), or nothing when its dialog was closed. */
export function exportWords(result: ExportFileResult): string | null {
  if (!result.ok) return result.message;
  return result.path ? exportedNotice(result.path) : null;
}
